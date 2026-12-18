/**
 * A telomere drawn (telomere.ts): the end of a chromosome letter by
 * letter, beside the whole chromosome and its four ends.
 *
 * What is lost and what is added is worked out from the letters. A new
 * strand is only ever built toward its 3' end, so the one built to the
 * chromosome's tip stops where the shorter strand it is built on stops,
 * and the other starts from a primer that nothing can replace. What
 * telomerase adds is read from the RNA it carries.
 */

import type { Element } from "./draw.ts";
import { path, rect, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { TAU, lighter, mid, ramp, soft, strokes } from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import type { Base } from "./genetics.ts";
import { asRna, pairOf } from "./genetics.ts";
import type { Grid, Rungs } from "./strand-draw.ts";
import { layLetters, letterMarks } from "./strand-draw.ts";

export interface TelomereColors {
  readonly chromosome: string;
  readonly telomeres: string;
  readonly dna: string;
  readonly newStrands: string;
  readonly primers: string;
  readonly telomerase: string;
  readonly templateRna: string;
  readonly adenine: string;
  readonly thymine: string;
  readonly uracil: string;
  readonly guanine: string;
  readonly cytosine: string;
}

export interface TelomereBuild {
  readonly copy: number;
  readonly extend: number;
  readonly divisions: number;
  readonly colors: TelomereColors;
}

/** The repeat, from where the close view begins: TTAGGG, two letters on. */
export const REPEAT = "GGTTAG";
/** How far each strand reaches, in letters: the longer one past the other. */
export const LONG = 30;
export const SHORT = 18;
/** Letters in an RNA primer, and in a piece of the strand made in pieces. */
export const PRIMER = 3;
const PIECE = 9;
/** Letters of telomerase's RNA that pair with the end, and that it adds. */
export const HOLDS = 5;
export const ADDS = 6;
export const ROUNDS = 2;

export const COPY_MOST = 3;
export const EXTEND_MOST = ROUNDS + 1;
/** How many times the cell divides before its telomeres are too short. */
export const DIVISIONS_MOST = 50;

/** The letter of the longer strand at a place, and of the shorter. */
export const letterAt = (i: number): Base => REPEAT[i % 6] as Base;
export const otherAt = (i: number): Base => pairOf(letterAt(i));
/** The letter of telomerase's RNA that lies at a place. */
export const templateAt = (i: number): Base => asRna(otherAt(i));

// ----- What there is -------------------------------------------------------------------

/** A run of one strand, in letters. */
export interface Run {
  readonly kind: "dna" | "newStrands" | "primers";
  /** The longer strand's letters, TTAGGG, or the shorter's, CCCTAA. */
  readonly side: "long" | "short";
  readonly from: number;
  readonly to: number;
}

/** One double strand: the runs of it there are. */
export type Double = readonly Run[];

const run = (
  kind: Run["kind"],
  side: Run["side"],
  from: number,
  to: number,
): Run[] => (to - from > 0.01 ? [{ kind, side, from, to }] : []);

/** The strand built from right to left in pieces, each from a primer. */
function inPieces(
  from: number,
  end: number,
  made: number,
  mended: number,
): Run[] {
  const count = Math.round((end - from) / PIECE);
  const out: Run[] = [];
  for (let i = 0; i < count; i++) {
    const left = from + i * PIECE;
    // The last piece's primer lies beyond what pairs with it for good.
    const right = left + PIECE;
    const share = ramp(made * count, i, i + 1);
    const tip = lerp(right + PRIMER, left + (i === 0 ? 0 : PRIMER), share);
    if (share <= 0.02) {
      continue;
    }
    out.push(
      ...run(
        "primers",
        "short",
        Math.max(tip, right + PRIMER * mended),
        right + PRIMER,
      ),
    );
    out.push(...run("newStrands", "short", tip, right));
    // The gap a primer leaves is filled from the piece to its right.
    if (i > 0) {
      out.push(
        ...run(
          "newStrands",
          "short",
          left + PRIMER * (1 - mended),
          left + PRIMER,
        ),
      );
    }
  }
  return out;
}

export interface Scene {
  /** Each double strand there is, and how far each has moved apart. */
  readonly doubles: readonly Double[];
  readonly apart: number;
  /** Where telomerase is along the strand, in letters, and how near. */
  readonly enzyme: { readonly at: number; readonly on: number } | undefined;
  /** The last primer's place, once it is empty, and what the other copy has lost. */
  readonly gap: number;
  readonly lost: number;
}

/** What there is at a moment of copying, or of telomerase's work. */
export function sceneAt(b: Pick<TelomereBuild, "copy" | "extend">): Scene {
  if (b.copy > 0) {
    const made = ramp(b.copy, 0.35, 0.95);
    const mended = ramp(b.copy, 1.1, 1.9);
    const cut = ramp(b.copy, 2.1, 2.7);
    const build = 0.35 + 0.6 * made;
    const lead = SHORT * Math.min(1, Math.max(0, (build - 0.35) / 0.6));
    return {
      doubles: [
        [
          ...run("dna", "long", 0, LONG),
          // Its last primer starts where the shorter strand ended.
          ...inPieces(0, SHORT, made, mended).flatMap((r) =>
            run(r.kind, r.side, Math.max(0, r.from), r.to),
          ),
        ],
        [
          ...run("dna", "short", 0, lerp(SHORT, SHORT - (LONG - SHORT), cut)),
          ...run("newStrands", "long", 0, lead),
        ],
      ],
      apart: ramp(b.copy, 0, 0.45),
      enzyme: undefined,
      gap: ramp(b.copy, 1.7, 2),
      lost: ramp(b.copy, 2.6, 3),
    };
  }
  const e = b.extend;
  const round = Math.min(ROUNDS - 1, Math.floor(e));
  const added = ADDS * (Math.min(round, ROUNDS) + ramp(e - round, 0.42, 0.92));
  const far = LONG + ADDS * ROUNDS;
  const newShort = far - (LONG - SHORT);
  const filled = ramp(e, ROUNDS + 0.3, ROUNDS + 0.75);
  const bare = ramp(e, ROUNDS + 0.8, ROUNDS + 0.98);
  return {
    doubles: [
      [
        ...run("dna", "long", 0, LONG),
        ...run("newStrands", "long", LONG, LONG + added),
        ...run("dna", "short", 0, SHORT),
        ...(filled > 0.02
          ? [
              ...run(
                "primers",
                "short",
                newShort + PRIMER * bare,
                newShort + PRIMER,
              ),
              ...run(
                "newStrands",
                "short",
                lerp(newShort, SHORT, filled),
                newShort,
              ),
            ]
          : []),
      ],
    ],
    apart: 0,
    enzyme:
      e <= 0
        ? undefined
        : {
            at:
              LONG -
              HOLDS +
              ADDS *
                (round + (round === 0 ? 0 : ramp(e - round, 0.02, 0.34) - 1)),
            on:
              ramp(e, 0.02, 0.36) * (1 - ramp(e, ROUNDS + 0.02, ROUNDS + 0.32)),
          },
    gap: 0,
    lost: 0,
  };
}

// ----- Where it is -----------------------------------------------------------------------

const WIDE = 0.08;
const H = 0.1;
const PEN = 0.034;
const GRID: Grid = { from: -1.25, wide: WIDE, half: H };
const xOf = (i: number): number => GRID.from + i * WIDE;
const APART = 0.42;
/** The whole chromosome: its middle, and half its height. */
const WHOLE: Vec = [-2.12, 0];
const TALL = 0.8;

export const ROOM: readonly [number, number, number, number] = [
  -2.52, -1, 2.36, 1,
];

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** One of the chromosome's four arms: out from the middle to its tip. */
const arm = (sx: number, sy: number): Vec[] => [
  [WHOLE[0] + sx * 0.055, WHOLE[1]],
  [WHOLE[0] + sx * 0.12, WHOLE[1] + sy * 0.24],
  [WHOLE[0] + sx * 0.17, WHOLE[1] + sy * 0.52],
  [WHOLE[0] + sx * 0.18, WHOLE[1] + sy * TALL],
];

export function drawTelomere(b: TelomereBuild): Drawing {
  const c = b.colors;
  const s = sceneAt(b);
  const rungs: Rungs = new Map();
  const lines: Record<Run["kind"], Vec[][]> = {
    dna: [],
    newStrands: [],
    primers: [],
  };
  const heights = s.doubles.map((_, i) =>
    s.doubles.length === 1 ? 0 : (i === 0 ? 1 : -1) * APART * s.apart,
  );
  const ends: number[] = [];
  const bands: Element[][] = [];
  s.doubles.forEach((runs, i) => {
    const y = heights[i]!;
    for (const side of ["long", "short"] as const) {
      const out = side === "long" ? 1 : -1;
      const at = y + out * H;
      const mine = runs.filter((r) => r.side === side);
      for (const r of mine) {
        const base =
          side === "long"
            ? letterAt
            : r.kind === "primers"
              ? templateAt
              : otherAt;
        layLetters(rungs, GRID, base, r.from, r.to, at, out);
        lines[r.kind].push([
          [xOf(r.from), at],
          [xOf(r.to), at],
        ]);
      }
      // The longer strand's 3' end, the one that can be built on.
      if (side === "long" && mine.length > 0) {
        const last = mine.reduce((a, r) => (r.to > a.to ? r : a));
        ends[i] = last.to;
        lines[last.kind].push([
          [xOf(last.to), at],
          [xOf(last.to) - 0.055, at + 0.045],
        ]);
      }
    }
    const end = Math.max(...runs.map((r) => r.to));
    // The second lies over the first until they part.
    const own = i === 0 ? 1 : s.apart;
    const pieces: Vec[][] = [];
    for (let j = 2; j < end - 0.01; j += 12) {
      const [x0, x1] = [xOf(j), xOf(Math.min(end, j + 6))];
      pieces.push([
        [x0, y - 2.1 * H],
        [x1, y - 2.1 * H],
        [x1, y + 2.1 * H],
        [x0, y + 2.1 * H],
      ]);
    }
    bands.push([
      rect(xOf(end) - xOf(2), 4.2 * H, {
        at: [(xOf(2) + xOf(end)) / 2, y],
        fill: c.telomeres,
        stroke: null,
        opacity: 0.16 * own,
      }),
      path(
        pieces.flatMap((l) => P.polyline(l, true)),
        { fill: c.telomeres, stroke: null, opacity: 0.2 * own },
      ),
    ]);
  });

  // One repeat named, over the upper strand.
  const top = heights[0]! + 2.1 * H;
  const [r0, r1] = [xOf(14), xOf(20)];
  const named: Element[] = [
    path(
      P.polyline([
        [r0 + 0.01, top + 0.03],
        [r0 + 0.01, top + 0.07],
        [r1 - 0.01, top + 0.07],
        [r1 - 0.01, top + 0.03],
      ]),
      { fill: null, stroke: c.telomeres, width: 0.016, join: "round" },
    ),
    text("TTAGGG", {
      at: [(r0 + r1) / 2, top + 0.17],
      size: 0.2,
      fill: "#8a8f98",
      align: "center",
    }),
  ];

  const enzyme = s.enzyme;
  const body: Element[] = [];
  const rna: Element[] = [];
  let held: Vec = [xOf(LONG + 0.5), 0];
  if (enzyme !== undefined && enzyme.on > 0.01) {
    const off = 0.5 * (1 - enzyme.on);
    const y = -H - off;
    const [x0, x1] = [xOf(enzyme.at), xOf(enzyme.at + HOLDS + ADDS)];
    held = [(x0 + x1) / 2, -off];
    const loop = (k: number): Vec[] =>
      Array.from({ length: 24 }, (_, i): Vec => {
        const a = (i / 24) * TAU;
        const r = 1 + 0.05 * libm.sin(3 * a + 1) + 0.04 * libm.sin(2 * a);
        return [
          held[0] + k * 0.58 * r * libm.cos(a) + (k < 1 ? -0.02 : 0),
          held[1] - 0.07 + k * 0.34 * r * libm.sin(a) + (k < 1 ? 0.03 : 0),
        ];
      });
    body.push(
      soft([loop(1)], c.telomerase, { opacity: enzyme.on }),
      soft([loop(0.82)], lighter(c.telomerase, 0.06), { opacity: enzyme.on }),
    );
    const own: Rungs = new Map();
    // It carries its own letters along, the same ones at every stop.
    layLetters(
      own,
      { ...GRID, from: x0 },
      (k) => templateAt(LONG - HOLDS + k),
      0,
      HOLDS + ADDS,
      y,
      -1,
    );
    rna.push(
      strokes(
        [
          [
            [x0, y],
            [x1, y],
          ],
          [
            [x1, y],
            [x1 + 0.07, y - 0.05],
            [x1 - 0.02, y - 0.13],
            [held[0], y - 0.11],
            [x0 + 0.08, y - 0.15],
          ],
        ],
        c.templateRna,
        PEN,
        { opacity: enzyme.on },
      ),
      ...letterMarks(own, c),
    );
  }

  // The whole chromosome, its ends as long as its divisions leave them.
  const arms = [arm(-1, 1), arm(1, 1), arm(-1, -1), arm(1, -1)];
  const cap = lerp(0.3, 0.07, b.divisions / DIVISIONS_MOST);
  const caps = arms.map((l) => {
    const tip = l[3]!;
    const from = mid(tip, l[2]!, cap / 0.3);
    return [from, tip];
  });
  const tip = arms[1]![3]!;
  const bottom = heights.at(-1)! - 2.1 * H;
  return {
    els: [
      ...part("closeup", [
        path(
          P.polyline(
            [
              [tip[0] + 0.07, tip[1] + 0.04],
              [xOf(0), top],
              [xOf(0), bottom],
              [tip[0] + 0.07, tip[1] - cap],
            ],
            true,
          ),
          { fill: c.telomeres, stroke: null, opacity: 0.14 },
        ),
      ]),
      ...part("chromosome", [
        strokes(arms, c.chromosome, 0.17),
        strokes(arms, lighter(c.chromosome, 0.06), 0.1),
      ]),
      ...part("telomeres", [strokes(caps, c.telomeres, 0.175)]),
      ...part("repeats", [...named, ...bands.flat()]),
      ...part(
        "gap",
        s.gap <= 0.01
          ? []
          : [
              path(
                P.polyline(
                  [
                    [xOf(SHORT) + 0.03, heights[0]! - 1.9 * H],
                    [xOf(SHORT + PRIMER), heights[0]! - 1.9 * H],
                    [xOf(SHORT + PRIMER), heights[0]!],
                    [xOf(SHORT) + 0.03, heights[0]!],
                  ],
                  true,
                ),
                {
                  fill: null,
                  stroke: c.primers,
                  width: 0.018,
                  dash: [0.05, 0.04],
                  opacity: s.gap,
                },
              ),
            ],
      ),
      ...part(
        "lost",
        s.lost <= 0.01
          ? []
          : [
              path(
                P.polyline(
                  [
                    [xOf(SHORT) + 0.03, heights[1]! - 2.1 * H],
                    [xOf(LONG), heights[1]! - 2.1 * H],
                    [xOf(LONG), heights[1]! + 2.1 * H],
                    [xOf(SHORT) + 0.03, heights[1]! + 2.1 * H],
                  ],
                  true,
                ),
                {
                  fill: null,
                  stroke: "#8a8f98",
                  width: 0.018,
                  dash: [0.05, 0.04],
                  opacity: s.lost,
                },
              ),
            ],
      ),
      ...part("telomerase", body),
      ...part("basePairs", letterMarks(rungs, c)),
      ...part("templateRna", rna),
      ...part("dna", [strokes(lines.dna, c.dna, PEN)]),
      ...part(
        "newStrands",
        lines.newStrands.length === 0
          ? []
          : [strokes(lines.newStrands, c.newStrands, PEN)],
      ),
      ...part(
        "primers",
        lines.primers.length === 0
          ? []
          : [strokes(lines.primers, c.primers, PEN * 1.25)],
      ),
    ],
    anchors: {
      tip: [xOf(ends[0]!), heights[0]!],
      overhang: [xOf((SHORT + LONG) / 2), heights[0]! + H],
      telomerase: held,
      repeat: [(r0 + r1) / 2, top + 0.07],
    },
  };
}
