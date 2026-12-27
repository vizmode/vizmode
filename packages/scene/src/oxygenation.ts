/**
 * How photosynthesis changed Earth: a coast cut open, from 3,400 million
 * years ago to today, a lens on what makes food from light there and
 * another on a hundred molecules of the air, over a chart of how much
 * oxygen the air has held through Earth's whole time (notebooks/assets.md,
 * "the history of life"). "course" counts six moments. How much oxygen
 * there was is known only within bounds, so the chart is a band, and the
 * lens draws the least for sure and the rest as rings.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  boxOutline,
  darker,
  dots,
  facets,
  hoops,
  lighter,
  putAll,
  ribbon,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, EARTH, INK, lines, onStrip, strip, word } from "./deep-time.ts";
import type { Strip } from "./deep-time.ts";
import { silhouetteOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import * as A from "./fossil-animals.ts";
import type { Vec } from "./geometry.ts";
import { lerp, smoothstep, window } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/** The moment each count of "course" rests at, in millions of years ago. */
export const MOMENTS = [3400, 2700, 2300, 1000, 560, 0] as const;
export const LAST = MOMENTS.length - 1;

export function dateAt(course: number): number {
  const i = Math.min(LAST - 1, Math.floor(course));
  return lerp(MOMENTS[i]!, MOMENTS[i + 1]!, course - i);
}
const courseOf = (ma: number): number => {
  const i = Math.min(
    LAST - 1,
    Math.max(
      0,
      MOMENTS.findLastIndex((m) => m >= ma),
    ),
  );
  return i + (MOMENTS[i]! - ma) / (MOMENTS[i]! - MOMENTS[i + 1]!);
};

/** Oxygen's share of today's air (Geological history of oxygen). */
export const TODAY = 0.21;

/**
 * The least and the most oxygen the air is thought to have held, as a
 * share of today's, by date in millions of years ago, and by a steady
 * factor between dates. Before the Great Oxidation under a
 * hundred-thousandth, with no least known; after it a thousandth to a
 * tenth (Planavsky and others 2021); 1 to 18% by 800; 2 to 11% of the
 * air from the Cambrian to the middle Ordovician, near today's in the
 * Devonian, a peak near 35% in the Carboniferous and Permian, and 15 to
 * 25% since the dinosaurs' end (Geological history of oxygen).
 */
export const LEVEL: readonly (readonly [number, number, number])[] = [
  [EARTH, 1e-7, 1e-5],
  [2460, 1e-7, 1e-5],
  [2330, 1e-3, 1e-1],
  [900, 1e-3, 1e-1],
  [800, 0.01, 0.18],
  [545, 0.01, 0.18],
  [530, 0.095, 0.52],
  [458, 0.095, 0.52],
  [440, 0.45, 0.8],
  [390, 0.7, 1.05],
  [300, 1.2, 1.67],
  [255, 1.2, 1.55],
  [245, 0.7, 1.1],
  [66, 0.75, 1.2],
  [5, 0.95, 1.05],
  [0, 1, 1],
];

/** The bounds at a date, as shares of today's. */
export function levelAt(ma: number): readonly [number, number] {
  const i = Math.max(
    0,
    Math.min(
      LEVEL.length - 2,
      LEVEL.findLastIndex(([d]) => d >= ma),
    ),
  );
  const [a, b] = [LEVEL[i]!, LEVEL[i + 1]!];
  const u = (a[0] - ma) / (a[0] - b[0]);
  const at = (k: 1 | 2): number =>
    libm.exp(lerp(libm.log(a[k]), libm.log(b[k]), u));
  return [at(1), at(2)];
}

/** Oxygen molecules in a hundred of air: those there for sure, and the most there may be. */
export const inHundred = (ma: number): readonly [number, number] => {
  const [lo, hi] = levelAt(ma);
  return [Math.round(100 * TODAY * lo), Math.round(100 * TODAY * hi)];
};

/** The share in words: "about 21%", "0.02 to 2%", "almost none". */
export function shareSaid(ma: number): string {
  const [lo, hi] = levelAt(ma).map((x) => 100 * TODAY * x);
  if (hi! < 0.01) {
    return "almost none";
  }
  const say = (x: number): string =>
    x >= 1 ? `${Math.round(x)}` : `${Number(x.toPrecision(1))}`;
  return say(lo!) === say(hi!) ? `${say(hi!)}%` : `${say(lo!)} to ${say(hi!)}%`;
}

// ----- The place ----------------------------------------------------------------------------------

const W = 6.4;
const TOP = 4.35;
const SEA = 1.75;
const SUN: Vec = [-4.72, 3.78];
const FLOOR = -0.75;
const PANEL = P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18);

const HUES = {
  hazeHigh: "#c98d62",
  hazeLow: "#e6bd8c",
  skyHigh: "#7db4dc",
  skyLow: "#c7e4ee",
  ironSea: "#6d9c7c",
  ironDeep: "#4e7a63",
  sea: "#5fa9c4",
  seaDeep: "#3f7fa5",
  rock: "#8d8078",
  redBed: "#b4573a",
  soil: "#7a5a40",
  silt: "#b8a98f",
  mud: "#9c8b74",
  band: "#8f2f22",
  chert: "#c9b3a4",
  iron: "#33513f",
  rust: "#c4602c",
  O: "#e2554a",
  H: "#93a9b8",
  S: "#e8c93f",
  N: "#7f93b8",
  purple: "#a5619a",
  cyan: "#3f9a86",
  green: "#5da04a",
  light: "#ffe08a",
  sun: "#ffcf4d",
} as const;

/** The ground's line, from the land down the shelf to the deep. */
const GROUND: readonly Vec[] = through(
  [
    [-8, 3.05],
    [-6.5, 2.95],
    [-5.4, 2.8],
    [-4.3, 2.55],
    [-3.4, 2.05],
    [-2.7, 1.55],
    [-1.8, 1.2],
    [-0.4, 1.05],
    [0.9, 0.9],
    [1.9, 0.55],
    [2.9, 0.22],
    [4.2, 0.12],
    [6.5, 0.1],
    [8.6, 0.1],
  ],
  8,
);
const groundAt = (x: number): number => {
  const i = Math.max(
    1,
    GROUND.findIndex((p) => p[0] >= x),
  );
  const [a, b] = [GROUND[i - 1]!, GROUND[i]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1));
};
const along = (a: number, b: number, n = 40): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const x = lerp(a, b, i / (n - 1));
    return [x, groundAt(x)];
  });
/** A layer laid on the ground's line and down, from `up` to `down` under it. */
const layer = (a: number, b: number, up: number, down: number): Vec[] => {
  const line = along(a, b);
  const thin = (i: number): number =>
    smoothstep(
      Math.min(1, (4.5 * Math.min(i, line.length - 1 - i)) / line.length),
    );
  return [
    ...line.map(([x, y], i): Vec => [x, y - up * thin(i)]),
    ...line.map(([x, y], i): Vec => [x, y - down * thin(i)]).reverse(),
  ];
};

/** The iron's bands, laid one on another, and when they stop. */
const BANDS = 7;
const ENDS = courseOf(1850);
/** How many bands are laid at a count, and how deep they are buried since. */
export const bandsAt = (course: number): number =>
  Math.floor(1e-6 + BANDS * window(course, 0.45, ENDS - 0.03, "linear"));
const buried = (course: number): number =>
  0.24 * window(course, ENDS, 4.2, "linear");

const DOMES = [
  { x: -2.15, r: 0.2, stays: false },
  { x: -1.72, r: 0.3, stays: true },
  { x: -1.2, r: 0.26, stays: false },
  { x: -0.72, r: 0.34, stays: false },
  { x: -0.12, r: 0.3, stays: true },
  { x: 0.38, r: 0.24, stays: false },
  { x: 0.78, r: 0.19, stays: false },
] as const;
const domeSize = (course: number): number =>
  lerp(0.62, 1, window(course, 0, 1));

function dome(x: number, r: number, k: number): Element[] {
  const y = groundAt(x) - 0.04;
  const shape = (s: number): Vec[] => [
    [x - 0.92 * r * k * s, y],
    [x - r * k * s, y + 0.55 * r * k * s],
    [x - 0.6 * r * k * s, y + 1.35 * r * k * s],
    [x, y + 1.62 * r * k * s],
    [x + 0.6 * r * k * s, y + 1.35 * r * k * s],
    [x + r * k * s, y + 0.55 * r * k * s],
    [x + 0.92 * r * k * s, y],
  ];
  return [
    soft([shape(1.06)], "#4f8a6b", { key: "mat" }),
    soft([shape(0.92)], "#b59f82", { key: "stone" }),
    strokes(
      [0.72, 0.5, 0.28].map((s) => shape(s)),
      "#8a7459",
      0.022,
    ),
  ];
}

// ----- Molecules --------------------------------------------------------------------------------------

type Mol = readonly [number, number, number];
const o2 = (all: readonly Mol[], r: number): Element =>
  dots(
    all.flatMap(([x, y, a]) =>
      [-1, 1].map((s): [number, number, number] => [
        x + 0.82 * r * s * libm.cos(a),
        y + 0.82 * r * s * libm.sin(a),
        r,
      ]),
    ),
    HUES.O,
    { key: "o2" },
  );
/** Water, or hydrogen sulfide: one atom with two of hydrogen. */
const bent = (all: readonly Mol[], r: number, color: string): Element[] => [
  dots(
    all.flatMap(([x, y, a]) =>
      [-0.9, 0.9].map((s): [number, number, number] => [
        x + 1.05 * r * libm.cos(a + s),
        y + 1.05 * r * libm.sin(a + s),
        0.62 * r,
      ]),
    ),
    HUES.H,
  ),
  dots(
    all.map(([x, y]) => [x, y, r] as const),
    color,
  ),
];

// ----- The lens on what lives by light ------------------------------------------------------------------

const LENS = { at: [1.95, 3.08] as Vec, r: 1.12 };
const AIR = { at: [5.05, 3.22] as Vec, r: 0.98 };

const rim = (at: Vec, r: number): Element =>
  circle(r, { at, fill: null, stroke: "#46606b", width: 0.055, key: "rim" });

/** Arrows of light coming in, and what goes in and comes out. */
function traffic(
  taken: readonly Element[],
  given: readonly Element[],
): Element[] {
  const [x, y] = LENS.at;
  const ray = (dx: number): Vec[] =>
    Array.from({ length: 9 }, (_, i): Vec => {
      const u = i / 8;
      return [
        x - 0.66 + dx + 0.27 * u + 0.035 * libm.sin(u * 13),
        y + 0.74 + 0.4 * dx - 0.36 * u + 0.035 * libm.sin(u * 13),
      ];
    });
  return [
    strokes([ray(0), ray(0.22)], "#e0a92e", 0.045, { key: "light" }),
    ...taken,
    ...given,
  ];
}

function purples(): Element[] {
  const [x, y] = LENS.at;
  const rods = [
    [x - 0.28, y - 0.1, 0.5],
    [x + 0.32, y + 0.2, -0.3],
    [x + 0.22, y - 0.42, 0.15],
  ] as const;
  return [
    soft(
      rods.map(([a, b, t]) =>
        putAll(
          ribbon(
            [
              [-0.24, 0],
              [0, 0],
              [0.24, 0],
            ],
            () => 0.15,
          ),
          [a, b],
          t,
        ),
      ),
      HUES.purple,
    ),
    strokes(
      rods.flatMap(([a, b, t]) =>
        [-0.07, 0.07].map((d) =>
          putAll(
            [
              [-0.24, d],
              [0, d * 1.2],
              [0.24, d],
            ],
            [a, b],
            t,
          ),
        ),
      ),
      lighter(HUES.purple, 0.12),
      0.028,
    ),
  ];
}

const FILAMENT = (() => {
  const [x, y] = LENS.at;
  return Array.from({ length: 8 }, (_, i): Vec => [
    x - 0.8 + 0.225 * i,
    y - 0.1 + 0.16 * libm.sin(0.85 * i),
  ]);
})();
const filament = (): Element[] => [
  soft(
    FILAMENT.map((p, i) =>
      putAll(roundOutline(0.135, 0.17, 0.02, 14), p, 0.12 * libm.cos(i)),
    ),
    HUES.cyan,
  ),
  strokes(
    FILAMENT.flatMap((p) =>
      [0.055, 0.1].map((r) =>
        Array.from({ length: 10 }, (_, k): Vec => {
          const a = (k / 9) * TAU;
          return [p[0] + r * libm.cos(a), p[1] + 1.25 * r * libm.sin(a)];
        }),
      ),
    ),
    lighter(HUES.cyan, 0.14),
    0.016,
  ),
];

/** A cell's chloroplast: green, with its stacks. */
const chloroplast = (p: Vec, a: number, k = 1): Element[] => [
  soft([oval(p, 0.17 * k, 0.095 * k, 14, a)], HUES.green),
  strokes(
    [-0.09, -0.03, 0.03, 0.09].map((d) =>
      putAll(
        [
          [d * k, -0.05 * k],
          [d * k, 0.05 * k],
        ],
        p,
        a,
      ),
    ),
    darker(HUES.green, 0.13),
    0.028 * k,
  ),
];

/** An alga's cell: a nucleus, and a chloroplast that was a cyanobacterium. */
function alga(): Element[] {
  const [x, y] = LENS.at;
  return [
    soft(
      [putAll(roundOutline(0.68, 0.56, 0.03, 30), [x + 0.02, y - 0.08], 0)],
      "#cfe2b4",
    ),
    soft([oval([x - 0.22, y + 0.02], 0.19, 0.18, 18)], "#8f77b0"),
    dots([[x - 0.2, y + 0.04, 0.065]], "#6a5290"),
    group({ key: "chloroplasts" }, [
      ...chloroplast([x + 0.24, y + 0.18], 0.5, 1.15),
      ...chloroplast([x + 0.32, y - 0.2], -0.5, 1.15),
      ...chloroplast([x - 0.12, y - 0.36], 0.1, 1.15),
    ]),
  ];
}

/** A leaf's cell, walled, its chloroplasts round its edge. */
function leafCell(): Element[] {
  const [x, y] = LENS.at;
  const c: Vec = [x + 0.06, y - 0.16];
  const around = [
    [-0.4, 0.27, 0],
    [0.01, 0.3, 0],
    [0.42, 0.25, 0.1],
    [0.51, -0.06, 1.5],
    [0.34, -0.31, 0],
    [-0.07, -0.32, 0],
    [-0.43, -0.27, 0.1],
  ] as const;
  return [
    soft([putAll(boxOutline(0.72, 0.5, 40), c, 0)], "#8fb56a"),
    soft([putAll(boxOutline(0.665, 0.445, 40), c, 0)], "#dcebc0"),
    soft([putAll(boxOutline(0.38, 0.18, 30), c, 0)], "#c4e2ea"),
    dots([[c[0] - 0.55, c[1] + 0.02, 0.105]], "#8f77b0"),
    group(
      { key: "chloroplasts" },
      around.flatMap(([dx, dy, a]) =>
        chloroplast([c[0] + dx, c[1] + dy], a, 0.92),
      ),
    ),
  ];
}

/** Where the lens looks: a dome, the seaweed, then a tree's leaves. */
const DOME_TOP: Vec = [-0.12, groundAt(-0.12) + 0.42];
const WEED: Vec = [1.27, 1.2];
const LEAF: Vec = [-3.62, groundAt(-3.62) + 0.72];

function pointer(to: Vec): Element {
  const [x, y] = LENS.at;
  const a = libm.atan2(to[1] - y, to[0] - x);
  return facets(
    [[to, spoke(LENS.at, LENS.r, a - 0.5), spoke(LENS.at, LENS.r, a + 0.5)]],
    "#f6f1e2",
    { key: "pointer", opacity: 0.4 },
  );
}

// ----- Plants ------------------------------------------------------------------------------------------------

function broadleaf(p: Vec, k: number): Element[] {
  const at = ([x, y]: Vec): Vec => [p[0] + k * x, p[1] + k * y];
  return [
    soft(
      [
        ribbon(
          [at([0, -0.05]), at([0.02, 0.25]), at([0, 0.55])],
          (u) => k * lerp(0.05, 0.03, u),
        ),
      ],
      "#6e4f38",
    ),
    soft(
      [
        oval(at([-0.18, 0.62]), 0.22 * k, 0.18 * k, 14),
        oval(at([0.2, 0.64]), 0.21 * k, 0.17 * k, 14),
      ],
      "#4b8a3e",
    ),
    soft([oval(at([0, 0.78]), 0.27 * k, 0.22 * k, 16)], "#5fa04c"),
    soft([oval(at([-0.05, 0.85]), 0.14 * k, 0.09 * k, 12)], "#7cb862"),
  ];
}
function conifer(p: Vec, k: number): Element[] {
  const at = ([x, y]: Vec): Vec => [p[0] + k * x, p[1] + k * y];
  return [
    strokes([[at([0, -0.04]), at([0, 0.3])]], "#6e4f38", 0.07 * k),
    ...[0, 1, 2].map((i) =>
      facets(
        [
          [
            at([-0.26 + 0.06 * i, 0.2 + 0.24 * i]),
            at([0.26 - 0.06 * i, 0.2 + 0.24 * i]),
            at([0, 0.62 + 0.24 * i]),
          ],
        ],
        i % 2 === 0 ? "#3f7a4a" : "#4c8a55",
      ),
    ),
  ];
}
/** The seaweed's blades, each from the shelf up. */
const BLADES = [1.02, 1.13, 1.24, 1.35, 1.46, 1.57].map((x, i): Vec[] => {
  const y = groundAt(x) - 0.02;
  const tall = 0.34 + 0.16 * hashed(i, 3);
  return [
    [x, y],
    [x + 0.06, y + 0.4 * tall],
    [x - 0.03, y + 0.75 * tall],
    [x + 0.05, y + tall],
  ];
});
const seaweed = (): Element =>
  strokes(BLADES, "#4d9a4a", 0.055, { key: "blades" });

// ----- The coast ----------------------------------------------------------------------------------------------

/** How far cyanobacteria, which split water, have come by a count. */
const waterSplit = (c: number): number => window(c, 0.3, 0.75);
/** How far algae have come by a count. */
const algaeThere = (c: number): number => window(c, 2.55, 2.9);
/** How far leaves have come by a count. */
const leavesThere = (c: number): number => window(c, 4.35, 4.7);
/** What moves along a path, spread over it, and further on as the counts pass. */
const stream = (n: number, course: number, salt: number): number[] =>
  Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n + 1.0 * course + 0.13 * hashed(i, salt);
    return u - Math.floor(u);
  });

function coast(course: number): Element[] {
  const c = course;
  const clear = window(c, 1.45, 1.95);
  const surface = window(c, 1.5, 2);
  const deepBlue = window(c, 3.45, 3.95);
  const reds = window(c, 1.6, 1.98);
  const green = window(c, courseOf(470), courseOf(360));
  const water = waterSplit(c);
  const algal = algaeThere(c);
  const leafy = leavesThere(c);
  const laid = bandsAt(c);
  const bury = buried(c);

  // Oxygen from the domes, and later from the seaweed and the trees too.
  const free = window(c, 1.5, 1.95);
  // Until the air holds any it drifts out to sea, where the iron takes it.
  const rise = (n: number, salt: number, from: readonly Vec[], lean = 0) =>
    stream(n, c, salt).map((u, i): Mol => {
      const [x0, y0] = from[i % from.length]!;
      const a = TAU * hashed(i, salt + 4);
      const out = lean * u + 2.1 * u * (1 - free);
      const x = x0 + 0.16 * (hashed(i, salt + 2) - 0.5) + out;
      const under = SEA - 0.16 - 0.35 * u * hashed(i, salt + 6);
      return [
        x + 0.1 * libm.sin(9 * u + a),
        lerp(y0, lerp(under, TOP - 0.45, free), u),
        a,
      ];
    });
  const domeTops = [1, 3, 4].map((i): Vec => {
    const { x } = DOMES[i]!;
    return [x, Math.min(groundAt(x) + 0.55, SEA - 0.12)];
  });
  // Iron in the water, less as it rusts out: gone from the shallows first.
  const iron = Array.from({ length: 46 }, (_, i): Mol => {
    const x = lerp(-2.0, 6.25, (i * 0.618034) % 1);
    const low = groundAt(x) + 0.12;
    return [x, lerp(low, SEA - 0.12, hashed(i, 13)), hashed(i, 17)];
  }).filter(([x, y, h]) => {
    const share = lerp(1, 0.6, window(c, 0.5, 1)) * (1 - 0.35 * surface);
    const shallow = y > 0.85 || x < 1.9;
    return (
      h < share * (1 - deepBlue) &&
      (surface < 0.5 || !shallow) &&
      !DOMES.some((d) => Math.abs(x - d.x) < d.r && y < groundAt(d.x) + 0.55)
    );
  });
  const rusting = water * (1 - window(c, ENDS - 0.12, ENDS));
  const rust = stream(16, c, 23).map((u, i): [number, number, number] => {
    const x = lerp(0.4, 5.9, hashed(i, 29)) + 0.25 * u;
    return [x, lerp(SEA - 0.2, groundAt(x) + 0.06, u), 0.045];
  });

  const domes = DOMES.flatMap((d, i) =>
    part(
      `${i}`,
      dome(d.x, d.r, domeSize(c)),
      d.stays ? 1 : 1 - window(c, 4.1 + 0.04 * i, 4.35 + 0.04 * i),
    ),
  );

  return [
    group({ key: "scene", clip: PANEL }, [
      ...part("sky", [
        path(P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18), {
          key: "air",
          fill: {
            gradient: "linear",
            from: [0, TOP],
            to: [0, SEA],
            stops: [
              mix(HUES.hazeHigh, HUES.skyHigh, clear),
              mix(HUES.hazeLow, HUES.skyLow, clear),
            ],
          },
          stroke: null,
        }),
      ]),
      ...part("sun", [
        dots([[...SUN, 0.31]], mix("#f2b45c", HUES.sun, clear), {
          key: "disk",
        }),
        strokes(
          Array.from({ length: 12 }, (_, i): Vec[] => {
            const a = (i / 12) * TAU;
            return [spoke(SUN, 0.39, a), spoke(SUN, 0.49, a)];
          }),
          mix("#f2b45c", HUES.sun, clear),
          0.045,
          { key: "rays" },
        ),
      ]),
      ...part("sea", [
        path(P.rect(-3.6, FLOOR, W + 3.6, SEA - FLOOR), {
          key: "water",
          fill: {
            gradient: "linear",
            from: [0, SEA],
            to: [0, 0.1],
            stops: [
              mix(HUES.ironSea, HUES.sea, surface),
              mix(HUES.ironDeep, HUES.seaDeep, deepBlue),
            ],
          },
          stroke: null,
        }),
      ]),
      ...part("land", [
        facets([[...GROUND, [8.6, -0.8], [-8, -0.8]]], HUES.rock, {
          key: "rock",
        }),
        strokes(
          Array.from({ length: 5 }, (_, i): Vec[] =>
            through(
              [
                [-6.5, 2.35 - 0.62 * i],
                [-4.6, 2.05 - 0.6 * i],
                [-2.9, 1.1 - 0.42 * i],
                [-0.5, 0.42 - 0.3 * i],
                [1.6, -0.12 - 0.24 * i],
              ],
              5,
            ),
          ),
          darker(HUES.rock, 0.05),
          0.03,
          { key: "strata" },
        ),
      ]),
      ...part("seabed", [
        facets([layer(0.7, 8.2, 0, 0.36 + bury + 0.062 * laid)], HUES.mud, {
          key: "mud",
        }),
      ]),
      ...(laid === 0
        ? []
        : part("bandedIron", [
            facets([layer(1.0, 8.2, bury, bury + 0.062 * laid)], HUES.chert, {
              key: "chert",
            }),
            ...Array.from({ length: laid }, (_, i) =>
              facets(
                [layer(1.0, 8.2, bury + 0.062 * i, bury + 0.062 * i + 0.038)],
                HUES.band,
                { key: `band ${laid - i}` },
              ),
            ),
          ])),
      ...part(
        "redBeds",
        [facets([layer(-7.2, -2.75, 0, 0.26)], HUES.redBed, { key: "red" })],
        reds,
      ),
      ...part(
        "forest",
        [
          facets([layer(-7.2, -3.1, -0.05, 0.1)], "#5b8f45", { key: "moss" }),
          ...(leafy <= 0.01
            ? []
            : [
                group(
                  { key: "trees", ...(leafy > 0.99 ? {} : { opacity: leafy }) },
                  [
                    ...conifer([-6.05, groundAt(-6.05)], 0.78),
                    ...broadleaf([-5.15, groundAt(-5.15)], 0.56),
                    ...conifer([-4.35, groundAt(-4.35)], 0.72),
                    ...broadleaf([-3.62, groundAt(-3.62)], 0.86),
                  ],
                ),
              ]),
        ],
        green,
      ),
      ...part("dissolvedIron", [
        ...(iron.length === 0
          ? []
          : [
              dots(
                iron.map(([x, y]) => [x, y, 0.04] as const),
                HUES.iron,
              ),
            ]),
      ]),
      ...(rusting <= 0.01
        ? []
        : part("rust", [dots(rust, HUES.rust, { key: "grains" })], rusting)),
      ...part("stromatolites", domes),
      ...part("algae", [seaweed()], algal),
      ...part(
        "charnia",
        [
          A.stand("a", A.charnia(), [3.3, 0.2], 1.05),
          A.stand("b", A.charnia("#b98aa3", -0.1), [4.15, 0.13], 0.8),
        ],
        window(c, 3.72, 3.95) * (1 - window(c, 4.04, 4.12)),
      ),
      ...part(
        "fish",
        [
          A.stand("a", A.bonyFish(), [3.1, 1.12], 0.72),
          A.stand("b", A.bonyFish("#c97b5a"), [4.35, 0.75], 0.62, {
            left: true,
          }),
        ],
        window(c, courseOf(420), courseOf(330)),
      ),
      ...part(
        "oxygen",
        [
          o2(
            rise(9, 5, c > 4.1 ? [domeTops[0]!, domeTops[2]!] : domeTops),
            0.05,
          ),
          ...part(
            "fromAlgae",
            [o2(rise(5, 71, [[0.95, 1.4]], -0.7), 0.05)],
            algal,
          ),
          ...part(
            "fromPlants",
            [
              o2(
                rise(6, 81, [
                  [-3.3, 2.95],
                  [-2.9, 2.6],
                ]),
                0.05,
              ),
            ],
            leafy,
          ),
        ],
        water,
      ),
      ...lenses(c, { water, algal, leafy }),
    ]),
  ];
}

function lenses(
  c: number,
  s: { readonly water: number; readonly algal: number; readonly leafy: number },
): Element[] {
  const [x, y] = LENS.at;
  const taken: Mol[] = [
    [x - 0.92, y - 0.28, 0.3],
    [x - 0.68, y - 0.62, 1.1],
  ];
  const given: Mol[] = [
    [x + 0.62, y + 0.62, 0.4],
    [x + 0.3, y + 0.86, 1.2],
    [x + 0.88, y + 0.26, 2.0],
  ];
  const oxygenic = traffic(
    [group({ key: "waterIn" }, bent(taken, 0.062, HUES.O))],
    [group({ key: "oxygenOut" }, [o2(given, 0.058)])],
  );
  const [sure, most] = inHundred(dateAt(c));
  const packed = HUNDRED.map(([dx, dy]): Vec => [
    AIR.at[0] + dx,
    AIR.at[1] + dy,
  ]);
  const at = (i: number): Vec => packed[ORDER[i]!]!;
  const r = 0.062;
  const view = (key: string, to: Vec, els: Element[], k: number): Element[] =>
    part(
      key,
      [
        pointer(to),
        circle(LENS.r, {
          at: LENS.at,
          fill: "#e6eff0",
          stroke: null,
          key: "field",
        }),
        ...els,
        rim(LENS.at, LENS.r),
      ],
      k,
    );
  // Each view covers the one before it, so the lens is never empty.
  return [
    ...(s.water > 0.99
      ? []
      : view(
          "purpleBacteria",
          DOME_TOP,
          [
            ...traffic(
              [group({ key: "sulfideIn" }, bent(taken, 0.062, HUES.S))],
              [
                dots(
                  given.map(([a, b]) => [a, b, 0.06] as const),
                  HUES.S,
                  { key: "sulfurOut" },
                ),
              ],
            ),
            ...purples(),
          ],
          1,
        )),
    ...(s.algal > 0.99
      ? []
      : view("cyanobacteria", DOME_TOP, [...oxygenic, ...filament()], s.water)),
    ...(s.leafy > 0.99
      ? []
      : view("algalCell", WEED, [...oxygenic, ...alga()], s.algal)),
    ...view("leafCell", LEAF, [...oxygenic, ...leafCell()], s.leafy),
    ...part("airSample", [
      circle(AIR.r, {
        at: AIR.at,
        fill: "#eef3f6",
        stroke: null,
        key: "field",
      }),
      dots(
        packed.flatMap(([a, b], i) =>
          RANK[i]! < sure ? [] : [[a, b, r] as const],
        ),
        HUES.N,
        { key: "nitrogenAndRest" },
      ),
      ...(most > sure
        ? [
            hoops(
              Array.from(
                { length: most - sure },
                (_, i) => [...at(sure + i), r + 0.004] as const,
              ),
              HUES.O,
              0.034,
              { key: "perhapsOxygen" },
            ),
          ]
        : []),
      ...(sure > 0
        ? [
            dots(
              Array.from(
                { length: sure },
                (_, i) => [...at(i), r + 0.006] as const,
              ),
              HUES.O,
              { key: "oxygenForSure" },
            ),
          ]
        : []),
      rim(AIR.at, AIR.r),
      word(
        "said",
        "100 molecules of air",
        [AIR.at[0], AIR.at[1] - AIR.r - 0.32],
        0.265,
        "center",
        INK,
      ),
    ]),
  ];
}

/** A hundred places in the lens, spread evenly as a sunflower's seeds. */
const HUNDRED: readonly Vec[] = Array.from({ length: 100 }, (_, i): Vec => {
  const r = 0.875 * Math.sqrt((i + 0.5) / 100);
  return spoke([0, 0], r, i * 2.399963);
});
/** Which of them turn to oxygen first: spread over the lens. */
const ORDER: readonly number[] = Array.from({ length: 100 }, (_, i) => i).sort(
  (a, b) => hashed(a, 61) - hashed(b, 61),
);
const RANK: readonly number[] = ORDER.reduce<number[]>((all, at, i) => {
  all[at] = i;
  return all;
}, []);

// ----- The chart --------------------------------------------------------------------------------------------------

const STRIP: Strip = { x0: -W, x1: W, y0: -3.96, y1: -3.64 };
const CHART = { y0: STRIP.y1 + 0.06, y1: -1.12 };
/** The scale's top, as a share of the air. */
const HIGH = 0.36;
/** Where a share of today's oxygen is on the chart. */
const yOf = (share: number): number =>
  lerp(CHART.y0, CHART.y1, (TODAY * share) / HIGH);

function chart(course: number): Element[] {
  const now = dateAt(course);
  const x = (ma: number): number => onStrip(STRIP, ma);
  const dates = (from: number, to: number): number[] => [
    from,
    ...LEVEL.map(([d]) => d).filter((d) => d < from && d > to),
    to,
  ];
  const band = (from: number, to: number): Vec[] => {
    const all = dates(from, to);
    return [
      ...all.map((d): Vec => [x(d), yOf(levelAt(d)[1]) + 0.025]),
      ...all.reverse().map((d): Vec => [x(d), yOf(levelAt(d)[0]) - 0.01]),
    ];
  };
  const [lo, hi] = levelAt(now);
  return [
    ...part("oxygenLevel", [
      ...(now > 0
        ? [facets([band(now, 0)], AXIS, { key: "ahead", opacity: 0.25 })]
        : []),
      facets([band(EARTH, now)], HUES.O, { key: "band" }),
      lines(
        [
          [
            [x(now), yOf(lo)],
            [x(now), yOf(hi)],
          ],
        ],
        0.05,
        { key: "now" },
      ),
      dots([[x(now), yOf(hi), 0.08]], AXIS, { key: "head" }),
    ]),
    ...part("levelAxis", [
      lines(
        [
          [
            [-W, CHART.y0],
            [-W, CHART.y1],
          ],
          ...[0.1, 0.2, 0.3].map((e): Vec[] => [
            [-W, yOf(e / TODAY)],
            [-W + 0.1, yOf(e / TODAY)],
          ]),
        ],
        0.03,
        { key: "axis" },
      ),
      ...[10, 20, 30].map((e) =>
        word(
          `${e}%`,
          e === 30 ? "30% of the air" : `${e}%`,
          [-W + 0.18, yOf(e / 100 / TODAY) - 0.09],
          0.265,
          "left",
        ),
      ),
      lines(
        [
          [
            [0.75, yOf(1)],
            [W, yOf(1)],
          ],
        ],
        0.022,
        { key: "todayLine", dash: [0.1, 0.1] },
      ),
    ]),
    ...part("share", [
      word(
        "date",
        now < 0.5
          ? "today"
          : `${Math.round(now).toLocaleString("en-US")} million years ago`,
        [-4.25, -1.38],
        0.4,
        "left",
      ),
      word("number", shareSaid(now), [-4.25, -2.02], 0.62, "left"),
      word("of", "of the air is oxygen", [-4.25, -2.42], 0.29, "left"),
    ]),
    ...part("deepTime", strip(STRIP)),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------------------

export interface OxygenationBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const FIT = 0.86;
const BOTTOM = STRIP.y0 - 0.38;
const LIFT = 0.47 - (FIT * (TOP + BOTTOM)) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const drawOxygenation = (b: OxygenationBuild): Element[] => [
  group(
    {
      key: "oxygenation",
      trueColor: true,
      scaleWidth: true,
      scale: FIT,
      at: [0, LIFT],
    },
    lined(
      [...coast(b.course), ...chart(b.course)],
      b.outline,
      [],
      ["rock", "field"],
      // The scene is cut off by its panel, so the line goes round that.
      (color) =>
        silhouetteOf(
          [path(PANEL, { key: "panel", fill: HUES.rock, stroke: null })],
          color,
        ),
    ),
  ),
];

export const OXYGENATION_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-W - 0.02, BOTTOM]),
  ...placed([W + 0.1, TOP + 0.02]),
];

export function oxygenationAnchors(b: OxygenationBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawOxygenation(b));
  const deepY = groundAt(4.8) - buried(c);
  const all: Record<string, Vec> = {
    sky: [-1.9, 3.75],
    sun: SUN,
    sea: [5.9, 1.35],
    stromatolites: [-1.72, groundAt(-1.72) + 0.22],
    bandedIron: [4.8, deepY - 0.02],
    redBeds: [-5.6, groundAt(-5.6) - 0.17],
    forest: [-3.62, groundAt(-3.62) + (leavesThere(c) > 0.5 ? 0.66 : -0.03)],
    algae: BLADES[2]![1]!,
    airSample: AIR.at,
    purpleBacteria: [LENS.at[0] + 0.32, LENS.at[1] + 0.2],
    cyanobacteria: FILAMENT[4]!,
    algalCell: [LENS.at[0] + 0.05, LENS.at[1] - 0.08],
    leafCell: [LENS.at[0], LENS.at[1] - 0.06],
    greatOxidation: [onStrip(STRIP, 2430), STRIP.y1 + 0.3],
  };
  // The lens's view that shows, and not one it is fading into or from.
  const view = ["purpleBacteria", "cyanobacteria", "algalCell", "leafCell"][
    [waterSplit, algaeThere, leavesThere].filter((f) => f(c) > 0.5).length
  ]!;
  const lens = new Set([
    "purpleBacteria",
    "cyanobacteria",
    "algalCell",
    "leafCell",
  ]);
  return Object.fromEntries(
    Object.entries(all)
      .filter(
        ([k]) =>
          k === "greatOxidation" ||
          (here.has(k) && (!lens.has(k) || k === view)),
      )
      .map(([k, p]) => [k, placed(p)]),
  );
}

// ----- The component --------------------------------------------------------------------------------------------------

const props = z.object({
  /** A history of oxygen by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 light used without making oxygen; 1 oxygen, all taken by iron; 2 oxygen in the air; 3 chloroplasts; 4 the first animals; 5 today. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): OxygenationBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, 3,400 million years ago, to ${LAST}, today, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const oxygenationBuild = (
  given: Record<string, unknown>,
): OxygenationBuild => buildOf(props.parse(given));

function absentOf(b: OxygenationBuild): Record<string, string> {
  const here = drawnKeys(drawOxygenation(b));
  const c = b.course;
  const why: Record<string, string> = {
    purpleBacteria: `the lens shows a later user of light at this count: it is drawn at "course" 0`,
    cyanobacteria:
      c < 1
        ? `none makes oxygen yet at this count: it is drawn at "course" 1 and 2`
        : `the lens shows a later user of light at this count: it is drawn at "course" 1 and 2`,
    algalCell: `the lens shows another user of light at this count: it is drawn at "course" 3 and 4`,
    leafCell: `no plant is on land yet: it is drawn at "course" 5`,
    chloroplasts: `no cell has taken in a cyanobacterium yet: they are drawn from "course" 3`,
    oxygen: `nothing makes it yet: it is drawn from "course" 1`,
    dissolvedIron: `oxygen has rusted it out of the sea by this count: it is drawn up to "course" 3`,
    rust:
      c < 1
        ? `there is no oxygen to rust the iron yet: it falls at "course" 1 and 2`
        : `the sea's iron has nearly all gone by this count: it falls at "course" 1 and 2`,
    bandedIron: `no rust has settled yet: it is drawn from "course" 1`,
    redBeds: `the air has no oxygen to rust the land yet: they are drawn from "course" 2`,
    forest: `none grows on land yet: they are drawn at "course" 5`,
    algae: `there are none yet: they are drawn from "course" 3`,
    charnia: `it lived about 560 million years ago: it is drawn at "course" 4`,
    fish: `there are none yet: they are drawn at "course" 5`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Oxygenation = component({
  describe:
    "How photosynthesis evolved and put oxygen in the air: a coast over 3,400 million years, what lives by light there under a lens, above a chart of the air's oxygen.",
  props,
  presets: "asset",
  render: (p: Props) => drawOxygenation(buildOf(p)),
  anchors: (p: Props) => oxygenationAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => OXYGENATION_BOUNDS,
});
