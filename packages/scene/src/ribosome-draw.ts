/**
 * A ribosome drawn at work (ribosome.ts): where it is on the RNA, which
 * transfer RNAs are in it, and how much of the protein is made, at any
 * moment of its count.
 *
 * Lengths are the drawing's own, a letter of RNA 0.42 across, until a
 * mark is made. The RNA lies still and the ribosome goes along it from
 * its 5' end.
 */

import type { Element } from "./draw.ts";
import { group, mix, path, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import {
  TAU,
  add,
  dots,
  facets,
  hoops,
  lighter,
  mid,
  putAll,
  ramp,
  soft,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { keyOfBase, letter } from "./dna-draw.ts";
import type { Base } from "./genetics.ts";
import { AMINO_ACIDS, asRna, pairOf, readCodon } from "./genetics.ts";

/** Units of the drawing to one of its own lengths. */
export const K = 1 / 7;
const LETTER = 0.42;
/** A codon's breadth along the RNA, with the space after it. */
export const CODON = 1.4;

export interface RibosomeColors {
  readonly messengerRna: string;
  readonly transferRna: string;
  readonly largeSubunit: string;
  readonly smallSubunit: string;
  readonly releaseFactor: string;
  readonly adenine: string;
  readonly uracil: string;
  readonly guanine: string;
  readonly cytosine: string;
  readonly letters: string;
  readonly codons: string;
  readonly startCodon: string;
  readonly stopCodon: string;
  readonly oily: string;
  readonly polar: string;
  readonly acidic: string;
  readonly basic: string;
}

export interface RibosomeBuild {
  readonly codons: readonly string[];
  /** The amino acids it is read into, by letter, up to the stop. */
  readonly protein: string;
  /** Whether a stop codon ends it. */
  readonly stops: boolean;
  readonly at: number;
  readonly colors: RibosomeColors;
}

/** How its side chain takes to water. */
const SORTS: Readonly<Record<string, "oily" | "polar" | "acidic" | "basic">> =
  Object.fromEntries([
    ..."GAVLIMFWP".split("").map((a) => [a, "oily"]),
    ..."STCYNQ".split("").map((a) => [a, "polar"]),
    ..."DE".split("").map((a) => [a, "acidic"]),
    ..."KRH".split("").map((a) => [a, "basic"]),
  ]) as Record<string, "oily" | "polar" | "acidic" | "basic">;

/** The last whole number of the count. */
export const countOf = (b: Pick<RibosomeBuild, "protein" | "stops">): number =>
  b.protein.length + (b.stops ? 1 : 0);

// ----- What is where ---------------------------------------------------------------

interface Transfer {
  /** The codon it answers, and where it is off its place there. */
  readonly codon: number;
  readonly off: Vec;
  readonly opacity: number;
  /** Whether it still holds its own amino acid, not yet joined. */
  readonly loaded: boolean;
}

/** The moment `b.at` is. */
export interface Moment {
  /** The codon in its middle place, which may lie between two. */
  readonly middle: number;
  /** How far the two halves are from the RNA, 0 closed on it. */
  readonly small: number;
  readonly large: number;
  readonly transfers: readonly Transfer[];
  /** How many amino acids are joined, and which codon's transfer RNA holds them. */
  readonly joined: number;
  readonly held: number;
  /** How far the finished protein has come free. */
  readonly free: number;
  /** The release factor's way in, and out. */
  readonly factor?: { readonly off: Vec; readonly opacity: number };
}

const COMES: Vec = [2.2, 2.6];
const LEAVES: Vec = [-1.6, 2.4];
const off = (by: Vec, t: number): Vec => [by[0] * t, by[1] * t];

export function moment(b: RibosomeBuild): Moment {
  const last = countOf(b);
  const n = Math.min(Math.floor(b.at), last);
  const u = b.at - n;
  const made = b.protein.length;
  if (n === 0) {
    // The small half finds the start with the first transfer RNA; then
    // the large half closes over them.
    const small = 1 - ramp(u, 0.05, 0.45);
    return {
      middle: 0,
      small,
      large: 1 - ramp(u, 0.55, 0.95),
      transfers:
        u < 0.2
          ? []
          : [
              {
                codon: 0,
                off: off(COMES, 1 - ramp(u, 0.2, 0.55)),
                opacity: ramp(u, 0.2, 0.3),
                loaded: u < 0.999,
              },
            ],
      joined: 0,
      held: 0,
      free: 0,
    };
  }
  const out = (codon: number, t: number): Transfer => ({
    codon,
    off: off(LEAVES, t),
    opacity: 1 - ramp(t, 0.45, 1),
    loaded: false,
  });
  if (n === last) {
    if (!b.stops) {
      return {
        middle: n - 1,
        small: 0,
        large: 0,
        transfers: [
          ...(n > 1 ? [out(n - 2, 0)] : []),
          { codon: n - 1, off: [0, 0], opacity: 1, loaded: false },
        ],
        joined: n,
        held: n - 1,
        free: 0,
      };
    }
    return {
      middle: made - 1,
      small: 1,
      large: 1,
      transfers: [],
      joined: made,
      held: made - 1,
      free: 1,
    };
  }
  const before = n > 1 ? [out(n - 2, ramp(u, 0, 0.3))] : [];
  if (n === made) {
    // The next codon is a stop: no transfer RNA answers it.
    const parts = ramp(u, 0.75, 1);
    return {
      middle: n - 1,
      small: parts,
      large: parts,
      transfers: [
        ...before,
        {
          codon: n - 1,
          off: off(LEAVES, ramp(u, 0.65, 0.95)),
          opacity: 1 - ramp(u, 0.75, 0.95),
          loaded: false,
        },
      ],
      joined: made,
      held: n - 1,
      free: ramp(u, 0.42, 0.75),
      factor: {
        off:
          u < 0.6
            ? off(COMES, 1 - ramp(u, 0.08, 0.36))
            : off(COMES, ramp(u, 0.7, 0.95)),
        opacity: ramp(u, 0.08, 0.16) * (1 - ramp(u, 0.78, 0.95)),
      },
    };
  }
  const bond = ramp(u, 0.42, 0.56);
  return {
    middle: n - 1 + ramp(u, 0.62, 0.92),
    small: 0,
    large: 0,
    transfers: [
      ...before,
      { codon: n - 1, off: [0, 0], opacity: 1, loaded: false },
      ...(u < 0.06
        ? []
        : [
            {
              codon: n,
              off: off(COMES, 1 - ramp(u, 0.06, 0.36)),
              opacity: ramp(u, 0.06, 0.14),
              loaded: u < 0.42,
            },
          ]),
    ],
    joined: u < 0.42 ? n : n + 1,
    held: lerp(n - 1, n, bond),
    free: 0,
  };
}

// ----- Marks ------------------------------------------------------------------------

/** A transfer RNA, its anticodon down and its amino acid's end up. */
const TRANSFER: readonly Vec[] = [
  [-0.56, 1.36],
  [0.56, 1.36],
  [0.5, 1.72],
  [0.24, 1.9],
  [0.24, 2.18],
  [0.62, 2.16],
  [0.66, 2.55],
  [0.26, 2.62],
  [0.2, 2.9],
  [0.16, 3.4],
  [-0.16, 3.4],
  [-0.2, 2.9],
  [-0.26, 2.62],
  [-0.66, 2.55],
  [-0.62, 2.16],
  [-0.24, 2.18],
  [-0.24, 1.9],
  [-0.5, 1.72],
];
/** Where it holds its amino acid. */
const HOLDS = 3.72;
const BEAD = 0.36;

/** A half of the ribosome, a lumpy loop about its middle. */
const lump = (rx: number, ry: number, a: number, b: number): Vec[] =>
  Array.from({ length: 28 }, (_, k): Vec => {
    const t = (k / 28) * TAU;
    const r = 1 + a * libm.cos(2 * t + 0.5) + b * libm.sin(3 * t);
    return [rx * r * libm.cos(t), ry * r * libm.sin(t)];
  });

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The middle of a codon, along the RNA. */
const middleOf = (b: RibosomeBuild, codon: number): number =>
  (codon - (b.codons.length - 1) / 2) * CODON;

/** Where each amino acid of the chain is, the last joined first. */
function chain(b: RibosomeBuild, m: Moment): Vec[] {
  const from: Vec = [middleOf(b, m.held), HOLDS];
  // Straight up out of the ribosome, then over to the left in a wave.
  const step = 2 * BEAD * 0.96;
  const pts: Vec[] = [];
  let p = from;
  for (let j = 0; j < m.joined; j++) {
    pts.push(p);
    const a =
      j < 2
        ? Math.PI / 2
        : Math.PI / 2 +
          Math.min(1, (j - 1) / 2) * (Math.PI / 2) +
          0.55 * libm.sin(1.25 * (j - 3)) * Math.min(1, (j - 2) / 2);
    p = [p[0] + step * libm.cos(a), p[1] + step * libm.sin(a)];
  }
  // Free, it lies clear of the half it left.
  const drift: Vec = [-3.4 * m.free, 0.35 * m.free];
  return pts.map((q) => add(q, drift));
}

export function drawRibosome(b: RibosomeBuild): Drawing {
  const c = b.colors;
  const m = moment(b);
  const to = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]): Vec => [x * K, y * K]);
  const x = (codon: number): number => middleOf(b, codon);
  const left = x(0) - CODON / 2 - 0.55;
  const right = x(b.codons.length - 1) + CODON / 2 + 0.55;

  // ----- Letters, of the RNA and of each anticodon, a mark for each kind.
  interface Bar {
    readonly base: Base;
    readonly at: Vec;
    readonly to: number;
  }
  const bases = (bars: readonly Bar[]): Element[] => [
    ...(["A", "U", "G", "C"] as const).flatMap((l) => {
      const of = bars.filter((x1) => x1.base === l);
      return of.length === 0
        ? []
        : part(keyOfBase(l), [
            facets(
              of.map((z) =>
                to([
                  [z.at[0] - 0.17, z.at[1]],
                  [z.at[0] + 0.17, z.at[1]],
                  [z.at[0] + 0.17, z.to],
                  [z.at[0] - 0.17, z.to],
                ]),
              ),
              c[keyOfBase(l) as "adenine"],
            ),
          ]);
    }),
    path(
      bars.flatMap((z) =>
        letter(z.base, [z.at[0], (z.at[1] + z.to) / 2], 0.3).flatMap((l) =>
          P.polyline(to(l)),
        ),
      ),
      {
        fill: null,
        stroke: c.letters,
        width: 0.055 * K,
        cap: "round",
        join: "round",
      },
    ),
  ];
  const message = b.codons.flatMap((codon, k) =>
    codon.split("").map((l, i): Bar => ({
      base: l as Base,
      at: [x(k) + (i - 1) * LETTER, 0.06],
      to: 0.66,
    })),
  );

  const bead = (at: Vec, acid: string): Element[] => [
    dots([[at[0] * K, at[1] * K, BEAD * K]], c[SORTS[acid]!]),
    hoops(
      [[at[0] * K, at[1] * K, BEAD * K]],
      lighter(c[SORTS[acid]!], 0.12),
      0.05 * K,
    ),
    text(AMINO_ACIDS[acid]![0], {
      at: [at[0] * K, at[1] * K],
      size: 0.35 * K,
      fill: c.letters,
      align: "center",
      valign: "middle",
      weight: "semibold",
    }),
  ];

  const acids: Element[] = [];
  const transfer = (t: Transfer): Element[] => {
    if (t.opacity < 0.02) {
      return [];
    }
    const at: Vec = add([x(t.codon), 0], t.off);
    const codon = b.codons[t.codon]!;
    const bars = codon.split("").map((l, i): Bar => {
      return {
        base: asRna(pairOf(l as Base)),
        at: [at[0] + (i - 1) * LETTER, at[1] + 1.4],
        to: at[1] + 0.8,
      };
    });
    if (t.loaded) {
      acids.push(
        group({ ...(t.opacity > 0.99 ? {} : { opacity: t.opacity }) }, [
          ...bead([at[0], at[1] + HOLDS], b.protein[t.codon]!),
        ]),
      );
    }
    const body = putAll(TRANSFER, at, 0);
    return [
      group({ ...(t.opacity > 0.99 ? {} : { opacity: t.opacity }) }, [
        soft([to(body)], c.transferRna),
        strokes(
          [
            to([
              [at[0] - 0.36, at[1] + 2.36],
              [at[0] + 0.36, at[1] + 2.36],
            ]),
            to([
              [at[0], at[1] + 1.75],
              [at[0], at[1] + 3.2],
            ]),
          ],
          lighter(c.transferRna, 0.1),
          0.09 * K,
        ),
        ...part("anticodons", bases(bars)),
      ]),
    ];
  };
  const transfers = m.transfers.flatMap(transfer);

  // ----- The two halves of the ribosome.
  const xm = x(m.middle);
  const low: Vec = [xm, -0.72 - 1.15 * m.small];
  const high: Vec = [xm - 0.1, 2.85 + 1.5 * m.large];
  const large = lump(2.75, 2.35, 0.05, 0.035);
  const small = lump(2.55, 0.98, 0.04, -0.03);
  const sites = (["E", "P", "A"] as const).map((s, i) =>
    text(s, {
      at: [(xm + (i - 1) * CODON) * K, (low[1] - 0.2) * K],
      size: 0.46 * K,
      fill: mix(c.smallSubunit, "#101018", 0.62),
      align: "center",
      weight: "semibold",
    }),
  );

  // ----- The protein, as far as it is made.
  const beads = chain(b, m);
  const protein =
    beads.length === 0
      ? []
      : [
          ...(beads.length > 1
            ? [
                strokes(
                  [to(beads)],
                  mix(c.transferRna, "#101018", 0.45),
                  0.14 * K,
                ),
              ]
            : []),
          ...beads
            .map((p, j) => bead(p, b.protein[m.joined - 1 - j]!))
            .toReversed()
            .flat(),
        ];

  const under = (k: number, color: string): Element =>
    facets(
      [
        to([
          [x(k) - 0.6, -0.42],
          [x(k) + 0.6, -0.42],
          [x(k) + 0.6, -0.28],
          [x(k) - 0.6, -0.28],
        ]),
      ],
      color,
    );
  const stop = b.stops ? b.protein.length : undefined;
  const codons = b.codons.map((_, k) =>
    k === 0
      ? part("startCodon", [under(k, c.startCodon)])
      : k === stop
        ? part("stopCodon", [under(k, c.stopCodon)])
        : [under(k, c.codons)],
  );
  const factor = m.factor;
  return {
    els: [
      ...part("largeSubunit", [
        soft([to(putAll(large, high, 0))], c.largeSubunit),
        soft(
          [to(putAll(large, add(high, [-0.3, 0.3]), 0, 0.78))],
          lighter(c.largeSubunit, 0.04),
        ),
      ]),
      ...part("smallSubunit", [
        soft([to(putAll(small, low, 0))], c.smallSubunit),
      ]),
      ...part("sites", sites),
      ...part("messengerRna", [
        strokes(
          [
            to([
              [left, 0],
              [lerp(left, right, 0.5), 0],
              [right, 0],
            ]),
          ],
          c.messengerRna,
          0.24 * K,
        ),
        ...bases(message),
      ]),
      ...part("codons", codons.flat()),
      ...part("fivePrimeEnd", [
        text("5′", {
          at: [(left - 0.5) * K, 0],
          size: 0.56 * K,
          fill: c.messengerRna,
          align: "center",
        }),
      ]),
      ...part("threePrimeEnd", [
        text("3′", {
          at: [(right + 0.5) * K, 0],
          size: 0.56 * K,
          fill: c.messengerRna,
          align: "center",
        }),
      ]),
      ...part("transferRna", transfers),
      ...part(
        "releaseFactor",
        factor === undefined
          ? []
          : [
              soft(
                [
                  to(
                    putAll(
                      [
                        [-0.5, 0.8],
                        [0.5, 0.8],
                        [0.62, 1.9],
                        [0.34, 3.3],
                        [-0.34, 3.3],
                        [-0.62, 1.9],
                      ],
                      add([x(b.protein.length), 0], factor.off),
                      0,
                    ),
                  ),
                ],
                c.releaseFactor,
              ),
            ],
        factor?.opacity ?? 0,
      ),
      ...part("aminoAcids", acids),
      ...part("protein", protein),
    ],
    anchors: {
      ribosome: [xm * K, 1.2 * K],
      exit: to([mid([xm, HOLDS], [xm, HOLDS + 2], 0.6)])[0]!,
      codon: [x(clamp(Math.round(m.middle), 0, b.codons.length - 1)) * K, 0],
    },
  };
}

/** The room it takes, the same from the first codon to the last. */
export function roomOf(
  b: RibosomeBuild,
): readonly [number, number, number, number] {
  const half = (b.codons.length * CODON) / 2 + 2.1;
  return [-half * K, -3.05 * K, half * K, 6.95 * K];
}

/** What each codon is read as, for what is said of it. */
export const readAll = (codons: readonly string[]): string =>
  codons.map(readCodon).join("");
