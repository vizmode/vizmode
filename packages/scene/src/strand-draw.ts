/**
 * Strands of DNA and RNA laid flat, as a ladder: each letter a bar that
 * reaches from its strand toward the one it pairs with, the two larger
 * bases longer than the two smaller. Drawn alike in PCR and at the end of
 * a chromosome.
 */

import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { facets } from "./cell-geom.ts";
import type { Base } from "./genetics.ts";
import { isLarge } from "./genetics.ts";

/** The letters laid so far, each kind drawn as one shape. */
export type Rungs = Map<Base, Vec[][]>;

/** Where the letters lie: the first one's left edge, how wide each is, and half the space between two strands. */
export interface Grid {
  readonly from: number;
  readonly wide: number;
  readonly half: number;
}

/**
 * The whole letters of a strand from `from` up to `to`, at a height.
 * `out` is 1 for the strand above, whose bars hang down, and -1 below.
 */
export function layLetters(
  rungs: Rungs,
  g: Grid,
  baseAt: (i: number) => Base,
  from: number,
  to: number,
  y: number,
  out: 1 | -1,
): void {
  for (let i = Math.ceil(from - 0.001); i + 1 <= to + 0.001; i++) {
    const base = baseAt(i);
    const long = (2 * g.half - 0.012) * (isLarge(base) ? 0.57 : 0.43);
    const x = g.from + (i + 0.5) * g.wide;
    const w = g.wide * 0.29;
    const bar: Vec[] = [
      [x - w, y],
      [x + w, y],
      [x + w, y - out * long],
      [x - w, y - out * long],
    ];
    rungs.set(base, [...(rungs.get(base) ?? []), bar]);
  }
}

const KEYS = {
  A: "adenine",
  T: "thymine",
  U: "uracil",
  G: "guanine",
  C: "cytosine",
} as const;

export type LetterColors = Readonly<
  Record<(typeof KEYS)[keyof typeof KEYS], string>
>;

/** The letters drawn, a shape for each kind. */
export const letterMarks = (
  rungs: Rungs,
  colors: Partial<LetterColors>,
): Element[] =>
  (["A", "T", "U", "G", "C"] as const).flatMap((l) =>
    rungs.has(l) ? [facets(rungs.get(l)!, colors[KEYS[l]]!)] : [],
  );
