/**
 * The elements a Molecule draws: each one's color, its size and how
 * strongly it pulls on the electrons it shares.
 *
 * Colors are the CPK convention, as Jmol gives it, moved where one
 * would be lost on either page: a molecule keeps its own colors in a
 * light theme (an oxygen is red on white as on black), so every color
 * here must read on both. Carbon is a mid gray rather than black, which
 * vanishes on the dark page, and hydrogen a pale gray rather than white,
 * which vanishes on the light one; the palest and the darkest of the
 * rest are moved toward the middle. Every atom is ringed in ink as well,
 * so its edge shows whatever it lies on.
 *
 * Radii are in ångströms: the single-bond covalent radius (Pyykkö and
 * Atsumi), which sets a bond's length, and the van der Waals radius
 * (Bondi; Mantina for the metals), which sets a ball's size.
 * Electronegativity is Pauling's, where the element has one.
 */

export interface ElementData {
  readonly symbol: string;
  readonly name: string;
  readonly color: string;
  /** Single-bond covalent radius, Å. */
  readonly covalent: number;
  /** Van der Waals radius, Å. */
  readonly vdw: number;
  /** Pauling electronegativity; absent for the lighter noble gases. */
  readonly en?: number;
}

type Row = readonly [string, string, string, number, number, number?];

const ROWS: readonly Row[] = [
  ["H", "hydrogen", "#c8c8c8", 0.32, 1.2, 2.2],
  ["He", "helium", "#8fd8d8", 0.46, 1.4],
  ["Li", "lithium", "#b77ae6", 1.33, 1.82, 0.98],
  ["Be", "beryllium", "#a8d600", 1.02, 1.53, 1.57],
  ["B", "boron", "#f0a0a0", 0.85, 1.92, 2.04],
  ["C", "carbon", "#767676", 0.75, 1.7, 2.55],
  ["N", "nitrogen", "#4766f2", 0.71, 1.55, 3.04],
  ["O", "oxygen", "#ea3a30", 0.63, 1.52, 3.44],
  ["F", "fluorine", "#79cc45", 0.64, 1.47, 3.98],
  ["Ne", "neon", "#79c3de", 0.67, 1.54],
  ["Na", "sodium", "#a05ae6", 1.55, 2.27, 0.93],
  ["Mg", "magnesium", "#78d400", 1.39, 1.73, 1.31],
  ["Al", "aluminum", "#b39b9b", 1.26, 1.84, 1.61],
  ["Si", "silicon", "#d9b38c", 1.16, 2.1, 1.9],
  ["P", "phosphorus", "#f28322", 1.11, 1.8, 2.19],
  ["S", "sulfur", "#e3c02a", 1.03, 1.8, 2.58],
  ["Cl", "chlorine", "#35c435", 0.99, 1.75, 3.16],
  ["Ar", "argon", "#6cc2d6", 0.96, 1.88],
  ["K", "potassium", "#9450d4", 1.96, 2.75, 0.82],
  ["Ca", "calcium", "#45d000", 1.71, 2.31, 1.0],
  ["Ti", "titanium", "#a8aab0", 1.36, 2.11, 1.54],
  ["Cr", "chromium", "#8a99c7", 1.22, 2.06, 1.66],
  ["Mn", "manganese", "#9c7ac7", 1.19, 2.05, 1.55],
  ["Fe", "iron", "#e06633", 1.16, 2.04, 1.83],
  ["Co", "cobalt", "#e07aa0", 1.11, 2.0, 1.88],
  ["Ni", "nickel", "#50c050", 1.1, 1.97, 1.91],
  ["Cu", "copper", "#c88033", 1.12, 1.96, 1.9],
  ["Zn", "zinc", "#7d80b0", 1.18, 2.01, 1.65],
  ["Ga", "gallium", "#c28f8f", 1.24, 1.87, 1.81],
  ["Ge", "germanium", "#668f8f", 1.21, 2.11, 2.01],
  ["As", "arsenic", "#bd80e3", 1.21, 1.85, 2.18],
  ["Se", "selenium", "#f0a000", 1.16, 1.9, 2.55],
  ["Br", "bromine", "#b23a2c", 1.14, 1.85, 2.96],
  ["Kr", "krypton", "#5cb8d1", 1.17, 2.02, 3.0],
  ["Rb", "rubidium", "#8a4ab8", 2.1, 3.03, 0.82],
  ["Sr", "strontium", "#3cc800", 1.85, 2.49, 0.95],
  ["Ag", "silver", "#a8a8a8", 1.28, 2.11, 1.93],
  ["Sn", "tin", "#668080", 1.4, 2.17, 1.96],
  ["Sb", "antimony", "#9e63b5", 1.4, 2.06, 2.05],
  ["Te", "tellurium", "#d47a00", 1.36, 2.06, 2.1],
  ["I", "iodine", "#a23ea2", 1.33, 1.98, 2.66],
  ["Xe", "xenon", "#429eb0", 1.31, 2.16, 2.6],
  ["Cs", "cesium", "#7a40a8", 2.32, 3.43, 0.79],
  ["Ba", "barium", "#2fb800", 1.96, 2.68, 0.89],
  ["Pt", "platinum", "#a0a0b8", 1.23, 2.13, 2.28],
  ["Au", "gold", "#e6b422", 1.24, 2.14, 2.54],
  ["Hg", "mercury", "#9a9ab8", 1.33, 2.23, 2.0],
  ["Pb", "lead", "#6b6b78", 1.44, 2.02, 2.33],
  ["Bi", "bismuth", "#9e4fb5", 1.51, 2.07, 2.02],
  ["Rn", "radon", "#428296", 1.42, 2.2, 2.2],
];

export const ELEMENTS: ReadonlyMap<string, ElementData> = new Map(
  ROWS.map(([symbol, name, color, covalent, vdw, en]) => [
    symbol,
    {
      symbol,
      name,
      color,
      covalent,
      vdw,
      ...(en === undefined ? {} : { en }),
    },
  ]),
);

/** Element symbols by lowercase name, with the British spellings too. */
const BY_NAME: ReadonlyMap<string, string> = new Map([
  ...ROWS.map(([symbol, name]) => [name, symbol] as const),
  ["aluminium", "Al"],
  ["sulphur", "S"],
  ["caesium", "Cs"],
]);

/** The symbol of an element written out by name, as "oxygen" is "O". */
export function symbolFor(name: string): string | undefined {
  return BY_NAME.get(name.toLowerCase());
}
