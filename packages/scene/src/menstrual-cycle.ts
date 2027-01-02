/**
 * MenstrualCycle: the ovary, its tube and the uterus over the 28 days of
 * a cycle, beside a chart of the hormones that run it and of the
 * uterus's lining (notebooks/anatomy.md, "the menstrual cycle"). `day` 1
 * is the first day of bleeding; past 28 the next cycle starts.
 *
 * Follicles start growing, one outgrows the rest and lets its egg go on
 * day 14, and what is left of it becomes the corpus luteum, whose
 * progesterone holds the lining until, with no pregnancy, it fades and
 * the lining is shed. The uterus, the ovary, the follicle and the lining
 * are at one scale; the egg, a tenth of a millimeter, is drawn larger,
 * and the tube shorter than it is.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  lighter,
  ribbon,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { clamp, lerp, wrap } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- The cycle ------------------------------------------------------------------------

/** A cycle's days: the median, of 21 to 35. */
export const DAYS = 28;
/** Bleeding: 2 to 6 days; this one's last. */
export const BLEEDING = 5;
/** The egg is let go around day 14, 10 to 12 hours after LH's peak. */
export const OVULATION = 14;
export const LH_PEAK = OVULATION - 11 / 24;
/** An egg lives a day at most, unfertilized. */
const EGG_LIVES = 1;
/** The days sex can lead to a pregnancy: ovulation's and the five before it. */
export const FERTILE = [OVULATION - 5, OVULATION + 1] as const;

/** Where a count of days is in its cycle: 1 up to 29, which is 1 again. */
export const dayOf = (day: number): number => 1 + wrap(day - 1, DAYS);

export type Knots = readonly (readonly [number, number])[];

/**
 * A smooth curve through knots that goes past none of them: the slope at
 * each is the harmonic mean of those either side, or level at a turn.
 */
export function through(knots: Knots): (t: number) => number {
  const rise = knots.slice(1).map(([x, y], i) => {
    const [x0, y0] = knots[i]!;
    return (y - y0) / (x - x0);
  });
  const slope = knots.map((_, i) => {
    const [a, b] = [rise[i - 1] ?? 0, rise[i] ?? 0];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (t) => {
    const i = Math.max(
      0,
      knots.findLastIndex(([x]) => x <= t),
    );
    if (i >= knots.length - 1) {
      return knots.at(-1)![1];
    }
    const [x0, y0] = knots[i]!;
    const [x1, y1] = knots[i + 1]!;
    const w = x1 - x0;
    const u = clamp((t - x0) / w);
    const v = 1 - u;
    return (
      v * v * (1 + 2 * u) * y0 +
      u * u * (3 - 2 * u) * y1 +
      w * u * v * (v * slope[i]! - u * slope[i + 1]!)
    );
  };
}

/**
 * Each hormone's level over the cycle, as a share of its own peak; FSH's,
 * measured in the same units as LH's, as a share of LH's. When each
 * peaks is sourced; the shape between, and how high the lesser rises
 * are, are judged.
 */
export const HORMONES = {
  estradiol: through([
    [1, 0.12],
    [5, 0.16],
    [9, 0.36],
    [13, 1],
    [15.5, 0.36],
    [21, 0.6],
    [25, 0.45],
    [29, 0.12],
  ]),
  progesterone: through([
    [1, 0.04],
    [13, 0.06],
    [16, 0.36],
    [21, 1],
    [24, 0.8],
    [29, 0.04],
  ]),
  lh: through([
    [1, 0.08],
    [11, 0.12],
    [12.4, 0.3],
    [LH_PEAK, 1],
    [14.7, 0.32],
    [16, 0.12],
    [29, 0.08],
  ]),
  fsh: through([
    [1, 0.2],
    [4, 0.26],
    [11, 0.15],
    [12.4, 0.21],
    [LH_PEAK, 0.46],
    [14.8, 0.2],
    [16, 0.14],
    [23, 0.08],
    [29, 0.2],
  ]),
} as const;
export type Hormone = keyof typeof HORMONES;

/**
 * The lining's thickness (mm), both sides of it together, as it is
 * measured by ultrasound: 1 to 4 in the period, 4 to 8 as it grows, and
 * 7 to 14 after the egg is let go.
 */
export const liningAt: (day: number) => number = through([
  [1, 11],
  [BLEEDING, 2],
  [OVULATION, 8],
  [21, 11.5],
  [27, 11.5],
  [29, 11],
]);

/** The follicle that wins, across (mm): 22 to 30 the day before it opens. */
export const follicleAt: (day: number) => number = through([
  [1, 4],
  [7, 10],
  [OVULATION, 24],
]);

/** The opened follicle, across (mm), as it falls in and becomes the corpus luteum: about 2 cm at its largest. */
export const luteumAt: (day: number) => number = through([
  [OVULATION, 24],
  [OVULATION + 0.6, 11],
  [19, 20],
  [23, 20],
  [29, 8],
]);

// ----- Where things are, in scene units ----------------------------------------------------

/** Scene units to a millimeter, in the uterus and the ovary. */
export const MM = 0.07;

export const HUES = {
  wall: PALETTE["pink-light"]!,
  wallEdge: PALETTE.pink!,
  cervix: PALETTE["pink-dark"]!,
  lining: "#e07a72",
  basal: "#b8504e",
  gland: "#f6c7b6",
  cavity: "#5d2a33",
  blood: "#b3202c",
  tube: PALETTE["orange-light"]!,
  ovary: PALETTE["purple-light"]!,
  follicle: "#f4e3ee",
  granulosa: "#c58fb0",
  fluid: "#fbf3f8",
  luteum: "#f0c23c",
  scar: "#efe6dc",
  egg: "#f6d58a",
  eggEdge: "#b07a1e",
  axis: RESPONSE.axis,
} as const;
export const LINES: Readonly<Record<Hormone, string>> = {
  estradiol: PALETTE.green!,
  progesterone: PALETTE.purple!,
  lh: PALETTE.red!,
  fsh: PALETTE.blue!,
};

/** The uterus, 76 mm long and 45 broad, from the front, cut open. */
const WOMB = -4.75;
const wall = through([
  [-2.66, 0.7],
  [-1.75, 0.86],
  [-0.85, 0.72],
  [0.6, 1.16],
  [1.6, 1.57],
  [2.2, 1.34],
]);
const FUNDUS = 2.66;
/** The space inside the muscle, which the lining fills in from. */
const TOP = 1.9;
const NECK = -0.75;
const space = through([
  [NECK, 0.13],
  [0.4, 0.46],
  [TOP - 0.15, 1.02],
  [TOP, 0.98],
]);

export const OVARY: Vec = [-1.05, 0.1];
const DOMINANT: Vec = [-0.85, 0.24];
/** Where it starts, beside what is left of the last one. */
const STARTS: Vec = [-1.42, 0.06];
/** Where the follicle opens, toward the tube's fringe. */
const OPENS = 0.9;
const TUBE: readonly Vec[] = [
  [WOMB + 0.95, 1.72],
  [WOMB + 1.35, 2.05],
  [-2.85, 2.5],
  [-2.0, 2.8],
  [-1.05, 2.78],
  [-0.25, 2.42],
  [0.16, 1.82],
];
/** The other follicles that start, how large they get (mm), and when they give up. */
const OTHERS: readonly (readonly [number, number, number, number])[] = [
  [-1.82, 0.12, 6, 8],
  [-1.62, -0.2, 5, 7],
  [-1.2, -0.3, 6, 9],
  [-0.72, -0.28, 4, 6.5],
  [-1.55, 0.34, 4, 7.5],
];

const CHART = { x0: 1.45, x1: 6.35, y0: -0.55, y1: 2.75 } as const;
const STRIP = { y0: -2.35, y1: -1.15, most: 14 } as const;
const xOf = (day: number): number => lerp(CHART.x0, CHART.x1, (day - 1) / DAYS);
const yOf = (share: number): number => lerp(CHART.y0, CHART.y1, share);
const thick = (mm: number): number => lerp(STRIP.y0, STRIP.y1, mm / STRIP.most);

const span = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
const circleAt = (c: Vec, r: number, n = 28): Vec[] =>
  Array.from({ length: n }, (_, i) => spoke(c, r, (i / n) * TAU));

// ----- The drawing ------------------------------------------------------------------------

export interface CycleBuild {
  /** The day of the cycle, 1 up to 29. */
  readonly day: number;
  readonly outline?: string | undefined;
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
}

/** A loop either side of the uterus's middle, down one side and up the other. */
const both = (half: readonly (readonly [number, number])[]): Vec[] => [
  ...half.map(([w, y]): Vec => [WOMB + w, y]),
  ...half.toReversed().map(([w, y]): Vec => [WOMB - w, y]),
];

/** The ovary's edge: its own, pushed out by the follicle or corpus luteum in it. */
export function ovaryEdge(at: Vec, r: number): Vec[] {
  const [a, b] = [1.05, 0.54];
  const [dx, dy] = [at[0] - OVARY[0], at[1] - OVARY[1]];
  return Array.from({ length: 72 }, (_, i): Vec => {
    const t = (i / 72) * TAU;
    const [c, s] = [libm.cos(t), libm.sin(t)];
    const own = (a * b) / Math.hypot(b * c, a * s);
    const along = dx * c + dy * s;
    const under = (r + 0.06) * (r + 0.06) - (dx * dx + dy * dy - along * along);
    const pushed = under <= 0 ? 0 : along + Math.sqrt(under);
    return spoke(OVARY, Math.max(own, pushed), t);
  });
}

function uterus(day: number): Element[] {
  const each = (liningAt(day) / 2) * MM;
  const bleeding =
    day > DAYS
      ? eased(day, DAYS + 0.6, DAYS + 1)
      : 1 - eased(day, BLEEDING - 1, BLEEDING + 0.6);
  const outside = both([
    [0.001, FUNDUS],
    [0.55, FUNDUS - 0.04],
    [1.0, FUNDUS - 0.17],
    ...span(2.2, -2.66, 18).map((y) => [wall(y), y] as const),
  ]);
  const muscle = both([
    [0.5, TOP + 0.06],
    ...span(TOP, NECK, 14).map((y) => [space(y), y] as const),
  ]);
  // What the lining leaves open: a slit, as its front and back all but touch.
  const open = (y: number, by: number) => Math.max(0.035, space(y) - by);
  const inner = (by: number) =>
    both([
      [0.4 * open(TOP - by, by), TOP - by + 0.03],
      ...span(TOP - by, NECK, 14).map((y) => [open(y, by), y] as const),
    ]);
  const BASAL = 0.5 * MM;
  // Straight as the lining grows, coiled once progesterone has it.
  const coil = eased(day, OVULATION + 1, OVULATION + 6);
  const glands = [0.15, 0.6, 1.05, 1.5].flatMap((y, k) =>
    [1, -1].map((side) =>
      span(0, 1, 12).map((u): Vec => [
        WOMB + side * (space(y) - lerp(0.03, Math.max(0.03, each - 0.02), u)),
        y +
          0.05 * u +
          0.05 * coil * libm.sin(u * 3 * TAU + k) * Math.min(1, 4 * u),
      ]),
    ),
  );
  const slit = inner(each);
  const pieces =
    day > BLEEDING + 0.6 && day < DAYS
      ? []
      : Array.from({ length: 7 }, (_, k): readonly [number, number, number] => {
          const u = wrap((day - 1) * 0.6 + k / 7);
          const y = lerp(TOP - 0.5, -2.6, u);
          const w = y > NECK ? 0.5 * Math.max(0, space(y) - each) : 0.02;
          return [
            WOMB + (hashed(k, 5) - 0.5) * 2 * w,
            y,
            0.045 + 0.03 * hashed(k, 9),
          ];
        });
  return [
    ...part("uterus", [
      soft([outside], HUES.wall, { key: "body" }),
      strokes(
        [-0.35, 0.45, 1.25].flatMap((y) =>
          [1, -1].map((side) =>
            span(y - 0.35, y + 0.35, 4).map((v): Vec => [
              WOMB + side * lerp(space(v), wall(v), 0.55),
              v,
            ]),
          ),
        ),
        darker(HUES.wall, 0.07),
        0.025,
        { key: "fibers" },
      ),
    ]),
    ...part("cervix", [
      soft(
        [both(span(-0.98, -2.56, 8).map((y) => [wall(y) - 0.07, y] as const))],
        HUES.cervix,
        { key: "body", opacity: 0.55 },
      ),
    ]),
    ...part("basalLayer", [soft([muscle], HUES.basal)]),
    ...part("lining", [
      soft([inner(Math.min(BASAL, each * 0.5))], HUES.lining, {
        key: "body",
      }),
      ...(each < 3 * BASAL
        ? []
        : [strokes(glands, HUES.gland, 0.022, { key: "glands" })]),
    ]),
    ...part("cavity", [
      soft([slit], HUES.cavity, { key: "body" }),
      strokes(
        [
          [
            [WOMB, NECK + 0.05],
            [WOMB, -1.7],
            [WOMB, -2.66],
          ],
        ],
        HUES.cavity,
        0.07,
        { key: "canal" },
      ),
    ]),
    ...part(
      "blood",
      bleeding <= 0.02
        ? []
        : [
            soft([slit], HUES.blood, { key: "pool" }),
            strokes(
              [
                [
                  [WOMB, NECK + 0.05],
                  [WOMB, -1.7],
                  [WOMB, -2.9],
                ],
              ],
              HUES.blood,
              0.07,
              { key: "flow" },
            ),
            dots(pieces, HUES.basal, { key: "pieces" }),
          ],
      bleeding,
    ),
  ];
}

function tube(): Element[] {
  const line = span(0, 1, 40).map((t): Vec => P.pointAt(P.smooth(TUBE), t)!);
  const half = (u: number) => 0.09 + 0.16 * eased(u, 0.35, 0.95);
  const end = TUBE.at(-1)!;
  return part("fallopianTube", [
    strokes(
      Array.from({ length: 7 }, (_, k) => {
        const a = -1.75 + (k - 3) * 0.3;
        return [0, 0.5, 1].map((u): Vec => [
          end[0] + (k - 3) * 0.06 + 0.46 * u * libm.cos(a),
          end[1] + 0.46 * u * libm.sin(a),
        ]);
      }),
      darker(HUES.tube, 0.05),
      0.085,
      { key: "fimbriae" },
    ),
    facets([ribbon(line, half)], HUES.tube, { key: "body" }),
    facets([ribbon(line, (u) => 0.35 * half(u))], darker(HUES.tube, 0.16), {
      key: "inside",
    }),
  ]);
}

function drawing(b: CycleBuild): Drawing {
  const { day } = b;

  const shut = day < OVULATION;
  const r = ((shut ? follicleAt(day) : luteumAt(day)) / 2) * MM;
  const moved = eased(day, 2, 11);
  const middle: Vec = shut
    ? [lerp(STARTS[0], DOMINANT[0], moved), lerp(STARTS[1], DOMINANT[1], moved)]
    : DOMINANT;
  // Yellow as it becomes the corpus luteum, pale as it ends, and last
  // cycle's a scar that fades as this one's follicles grow.
  const yellow = eased(day, OVULATION, OVULATION + 2);
  const pale = eased(day, 25, 1 + DAYS);
  const scar = shut ? 1 - eased(day, 2, 8) : 0;
  const scarred = (luteumAt(1 + DAYS) / 2) * MM * Math.sqrt(scar);
  const leaves = spoke(
    DOMINANT,
    (follicleAt(OVULATION) / 2) * MM - 0.17,
    OPENS,
  );
  const fringe: Vec = [0.08, 1.35];
  const trip = P.smooth([
    leaves,
    fringe,
    [0.14, 1.8],
    [-0.05, 2.16],
    [-0.35, 2.48],
  ]);
  const gone = day - OVULATION;
  const eggAt: Vec | undefined = shut
    ? spoke(middle, Math.max(0, r - 0.17), OPENS)
    : gone < EGG_LIVES + 0.4
      ? (P.pointAt(trip, eased(gone, 0, 0.7)) ?? leaves)
      : undefined;
  // The next cycle's follicles start as this one's corpus luteum fades.
  const next = eased(day, 25, 1 + DAYS);
  const others = [
    ...OTHERS.map(([x, y, most, ends]): readonly [number, number, number] => [
      x,
      y,
      ((shut
        ? lerp(2, most, eased(day, 1, ends - 1)) *
          (1 - eased(day, ends, ends + 4))
        : 2 * next) /
        2) *
        MM,
    ]),
    ...(shut ? [] : [[...STARTS, ((follicleAt(1) * next) / 2) * MM] as const]),
  ].filter(([, , w]) => w > 0.02);

  // ----- The chart.
  const curve = (key: Hormone): Element[] => {
    const at = HORMONES[key];
    const upTo = (to: number): Vec[] =>
      span(1, to, 140).map((d): Vec => [xOf(d), yOf(at(d))]);
    return part(key, [
      path(P.polyline(upTo(1 + DAYS)), {
        key: "whole",
        fill: null,
        stroke: LINES[key],
        width: 0.03,
        opacity: 0.3,
        cap: "round",
        join: "round",
      }),
      ...(day <= 1.01
        ? []
        : [
            path(P.polyline(upTo(day)), {
              key: "soFar",
              fill: null,
              stroke: LINES[key],
              width: 0.06,
              cap: "round",
              join: "round",
            }),
          ]),
      dots([[xOf(day), yOf(at(day)), 0.075]], LINES[key], { key: "now" }),
    ]);
  };
  const under = (from: number, to: number): Vec[] => [
    [xOf(to), STRIP.y0],
    [xOf(from), STRIP.y0],
    ...span(from, to, 60).map((d): Vec => [xOf(d), thick(liningAt(d))]),
  ];
  const frame = (y0: number, y1: number): P.Path =>
    P.polyline([
      [CHART.x0, y1],
      [CHART.x0, y0],
      [CHART.x1, y0],
    ]);
  const pen = { fill: null, stroke: HUES.axis, width: 0.025 } as const;
  const chart = [
    ...part("daysAxis", [
      path(
        [
          frame(CHART.y0, CHART.y1 + 0.1),
          frame(STRIP.y0, STRIP.y1 + 0.1),
          ...[1, 7, 14, 21, 28].map((d) =>
            P.polyline([
              [xOf(d), STRIP.y0],
              [xOf(d), STRIP.y0 - 0.08],
            ]),
          ),
        ].flat(),
        { key: "lines", ...pen },
      ),
      ...[1, 7, 14, 21, 28].map((d) =>
        text(d === 1 ? "day 1" : `${d}`, {
          key: `day ${d}`,
          at: [xOf(d), STRIP.y0 - 0.26],
          size: 0.24,
          fill: HUES.axis,
          align: "center",
        }),
      ),
    ]),
    ...part("liningChart", [
      facets([under(1, 1 + DAYS)], HUES.lining, { key: "whole", opacity: 0.3 }),
      ...(day <= 1.01
        ? []
        : [facets([under(1, day)], HUES.lining, { key: "soFar" })]),
    ]),
    ...part("periodDays", [
      facets(
        [
          [
            [xOf(1), CHART.y0],
            [xOf(BLEEDING + 1), CHART.y0],
            [xOf(BLEEDING + 1), CHART.y0 - 0.16],
            [xOf(1), CHART.y0 - 0.16],
          ],
        ],
        HUES.blood,
      ),
    ]),
    ...part("fertileDays", [
      facets(
        [
          [
            [xOf(FERTILE[0]), CHART.y0],
            [xOf(FERTILE[1]), CHART.y0],
            [xOf(FERTILE[1]), CHART.y0 - 0.16],
            [xOf(FERTILE[0]), CHART.y0 - 0.16],
          ],
        ],
        HUES.eggEdge,
      ),
    ]),
    ...(Object.keys(HORMONES) as Hormone[]).flatMap(curve),
    ...part("today", [
      path(
        P.polyline([
          [xOf(day), STRIP.y0],
          [xOf(day), CHART.y1 + 0.1],
        ]),
        { ...pen, dash: [0.08, 0.07] },
      ),
    ]),
  ];

  return {
    els: [
      ...tube(),
      ...uterus(day),
      ...part("ovary", [
        strokes(
          [
            [
              [WOMB + 1.2, 1.2],
              [-2.7, 0.55],
              [OVARY[0] - 0.95, OVARY[1]],
            ],
          ],
          darker(HUES.wall, 0.04),
          0.12,
          { key: "ligament" },
        ),
        soft([ovaryEdge(middle, r)], HUES.ovary, { key: "body" }),
      ]),
      ...part(
        "otherFollicles",
        others.length === 0
          ? []
          : [
              dots(others, HUES.granulosa, { key: "walls" }),
              dots(
                others.map(([x, y, w]) => [x, y, w * 0.72] as const),
                HUES.fluid,
                { key: "fluid" },
              ),
            ],
      ),
      ...part(
        "scar",
        scarred <= 0.02
          ? []
          : [
              soft([circleAt(DOMINANT, scarred, 12)], HUES.scar, {
                key: "body",
              }),
            ],
      ),
      ...part(
        "follicle",
        shut
          ? [
              soft([circleAt(middle, r)], HUES.granulosa, { key: "wall" }),
              soft(
                [circleAt(middle, r - Math.min(0.07, 0.3 * r))],
                HUES.fluid,
                {
                  key: "fluid",
                },
              ),
            ]
          : [],
      ),
      ...part(
        "corpusLuteum",
        shut
          ? []
          : [
              soft(
                [
                  circleAt(DOMINANT, r, 36).map((p, i): Vec => {
                    const k =
                      1 -
                      (0.07 *
                        yellow *
                        (1 - pale) *
                        (1 + libm.cos((i / 36) * 9 * TAU))) /
                        2;
                    return [
                      lerp(DOMINANT[0], p[0], k),
                      lerp(DOMINANT[1], p[1], k),
                    ];
                  }),
                ],
                mix(mix(HUES.granulosa, HUES.luteum, yellow), HUES.scar, pale),
                { key: "body" },
              ),
              soft(
                [circleAt(DOMINANT, lerp(0.9, 0.32, yellow) * r, 12)],
                mix(
                  mix(HUES.fluid, lighter(HUES.luteum, 0.12), yellow),
                  HUES.scar,
                  pale,
                ),
                {
                  key: "middle",
                },
              ),
            ],
      ),
      ...part(
        "egg",
        eggAt === undefined
          ? []
          : [
              dots([[eggAt[0], eggAt[1], 0.13]], HUES.granulosa, {
                key: "cells",
              }),
              // Its clear coat (zona pellucida) round it, and the egg in that.
              dots([[eggAt[0], eggAt[1], 0.0875]], HUES.eggEdge, {
                key: "shell",
              }),
              dots([[eggAt[0], eggAt[1], 0.08]], HUES.egg, { key: "body" }),
            ],
        1 - eased(gone, EGG_LIVES - 0.1, EGG_LIVES + 0.3),
      ),
      ...chart,
    ],
    anchors: {
      opening: spoke(DOMINANT, (follicleAt(OVULATION) / 2) * MM, OPENS),
      cavityTop: [WOMB, TOP - (liningAt(day) / 2) * MM],
      chartNow: [xOf(day), CHART.y1 + 0.1],
    },
  };
}

export const drawCycle = (b: CycleBuild): Element[] => [
  group(
    { key: "cycle", trueColor: true, scaleWidth: true },
    lined(
      drawing(b).els,
      b.outline,
      ["uterus", "ovary", "fallopianTube"],
      ["body"],
    ),
  ),
];

export const CYCLE_BOUNDS: readonly [number, number, number, number] = [
  WOMB - 1.65,
  -2.95,
  CHART.x1 + 0.2,
  3.1,
];

// ----- The component ----------------------------------------------------------------------

const props = z.object({
  /** A cycle by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The day: 1, the first of bleeding, through 14, when the egg is let go, to 28; past 29 the next cycle goes on. */
  day: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CycleBuild {
  if (p.day < 1) {
    throw new RenderError(
      `"day" counts from 1, the first day of bleeding, not ${p.day}`,
      "day",
    );
  }
  return {
    day: dayOf(p.day),
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const cycleBuild = (given: Record<string, unknown>): CycleBuild =>
  buildOf(props.parse(given));

export const MenstrualCycle = component({
  describe:
    "The menstrual cycle, day by day. The uterus cut open, its lining shed in the period and grown again; an ovary whose follicles grow until one lets its egg go on day 14 and becomes the corpus luteum; the fallopian tube the egg enters; and a chart of the hormones, estradiol, progesterone, LH and FSH, and of the lining's thickness over 28 days.",
  props,
  presets: "asset",
  render: (p: Props) => drawCycle(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      blood: `the period is over: give "day" 1 to ${BLEEDING}`,
      follicle: `it has opened, and is the corpus luteum now: give "day" under ${OVULATION}`,
      otherFollicles: `they have given up: give "day" under 9`,
      corpusLuteum: `the follicle hasn't opened: give "day" ${OVULATION} or more`,
      egg: `it lives a day: give "day" up to ${OVULATION + EGG_LIVES}`,
      scar: `last cycle's corpus luteum has gone: give "day" under 8`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => CYCLE_BOUNDS,
});
