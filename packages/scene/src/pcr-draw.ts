/**
 * PCR drawn (pcr.ts): a stretch of DNA in a tube, taken through three
 * cycles of heating, and every strand there is at each step.
 *
 * Which strands there are is worked out and not drawn by hand. Each is a
 * run of the same letters, and each new one begins at its primer and goes
 * on to the end of the strand it is built on. So the copies come out the
 * lengths they do in a tube, and the first that are the target alone, at
 * both ends, come of the third cycle.
 */

import type { Element } from "./draw.ts";
import { path, rect, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import {
  TAU,
  facets,
  lighter,
  mid,
  put,
  ramp,
  soft,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import type { Base } from "./genetics.ts";
import { isLarge, pairOf } from "./genetics.ts";

export interface PcrColors {
  readonly dna: string;
  readonly newStrands: string;
  readonly primers: string;
  readonly target: string;
  readonly polymerase: string;
  readonly thermometer: string;
  readonly adenine: string;
  readonly thymine: string;
  readonly guanine: string;
  readonly cytosine: string;
}

export interface PcrBuild {
  readonly at: number;
  readonly bases: readonly Base[];
  readonly colors: PcrColors;
}

/** What is copied, from this letter up to this one, and a primer's letters. */
export const TARGET = [9, 30] as const;
export const PRIMER = 5;
export const CYCLES = 3;
export const LAST = 3 * CYCLES;

export const PCR_STEPS = ["parted", "primed", "copied"] as const;

/** The tube's temperatures, in degrees Celsius. */
export const HEAT = { start: 25, parted: 95, primed: 55, copied: 72 } as const;

// ----- Which strands there are ---------------------------------------------------------

/**
 * One strand: the letters it has, from one up to another. The first side
 * runs 5' to 3' from left to right, and the second the other way.
 */
export interface Strand {
  readonly side: "a" | "b";
  readonly from: number;
  readonly to: number;
  /** Whether it was made here, and so begins with a primer. */
  readonly made: boolean;
}

export interface Pair {
  readonly a: Strand;
  readonly b: Strand;
}

/** The strand built on another: from its primer to that one's end. */
const builtOn = (s: Strand): Strand =>
  s.side === "a"
    ? { side: "b", from: s.from, to: TARGET[1], made: true }
    : { side: "a", from: TARGET[0], to: s.to, made: true };

/** What is in the tube after so many cycles. */
export function tubeAfter(cycles: number, letters: number): Pair[] {
  let all: Pair[] = [
    {
      a: { side: "a", from: 0, to: letters, made: false },
      b: { side: "b", from: 0, to: letters, made: false },
    },
  ];
  for (let i = 0; i < cycles; i++) {
    all = all.flatMap((p) => [
      { a: p.a, b: builtOn(p.a) },
      { a: builtOn(p.b), b: p.b },
    ]);
  }
  return all;
}

/** Whether a pair is the target alone, at both its ends. */
export const isCopy = (p: Pair): boolean =>
  [p.a, p.b].every((s) => s.from === TARGET[0] && s.to === TARGET[1]);

// ----- What happens when -----------------------------------------------------------------

export interface Moment {
  /** Cycles finished, and how far into this one, 0 to 3. */
  readonly cycle: number;
  readonly u: number;
  readonly celsius: number;
  /** How far its pairs are parted, and its primers on. */
  readonly parted: number;
  readonly primed: number;
}

export function moment(t: number): Moment {
  const cycle = Math.min(CYCLES - 1, Math.floor(t / 3));
  const u = t - 3 * cycle;
  const before = cycle === 0 ? HEAT.start : HEAT.copied;
  return {
    cycle,
    u,
    celsius:
      u <= 1
        ? lerp(before, HEAT.parted, ramp(u, 0, 0.45))
        : u <= 2
          ? lerp(HEAT.parted, HEAT.primed, ramp(u, 1, 1.45))
          : lerp(HEAT.primed, HEAT.copied, ramp(u, 2, 2.2)),
    parted: ramp(u, 0.35, 0.95),
    primed: ramp(u, 1.4, 1.95),
  };
}

/** When a polymerase comes to its primer, and the letters it adds from there. */
const COMES = [2, 2.22] as const;
const LETTERS = 25;
const DONE = 2.65;
const LEAVES = 0.33;

/** How much of what is to be built on a strand is, and where its polymerase is. */
function building(
  s: Strand,
  u: number,
): {
  /** The end it has reached, in letters. */
  readonly reached: number;
  /** How far the polymerase is from its rest to its work. */
  readonly on: number;
} {
  const full = s.to - s.from - PRIMER;
  const added = Math.min(
    full,
    (LETTERS * Math.max(0, u - COMES[1])) / (DONE - COMES[1]),
  );
  const over = COMES[1] + ((DONE - COMES[1]) * full) / LETTERS;
  return {
    reached: s.side === "a" ? s.from + PRIMER + added : s.to - PRIMER - added,
    on: ramp(u, ...COMES) * (1 - ramp(u, over, over + LEAVES)),
  };
}

// ----- Where it is -----------------------------------------------------------------------

/** Half the length of the DNA it begins with, and half a pair's height. */
const HALF = 1.3;
const H = 0.06;
const PEN = 0.026;
/** How far apart the pairs lie, by how many cycles there have been. */
const APART = [0, 0.8, 0.48, 0.27] as const;
/** Where the thermometer stands, and how high it is. */
const GLASS: Vec = [-1.72, -0.72];
const TALL = 1.4;
/** Where the polymerases wait. */
const WAITS = 1.52;

export const ROOM: readonly [number, number, number, number] = [
  -2, -1.1, 1.64, 1.16,
];

const yOf = (cycle: number, i: number): number =>
  (((1 << cycle) - 1) / 2 - i) * APART[cycle]!;

const KEYS = {
  A: "adenine",
  T: "thymine",
  U: "thymine",
  G: "guanine",
  C: "cytosine",
} as const;

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

export function drawPcr(b: PcrBuild): Drawing {
  const c = b.colors;
  const n = b.bases.length;
  const m = moment(b.at);
  const wide = (2 * HALF) / n;
  /** Where a letter's left edge is. */
  const xOf = (i: number): number => -HALF + i * wide;

  const lines: Record<"dna" | "newStrands" | "primers", Vec[][]> = {
    dna: [],
    newStrands: [],
    primers: [],
  };
  const rungs = new Map<Base, Vec[][]>();
  /** A strand from letter `from` up to `to`, at a height, its 3' end barbed. */
  const lay = (s: Strand, from: number, to: number, y: number): void => {
    const out = s.side === "a" ? 1 : -1;
    for (let i = Math.ceil(from - 0.001); i + 1 <= to + 0.001; i++) {
      const base = s.side === "a" ? b.bases[i]! : pairOf(b.bases[i]!);
      const long = (2 * H - 0.012) * (isLarge(base) ? 0.57 : 0.43);
      const x = xOf(i + 0.5);
      const w = wide * 0.29;
      const bar: Vec[] = [
        [x - w, y],
        [x + w, y],
        [x + w, y - out * long],
        [x - w, y - out * long],
      ];
      rungs.set(base, [...(rungs.get(base) ?? []), bar]);
    }
    const run = (key: keyof typeof lines, i: number, j: number): void => {
      if (j - i > 0.01) {
        lines[key].push([
          [xOf(i), y],
          [xOf(j), y],
        ]);
      }
    };
    const key = s.made ? "newStrands" : "dna";
    if (!s.made) {
      run(key, from, to);
    } else if (s.side === "a") {
      run("primers", from, Math.min(to, s.from + PRIMER));
      run(key, s.from + PRIMER, to);
    } else {
      run("primers", Math.max(from, s.to - PRIMER), to);
      run(key, from, s.to - PRIMER);
    }
    // Its 3' end, where letters are added.
    const tip: Vec = [xOf(s.side === "a" ? to : from), y];
    const bare = s.made && to - from <= PRIMER + 0.01;
    lines[bare ? "primers" : key].push([
      tip,
      [tip[0] - out * 0.05, y + out * 0.042],
    ]);
  };

  const pairs = tubeAfter(m.cycle, n);
  const waiting = Array.from({ length: 1 << CYCLES }, (_, i): Vec => [
    WAITS + 0.035 * libm.sin(i * 2.4),
    yOf(CYCLES, i),
  ]);
  const polymerases: Vec[] = [];
  pairs.forEach((p, i) => {
    const y = yOf(m.cycle, i);
    const top = lerp(y, yOf(m.cycle + 1, 2 * i), m.parted) + H;
    const low = lerp(y, yOf(m.cycle + 1, 2 * i + 1), m.parted) - H;
    lay(p.a, p.a.from, p.a.to, top);
    lay(p.b, p.b.from, p.b.to, low);
    [builtOn(p.a), builtOn(p.b)].forEach((s, j) => {
      if (m.primed <= 0.02) {
        return;
      }
      const k = 2 * i + j;
      const at = yOf(m.cycle + 1, k) + (s.side === "a" ? H : -H);
      const { reached, on } = building(s, m.u);
      // A primer comes in from the side its bases face away from.
      const off = (s.side === "a" ? 1 : -1) * 0.1 * (1 - m.primed);
      const [from, to] = s.side === "a" ? [s.from, reached] : [reached, s.to];
      lay(s, from, to, at + off);
      if (on > 0) {
        polymerases[k] = mid(
          waiting[k]!,
          [xOf(reached), yOf(m.cycle + 1, k)],
          on,
        );
      }
    });
  });
  const blobs = waiting.map((w, k) => {
    const at = polymerases[k] ?? w;
    return Array.from({ length: 18 }, (_, i): Vec => {
      const a = (i / 18) * TAU;
      const r = 1 + 0.05 * libm.sin(2 * a + k) + 0.03 * libm.sin(3 * a + k);
      return put([0.082 * r * libm.cos(a), 0.092 * r * libm.sin(a)], at, 0);
    });
  });

  const copies = m.u <= 2.9 ? 0 : ramp(m.u, 2.9, 3);
  const exact =
    copies <= 0
      ? []
      : tubeAfter(m.cycle + 1, n).flatMap((p, i) =>
          isCopy(p) ? [yOf(m.cycle + 1, i)] : [],
        );

  const [x0, x1] = [xOf(TARGET[0]), xOf(TARGET[1])];
  const up = (celsius: number): number =>
    GLASS[1] + 0.12 + (TALL - 0.16) * clamp((celsius - 15) / 85);
  const glass = "#9aa1ab";
  return {
    els: [
      ...part("target", [
        rect(x1 - x0, 2.02, {
          at: [(x0 + x1) / 2, 0],
          fill: c.target,
          stroke: null,
          opacity: 0.2,
        }),
        path(
          P.polyline([
            [x0, 1.01],
            [x0, 1.07],
            [x1, 1.07],
            [x1, 1.01],
          ]),
          { fill: null, stroke: c.target, width: 0.018, join: "round" },
        ),
      ]),
      ...part(
        "copies",
        exact.length === 0
          ? []
          : [
              path(
                exact.flatMap((y) =>
                  P.rect(x0 - 0.06, y - 2 * H, x1 - x0 + 0.12, 4 * H, 0.06),
                ),
                {
                  fill: null,
                  stroke: c.target,
                  width: 0.026,
                  opacity: copies,
                },
              ),
            ],
      ),
      ...part("polymerase", [
        soft(blobs, c.polymerase),
        soft(
          blobs.map((l) =>
            l.map((p, _, all): Vec => {
              const o = mid(all[0]!, all[9]!);
              return [
                lerp(o[0], p[0], 0.66) - 0.012,
                lerp(o[1], p[1], 0.66) + 0.014,
              ];
            }),
          ),
          lighter(c.polymerase, 0.06),
        ),
      ]),
      ...part(
        "basePairs",
        (["A", "T", "G", "C"] as const).flatMap((l) =>
          rungs.has(l) ? [facets(rungs.get(l)!, c[KEYS[l]])] : [],
        ),
      ),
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
      ...part("thermometer", [
        strokes([[GLASS, [GLASS[0], GLASS[1] + TALL]]], glass, 0.11),
        strokes([[GLASS, GLASS]], glass, 0.2),
        strokes([[GLASS, [GLASS[0], GLASS[1] + TALL]]], "#f4f5f7", 0.075),
        strokes([[GLASS, [GLASS[0], up(m.celsius)]]], c.thermometer, 0.05),
        strokes([[GLASS, GLASS]], c.thermometer, 0.155),
        strokes(
          [HEAT.primed, HEAT.copied, HEAT.parted].map((d): Vec[] => [
            [GLASS[0] + 0.085, up(d)],
            [GLASS[0] + 0.14, up(d)],
          ]),
          glass,
          0.014,
        ),
        text(`${Math.round(m.celsius)} °C`, {
          at: [GLASS[0], GLASS[1] + TALL + 0.19],
          size: 0.2,
          fill: "#8a8f98",
          align: "center",
        }),
      ]),
    ],
    anchors: {
      target: [(x0 + x1) / 2, 1.07],
      thermometer: [GLASS[0], up(m.celsius)],
    },
  };
}
