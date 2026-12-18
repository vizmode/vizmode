/**
 * What a sequence of DNA says: the strand that pairs with it, the RNA
 * read from it, and the protein that RNA is read into, by the standard
 * genetic code (NCBI's translation table 1). Dna and Ribosome draw from
 * a sequence and work all the rest out here, so a letter changed in it
 * is changed in everything made from it.
 */

import { RenderError } from "./flatten.ts";

export type Base = "A" | "C" | "G" | "T" | "U";

const PAIRS: Readonly<Record<Base, Base>> = {
  A: "T",
  C: "G",
  G: "C",
  T: "A",
  U: "A",
};

/** The base of DNA that pairs with one. */
export const pairOf = (b: Base): Base => PAIRS[b];
/** A base as RNA has it: U for T. */
export const asRna = (b: Base): Base => (b === "T" ? "U" : b);
/** The two larger bases, A and G, which pair with the two smaller. */
export const isLarge = (b: Base): boolean => b === "A" || b === "G";

const ORDER = "TCAG";
const AMINO =
  "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";

/** Each amino acid by its letter: its short name, and its name. */
export const AMINO_ACIDS: Readonly<Record<string, readonly [string, string]>> =
  {
    A: ["Ala", "alanine"],
    C: ["Cys", "cysteine"],
    D: ["Asp", "aspartic acid"],
    E: ["Glu", "glutamic acid"],
    F: ["Phe", "phenylalanine"],
    G: ["Gly", "glycine"],
    H: ["His", "histidine"],
    I: ["Ile", "isoleucine"],
    K: ["Lys", "lysine"],
    L: ["Leu", "leucine"],
    M: ["Met", "methionine"],
    N: ["Asn", "asparagine"],
    P: ["Pro", "proline"],
    Q: ["Gln", "glutamine"],
    R: ["Arg", "arginine"],
    S: ["Ser", "serine"],
    T: ["Thr", "threonine"],
    V: ["Val", "valine"],
    W: ["Trp", "tryptophan"],
    Y: ["Tyr", "tyrosine"],
  };

/** The amino acid a codon is read as, by its letter, or "*" for stop. */
export function readCodon(codon: string): string {
  const [a, b, c] = codon
    .replaceAll("U", "T")
    .split("")
    .map((x) => ORDER.indexOf(x)) as [number, number, number];
  return AMINO[16 * a + 4 * b + c]!;
}

/** A sequence as it was given, without its spaces: letters of DNA or RNA. */
export function basesOf(
  given: string,
  kind: "DNA" | "RNA",
  prop: string,
): Base[] {
  const letters = given.toUpperCase().replaceAll(/\s+/g, "").split("");
  const [own, other] = kind === "DNA" ? ["T", "U"] : ["U", "T"];
  const bad = letters.find((l) => !`ACG${own}`.includes(l));
  if (bad !== undefined) {
    throw new RenderError(
      bad === other
        ? `"${prop}" is ${kind}, which has ${own} where ${kind === "DNA" ? "RNA" : "DNA"} has ${other}: write ${own} for each ${other}`
        : `"${prop}" is written in the letters A, C, G and ${own}, and has "${bad}"`,
      prop,
    );
  }
  return letters as Base[];
}
