/**
 * What a cell is built from (cell.ts): its form, its envelope, how many
 * of each organelle it holds and how large, and its colors. Which of
 * them a form holds is a table here, so a cell of any kind is data.
 */

import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";

export const CELL_FORMS = [
  "round",
  "walled",
  "rod",
  "budding",
  "ciliate",
  "amoeboid",
  "flagellate",
  "neuron",
  "synapse",
  "disk",
] as const;
export type CellForm = (typeof CELL_FORMS)[number];

/** What each form is called in words. */
export const CALLED: Readonly<Record<CellForm, string>> = {
  round: "a round cell",
  walled: "a walled cell",
  rod: "a rod-shaped bacterium",
  budding: "a budding cell",
  ciliate: "a ciliate",
  amoeboid: "an amoeboid cell",
  flagellate: "a flagellate",
  neuron: "a neuron",
  synapse: "a synapse",
  disk: "a disk-shaped blood cell",
};

/**
 * What a cell may hold, each a count: the organelles, and what its
 * surface bears. One that is there or not is 1 or 0, and `vacuole` is
 * how full the cell is of its large vacuole, 0.8 as full as a grown leaf
 * cell; it is drawn over less, to leave the organelles round it room.
 */
export const HOLDINGS = [
  "nucleus",
  "chromosomes",
  "roughER",
  "smoothER",
  "ribosomes",
  "golgi",
  "mitochondria",
  "lysosomes",
  "peroxisomes",
  "vesicles",
  "lipidDroplets",
  "centrosome",
  "cytoskeleton",
  "chloroplasts",
  "vacuole",
  "plasmodesmata",
  "nucleoid",
  "plasmids",
  "pili",
  "flagella",
  "cilia",
  "trichocysts",
  "micronuclei",
  "contractileVacuoles",
  "canals",
  "foodVacuoles",
  "pseudopods",
  "crystals",
  "eyespot",
  "paramylon",
  "budScars",
  "dendrites",
  "myelin",
  "terminals",
  "calciumChannels",
  "receptors",
  "nuclearLobes",
  "azurophilGranules",
  "specificGranules",
  "hemoglobin",
] as const;
export type Holding = (typeof HOLDINGS)[number];
export type Holdings = Readonly<Record<Holding, number>>;

const NONE = Object.fromEntries(HOLDINGS.map((k) => [k, 0])) as Record<
  Holding,
  number
>;

/** What each form holds where its build does not say. */
export const HELD: Readonly<Record<CellForm, Holdings>> = {
  round: {
    ...NONE,
    nucleus: 1,
    chromosomes: 4,
    roughER: 4,
    smoothER: 1,
    ribosomes: 90,
    golgi: 5,
    mitochondria: 6,
    lysosomes: 4,
    peroxisomes: 3,
    vesicles: 8,
    centrosome: 1,
    cytoskeleton: 1,
  },
  walled: {
    ...NONE,
    nucleus: 1,
    chromosomes: 4,
    roughER: 2,
    smoothER: 1,
    ribosomes: 60,
    golgi: 4,
    mitochondria: 4,
    peroxisomes: 2,
    vesicles: 4,
    cytoskeleton: 1,
    chloroplasts: 7,
    vacuole: 0.8,
    plasmodesmata: 8,
  },
  rod: {
    ...NONE,
    nucleoid: 1,
    plasmids: 2,
    ribosomes: 150,
    pili: 40,
    flagella: 5,
  },
  budding: {
    ...NONE,
    nucleus: 1,
    chromosomes: 4,
    roughER: 2,
    ribosomes: 70,
    golgi: 3,
    mitochondria: 4,
    peroxisomes: 2,
    vesicles: 5,
    lipidDroplets: 3,
    centrosome: 1,
    vacuole: 0.3,
    budScars: 2,
  },
  ciliate: {
    ...NONE,
    nucleus: 1,
    micronuclei: 1,
    cilia: 150,
    trichocysts: 70,
    contractileVacuoles: 2,
    canals: 7,
    foodVacuoles: 7,
  },
  amoeboid: {
    ...NONE,
    nucleus: 1,
    contractileVacuoles: 1,
    foodVacuoles: 4,
    pseudopods: 6,
    crystals: 60,
  },
  flagellate: {
    ...NONE,
    nucleus: 1,
    chloroplasts: 7,
    flagella: 2,
    eyespot: 1,
    paramylon: 9,
    contractileVacuoles: 1,
    mitochondria: 3,
    golgi: 4,
  },
  neuron: {
    ...NONE,
    nucleus: 1,
    roughER: 5,
    golgi: 4,
    mitochondria: 4,
    vesicles: 5,
    dendrites: 6,
    myelin: 5,
    terminals: 5,
  },
  synapse: {
    ...NONE,
    mitochondria: 2,
    vesicles: 16,
    cytoskeleton: 1,
    calciumChannels: 4,
    receptors: 7,
  },
  disk: { ...NONE, cytoskeleton: 1, hemoglobin: 150 },
};

/** The most of each a drawing can show apart. */
export const MOST: Holdings = {
  nucleus: 1,
  chromosomes: 6,
  roughER: 5,
  smoothER: 1,
  ribosomes: 400,
  golgi: 8,
  mitochondria: 16,
  lysosomes: 10,
  peroxisomes: 8,
  vesicles: 20,
  lipidDroplets: 8,
  centrosome: 1,
  cytoskeleton: 1,
  chloroplasts: 12,
  vacuole: 0.8,
  plasmodesmata: 16,
  nucleoid: 1,
  plasmids: 6,
  pili: 120,
  flagella: 10,
  cilia: 240,
  trichocysts: 140,
  micronuclei: 4,
  contractileVacuoles: 2,
  canals: 10,
  foodVacuoles: 12,
  pseudopods: 8,
  crystals: 120,
  eyespot: 1,
  paramylon: 12,
  budScars: 5,
  dendrites: 9,
  myelin: 7,
  terminals: 8,
  calciumChannels: 4,
  receptors: 9,
  nuclearLobes: 5,
  azurophilGranules: 24,
  specificGranules: 48,
  hemoglobin: 400,
};

/** What each form may hold beyond what it holds unasked. */
const ALSO: Readonly<Record<CellForm, readonly Holding[]>> = {
  round: ["lipidDroplets"],
  walled: ["lipidDroplets"],
  rod: [],
  budding: [],
  ciliate: [],
  // A white blood cell's, which crawls and feeds as an amoeba does.
  amoeboid: [
    "nuclearLobes",
    "azurophilGranules",
    "specificGranules",
    "golgi",
    "mitochondria",
  ],
  flagellate: [],
  neuron: ["ribosomes"],
  synapse: [],
  disk: [],
};

export const mayHold = (form: CellForm, k: Holding): boolean =>
  HELD[form][k] > 0 || ALSO[form].includes(k);

/** The plain name of each holding, as a refusal says it. */
export const NAMES: Readonly<Record<Holding, string>> = {
  nucleus: "a nucleus",
  chromosomes: "chromosomes in a nucleus",
  roughER: "rough ER",
  smoothER: "smooth ER",
  ribosomes: "ribosomes",
  golgi: "a Golgi apparatus",
  mitochondria: "mitochondria",
  lysosomes: "lysosomes",
  peroxisomes: "peroxisomes",
  vesicles: "vesicles",
  lipidDroplets: "lipid droplets",
  centrosome: "a centrosome",
  cytoskeleton: "a cytoskeleton",
  chloroplasts: "chloroplasts",
  vacuole: "a large vacuole",
  plasmodesmata: "plasmodesmata",
  nucleoid: "a nucleoid",
  plasmids: "plasmids",
  pili: "pili",
  flagella: "flagella",
  cilia: "cilia",
  trichocysts: "trichocysts",
  micronuclei: "a micronucleus",
  contractileVacuoles: "a contractile vacuole",
  canals: "collecting canals",
  foodVacuoles: "food vacuoles",
  pseudopods: "pseudopods",
  crystals: "crystals",
  eyespot: "an eyespot",
  paramylon: "grains of paramylon",
  budScars: "bud scars",
  dendrites: "dendrites",
  myelin: "a myelin sheath",
  terminals: "axon terminals",
  calciumChannels: "calcium channels",
  receptors: "receptors",
  nuclearLobes: "lobes of its nucleus",
  azurophilGranules: "azurophil granules",
  specificGranules: "specific granules",
  hemoglobin: "hemoglobin",
};

/**
 * How long each organelle is drawn, over the cell's length: a neuron's,
 * over its cell body's.
 */
export interface CellSizes {
  readonly nucleus: number;
  readonly nucleolus: number;
  readonly golgi: number;
  readonly mitochondria: number;
  readonly chloroplasts: number;
  readonly lysosomes: number;
  readonly peroxisomes: number;
  readonly vesicles: number;
  readonly ribosomes: number;
  readonly centrosome: number;
  readonly flagella: number;
  readonly cilia: number;
  readonly contractileVacuoles: number;
  readonly foodVacuoles: number;
  readonly granules: number;
  readonly paramylon: number;
  /** Its wound chromosomes, over the size they are drawn at where four share a plate. */
  readonly chromosomes: number;
}

const SIZES: CellSizes = {
  chromosomes: 1,
  nucleus: 0.37,
  nucleolus: 0.12,
  golgi: 0.17,
  mitochondria: 0.17,
  chloroplasts: 0.2,
  lysosomes: 0.075,
  peroxisomes: 0.06,
  vesicles: 0.032,
  ribosomes: 0.009,
  centrosome: 0.085,
  flagella: 0.7,
  cilia: 0.045,
  contractileVacuoles: 0.08,
  foodVacuoles: 0.055,
  granules: 0.022,
  paramylon: 0.045,
};

export const SIZED: Readonly<Record<CellForm, CellSizes>> = {
  round: SIZES,
  walled: {
    ...SIZES,
    golgi: 0.14,
    nucleus: 0.2,
    nucleolus: 0.066,
    mitochondria: 0.115,
    chloroplasts: 0.16,
  },
  rod: { ...SIZES, ribosomes: 0.014 },
  budding: {
    ...SIZES,
    nucleus: 0.27,
    nucleolus: 0.09,
    mitochondria: 0.26,
    golgi: 0.13,
  },
  ciliate: { ...SIZES, nucleus: 0.19, contractileVacuoles: 0.065 },
  amoeboid: {
    ...SIZES,
    nucleus: 0.11,
    contractileVacuoles: 0.1,
    foodVacuoles: 0.08,
  },
  flagellate: {
    ...SIZES,
    nucleus: 0.135,
    nucleolus: 0.05,
    chloroplasts: 0.15,
    mitochondria: 0.11,
    golgi: 0.075,
    contractileVacuoles: 0.05,
    // As long as the cell.
    flagella: 1,
  },
  neuron: {
    ...SIZES,
    nucleus: 0.4,
    nucleolus: 0.15,
    golgi: 0.2,
    mitochondria: 0.17,
    lysosomes: 0.08,
    ribosomes: 0.016,
  },
  synapse: { ...SIZES, mitochondria: 0.15, vesicles: 0.06 },
  disk: SIZES,
};

/** A form's width over its length, and its envelope's layers over its length. */
export interface Envelope {
  readonly wall: number;
  readonly outerMembrane: boolean;
  readonly capsule: number;
}

export const SHAPED: Readonly<
  Record<CellForm, Envelope & { readonly width: number; readonly size: number }>
> = {
  round: { width: 0.86, size: 15, wall: 0, outerMembrane: false, capsule: 0 },
  walled: {
    width: 0.74,
    size: 50,
    wall: 0.028,
    outerMembrane: false,
    capsule: 0,
  },
  rod: {
    width: 0.42,
    size: 2,
    wall: 0.012,
    outerMembrane: true,
    capsule: 0.03,
  },
  budding: {
    width: 0.88,
    size: 6,
    wall: 0.028,
    outerMembrane: false,
    capsule: 0,
  },
  ciliate: {
    width: 0.32,
    size: 250,
    wall: 0,
    outerMembrane: false,
    capsule: 0,
  },
  amoeboid: {
    width: 0.5,
    size: 425,
    wall: 0,
    outerMembrane: false,
    capsule: 0,
  },
  flagellate: {
    width: 0.3,
    size: 50,
    wall: 0,
    outerMembrane: false,
    capsule: 0,
  },
  // A neuron's cell body, and a synapse's view.
  neuron: { width: 0.92, size: 50, wall: 0, outerMembrane: false, capsule: 0 },
  synapse: { width: 0.76, size: 1, wall: 0, outerMembrane: false, capsule: 0 },
  // A disk's greatest thickness over its breadth.
  disk: { width: 0.32, size: 7.5, wall: 0, outerMembrane: false, capsule: 0 },
};

/** What a color of the drawing belongs to, each with its three tones. */
export const PAINTED = [
  "membrane",
  "cytoplasm",
  "wall",
  "capsule",
  "nucleus",
  "nucleolus",
  "chromatin",
  "roughER",
  "smoothER",
  "golgi",
  "mitochondria",
  "lysosomes",
  "peroxisomes",
  "vesicles",
  "lipidDroplets",
  "centrosome",
  "cytoskeleton",
  "ribosomes",
  "chloroplasts",
  "vacuole",
  "nucleoid",
  "plasmids",
  "surface",
  "contractileVacuoles",
  "foodVacuoles",
  "myelin",
  "signal",
  "cleft",
  "dendrites",
  "neurotransmitter",
  "receptors",
  "calciumChannels",
  "azurophilGranules",
  "specificGranules",
  "hemoglobin",
  "prey",
  "eyespot",
  "lightSensor",
  "paramylon",
  "reservoir",
  "sunlight",
] as const;
export type Painted = (typeof PAINTED)[number];
export type CellColors = Readonly<Record<Painted, string>>;

const PALETTE: CellColors = {
  membrane: "#c27a5e",
  cytoplasm: "#f2d6c0",
  wall: "#93ad57",
  capsule: "#a9c6c4",
  nucleus: "#7c62b0",
  nucleolus: "#563c8e",
  chromatin: "#8d6fc0",
  roughER: "#3f74b0",
  smoothER: "#2f928c",
  golgi: "#d08a24",
  mitochondria: "#b9472f",
  lysosomes: "#7f9a35",
  peroxisomes: "#a84f86",
  vesicles: "#c98a2c",
  lipidDroplets: "#eabf45",
  centrosome: "#2f7d55",
  cytoskeleton: "#5f9c7a",
  ribosomes: "#33415f",
  chloroplasts: "#2d7a38",
  vacuole: "#6fb0cf",
  nucleoid: "#3f67ad",
  plasmids: "#b2477c",
  surface: "#8a6d52",
  contractileVacuoles: "#3f8fc0",
  foodVacuoles: "#b58a3c",
  myelin: "#7d88bb",
  signal: "#f08a00",
  cleft: "#dbe9f2",
  dendrites: "#b5654a",
  neurotransmitter: "#c22f78",
  receptors: "#7350b8",
  calciumChannels: "#1f8a5f",
  azurophilGranules: "#8c4a9e",
  specificGranules: "#d17f9b",
  hemoglobin: "#a32a22",
  prey: "#5a8f3c",
  eyespot: "#d1331f",
  lightSensor: "#3557c4",
  paramylon: "#efe9cf",
  reservoir: "#bcdcea",
  sunlight: "#f2a900",
};

const NERVE: CellColors = {
  ...PALETTE,
  membrane: "#3d7f99",
  cytoplasm: "#cfe4ea",
};

export const COLORED: Readonly<Record<CellForm, CellColors>> = {
  round: PALETTE,
  walled: { ...PALETTE, membrane: "#5f8a3a", cytoplasm: "#dfe9b4" },
  rod: {
    ...PALETTE,
    membrane: "#b0623f",
    cytoplasm: "#f6e6c2",
    wall: "#d9a441",
    surface: "#7d6a8f",
  },
  budding: {
    ...PALETTE,
    membrane: "#b06a3c",
    cytoplasm: "#f6e3b8",
    wall: "#c9a566",
    vacuole: "#86b4a0",
  },
  ciliate: {
    ...PALETTE,
    membrane: "#4e86a0",
    cytoplasm: "#cfe4e8",
    surface: "#4e86a0",
  },
  amoeboid: {
    ...PALETTE,
    membrane: "#5f8893",
    cytoplasm: "#bfd3bd",
    surface: "#e4eeea",
  },
  flagellate: {
    ...PALETTE,
    membrane: "#79a04a",
    cytoplasm: "#e3efc4",
    surface: "#5f7f45",
    foodVacuoles: "#c2571f",
  },
  neuron: NERVE,
  synapse: NERVE,
  disk: {
    ...PALETTE,
    membrane: "#b8342b",
    cytoplasm: "#e58a78",
    cytoskeleton: "#7d1f1c",
  },
};

/**
 * What an amoeboid cell is drawn taking in, each its length and breadth
 * in micrometers, so it is as large as it is beside the cell: a small
 * ciliate (Tetrahymena) or a rod-shaped bacterium.
 */
export const PREY = {
  ciliate: { long: 50, wide: 27 },
  bacterium: { long: 2, wide: 0.75 },
} as const;
export type Prey = keyof typeof PREY;

/** The longest prey drawn, over the cell's length. */
export const PREY_MOST = 0.25;

/** A round cell divides into two like itself, or into four with half its chromosomes. */
export const DIVISIONS = ["mitosis", "meiosis"] as const;
export type Division = (typeof DIVISIONS)[number];
export const LINEUPS = ["mixed", "together"] as const;
export type Lineup = (typeof LINEUPS)[number];
/** What a cell in meiosis is drawn with: what the division moves, and what it shares out. */
export const IN_MEIOSIS: readonly Holding[] = [
  "nucleus",
  "chromosomes",
  "mitochondria",
  "centrosome",
];

export interface CellBuild {
  readonly form: CellForm;
  /** Its length in micrometers, for the words only. */
  readonly size: number;
  readonly width: number;
  readonly envelope: Envelope;
  readonly has: Holdings;
  readonly sizes: CellSizes;
  readonly seed: number;
  readonly colors: CellColors;
  readonly outline?: string;
  readonly divide: number;
  /** Which division a round cell goes through. */
  readonly division: Division;
  /** Which way round its pairs line up in meiosis: one parent's chromosomes to both sides, or to one. */
  readonly lineup: Lineup;
  readonly swim: number;
  readonly crawl: number;
  readonly pump: number;
  readonly feed: number;
  readonly signal: number;
  readonly release: number;
  readonly engulf: number;
  /** The water it has lost (below 0) or taken in: a disk's and a walled cell's. */
  readonly osmosis: number;
  /** From the light, 0, to days in the dark, 1: a flagellate's, whose light and food are drawn only while it is given. */
  readonly dark?: number;
  readonly prey: Prey;
  /**
   * How a round cell's chromosomes lie unwound, where a drawing shows them
   * one by one: a line of 25 points for each and each of its copies, within
   * a nucleus, and half its width.
   */
  readonly unwound?: {
    readonly half: number;
    readonly line: (
      k: number,
      side: -1 | 1,
      at: Vec,
      r: number,
      copied: boolean,
    ) => Vec[];
  };
  /** Drawn from outside, uncut: a disk's. */
  readonly whole: boolean;
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/** A drawing: its keyed parts in the order they lie, and the loops its box holds. */
export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
  readonly reach: readonly Vec[];
}
