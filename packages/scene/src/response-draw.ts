/**
 * What the body does when it meets a germ, and when it meets it again
 * (immune-response.ts): which cells there are at any moment, where they
 * are and what they hold, and how much antibody is in the blood.
 *
 * A drawing is one unit to a cell's breadth or so, and neither the germs
 * nor what is on them is to a cell's scale.
 */

import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import {
  TAU,
  add,
  dist,
  dots,
  facets,
  mid,
  put,
  putAll,
  ramp,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { hashed } from "./plant-geom.ts";

export const FIRSTS = ["infection", "vaccine"] as const;
export type First = (typeof FIRSTS)[number];

/** What is true at each whole number of the count. */
export const STEPS = [
  "B cells, each with receptors of its own shape, before any has met the germ",
  "the one B cell whose receptors fit it holds it, and a helper T cell comes",
  "that B cell has divided into many alike",
  "most are plasma cells, making antibodies, and a few are memory cells",
  "the germ is gone, and the memory cells remain",
  "the germ comes again, and the memory cells hold it at once",
  "they have made more plasma cells, and more antibody, sooner",
  "the germ is gone before it spread, and more memory cells remain",
] as const;
export const LAST = STEPS.length - 1;

export interface ResponseColors {
  readonly bCells: string;
  readonly bNuclei: string;
  readonly memoryCells: string;
  readonly plasmaCells: string;
  readonly plasmaNuclei: string;
  readonly helperTCell: string;
  readonly tNucleus: string;
  readonly receptors: string;
  readonly antibodies: string;
  readonly pathogen: string;
  readonly antigens: string;
  readonly others: string;
  readonly curve: string;
  readonly axis: string;
}

export interface ResponseBuild {
  readonly first: First;
  readonly at: number;
  readonly curve: boolean;
  readonly colors: ResponseColors;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

// ----- Who is there ---------------------------------------------------------------

export type Kind = "naive" | "dividing" | "plasma" | "memory";
export interface Cell {
  readonly kind: Kind;
  readonly at: Vec;
  /** How far it is what it is becoming, from a B cell or a memory cell. */
  readonly grown: number;
  readonly from: "naive" | "memory";
  readonly opacity: number;
  /** Its size, a B cell's being 1. */
  readonly size: number;
  /** Which shape its receptors bind; 0 is the germ's. */
  readonly shape: number;
}

/** The field they are in, over the curve. */
const WIDE = 2.6;
const FIELD = [-0.62, 1.55] as const;

/** The B cells there were before, each one's receptors of another shape. */
const NAIVE: readonly Vec[] = [
  [-2.22, 1.16],
  [-1.5, 1.2],
  [-2.22, 0.46],
  [-1.5, 0.46],
  [-2.22, -0.24],
  [-1.5, -0.28],
];
const MATCH = 3;
/** Where the others wait, smaller, once one of them has been picked out. */
const WAIT = (i: number): Vec => [-2.36, 1.28 - 0.4 * (i > MATCH ? i - 1 : i)];
const WAITING = 0.6;

/** The eight it becomes: the first three are the memory cells. */
const CLONE: readonly Vec[] = [
  [-1.6, 1.16],
  [-1.6, 0.46],
  [-1.6, -0.24],
  [-0.9, 1.16],
  [-0.9, 0.46],
  [-0.9, -0.24],
  [-0.26, 0.82],
  [-0.26, 0.1],
];
const REMEMBER = 3;

/** What each of those three becomes the second time, two memory cells first. */
const SECOND: readonly (readonly Vec[])[] = [
  [
    [-1.6, 1.16],
    [-0.9, 1.16],
    [-0.26, 1.24],
    [0.34, 1.24],
    [0.34, 0.65],
  ],
  [
    [-1.6, 0.46],
    [-0.9, 0.46],
    [-0.26, 0.65],
    [-0.26, 0.06],
    [0.34, 0.06],
  ],
  [
    [-1.6, -0.24],
    [-0.9, -0.24],
    [-0.26, -0.53],
    [0.34, -0.53],
  ],
];

const within = (a: Vec, b: Vec, t: number): Vec => mid(a, b, t);

/** A cell's place as it and its sisters part from the one they were. */
function parted(k: number, from: Vec, to: readonly Vec[], t: number): Vec {
  // Three divisions, each halving who is with it.
  let at = from;
  let mates = to.length;
  for (let g = 0; g < 4 && mates > 1; g++) {
    const next = Math.ceil(mates / 2);
    const block = Math.floor(k / next) * next;
    const all = to.slice(block, block + next);
    const middle: Vec = [
      all.reduce((s, p) => s + p[0], 0) / all.length,
      all.reduce((s, p) => s + p[1], 0) / all.length,
    ];
    at = within(at, middle, ramp(t, g * 0.25, g * 0.25 + 0.36));
    mates = next;
  }
  return within(at, to[k]!, ramp(t, 0.75, 1));
}

export function cellsAt(t: number): Cell[] {
  const out: Cell[] = [];
  NAIVE.forEach((at, i) => {
    if (i !== MATCH) {
      // The others stay as they are, and make way.
      const aside = ramp(t, 1.05, 1.5);
      out.push({
        kind: "naive",
        at: within(at, WAIT(i), aside),
        grown: 0,
        from: "naive",
        opacity: 1 - 0.45 * aside,
        size: lerp(1, WAITING, aside),
        shape: 1 + (i % 3),
      });
    }
  });
  const from = NAIVE[MATCH]!;
  const add1 = (c: Omit<Cell, "size" | "shape" | "from">): void => {
    if (c.opacity > 0.02) {
      out.push({
        ...c,
        from: t < 5.15 ? "naive" : "memory",
        size: 1,
        shape: 0,
      });
    }
  };
  if (t < 1.25) {
    add1({ kind: "naive", at: from, grown: 0, opacity: 1 });
  } else if (t < 5.15) {
    CLONE.forEach((_, k) => {
      const memory = k < REMEMBER;
      add1({
        kind: t <= 2.05 ? "dividing" : memory ? "memory" : "plasma",
        at: parted(k, from, CLONE, clamp((t - 1.25) / 0.75)),
        grown: ramp(t, 2.05, 2.6),
        opacity: memory ? 1 : 1 - ramp(t, 3.2 + 0.05 * k, 3.6 + 0.04 * k),
      });
    });
  } else {
    SECOND.forEach((mates, of) => {
      mates.forEach((_, k) => {
        const memory = k < 2;
        add1({
          kind: memory ? "memory" : "plasma",
          at: parted(k, CLONE[of]!, mates, clamp((t - 5.15) / 0.8)),
          grown: memory ? 1 : ramp(t, 5.75, 5.98),
          opacity: memory ? 1 : 1 - ramp(t, 6.3 + 0.05 * k, 6.65 + 0.04 * k),
        });
      });
    });
  }
  return out;
}

// ----- The germs ------------------------------------------------------------------

export interface Germ {
  readonly at: Vec;
  readonly size: number;
  /** How many antibodies are on it. */
  readonly bound: number;
}

/** Where the germs are: the first to come, and those they become. */
const GERMS: readonly Vec[] = [
  [1.15, 0.5],
  [1.75, 1.05],
  [1.72, -0.05],
  [2.3, 0.55],
  [1.2, 1.2],
  [2.3, 1.25],
  [1.15, -0.3],
  [2.3, -0.25],
];
/** Beside the receptor that holds one. */
const HELD: Vec = [-1.04, 0.46];

export function germsAt(t: number, first: First): Germ[] {
  const gone = (from: number, k: number): number =>
    1 - ramp(t, from + 0.06 * k, from + 0.35 + 0.06 * k);
  const out: Germ[] = [];
  const add1 = (g: Germ): void => {
    if (g.size > 0.02) {
      out.push(g);
    }
  };
  if (t < 4.2) {
    const many = first === "vaccine" ? 4 : GERMS.length;
    GERMS.slice(0, many).forEach((p, k) => {
      const here = k < 4 ? 1 : ramp(t, 0.55 + 0.12 * k, 0.95 + 0.12 * k);
      add1({
        at: k < 4 ? p : within(GERMS[k - 4]!, p, here),
        size: here * gone(3.1, k),
        bound: 5 * ramp(t, 2.65 + 0.03 * k, 3.05),
      });
    });
    // The one the B cell holds, and takes in.
    add1({
      at: within([0.6, 0.5], HELD, ramp(t, 0.1, 0.8)),
      size: ramp(t, 0.02, 0.2) * (1 - ramp(t, 1.3, 1.6)),
      bound: 0,
    });
  } else {
    GERMS.slice(0, 4).forEach((p, k) => {
      add1({
        at: within(add(p, [0.5, 0]), p, ramp(t, 4.35, 4.85)),
        size: ramp(t, 4.3, 4.55) * gone(6.05, k),
        bound: 8 * ramp(t, 5.6, 5.95),
      });
    });
    CLONE.slice(0, REMEMBER).forEach((cell) => {
      add1({
        at: within([0.6, cell[1]], add(cell, [0.46, 0]), ramp(t, 4.4, 4.9)),
        size: ramp(t, 4.3, 4.5) * (1 - ramp(t, 5.2, 5.4)),
        bound: 0,
      });
    });
  }
  return out;
}

// ----- How much antibody ------------------------------------------------------------

/** Days since the first meeting, at a moment of the count. */
const DAYS = [0, 3, 9, 18, 59, 61, 67, 100] as const;
export const daysAt = (t: number): number => {
  const i = Math.min(Math.floor(t), LAST - 1);
  return lerp(DAYS[i]!, DAYS[i + 1]!, t - i);
};
const SECOND_DAY = 60;

/** Antibody in the blood that day, as a share of the most there is. */
export function antibodyOn(day: number): number {
  const hump = (d: number, lag: number, rise: number, fall: number): number =>
    d <= lag
      ? 0
      : d < lag + rise
        ? ramp(d, lag, lag + rise)
        : libm.exp(-(d - lag - rise) / fall);
  const first = 0.2 * hump(day, 9, 12, 16);
  const again = day - SECOND_DAY;
  const second = 0.94 * hump(again, 2, 6, 90);
  return Math.max(first, 0.018 * ramp(day, 21, 30), second);
}

// ----- Marks --------------------------------------------------------------------------

/** What a receptor's two tips are shaped to, and what is on the germ. */
const TIPS: readonly (readonly Vec[])[] = [
  // A point, which the germ's own antigens have.
  [
    [-0.5, 0],
    [0.5, 0],
    [0, 1.1],
  ],
  [
    [-0.45, 0],
    [0.45, 0],
    [0.45, 0.9],
    [-0.45, 0.9],
  ],
  Array.from({ length: 10 }, (_, i): Vec =>
    spoke([0, 0.5], 0.52, (i / 10) * TAU),
  ),
  [
    [-0.55, 0.9],
    [0.55, 0.9],
    [0.2, 0],
    [-0.2, 0],
  ],
];

/** A Y, its foot at (0, 0), one high. */
const WHY: readonly (readonly Vec[])[] = [
  [
    [0, 0],
    [0, 0.5],
    [-0.36, 0.95],
  ],
  [
    [0, 0.5],
    [0.36, 0.95],
  ],
];

const whys = (
  at: readonly { readonly at: Vec; readonly turn: number }[],
  size: number,
): Vec[][] => at.flatMap((y) => WHY.map((l) => putAll(l, y.at, y.turn, size)));

/** Where antibodies not on a germ drift, clear of the germs and of each other. */
const LOOSE: readonly Vec[] = Array.from({ length: 600 }, (_, k): Vec => [
  lerp(0.72, 2.5, hashed(k, 31)),
  lerp(FIELD[0] + 0.05, FIELD[1] - 0.1, hashed(k, 32)),
]).reduce<Vec[]>(
  (kept, p) =>
    kept.length < 26 &&
    kept.every((q) => dist(p, q) > 0.25) &&
    GERMS.every((q) => dist(p, q) > 0.28)
      ? [...kept, p]
      : kept,
  [],
);

const CELL = 0.23;
const PLASMA = 0.28;
export const GERM = 0.17;

export function drawResponse(b: ResponseBuild): Drawing {
  const c = b.colors;
  const t = b.at;
  const cells = cellsAt(t);
  const germs = germsAt(t, b.first);
  const pen = { cap: "round", join: "round" } as const;

  const radius = (x: Cell): number =>
    x.size * (x.kind === "plasma" ? lerp(CELL, PLASMA, x.grown) : CELL);
  const body = (
    of: readonly Cell[],
    color: string,
    nucleus: string,
  ): Element[] => {
    // All of a kind come to be it together, and their colors with them.
    const [one] = of;
    const was = one?.from === "memory" ? c.memoryCells : c.bCells;
    const fill = mix(was, color, one?.grown ?? 1);
    const dark = mix(c.bNuclei, nucleus, one?.grown ?? 1);
    const fade = new Map<number, Cell[]>();
    for (const x of of) {
      const o = Math.round(x.opacity * 50) / 50;
      fade.set(o, [...(fade.get(o) ?? []), x]);
    }
    return [...fade].map(([o, all]) =>
      group(o > 0.99 ? {} : { opacity: o }, [
        soft(
          all.map((x, i) =>
            putAll(
              roundOutline(radius(x), radius(x) * 0.94, 0.05, 32),
              x.at,
              i * 1.3,
            ),
          ),
          fill,
        ),
        dots(
          all.map((x) => {
            // A plasma cell's nucleus is off to a side of it.
            const off = x.kind === "plasma" ? 0.36 * x.grown : 0;
            const r = radius(x);
            return [
              x.at[0] - off * r,
              x.at[1] + off * 0.5 * r,
              r * (x.kind === "plasma" ? lerp(0.68, 0.48, x.grown) : 0.68),
            ];
          }),
          dark,
        ),
      ]),
    );
  };
  const receptors = (of: readonly Cell[]): Element[] => {
    const keeps = of.filter((x) => x.kind !== "plasma" || x.grown < 0.9);
    const feet = keeps.flatMap((x) =>
      Array.from({ length: 8 }, (_, k) => {
        const a = (k / 8) * TAU;
        return {
          at: spoke(x.at, radius(x) * 0.95, a),
          turn: a - Math.PI / 2,
          shape: x.shape,
          size: x.size,
          opacity:
            x.opacity * (x.kind === "plasma" ? 1 - ramp(x.grown, 0.2, 0.9) : 1),
        };
      }),
    );
    const groups = Map.groupBy(feet, (f) => Math.round(f.opacity * 20));
    return [...groups].flatMap(([o, all]) =>
      o < 1
        ? []
        : [
            group(o >= 20 ? {} : { opacity: o / 20 }, [
              strokes(
                all.flatMap((f) =>
                  WHY.map((l) => putAll(l, f.at, f.turn, 0.12 * f.size)),
                ),
                c.receptors,
                0.026,
                pen,
              ),
              ...[0, 1, 2, 3].flatMap((s) => {
                const of1 = all.filter((f) => f.shape === s);
                return of1.length === 0
                  ? []
                  : [
                      facets(
                        of1.flatMap((f) =>
                          [-0.36, 0.36].map((x) =>
                            putAll(
                              TIPS[s]!,
                              put(
                                [x * 0.12 * f.size, 0.1 * f.size],
                                f.at,
                                f.turn,
                              ),
                              f.turn,
                              0.045 * f.size,
                            ),
                          ),
                        ),
                        s === 0 ? c.antigens : c.others,
                      ),
                    ];
              }),
            ]),
          ],
    );
  };

  const of = (...kinds: Kind[]): Cell[] =>
    cells.filter((x) => kinds.includes(x.kind));
  const plain = of("naive", "dividing");
  const memory = of("memory");
  const plasma = of("plasma");

  // ----- The helper T cell, which comes to the B cell that holds the germ.
  const near = ramp(t, 0.75, 1) * (1 - ramp(t, 1.35, 1.7));
  const helper: Vec = within([-0.7, 1.6], [-1.04, 0.93], near);
  const helperShown = ramp(t, 0.7, 0.85) * (1 - ramp(t, 1.45, 1.7));

  // ----- Antibodies let go: some on their way, the rest on the germs.
  const level = antibodyOn(daysAt(t));
  const free: { at: Vec; turn: number }[] = [];
  LOOSE.slice(0, Math.round(LOOSE.length * Math.sqrt(level))).forEach(
    ([x, y], k) => {
      free.push({
        at: [
          x + 0.04 * libm.sin(t * 5 + k),
          y + 0.04 * libm.cos(t * 4 + 2 * k),
        ],
        turn: TAU * hashed(k, 33) + 0.4 * libm.sin(t * 3 + k),
      });
    },
  );
  const on = germs.flatMap((g) =>
    Array.from({ length: Math.floor(g.bound + 1e-6) }, (_, k) => {
      const a = (k / 8) * TAU * (g.bound > 5.5 ? 1 : 8 / 5) + 0.35;
      return {
        at: spoke(g.at, (GERM + 0.2) * g.size, a),
        turn: a + Math.PI / 2,
      };
    }),
  );

  // ----- The germ, its antigens standing in it; a vaccine's are the antigens alone.
  const harmless = b.first === "vaccine" && t < 4.2;
  const bodies = harmless
    ? []
    : [
        soft(
          germs.map((g) =>
            putAll(roundOutline(GERM, GERM * 0.95, 0.08, 24), g.at, 0, g.size),
          ),
          c.pathogen,
        ),
      ];
  const spikes = germs.flatMap((g) =>
    Array.from({ length: harmless ? 5 : 9 }, (_, k) => {
      const a = (k / (harmless ? 5 : 9)) * TAU + 0.2;
      return putAll(
        TIPS[0]!,
        spoke(g.at, (harmless ? 0.08 : GERM * 0.9) * g.size, a),
        a - Math.PI / 2,
        0.075 * g.size,
      );
    }),
  );

  // ----- The blood's antibody, day by day.
  const [x0, x1, y0, y1] = [-2.3, 2.45, -1.84, -1];
  const xOf = (d: number): number => lerp(x0, x1, d / 100);
  const yOf = (v: number): number => lerp(y0, y1, v);
  const today = daysAt(t);
  const line = (to: number): Vec[] =>
    Array.from({ length: 101 }, (_, d) => d)
      .filter((d) => d < to)
      .concat(to)
      .map((d): Vec => [xOf(d), yOf(antibodyOn(d))]);
  const chart = b.curve
    ? [
        path(
          [
            P.polyline([
              [x0, y1],
              [x0, y0],
              [x1, y0],
            ]),
            ...[0, SECOND_DAY].map((d) =>
              P.polyline([
                [xOf(d), y0],
                [xOf(d), y0 - 0.07],
              ]),
            ),
          ].flat(),
          { fill: null, stroke: c.axis, width: 0.02, ...pen },
        ),
        path(P.polyline(line(100)), {
          fill: null,
          stroke: c.axis,
          width: 0.018,
          opacity: 0.55,
          dash: [0.05, 0.05],
          ...pen,
        }),
        path(P.polyline(line(today)), {
          fill: null,
          stroke: c.curve,
          width: 0.045,
          ...pen,
        }),
        dots([[xOf(today), yOf(antibodyOn(today)), 0.06]], c.curve),
      ]
    : [];

  const at0 = NAIVE[MATCH]!;
  return {
    els: [
      ...part("bCells", body(plain, c.bCells, c.bNuclei)),
      ...part("memoryCells", body(memory, c.memoryCells, c.bNuclei)),
      ...part("plasmaCells", body(plasma, c.plasmaCells, c.plasmaNuclei)),
      ...part(
        "helperTCell",
        [
          soft(
            [putAll(roundOutline(CELL, CELL * 0.94, 0.05, 32), helper, 0)],
            c.helperTCell,
          ),
          dots([[helper[0], helper[1], CELL * 0.68]], c.tNucleus),
        ],
        helperShown,
      ),
      ...part("pathogen", germs.length === 0 || harmless ? [] : bodies),
      ...part(
        "antigens",
        spikes.length === 0 ? [] : [facets(spikes, c.antigens)],
      ),
      ...part("receptors", receptors([...plain, ...memory, ...plasma])),
      ...part(
        "antibodies",
        free.length + on.length === 0
          ? []
          : [strokes(whys([...free, ...on], 0.2), c.antibodies, 0.04, pen)],
      ),
      ...part("curve", chart),
    ],
    anchors: {
      match: [...at0],
      germs: [1.75, 0.5],
      memory: [...CLONE[2]!],
      now: [xOf(today), yOf(antibodyOn(today))],
      first: [xOf(0), y0 - 0.12],
      second: [xOf(SECOND_DAY), y0 - 0.12],
    },
  };
}

/** The room it takes, the same from the first moment to the last. */
export const roomOf = (
  b: Pick<ResponseBuild, "curve">,
): readonly [number, number, number, number] => [
  -WIDE,
  b.curve ? -2.02 : FIELD[0] - 0.25,
  WIDE,
  FIELD[1] + 0.1,
];
