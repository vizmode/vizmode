/**
 * What a virus is built from (virus.ts): its form, its sizes in
 * nanometers, what its surface bears, how its genome is packed, the cell
 * it infects, and how it gets in, is copied and gets out. So a virus of
 * any of these forms is data.
 */

export const VIRUS_FORMS = [
  "icosahedral",
  "enveloped",
  "phage",
  "helical",
  "bullet",
] as const;
export type VirusForm = (typeof VIRUS_FORMS)[number];

/** What each form is called in words. */
export const FORMED: Readonly<Record<VirusForm, string>> = {
  icosahedral: "a virus with a bare icosahedral capsid",
  enveloped: "an enveloped virus",
  phage: "a tailed bacteriophage",
  helical: "a virus with a helical capsid",
  bullet: "a bullet-shaped virus",
};

/** What a spike may be shaped as: a club, a rod, a mushroom or a knob. */
export const SPIKE_SHAPES = ["club", "rod", "mushroom", "knob"] as const;
export type SpikeShape = (typeof SPIKE_SHAPES)[number];

/** One kind of spike on an envelope: the part it is, and its measures. */
export interface Spikes {
  readonly part: string;
  readonly shape: SpikeShape;
  /** How many a whole virus has. */
  readonly count: number;
  /** How far one stands out of the envelope, in nanometers. */
  readonly length: number;
  readonly color: string;
}

/** Proteins set in an envelope, flush with it. */
export interface Studs {
  readonly part: string;
  readonly count: number;
  readonly color: string;
}

/**
 * How an enveloped virus packs its genome: one strand wound through
 * beads of protein, several rods each a segment of it, or two strands in
 * a capsid shaped as a cone.
 */
export const CORES = ["beads", "segments", "cone"] as const;
export type Core = (typeof CORES)[number];

export const ENTERS = ["injected", "fusion", "endocytosis"] as const;
export const COPIES = ["cytoplasm", "nucleus"] as const;
export const LEAVES = ["bursting", "budding", "exocytosis"] as const;

/** The life of a virus in its cell. */
export interface Life {
  readonly enter: (typeof ENTERS)[number];
  readonly copy: (typeof COPIES)[number];
  readonly leave: (typeof LEAVES)[number];
  /** Whether its RNA is copied to DNA, and that set in the cell's own. */
  readonly reverse: boolean;
  /**
   * Whether a phage's DNA joins its cell's first and is copied with it,
   * until damage wakes it.
   */
  readonly lysogenic: boolean;
}

export const HOST_FORMS = ["round", "rod"] as const;

/** The cell it infects: a Cell's form, its size in micrometers, its width. */
export interface Host {
  readonly form: (typeof HOST_FORMS)[number];
  readonly size: number;
  readonly width: number;
  /** The radius of its nucleus, as a share of half its length. */
  readonly nucleus: number;
}

/**
 * A tailed phage's tail: in a sheath that contracts and drives its tube
 * through the wall, or a bare tube that bends and does neither.
 */
export const TAILS = ["contractile", "flexible"] as const;

/**
 * A tailed phage's measures, in nanometers. A flexible tail's `sheath`
 * is its tube's thickness, its `baseplate` and `plate` the breadth and
 * length of the tip it ends in, and `short` the one fiber below that.
 */
export interface Tailed {
  readonly head: number;
  readonly tail: number;
  /** How thick its sheath is, and how long and thick it is contracted. */
  readonly sheath: number;
  readonly contracted: number;
  readonly swollen: number;
  readonly tube: number;
  readonly baseplate: number;
  readonly plate: number;
  readonly fibers: number;
  readonly fiber: number;
  readonly short: number;
}

/**
 * A helical capsid's measures, in nanometers: its width, its channel's,
 * how far one turn is from the next, and how far its RNA lies from the
 * middle; with how many proteins go to a turn, and letters of RNA to a
 * protein.
 */
export interface Helical {
  readonly width: number;
  readonly channel: number;
  readonly pitch: number;
  readonly rna: number;
  readonly perTurn: number;
  readonly letters: number;
}

/**
 * A bullet-shaped virus's measures: its width in nanometers, how many
 * turns its coil of RNA and protein makes, how many letters its RNA has,
 * and how many of them go to a protein.
 */
export interface Bullet {
  readonly width: number;
  readonly turns: number;
  readonly bases: number;
  readonly letters: number;
}

export const PAINTED = [
  "capsid",
  "hexons",
  "pentonBases",
  "fibers",
  "genome",
  "coreProteins",
  "envelope",
  "matrix",
  "interior",
  "enzymes",
  "sheath",
  "tube",
  "baseplate",
  "receptors",
  "provirus",
] as const;
export type Painted = (typeof PAINTED)[number];
export type VirusColors = Readonly<Record<Painted, string>>;

export const PALETTE: VirusColors = {
  capsid: "#3f7f9c",
  hexons: "#8fc0d2",
  pentonBases: "#e0a03a",
  fibers: "#c2703a",
  genome: "#c23f6e",
  coreProteins: "#8d6fc0",
  envelope: "#c49a5c",
  matrix: "#7f9a35",
  interior: "#f3ead8",
  enzymes: "#2f7d55",
  sheath: "#5a93ad",
  tube: "#2c5a70",
  baseplate: "#35687f",
  receptors: "#2f7d55",
  provirus: "#e0791f",
};

export interface VirusBuild {
  readonly form: VirusForm;
  /**
   * In nanometers: its capsid's or its envelope's diameter, its spikes
   * and fibers apart, a phage's head's width, or the length of a helical one or a bullet.
   */
  readonly size: number;
  /** What its genome is made of. */
  readonly genome: "DNA" | "RNA";
  /** An icosahedral capsid's: steps between two corners, and a fiber's length. */
  readonly edge: number;
  readonly fiber: number;
  readonly spikes: readonly Spikes[];
  readonly studs: readonly Studs[];
  readonly matrix: boolean;
  readonly core: Core;
  /** The bases of each segment of its genome, for "segments". */
  readonly segments: readonly number[];
  /** A cone's length and breadth. */
  readonly cone: readonly [number, number];
  readonly tail: (typeof TAILS)[number];
  readonly tailed: Tailed;
  readonly helix: Helical;
  readonly bullet: Bullet;
  /** How far a helical one has been built, 0 to 1. */
  readonly assemble: number | undefined;
  readonly life: Life;
  readonly host: Host;
  readonly whole: boolean;
  readonly infect: number | undefined;
  readonly seed: number;
  readonly colors: VirusColors;
  readonly outline?: string;
}

/** What each step of `infect` rests on. */
export const INFECT_STEPS = [
  "near the cell",
  "attached",
  "entered",
  "copied",
  "leaving",
] as const;

/** The same for a phage whose DNA first joins its cell's. */
const LYSOGENIC_STEPS = [
  "near the cell",
  "attached",
  "entered",
  "joined to the cell's DNA",
  "copied with it, in two cells",
  "woken by damage",
  "copied",
  "leaving",
] as const;

/** The steps of a virus's life in its cell. */
export const stepsOf = (life: Life): readonly string[] =>
  life.lysogenic ? LYSOGENIC_STEPS : INFECT_STEPS;
