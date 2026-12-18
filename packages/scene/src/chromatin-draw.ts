/**
 * How DNA is packed, from the bare double helix to a chromosome, drawn
 * for Chromatin. One count goes from stop to stop, and what is seen
 * widens as it goes, from 36 nanometers across to 9 micrometers, so that
 * each stop is drawn to its own scale, which a bar under it says.
 *
 * Each stop is drawn in nanometers about the middle of the view, and the
 * view takes all of them by one scale at any moment: as one stop gives
 * way to the next it shrinks into the middle of it.
 */

import {
  TAU,
  add,
  dist,
  dots,
  put,
  putAll,
  ramp,
  ribbon,
  rings,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { PAIRS_A_TURN, RISE } from "./dna-draw.ts";
import type { Element } from "./draw.ts";
import { circle, group, path, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

export interface ChromatinColors {
  readonly dna: string;
  readonly strands: string;
  readonly h2a: string;
  readonly h2b: string;
  readonly h3: string;
  readonly h4: string;
  readonly linkerHistone: string;
  readonly chromatin: string;
  readonly cohesin: string;
  readonly condensin: string;
  readonly nucleus: string;
  readonly envelope: string;
  readonly centromere: string;
  readonly field: string;
  readonly scaleBar: string;
}

export interface ChromatinBuild {
  readonly at: number;
  readonly scaleBar: boolean;
  readonly colors: ChromatinColors;
}

/** The stops: what each shows, how wide a view of it, and its bar. */
export const STOPS = [
  { says: "the bare double helix", wide: 36, bar: 10 },
  { says: "wound on histones: one nucleosome", wide: 36, bar: 10 },
  { says: "nucleosomes like beads on a string", wide: 104, bar: 20 },
  { says: "the string folded up close, unevenly", wide: 330, bar: 50 },
  { says: "loops of it, held by cohesin", wide: 1000, bar: 200 },
  { says: "in the nucleus, each in its own place", wide: 7000, bar: 1000 },
  { says: "loops on a scaffold of condensin", wide: 1500, bar: 200 },
  { says: "a chromosome, two chromatids", wide: 8600, bar: 1000 },
] as const;
export const LAST = STOPS.length - 1;

/** The radius of the round view, in scene units. */
export const VIEW = 2.5;

/** How many nanometers the view is across at a moment. */
export function wideAt(t: number): number {
  const k = Math.min(LAST - 1, Math.floor(t));
  const [a, b] = [STOPS[k]!.wide, STOPS[k + 1]!.wide];
  return a * libm.exp(libm.log(b / a) * ramp(t - k, 0.05, 0.95));
}

/** How far a stop shows at a moment: whole at its own number. */
export function shownAt(k: number, t: number): number {
  // The first two are one drawing, in which the DNA winds.
  const from = k === 1 ? 0 : k;
  const to = k === 0 ? 1 : k;
  const came = from === 0 ? 1 : ramp(t, from - 0.6, from - 0.3);
  const goes = to === LAST ? 0 : ramp(t, to + 0.5, to + 0.8);
  return came * (1 - goes);
}

/** Its bar goes before the next one comes, so that only one is read. */
export function barAt(k: number, t: number): number {
  const came = k <= 1 ? 1 : ramp(t, k - 0.45, k - 0.25);
  const goes =
    k === LAST ? 0 : ramp(t, Math.max(k, 1) + 0.25, Math.max(k, 1) + 0.45);
  return came * (1 - goes);
}

// ----- A nucleosome ------------------------------------------------------------

/** The letters wound on one, and how many times they go round. */
export const WOUND = 147;
export const TURNS = 1.65;
/** What it measures over the DNA, and how tall it is. */
export const ACROSS = 11;
export const HIGH = 5.5;
const DNA = 2;
const ROUND = (ACROSS - DNA) / 2;
/** How far one turn of the DNA is from the next. */
const PITCH = 2.6;
/** The DNA between one and the next, in letters. */
export const LINKER = 50;

/** It is seen from above its side. */
const TILT = 0.82;
const UP = libm.cos(TILT);
const BACK = libm.sin(TILT);

/** To the right, away from the viewer, and up along the spool. */
type Place = readonly [number, number, number];
const seen = ([x, away, up]: Place): Vec => [x, up * UP + away * BACK];
const nearness = ([, away, up]: Place): number => up * BACK - away * UP;

export interface Along {
  readonly at: Place;
  /** Which letter it is, from the middle of those wound. */
  readonly letter: number;
  readonly wound: boolean;
}

/**
 * The DNA's middle line with a share `w` of what will be wound on the
 * histones: round them from its middle both ways, left-handed, and off
 * straight from there, `free` nanometers each way.
 */
export function windingAt(w: number, free: number, every = 1): Along[] {
  const half = (TURNS * TAU * w) / 2;
  // Its middle is in front, where the two ends come off.
  const on = (a: number): Place => [
    ROUND * libm.sin(a),
    -ROUND * libm.cos(a),
    -(PITCH * a) / TAU,
  ];
  const perLetter = (TURNS * TAU) / WOUND;
  const out: Along[] = [];
  const letters = (WOUND * w) / 2;
  const n = Math.ceil(letters / every);
  for (let i = -n; i <= n; i++) {
    const letter = n === 0 ? 0 : (letters * i) / n;
    out.push({ at: on(letter * perLetter), letter, wound: true });
  }
  // Where they come off they bend out to either side, once all is wound.
  const bend = 2 * Math.PI - half * (w > 0.5 ? 1 : 0);
  const off = (way: 1 | -1): Along[] => {
    const line: Along[] = [];
    let at = on(way * half);
    const step = RISE * every;
    const m = Math.ceil(free / step);
    for (let i = 1; i <= m; i++) {
      const turned =
        way * (half + bend * ramp(w, 0.75, 1) * ramp(i * step, 0, 14));
      at = [
        at[0] + way * step * libm.cos(turned),
        at[1] + way * step * libm.sin(turned),
        at[2],
      ];
      line.push({ at, letter: way * (letters + i * every), wound: false });
    }
    return line;
  };
  return [...off(-1).reverse(), ...out, ...off(1)];
}

/** Runs of a line that answer alike, each joined to the next. */
function runsOf<T>(
  line: readonly T[],
  say: (p: T) => number,
): Map<number, T[][]> {
  const out = new Map<number, T[][]>();
  let run: T[] = [];
  line.forEach((p, i) => {
    run.push(p);
    const next = line[i + 1];
    if (next === undefined || say(next) !== say(p)) {
      if (next !== undefined) {
        run.push(next);
      }
      out.set(say(p), [...(out.get(say(p)) ?? []), run]);
      run = [];
    }
  });
  return out;
}

/** Where each of its two strands is round the helix, the second after the first. */
const STRANDS = [0, 2.2] as const;
/** How much of the DNA one mark takes: the half of a turn it is in front. */
const MARK = PAIRS_A_TURN / 2;
/** The middle of where neither strand is in front, from a turn's beginning. */
const GAP = ((1.5 * Math.PI - STRANDS[1] / 2) / TAU) * PAIRS_A_TURN;

export interface Piece {
  /** Whether it lies before the histones or behind them. */
  readonly front: boolean;
  /** The letters it goes from and to. */
  readonly from: number;
  readonly to: number;
  /** Its middle line as its color runs, and its rim, which stops short. */
  readonly fill: Vec[];
  readonly rim: Vec[];
  /** Where its strands show, each mark whole: the letter at its middle. */
  readonly marks: readonly { readonly letter: number; readonly line: Vec[] }[];
}

/**
 * The DNA as it is drawn: in one piece where it is straight, and where it
 * winds, in those before the histones and those behind. It is parted only
 * where neither strand shows, so that no mark is cut, and the farthest
 * piece is first. It goes down as it winds, so of two that are both
 * before the histones the one that comes later lies under.
 */
export function piecesAt(w: number, free: number): Piece[] {
  const line = windingAt(w, free);
  const letterAt = (i: number): number => line[i]!.letter;
  const first = letterAt(0);
  const last = letterAt(line.length - 1);
  const placeOf = (letter: number): Place => {
    let i = 1;
    while (i < line.length - 1 && letterAt(i) < letter) {
      i++;
    }
    const [a, b] = [line[i - 1]!, line[i]!];
    const u = (letter - a.letter) / (b.letter - a.letter);
    return [
      a.at[0] + (b.at[0] - a.at[0]) * u,
      a.at[1] + (b.at[1] - a.at[1]) * u,
      a.at[2] + (b.at[2] - a.at[2]) * u,
    ];
  };
  const at = (letter: number): Vec => seen(placeOf(letter));
  const between = (from: number, to: number): Vec[] => {
    const a = Math.max(first, from);
    const b = Math.min(last, to);
    return [
      at(a),
      ...line
        .filter((p) => p.letter > a && p.letter < b)
        .map((p) => seen(p.at)),
      at(b),
    ];
  };
  const cuts: number[] = [];
  for (let i = 1; i < line.length; i++) {
    if (nearness(line[i]!.at) > 0 !== nearness(line[i - 1]!.at) > 0) {
      const cut =
        GAP + PAIRS_A_TURN * Math.round((letterAt(i) - GAP) / PAIRS_A_TURN);
      // Too short to hold a mark, it is no piece of its own.
      if (cuts.at(-1) === cut) {
        cuts.pop();
      } else {
        cuts.push(cut);
      }
    }
  }
  const marks = STRANDS.flatMap((phase) => {
    const begin = -(phase / TAU) * PAIRS_A_TURN;
    const out: { letter: number; line: Vec[] }[] = [];
    for (
      let k = Math.ceil((first - begin) / PAIRS_A_TURN);
      begin + k * PAIRS_A_TURN + MARK <= last;
      k++
    ) {
      const from = begin + k * PAIRS_A_TURN;
      out.push({
        letter: from + MARK / 2,
        line: Array.from({ length: 9 }, (_, i): Vec => {
          // It crosses the rim at a slant and ends within it.
          const half = MARK * (0.18 + (0.64 * i) / 8);
          const letter = from + half;
          const [a, m, z] = [at(letter - 0.4), at(letter), at(letter + 0.4)];
          const d = dist(a, z);
          const aside = 1.24 * libm.cos((Math.PI * half) / MARK);
          return [
            m[0] - ((z[1] - a[1]) / d) * aside,
            m[1] + ((z[0] - a[0]) / d) * aside,
          ];
        }),
      });
    }
    return out;
  });
  const ends = [first, ...cuts, last];
  let front = nearness(placeOf((first + ends[1]!) / 2)) > 0;
  const pieces = ends.slice(1).map((to, i): Piece => {
    const from = ends[i]!;
    const is = front;
    front = !front;
    // One behind goes on under those before it. One before shows its color
    // past the end of its rim, so no end of the rim is seen, and over
    // none of the next one's marks.
    const [fill, rim] = is ? [0.1, -0.9] : [4, 4];
    const open = (end: number, by: number): number =>
      end === first || end === last ? 0 : by;
    return {
      front: is,
      from,
      to,
      fill: between(from - open(from, fill), to + open(to, fill)),
      rim: between(from - open(from, rim), to + open(to, rim)),
      marks: marks.filter((m) => m.letter > from && m.letter < to),
    };
  });
  return [
    ...pieces.filter((p) => !p.front).toReversed(),
    ...pieces.filter((p) => p.front).toReversed(),
  ];
}

/** The eight histones: which, how far round from the front, and how high. */
export const OCTAMER: readonly {
  readonly kind: "h2a" | "h2b" | "h3" | "h4";
  readonly round: number;
  readonly up: number;
}[] = [1, -1].flatMap((way) =>
  // Turned over about its front, each half is the other.
  (
    [
      ["h3", 0.5],
      ["h4", 1.45],
      ["h2b", 2.4],
      ["h2a", 3.35],
    ] as const
  ).map(([kind, a]) => ({ kind, round: way * a, up: way * 1.35 })),
);

/** How far out each lies, so that the DNA passes round them all. */
const CORE = 1.5;

const atHistone = (h: (typeof OCTAMER)[number]): Place => [
  CORE * libm.sin(h.round),
  -CORE * libm.cos(h.round),
  h.up,
];

// ----- A string of them ----------------------------------------------------------

interface Bead {
  readonly at: Vec;
  readonly turn: number;
}

/** A string of nucleosomes: its DNA behind them and before them. */
function strung(
  beads: readonly Bead[],
  every: number,
): { back: Vec[][]; front: Vec[][]; cores: Vec[] } {
  const one = windingAt(1, 4, every).map((p) => ({
    at: seen(p.at),
    front: nearness(p.at) > 0 ? 1 : 0,
  }));
  const line = beads.flatMap((b) =>
    one.map((p) => ({ at: put(p.at, b.at, b.turn), front: p.front })),
  );
  const runs = runsOf(line, (p) => p.front);
  const of = (k: number): Vec[][] =>
    (runs.get(k) ?? []).map((r) => r.map((p) => p.at));
  return { back: of(0), front: of(1), cores: beads.map((b) => b.at) };
}

const STRING: readonly Bead[] = Array.from({ length: 11 }, (_, i) => {
  const k = i - 5;
  return {
    at: [
      k * 19,
      k === 0 ? 0 : (k % 2 === 0 ? 1 : -1) * (8 + 5 * hashed(i, 61)),
    ] as Vec,
    turn: k === 0 ? 0 : 0.5 * (hashed(i, 62) - 0.5),
  };
});

/**
 * The same string folded up close. Each goes on from the last by about
 * its own width, the way it has the most room, so it runs in clumps and
 * chains from one nucleosome wide to two or three, and never in a coil.
 */
const WANDER: readonly Vec[] = [
  [-110, 60],
  [-80, -70],
  [0, 20],
  [20, 115],
  [75, 40],
  [60, -95],
  [185, -20],
];
export const FOLDED: readonly Bead[] = (() => {
  const out: Bead[] = [{ at: [-185, -10], turn: 0 }];
  let way = 0.4;
  const many = 200;
  for (let i = 1; i < many; i++) {
    const goal = WANDER[Math.floor((i / many) * WANDER.length)]!;
    const last = out.at(-1)!.at;
    let best: { at: Vec; way: number; cost: number } | undefined;
    for (let k = 0; k < 14; k++) {
      const a = way + (k / 14 - 0.5) * 4.4 + 0.3 * (hashed(i, k) - 0.5);
      const at = spoke(last, 11.5 + 3 * hashed(i, 71), a);
      let cost = 0.9 * hashed(i * 17 + k, 72);
      for (const b of out.slice(0, -1)) {
        const d = dist(b.at, at);
        cost += d < 9 ? 6 : d < 13 ? -0.25 : 0;
      }
      cost += 0.035 * dist(at, goal);
      if (best === undefined || cost < best.cost) {
        best = { at, way: a, cost };
      }
    }
    way = best!.way;
    out.push({ at: best!.at, turn: TAU * hashed(i, 73) });
  }
  return out;
})();

// ----- Loops, at every size --------------------------------------------------------

/** A loop of chromatin from `foot` out along `way`, uneven, and back. */
function loop(
  foot: Vec,
  way: number,
  long: number,
  fat: number,
  seed: number,
  n = 26,
): Vec[] {
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const u = i / n;
    const out = libm.sin(Math.PI * u);
    const side = -libm.sin(2 * Math.PI * u) * (0.55 + 0.45 * out);
    const loose = out * 0.17;
    return put(
      [
        long * (libm.pow(out, 0.8) + loose * (hashed(i, seed) - 0.5)),
        fat * (side + 2.4 * loose * (hashed(i, seed + 1) - 0.5)),
      ],
      foot,
      way,
    );
  });
}

/** Where loops stand on the string between them, and how each leans. */
const LOOPS: readonly {
  readonly foot: Vec;
  readonly way: number;
  readonly long: number;
  readonly fat: number;
}[] = [
  { foot: [-290, -120], way: 1.9, long: 400, fat: 105 },
  { foot: [0, -60], way: 1.45, long: 450, fat: 120 },
  { foot: [285, -130], way: 1.15, long: 380, fat: 100 },
  { foot: [-150, -150], way: -1.85, long: 270, fat: 90 },
  { foot: [140, -150], way: -1.2, long: 275, fat: 95 },
];

const BASE: readonly Vec[] = [
  [-620, -90],
  [-450, -150],
  [-290, -120],
  [-150, -150],
  [0, -60],
  [140, -150],
  [285, -130],
  [450, -160],
  [620, -70],
];

/** The nucleus: 6 micrometers across. */
export const NUCLEUS = 6000;

/** Where a slice of it meets chromosomes, each in a patch of its own. */
export const TERRITORIES: readonly { readonly at: Vec; readonly r: number }[] =
  [
    { n: 1, r: 0, turn: 0 },
    { n: 6, r: 1180, turn: 0.3 },
    { n: 12, r: 2260, turn: 0.1 },
  ].flatMap(({ n, r, turn }, ring) =>
    Array.from({ length: n }, (_, i) => ({
      at: spoke(
        [0, 0],
        r * (0.97 + 0.06 * hashed(i, 80 + ring)),
        turn + (TAU * (i + 0.24 * (hashed(i, 83 + ring) - 0.5))) / n,
      ),
      r: 560 + 60 * hashed(i, 86 + ring),
    })),
  );

/** The chromatid, six tenths of a micrometer across. */
export const CHROMATID = 600;
/** How tall a turn of its scaffold is. */
const COIL = 200;

/** The scaffold's middle line, which winds. */
const scaffold = (y: number): Vec => [70 * libm.sin((TAU * y) / COIL), y];

/** How long a chromosome is: the largest, 7 micrometers. */
export const LONG = 7000;

// ----- The drawing ---------------------------------------------------------------

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

export function drawChromatin(b: ChromatinBuild): Drawing {
  const c = b.colors;
  const t = b.at;
  const unit = (2 * VIEW) / wideAt(t);
  const to = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]) => [x * unit, y * unit]);
  const all = (lines: readonly (readonly Vec[])[]): Vec[][] => lines.map(to);
  const disks = (
    at: readonly Vec[],
    r: number,
  ): (readonly [number, number, number])[] =>
    at.map(([x, y]) => [x * unit, y * unit, r * unit] as const);

  const stages: Element[] = [];
  const stage = (k: number, els: () => Element[]): void => {
    const o = shownAt(k, t);
    if (o > 0.01) {
      stages.push(
        group({ key: `stop${k}`, ...(o > 0.99 ? {} : { opacity: o }) }, els()),
      );
    }
  };

  // ----- 0 and 1: the double helix, and the histones it winds on.
  stage(1, () => {
    const w = ramp(t, 0.05, 0.9);
    const pieces = piecesAt(w, 60);
    const dna = (front: boolean): Element[] =>
      pieces
        .filter((p) => p.front === front)
        .flatMap((p) => [
          strokes([to(p.rim)], c.strands, (DNA + 0.5) * unit, { cap: "butt" }),
          strokes([to(p.fill)], c.dna, DNA * unit, { cap: "butt" }),
          strokes(all(p.marks.map((m) => m.line)), c.strands, 0.4 * unit),
        ]);
    const histones = OCTAMER.map((h) => ({ ...h, place: atHistone(h) }))
      .toSorted((a, z) => nearness(a.place) - nearness(z.place))
      .map((h, i) =>
        soft(
          [
            to(
              putAll(
                h.kind === "h3"
                  ? roundOutline(2.15, 2, 0.05, 24)
                  : roundOutline(1.8, 1.7, 0.05, 24),
                seen(h.place),
                i * 1.7,
              ),
            ),
          ],
          c[h.kind],
        ),
      );
    const lock = ramp(t, 0.72, 0.95);
    return [
      group({ key: "dnaBehind" }, dna(false)),
      group({ key: "histones" }, histones),
      group({ key: "dna" }, dna(true)),
      ...(lock > 0.02
        ? [
            group(
              {
                key: "linkerHistone",
                ...(lock > 0.99 ? {} : { opacity: lock }),
              },
              [
                soft(
                  [
                    to(
                      putAll(
                        roundOutline(1.9, 1.5, 0.08, 28),
                        add(seen([0, -ROUND - 1.6, 0]), [0, -7 * (1 - lock)]),
                        0.2,
                      ),
                    ),
                  ],
                  c.linkerHistone,
                ),
              ],
            ),
          ]
        : []),
    ];
  });

  // ----- 2 and 3: the string, and the string folded.
  const string = (
    keys: readonly [string, string],
    beads: readonly Bead[],
    every: number,
  ): Element[] => {
    const s = strung(beads, every);
    const body = disks(s.cores, (ACROSS - 2 * DNA) / 2 + 0.3);
    return [
      group({ key: keys[0] }, [
        strokes(all(s.back), c.strands, DNA * unit),
        dots(body, c.h3),
        strokes(all(s.front), c.strands, (DNA + 0.7) * unit),
        strokes(all(s.front), c.dna, DNA * unit),
      ]),
      ...(keys[1] === ""
        ? []
        : [
            group({ key: keys[1] }, [
              strokes(
                beads.slice(1).map((z, i) => {
                  const a = beads[i]!;
                  const ends = windingAt(1, 4, every).map((p) => seen(p.at));
                  return to([
                    put(ends.at(-1)!, a.at, a.turn),
                    put(ends[0]!, z.at, z.turn),
                  ]);
                }),
                c.dna,
                DNA * unit,
              ),
            ]),
          ]),
    ];
  };
  stage(2, () => string(["nucleosomes", "linkerDna"], STRING, 6));
  stage(3, () => string(["chain", ""], FOLDED, 14));

  // ----- 4: loops, each held at its foot.
  /** The chain drawn small: its line, and the nucleosomes on it. */
  const chain = (
    lines: readonly (readonly Vec[])[],
    wide: number,
  ): Element[] => [strokes(all(lines), c.chromatin, wide * unit)];
  stage(4, () => [
    group(
      { key: "loops" },
      chain(
        [
          BASE,
          ...LOOPS.map((l, i) => loop(l.foot, l.way, l.long, l.fat, i * 5)),
        ],
        14,
      ),
    ),
    group({ key: "cohesin" }, [
      rings(
        LOOPS.map((l) =>
          to(putAll(roundOutline(17, 27, 0, 20), l.foot, l.way)),
        ),
        c.cohesin,
        9 * unit,
      ),
    ]),
  ]);

  // ----- 5: the nucleus.
  stage(5, () => [
    group({ key: "nucleus" }, [
      dots(disks([[0, 0]], NUCLEUS / 2), c.envelope),
      dots(disks([[0, 0]], NUCLEUS / 2 - 80), c.nucleus),
    ]),
    group(
      { key: "territories" },
      TERRITORIES.map((s, i) =>
        strokes(
          [
            to(
              Array.from({ length: 64 }, (_, k): Vec => {
                // A thread that goes everywhere in its patch.
                const r = s.r * Math.sqrt(hashed(k, 90 + i));
                return spoke(s.at, r, TAU * hashed(k, 120 + i));
              }),
            ),
          ],
          [c.chromatin, c.h2a, c.h4, c.h2b, c.h3][(i * 3) % 5]!,
          62 * unit,
        ),
      ),
    ),
  ]);

  // ----- 6: one chromatid drawn up on its scaffold.
  stage(6, () => {
    const feet = Array.from({ length: 64 }, (_, i) => {
      const y = -950 + (1900 * i) / 63;
      // They go out all round it: what shows is how far aside each goes.
      const round = (TAU * y) / COIL + i * 2.4;
      return { y, aside: libm.cos(round), near: libm.sin(round), i };
    });
    const side = (near: boolean): Vec[][] =>
      feet
        .filter((f) => f.near > 0 === near)
        .map((f) =>
          loop(
            scaffold(f.y),
            f.aside >= 0 ? 0.35 * f.near : Math.PI - 0.35 * f.near,
            CHROMATID / 2 - 60 + 70 * Math.abs(f.aside) - 40,
            46,
            200 + 3 * f.i,
            18,
          ),
        );
    return [
      group({ key: "scaffoldLoops" }, [
        strokes(all(side(false)), c.strands, 15 * unit),
        strokes(all(side(true)), c.chromatin, 15 * unit),
      ]),
      group({ key: "condensin" }, [
        dots(
          disks(
            Array.from({ length: 76 }, (_, i) => scaffold(-950 + 25 * i)),
            17,
          ),
          c.condensin,
        ),
      ]),
    ];
  });

  // ----- 7: the chromosome.
  const arm = (way: 1 | -1): Vec[] =>
    Array.from({ length: 41 }, (_, i): Vec => {
      const y = LONG * (i / 40 - 0.5);
      // They part toward their ends, and are held at the centromere.
      const off = Math.abs(y - CENTROMERE) / LONG;
      return [way * (265 + 900 * off * off + 260 * off), y];
    });
  stage(7, () => [
    group(
      { key: "chromatids" },
      ([1, -1] as const).map((way, k) =>
        soft(
          [
            to(
              ribbon(arm(way), (u) => {
                const y = LONG * (u - 0.5) - CENTROMERE;
                const waist = libm.exp(-(y * y) / (2 * 230 * 230));
                const end = Math.min(1, 0.72 + 8 * Math.min(u, 1 - u));
                return (
                  (CHROMATID / 2) *
                  end *
                  (1 - 0.34 * waist + 0.05 * libm.sin(u * 63 + k))
                );
              }),
            ),
          ],
          k === 0 ? c.chromatin : c.strands,
        ),
      ),
    ),
    group({ key: "centromere" }, [
      soft(
        [to(putAll(roundOutline(330, 190, 0, 28), [0, CENTROMERE], 0))],
        c.centromere,
      ),
    ]),
  ]);

  // ----- What is seen, and how large.
  const bars = !b.scaleBar
    ? []
    : STOPS.flatMap((s, k) => {
        const o = k === 0 ? 0 : barAt(k, t);
        const half = (s.bar * unit) / 2;
        return o > 0.01
          ? [
              group({ key: `bar${k}`, ...(o > 0.99 ? {} : { opacity: o }) }, [
                path(
                  P.polyline([
                    [-half, -VIEW - 0.2],
                    [half, -VIEW - 0.2],
                  ]),
                  { fill: null, stroke: c.scaleBar, width: 0.04, cap: "round" },
                ),
                text(s.bar >= 1000 ? `${s.bar / 1000} µm` : `${s.bar} nm`, {
                  at: [0, -VIEW - 0.47],
                  size: 0.24,
                  fill: c.scaleBar,
                  align: "center",
                }),
              ]),
            ]
          : [];
      });
  return {
    els: [
      circle(VIEW, {
        key: "field",
        fill: c.field,
        stroke: null,
        opacity: 0.14,
      }),
      group(
        {
          key: "view",
          clip: Array.from({ length: 96 }, (_, i) =>
            spoke([0, 0], VIEW, (TAU * i) / 96),
          ),
        },
        stages,
      ),
      ...(bars.length > 0 ? [group({ key: "scaleBar" }, bars)] : []),
    ],
    anchors: {
      middle: [0, 0],
      bar: [0, -VIEW - 0.2],
      top: [0, VIEW],
    },
  };
}

/** Where it is held, toward one end of the middle. */
const CENTROMERE = 250;

/** The same at every moment. */
export const roomOf = (
  b: ChromatinBuild,
): readonly [number, number, number, number] => [
  -VIEW - 0.05,
  b.scaleBar ? -VIEW - 0.65 : -VIEW - 0.05,
  VIEW + 0.05,
  VIEW + 0.05,
];
