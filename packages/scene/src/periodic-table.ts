/**
 * The 118 elements, in order: each one's symbol and name, its atomic
 * weight, how many electrons each shell has in an atom left alone, how
 * hard the outermost is held, and how dense the element is.
 *
 * The weights, the shells and the energies are NIST's, from its
 * periodic table (Special Publication 966, July 2019), which is a work of
 * the United States government: the energy it takes to pull off one
 * electron, in electronvolts. A weight in brackets is the mass number of
 * the isotope that lasts longest. NIST gives no shells past hassium, 108.
 * The densities, in grams per cubic centimeter, are NIST's too (X-Ray Mass
 * Attenuation Coefficients, table 1), for those that are solid or liquid in
 * a room. It has none past uranium, 92, and sets those of astatine and
 * francium arbitrarily and gives bromine's as a gas, so those three are left
 * out here. It calls some of them only nominal.
 */

type Row = readonly [
  symbol: string,
  name: string,
  weight: string,
  shells: readonly number[] | null,
  holds: number | null,
  density: number | null,
];

const ROWS: readonly Row[] = [
  ["H", "hydrogen", "1.008", [1], 13.5984, null],
  ["He", "helium", "4.0026", [2], 24.5874, null],
  ["Li", "lithium", "6.94", [2, 1], 5.3917, 0.534],
  ["Be", "beryllium", "9.0122", [2, 2], 9.3227, 1.848],
  ["B", "boron", "10.81", [2, 3], 8.298, 2.37],
  ["C", "carbon", "12.011", [2, 4], 11.2603, 1.7],
  ["N", "nitrogen", "14.007", [2, 5], 14.5341, null],
  ["O", "oxygen", "15.999", [2, 6], 13.6181, null],
  ["F", "fluorine", "18.998", [2, 7], 17.4228, null],
  ["Ne", "neon", "20.180", [2, 8], 21.5645, null],
  ["Na", "sodium", "22.990", [2, 8, 1], 5.1391, 0.971],
  ["Mg", "magnesium", "24.305", [2, 8, 2], 7.6462, 1.74],
  ["Al", "aluminum", "26.982", [2, 8, 3], 5.9858, 2.699],
  ["Si", "silicon", "28.085", [2, 8, 4], 8.1517, 2.33],
  ["P", "phosphorus", "30.974", [2, 8, 5], 10.4867, 2.2],
  ["S", "sulfur", "32.06", [2, 8, 6], 10.36, 2],
  ["Cl", "chlorine", "35.45", [2, 8, 7], 12.9676, null],
  ["Ar", "argon", "39.948", [2, 8, 8], 15.7596, null],
  ["K", "potassium", "39.098", [2, 8, 8, 1], 4.3407, 0.862],
  ["Ca", "calcium", "40.078", [2, 8, 8, 2], 6.1132, 1.55],
  ["Sc", "scandium", "44.956", [2, 8, 9, 2], 6.5615, 2.989],
  ["Ti", "titanium", "47.867", [2, 8, 10, 2], 6.8281, 4.54],
  ["V", "vanadium", "50.942", [2, 8, 11, 2], 6.7462, 6.11],
  ["Cr", "chromium", "51.996", [2, 8, 13, 1], 6.7665, 7.18],
  ["Mn", "manganese", "54.938", [2, 8, 13, 2], 7.434, 7.44],
  ["Fe", "iron", "55.845", [2, 8, 14, 2], 7.9025, 7.874],
  ["Co", "cobalt", "58.933", [2, 8, 15, 2], 7.881, 8.9],
  ["Ni", "nickel", "58.693", [2, 8, 16, 2], 7.6399, 8.902],
  ["Cu", "copper", "63.546", [2, 8, 18, 1], 7.7264, 8.96],
  ["Zn", "zinc", "65.38", [2, 8, 18, 2], 9.3942, 7.133],
  ["Ga", "gallium", "69.723", [2, 8, 18, 3], 5.9993, 5.904],
  ["Ge", "germanium", "72.630", [2, 8, 18, 4], 7.8994, 5.323],
  ["As", "arsenic", "74.922", [2, 8, 18, 5], 9.7886, 5.73],
  ["Se", "selenium", "78.971", [2, 8, 18, 6], 9.7524, 4.5],
  ["Br", "bromine", "79.904", [2, 8, 18, 7], 11.8138, null],
  ["Kr", "krypton", "83.798", [2, 8, 18, 8], 13.9996, null],
  ["Rb", "rubidium", "85.468", [2, 8, 18, 8, 1], 4.1771, 1.532],
  ["Sr", "strontium", "87.62", [2, 8, 18, 8, 2], 5.6949, 2.54],
  ["Y", "yttrium", "88.906", [2, 8, 18, 9, 2], 6.2173, 4.469],
  ["Zr", "zirconium", "91.224", [2, 8, 18, 10, 2], 6.6341, 6.506],
  ["Nb", "niobium", "92.906", [2, 8, 18, 12, 1], 6.7589, 8.57],
  ["Mo", "molybdenum", "95.95", [2, 8, 18, 13, 1], 7.0924, 10.22],
  ["Tc", "technetium", "(97)", [2, 8, 18, 13, 2], 7.1194, 11.5],
  ["Ru", "ruthenium", "101.07", [2, 8, 18, 15, 1], 7.3605, 12.41],
  ["Rh", "rhodium", "102.91", [2, 8, 18, 16, 1], 7.4589, 12.41],
  ["Pd", "palladium", "106.42", [2, 8, 18, 18], 8.3369, 12.02],
  ["Ag", "silver", "107.87", [2, 8, 18, 18, 1], 7.5762, 10.5],
  ["Cd", "cadmium", "112.41", [2, 8, 18, 18, 2], 8.9938, 8.65],
  ["In", "indium", "114.82", [2, 8, 18, 18, 3], 5.7864, 7.31],
  ["Sn", "tin", "118.71", [2, 8, 18, 18, 4], 7.3439, 7.31],
  ["Sb", "antimony", "121.76", [2, 8, 18, 18, 5], 8.6084, 6.691],
  ["Te", "tellurium", "127.60", [2, 8, 18, 18, 6], 9.0097, 6.24],
  ["I", "iodine", "126.90", [2, 8, 18, 18, 7], 10.4513, 4.93],
  ["Xe", "xenon", "131.29", [2, 8, 18, 18, 8], 12.1298, null],
  ["Cs", "cesium", "132.91", [2, 8, 18, 18, 8, 1], 3.8939, 1.873],
  ["Ba", "barium", "137.33", [2, 8, 18, 18, 8, 2], 5.2117, 3.5],
  ["La", "lanthanum", "138.91", [2, 8, 18, 18, 9, 2], 5.5769, 6.154],
  ["Ce", "cerium", "140.12", [2, 8, 18, 19, 9, 2], 5.5386, 6.657],
  ["Pr", "praseodymium", "140.91", [2, 8, 18, 21, 8, 2], 5.4702, 6.71],
  ["Nd", "neodymium", "144.24", [2, 8, 18, 22, 8, 2], 5.525, 6.9],
  ["Pm", "promethium", "(145)", [2, 8, 18, 23, 8, 2], 5.577, 7.22],
  ["Sm", "samarium", "150.36", [2, 8, 18, 24, 8, 2], 5.6437, 7.46],
  ["Eu", "europium", "151.96", [2, 8, 18, 25, 8, 2], 5.6704, 5.243],
  ["Gd", "gadolinium", "157.25", [2, 8, 18, 25, 9, 2], 6.1498, 7.9],
  ["Tb", "terbium", "158.93", [2, 8, 18, 27, 8, 2], 5.8638, 8.229],
  ["Dy", "dysprosium", "162.50", [2, 8, 18, 28, 8, 2], 5.9391, 8.55],
  ["Ho", "holmium", "164.93", [2, 8, 18, 29, 8, 2], 6.0215, 8.795],
  ["Er", "erbium", "167.26", [2, 8, 18, 30, 8, 2], 6.1077, 9.066],
  ["Tm", "thulium", "168.93", [2, 8, 18, 31, 8, 2], 6.1843, 9.321],
  ["Yb", "ytterbium", "173.05", [2, 8, 18, 32, 8, 2], 6.2542, 6.73],
  ["Lu", "lutetium", "174.97", [2, 8, 18, 32, 9, 2], 5.4259, 9.84],
  ["Hf", "hafnium", "178.49", [2, 8, 18, 32, 10, 2], 6.8251, 13.31],
  ["Ta", "tantalum", "180.95", [2, 8, 18, 32, 11, 2], 7.5496, 16.65],
  ["W", "tungsten", "183.84", [2, 8, 18, 32, 12, 2], 7.864, 19.3],
  ["Re", "rhenium", "186.21", [2, 8, 18, 32, 13, 2], 7.8335, 21.02],
  ["Os", "osmium", "190.23", [2, 8, 18, 32, 14, 2], 8.4382, 22.57],
  ["Ir", "iridium", "192.22", [2, 8, 18, 32, 15, 2], 8.967, 22.42],
  ["Pt", "platinum", "195.08", [2, 8, 18, 32, 17, 1], 8.9588, 21.45],
  ["Au", "gold", "196.97", [2, 8, 18, 32, 18, 1], 9.2256, 19.32],
  ["Hg", "mercury", "200.59", [2, 8, 18, 32, 18, 2], 10.4375, 13.55],
  ["Tl", "thallium", "204.38", [2, 8, 18, 32, 18, 3], 6.1083, 11.72],
  ["Pb", "lead", "207.2", [2, 8, 18, 32, 18, 4], 7.4167, 11.35],
  ["Bi", "bismuth", "208.98", [2, 8, 18, 32, 18, 5], 7.2855, 9.747],
  ["Po", "polonium", "(209)", [2, 8, 18, 32, 18, 6], 8.414, 9.32],
  ["At", "astatine", "(210)", [2, 8, 18, 32, 18, 7], 9.3175, null],
  ["Rn", "radon", "(222)", [2, 8, 18, 32, 18, 8], 10.7485, null],
  ["Fr", "francium", "(223)", [2, 8, 18, 32, 18, 8, 1], 4.0727, null],
  ["Ra", "radium", "(226)", [2, 8, 18, 32, 18, 8, 2], 5.2784, 5],
  ["Ac", "actinium", "(227)", [2, 8, 18, 32, 18, 9, 2], 5.3802, 10.07],
  ["Th", "thorium", "232.04", [2, 8, 18, 32, 18, 10, 2], 6.3067, 11.72],
  ["Pa", "protactinium", "231.04", [2, 8, 18, 32, 20, 9, 2], 5.89, 15.37],
  ["U", "uranium", "238.03", [2, 8, 18, 32, 21, 9, 2], 6.1941, 18.95],
  ["Np", "neptunium", "(237)", [2, 8, 18, 32, 22, 9, 2], 6.2655, null],
  ["Pu", "plutonium", "(244)", [2, 8, 18, 32, 24, 8, 2], 6.0258, null],
  ["Am", "americium", "(243)", [2, 8, 18, 32, 25, 8, 2], 5.9738, null],
  ["Cm", "curium", "(247)", [2, 8, 18, 32, 25, 9, 2], 5.9914, null],
  ["Bk", "berkelium", "(247)", [2, 8, 18, 32, 27, 8, 2], 6.1978, null],
  ["Cf", "californium", "(251)", [2, 8, 18, 32, 28, 8, 2], 6.2817, null],
  ["Es", "einsteinium", "(252)", [2, 8, 18, 32, 29, 8, 2], 6.3676, null],
  ["Fm", "fermium", "(257)", [2, 8, 18, 32, 30, 8, 2], 6.5, null],
  ["Md", "mendelevium", "(258)", [2, 8, 18, 32, 31, 8, 2], 6.58, null],
  ["No", "nobelium", "(259)", [2, 8, 18, 32, 32, 8, 2], 6.66, null],
  ["Lr", "lawrencium", "(266)", [2, 8, 18, 32, 32, 8, 3], 4.96, null],
  ["Rf", "rutherfordium", "(267)", [2, 8, 18, 32, 32, 10, 2], 6.02, null],
  ["Db", "dubnium", "(268)", [2, 8, 18, 32, 32, 11, 2], 6.8, null],
  ["Sg", "seaborgium", "(269)", [2, 8, 18, 32, 32, 12, 2], 7.8, null],
  ["Bh", "bohrium", "(270)", [2, 8, 18, 32, 32, 13, 2], 7.7, null],
  ["Hs", "hassium", "(269)", [2, 8, 18, 32, 32, 14, 2], 7.6, null],
  ["Mt", "meitnerium", "(278)", null, null, null],
  ["Ds", "darmstadtium", "(281)", null, null, null],
  ["Rg", "roentgenium", "(282)", null, null, null],
  ["Cn", "copernicium", "(285)", null, null, null],
  ["Nh", "nihonium", "(286)", null, null, null],
  ["Fl", "flerovium", "(289)", null, null, null],
  ["Mc", "moscovium", "(289)", null, null, null],
  ["Lv", "livermorium", "(293)", null, null, null],
  ["Ts", "tennessine", "(294)", null, null, null],
  ["Og", "oganesson", "(294)", null, null, null],
];

export interface PeriodicElement {
  /** How many protons: its place in the table. */
  readonly z: number;
  readonly symbol: string;
  readonly name: string;
  readonly weight: string;
  readonly shells: readonly number[] | null;
  readonly holds: number | null;
  readonly density: number | null;
  /** Its column, 1 to 18, or 0 in the two rows set below, and its row. */
  readonly group: number;
  readonly period: number;
  /** The kind of room its last electrons are filling. */
  readonly block: Block;
}
export type Block = "s" | "p" | "d" | "f";

/** The last element of each row: one that closes a shell. */
export const ROW_ENDS = [2, 10, 18, 36, 54, 86, 118] as const;
const placed = (
  z: number,
): Pick<PeriodicElement, "group" | "period" | "block"> => {
  const period = ROW_ENDS.findIndex((end) => z <= end) + 1;
  const end = ROW_ENDS[period - 1]!;
  const start = (ROW_ENDS[period - 2] ?? 0) + 1;
  const left = end - z;
  const n = z - start;
  if (z === 2) {
    return { group: 18, period, block: "s" };
  }
  if (n < 2) {
    return { group: n + 1, period, block: "s" };
  }
  if (left < 6) {
    return { group: 18 - left, period, block: "p" };
  }
  // Ten columns in the middle, and in the two longest rows fifteen before
  // the rest of them, as NIST prints it: lanthanum to lutetium, and
  // actinium to lawrencium.
  return period < 6 || n >= 17
    ? { group: 18 - left, period, block: "d" }
    : { group: 0, period, block: "f" };
};
export const PERIODIC: readonly PeriodicElement[] = ROWS.map(
  ([symbol, name, weight, shells, holds, density], i) => ({
    z: i + 1,
    symbol,
    name,
    weight,
    shells,
    holds,
    density,
    ...placed(i + 1),
  }),
);
/** An element by how many protons it has. */
export const elementOf = (z: number): PeriodicElement => PERIODIC[z - 1]!;
