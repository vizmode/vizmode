/**
 * What an eye without a lens, or with one, gives its owner of one scene:
 * the scene, 100 degrees wide and 70 high, and the scene as cells that
 * each take in so many degrees of it tell it. It is worked out, not
 * blurred by eye: each cell's tone is the mean, in light and not in ink,
 * of the part of the scene it takes in.
 */

import type { RGBA } from "./color.ts";
import { formatColor, parseColor } from "./color.ts";
import { dots, facets, strokes } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { insidePolygon } from "./tube.ts";

/** Half the scene's width and height, in degrees. */
export const WIDE = 50;
export const HIGH = 35;

// ----- The scene --------------------------------------------------------------------------

export const WATER = ["#c9ecee", "#6fb4c4", "#2c6680"] as const;
const SUN: Vec = [-30, 37];
const HUES = {
  rock: "#35383f",
  rockLit: "#565b63",
  sand: "#b7a67c",
  sandLow: "#8d7e5c",
  weed: "#3f6b45",
  back: "#33404f",
  belly: "#e6e3d6",
  fin: "#273240",
  stripe: "#1d2733",
  eye: "#f4c542",
  small: "#e9eef0",
} as const;

const SAND = through(
  [
    [-60, -23],
    [-38, -25],
    [-15, -22.5],
    [8, -25],
    [30, -23],
    [60, -24],
  ],
  8,
);
const ROCK = through(
  [
    [27, -40],
    [27, -22],
    [31, -8],
    [30, 5],
    [36, 15],
    [43, 19],
    [52, 23],
    [70, 24],
    [70, -40],
  ],
  6,
  true,
);
const LEDGE = through(
  [
    [36, 15],
    [43, 19],
    [52, 23],
    [70, 24],
    [70, 17],
    [50, 15],
    [41, 12],
  ],
  6,
  true,
);
const WEED = [-46, -42, -37].map((u, i): Vec[] => {
  const tall = [36, 27, 19][i]!;
  const spine = (t: number): Vec => [
    u + 2.4 * libm.sin(5 * t + 1.7 * i) * t,
    -27 + tall * t,
  ];
  const at = Array.from({ length: 15 }, (_, k) => k / 14);
  const half = (t: number): number =>
    1.7 * libm.sin(Math.PI * (0.12 + 0.88 * t));
  return [
    ...at.map((t): Vec => [spine(t)[0] - half(t), spine(t)[1]]),
    ...at.toReversed().map((t): Vec => [spine(t)[0] + half(t), spine(t)[1]]),
  ];
});
/** The fish at its middle: a hunter side on, its head to the left. */
const BODY = through(
  [
    [-25, 0.5],
    [-20, 6],
    [-10, 10.5],
    [2, 10],
    [12, 5],
    [19, 2],
    [19, -2],
    [11, -5],
    [0, -9],
    [-11, -9],
    [-20, -5],
  ],
  8,
  true,
);
const BELLY = through(
  [
    [-23.5, -1.5],
    [-12, -2.5],
    [2, -2.5],
    [18, -1],
    [11, -4.8],
    [0, -8.7],
    [-11, -8.7],
    [-20, -4.8],
  ],
  8,
  true,
);
const TAIL: Vec[] = [
  [17, 1.8],
  [23, 7],
  [28, 11],
  [26, 4],
  [25, 0],
  [26, -4],
  [28, -11],
  [23, -7],
  [17, -1.8],
];
const FINS: Vec[][] = [
  through(
    [
      [-11, 10],
      [-5, 16.5],
      [3, 15],
      [10, 9.5],
      [10, 6],
      [0, 9.5],
    ],
    6,
    true,
  ),
  through(
    [
      [-4, -8.5],
      [2, -15],
      [6, -13.5],
      [6, -6.5],
    ],
    6,
    true,
  ),
];
const STRIPES: Vec[][] = [-7, -1, 5, 11].map((u, i) => {
  const top = [10, 9.4, 7.4, 4.6][i]!;
  return [
    [u - 0.9, top],
    [u + 1.1, top - 0.4],
    [u + 0.5, -1.5],
    [u - 0.4, -1.5],
  ];
});
const EYE: Vec = [-17.5, 3];
const SMALL: readonly Vec[] = [
  [9, 25],
  [14, 27.5],
  [16, 23],
  [21, 25.5],
  [24, 29],
  [19, 30],
];
const minnow = ([u, v]: Vec): Vec[] => [
  [u - 1.5, v],
  [u - 0.5, v + 0.55],
  [u + 0.7, v + 0.1],
  [u + 1.5, v + 0.6],
  [u + 1.3, v],
  [u + 1.5, v - 0.6],
  [u + 0.7, v - 0.1],
  [u - 0.5, v - 0.5],
];

/** The scene as it is, in degrees from its middle. */
export const outlook = (): Element[] => [
  path(P.rect(-WIDE, -HIGH, 2 * WIDE, 2 * HIGH), {
    key: "water",
    fill: {
      gradient: "linear",
      from: [0, HIGH],
      to: [0, -HIGH],
      stops: [...WATER],
    },
    stroke: null,
  }),
  path(P.circle(SUN[0], SUN[1], 30), {
    key: "sunlight",
    fill: {
      gradient: "radial",
      center: SUN,
      radius: 30,
      stops: ["rgba(255, 250, 214, 0.95)", "rgba(255, 250, 214, 0)"],
    },
    stroke: null,
  }),
  facets(SMALL.map(minnow), HUES.small, { key: "minnows" }),
  facets([ROCK], HUES.rock, { key: "rock" }),
  facets([LEDGE], HUES.rockLit, { key: "ledge" }),
  facets([[...SAND, [60, -50], [-60, -50]]], HUES.sand, { key: "sand" }),
  facets(WEED, HUES.weed, { key: "weed" }),
  group({ key: "hunter" }, [
    facets(FINS, HUES.fin, { key: "fins" }),
    facets([TAIL], HUES.fin, { key: "tail" }),
    facets([BODY], HUES.back, { key: "body" }),
    facets([BELLY], HUES.belly, { key: "belly" }),
    facets(STRIPES, HUES.stripe, { key: "stripes" }),
    strokes(
      [
        [
          [-11.5, 5],
          [-10.2, 0],
          [-12, -4.5],
        ],
        [
          [-24.6, 0],
          [-21.5, -1.2],
          [-19.5, -1],
        ],
      ],
      HUES.stripe,
      0.5,
      { key: "gill" },
    ),
    dots([[EYE[0], EYE[1], 1.7]], HUES.eye, { key: "gold" }),
    dots([[EYE[0], EYE[1], 0.9]], "#14181d", { key: "dark" }),
  ]),
];

// ----- The same scene, measured ------------------------------------------------------------

type RGB = readonly [number, number, number];
const toLight = (v: number): number =>
  v <= 0.04045 ? v / 12.92 : libm.pow((v + 0.055) / 1.055, 2.4);
const toInk = (v: number): number =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * libm.pow(v, 1 / 2.4) - 0.055;
const light = (color: string): RGB => {
  const [r, g, b] = parseColor(color);
  return [toLight(r), toLight(g), toLight(b)];
};
const between = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Degrees between the points the scene is measured at. */
const STEP = 1.25;
const COLS = Math.round((2 * WIDE) / STEP) + 1;
const ROWS = Math.round((2 * HIGH) / STEP) + 1;

let measured: Float64Array | undefined;
/** The light from each point of the scene: rows from the top, three to a point. */
function scene(): Float64Array {
  if (measured !== undefined) {
    return measured;
  }
  const water = WATER.map(light) as [RGB, RGB, RGB];
  const sun = light("#fffad6");
  const over: [Vec[], RGB][] = [
    ...SMALL.map((p): [Vec[], RGB] => [minnow(p), light(HUES.small)]),
    [ROCK, light(HUES.rock)],
    [LEDGE, light(HUES.rockLit)],
    [[...SAND, [60, -50], [-60, -50]], light(HUES.sand)],
    ...WEED.map((l): [Vec[], RGB] => [l, light(HUES.weed)]),
    ...FINS.map((l): [Vec[], RGB] => [l, light(HUES.fin)]),
    [TAIL, light(HUES.fin)],
    [BODY, light(HUES.back)],
    [BELLY, light(HUES.belly)],
    ...STRIPES.map((l): [Vec[], RGB] => [l, light(HUES.stripe)]),
  ];
  // Each shape with the box it stands in, looked at first, as most points are outside it.
  const shapes = over.map(([loop, color]) => {
    const [us, vs] = [loop.map((p) => p[0]), loop.map((p) => p[1])];
    return {
      loop,
      color,
      box: [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)],
    } as const;
  });
  const out = new Float64Array(COLS * ROWS * 3);
  // Four looks to a point, so a thin thing counts for its share.
  const looks: readonly Vec[] = [
    [-0.25, -0.25],
    [0.25, -0.25],
    [-0.25, 0.25],
    [0.25, 0.25],
  ];
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      for (const [du, dv] of looks) {
        const p: Vec = [-WIDE + (i + du) * STEP, HIGH - (j + dv) * STEP];
        const down = clamp((HIGH - p[1]) / (2 * HIGH));
        let c =
          down < 0.5
            ? between(water[0], water[1], 2 * down)
            : between(water[1], water[2], 2 * down - 1);
        const far = Math.hypot(p[0] - SUN[0], p[1] - SUN[1]) / 30;
        c = between(c, sun, 0.95 * clamp(1 - far));
        for (const { loop, color, box } of shapes) {
          if (
            p[0] >= box[0] &&
            p[0] <= box[2] &&
            p[1] >= box[1] &&
            p[1] <= box[3] &&
            insidePolygon(loop, p)
          ) {
            c = color;
          }
        }
        const eye = Math.hypot(p[0] - EYE[0], p[1] - EYE[1]);
        if (eye < 1.7) {
          c = light(eye < 0.9 ? "#14181d" : HUES.eye);
        }
        for (let k = 0; k < 3; k++) {
          out[3 * (j * COLS + i) + k]! += c[k]! / looks.length;
        }
      }
    }
  }
  measured = out;
  return out;
}

/** One pass along rows or columns: each point the mean of those round it, weighted by a bell. */
function spread(
  from: Float64Array,
  sigma: number,
  tall: boolean,
): Float64Array {
  const s = sigma / STEP;
  const reach = Math.ceil(3 * s);
  const bell = Array.from({ length: reach + 1 }, (_, d) =>
    libm.exp((-d * d) / (2 * s * s)),
  );
  const whole = bell.reduce((a, b, d) => a + (d === 0 ? b : 2 * b), 0);
  const out = new Float64Array(from.length);
  const [n, lines] = tall ? [ROWS, COLS] : [COLS, ROWS];
  const at = (line: number, i: number): number =>
    3 * (tall ? i * COLS + line : line * COLS + i);
  for (let line = 0; line < lines; line++) {
    for (let i = 0; i < n; i++) {
      for (let d = -reach; d <= reach; d++) {
        const q = at(line, clamp(i + d, 0, n - 1));
        const w = bell[Math.abs(d)]! / whole;
        for (let k = 0; k < 3; k++) {
          out[at(line, i) + k]! += w * from[q + k]!;
        }
      }
    }
  }
  return out;
}

/** The widths the scene is spread to, each the last by a set ratio; one between two is mixed. */
const LEAST = 0.6;
const RATIO = 1.25;
const spreads = new Map<number, Float64Array>();
function spreadTo(level: number): Float64Array {
  let all = spreads.get(level);
  if (all === undefined) {
    const sigma = LEAST * libm.pow(RATIO, level);
    all = spread(spread(scene(), sigma, false), sigma, true);
    spreads.set(level, all);
  }
  return all;
}

/**
 * The scene's light as a cell that takes in `takes` degrees of it, and
 * looks `p` from its middle, tells it. A cell takes in a round patch;
 * the bell it is weighed by here is as wide as that patch on the whole,
 * a quarter of it either side.
 */
function told(takes: number): (p: Vec) => RGB {
  const sigma = Math.max(LEAST, takes / 4);
  const level = libm.log(sigma / LEAST) / libm.log(RATIO);
  const low = Math.floor(level);
  const [a, b] = [spreadTo(low), spreadTo(low + 1)];
  return ([u, v]) => {
    const x = clamp((u + WIDE) / STEP, 0, COLS - 1.001);
    const y = clamp((HIGH - v) / STEP, 0, ROWS - 1.001);
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const one = (from: Float64Array, k: number): number => {
      const q = (di: number, dj: number): number =>
        from[3 * ((j + dj) * COLS + i + di) + k]!;
      return lerp(
        lerp(q(0, 0), q(1, 0), x - i),
        lerp(q(0, 1), q(1, 1), x - i),
        y - j,
      );
    };
    const each = (k: number): number => lerp(one(a, k), one(b, k), level - low);
    return [each(0), each(1), each(2)];
  };
}

/** Rows and columns the told picture is drawn in. */
const LINES = 96;
const STOPS = 35;

/** An eye's way of seeing, all that its picture depends on. */
export interface Sight {
  /** How many degrees across one cell takes in. */
  readonly takes: number;
  /** How far the cells look different ways: 0 all one way, 1 each its own part of the scene. */
  readonly spread: number;
}

/** The tone at a place of the picture, as light, for a test to measure. */
export const tellsAt = (s: Sight, [u, v]: Vec): RGB =>
  told(s.takes)([s.spread * u, s.spread * v]);

/** What the eye tells of the scene, in degrees from its middle. */
export function telling(s: Sight): Element[] {
  // Past the finest the scene is measured to, it is drawn as it is.
  const coarse = clamp((s.takes / 4 - 0.25) / 0.4);
  const at = coarse > 0.01 ? told(s.takes) : undefined;
  const tall = (2 * HIGH) / LINES;
  return [
    ...(at === undefined
      ? []
      : [
          group(
            { key: "cells" },
            Array.from({ length: LINES }, (_, j) => {
              const v = HIGH - (j + 0.5) * tall;
              const stops = Array.from({ length: STOPS }, (_s, i) => {
                const t = i / (STOPS - 1);
                const [r, g, b] = at([
                  s.spread * lerp(-WIDE, WIDE, t),
                  s.spread * v,
                ]);
                const c: RGBA = [toInk(r), toInk(g), toInk(b), 1];
                return [t, formatColor(c)] as const;
              });
              // Each line runs on to the foot, under all the next ones, so
              // no gap shows between them however small they are drawn.
              return path(P.rect(-WIDE, -HIGH, 2 * WIDE, 2 * HIGH - j * tall), {
                key: `row${j}`,
                fill: {
                  gradient: "linear",
                  from: [-WIDE, 0],
                  to: [WIDE, 0],
                  stops,
                },
                stroke: null,
              });
            }),
          ),
        ]),
    ...(coarse < 0.99
      ? [
          group(
            { key: "sharp", ...(coarse > 0.01 ? { opacity: 1 - coarse } : {}) },
            outlook(),
          ),
        ]
      : []),
  ];
}
