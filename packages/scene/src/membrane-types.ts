/**
 * What a membrane is built of, and what crosses it (membrane.ts).
 *
 * Every length is in nanometers, and one is the same length everywhere in
 * the drawing: the two layers, the proteins and how far apart the lipids
 * stand are to one scale.
 */

/** The proteins a membrane may hold, in the words its props use. */
export const PROTEINS = [
  "glycoprotein",
  "channel",
  "carrier",
  "pump",
  "aquaporin",
  "symporter",
] as const;
export type Protein = (typeof PROTEINS)[number];

/** Half the breadth of each, as drawn. */
export const HALF: Readonly<Record<Protein, number>> = {
  glycoprotein: 0.75,
  channel: 2.5,
  carrier: 2.7,
  pump: 3,
  aquaporin: 1.9,
  symporter: 2.7,
};

/** What is in the water on either side. */
export const PARTICLES = [
  "sodium",
  "potassium",
  "glucose",
  "oxygen",
  "solute",
  "water",
] as const;
export type Particle = (typeof PARTICLES)[number];

/** The processes, each a count, and how far each runs. */
export const PROCESSES = {
  diffuse: 2,
  osmosis: 1,
  flow: 2,
  carry: 3,
  pump: 2,
  cotransport: 2,
} as const;
export type Process = keyof typeof PROCESSES;
export const PROCESS_NAMES = Object.keys(PROCESSES) as Process[];

/** The protein a process goes through, where it needs one. */
export const THROUGH: Readonly<Partial<Record<Process, Protein>>> = {
  // Water also goes through the lipids, but too slowly to show beside this.
  osmosis: "aquaporin",
  flow: "channel",
  carry: "carrier",
  pump: "pump",
  cotransport: "symporter",
};

/** What each process shows in the water. */
export const SHOWN: Readonly<Record<Process, readonly Particle[]>> = {
  diffuse: ["oxygen"],
  osmosis: ["solute", "water"],
  flow: ["sodium"],
  carry: ["glucose"],
  pump: ["sodium", "potassium"],
  cotransport: ["sodium", "glucose"],
};

export const PAINTED = [
  "heads",
  "tails",
  "cholesterol",
  "glycolipids",
  "markedLipids",
  "glycoprotein",
  "sugars",
  "peripheralProtein",
  "channel",
  "carrier",
  "pump",
  "aquaporin",
  "symporter",
  "atp",
  "phosphate",
  "sodium",
  "potassium",
  "glucose",
  "oxygen",
  "solute",
  "water",
  "extracellularFluid",
  "cytoplasm",
] as const;
export type MembraneColors = Readonly<Record<(typeof PAINTED)[number], string>>;

export const TONICITIES = ["hypotonic", "hypertonic"] as const;
export type Tonicity = (typeof TONICITIES)[number];

export interface MembraneBuild {
  /** Left to right. */
  readonly proteins: readonly Protein[];
  readonly cholesterol: boolean;
  /** The water outside, beside the cell's: which way osmosis goes. */
  readonly tonicity: Tonicity;
  /** Each process as far as it has gone, where it is shown at all. */
  readonly at: Readonly<Partial<Record<Process, number>>>;
  /** How many times the lipids have changed places. */
  readonly drift?: number;
  readonly seed: number;
  readonly colors: MembraneColors;
  readonly outline?: string;
}

// ----- The scale, and where everything stands ------------------------------------

/** Nanometers to a unit of the drawing. */
export const NM = 1 / 16;
/** Half the membrane's thickness, heads and all. */
export const THICK = 2.5;
/** How far the water is drawn above and below the membrane's middle. */
export const TALL = 13;
/** From one lipid to the next in a layer. */
export const PITCH = 0.82;
/** The lipids between two proteins, and at either end. */
const BETWEEN = 3.9;
const NARROWEST = 26;

/** How broad a stretch of membrane is drawn. */
export const spanOf = (proteins: readonly Protein[]): number =>
  Math.max(
    NARROWEST,
    proteins.reduce((s, p) => s + 2 * HALF[p], 0) +
      BETWEEN * (proteins.length + 1),
  );

/** The middle of each protein, left to right, evenly apart. */
export function places(proteins: readonly Protein[]): number[] {
  const span = spanOf(proteins);
  const broad = proteins.reduce((s, p) => s + 2 * HALF[p], 0);
  const gap = (span - broad) / (proteins.length + 1);
  let x = -span / 2;
  return proteins.map((p) => {
    x += gap + HALF[p];
    const at = x;
    x += HALF[p];
    return at;
  });
}
