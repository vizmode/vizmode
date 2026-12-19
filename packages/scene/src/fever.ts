/**
 * Fever: why the body runs one (notebooks/assets.md, "why a body runs a
 * fever"). Germs in the throat are met by a white blood cell, which
 * sends pyrogens in the blood to the hypothalamus; they turn its set
 * point up. Below the new set point the body feels cold: its muscles
 * shiver, which makes the heat, and its skin's vessels narrow, which
 * keeps it in. When the infection is beaten the set point falls back,
 * the body is above it and feels hot, and its skin flushes and sweats.
 * The germs make none of the heat. The chart below draws the set point
 * and the temperature over the illness, and the gap between them, which
 * is what is felt.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  putAll,
  roundOutline,
  soft,
  strokes,
  tubes,
} from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { HUES as BLOOD } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `fever` rests at. */
export const FEVER_STEPS = [
  "well: the set point and the body both at 37 °C",
  "pyrogens turn the set point up; the body is below it, feels cold, shivers, and narrows its skin's vessels",
  "the temperature climbing to the new set point, the body still shivering",
  "the fever: the body at its new set point, the shivering stopped",
  "the fever breaks: the set point back down; the body is above it, feels hot, flushes and sweats",
  "well again, at 37 °C",
] as const;
const LAST = FEVER_STEPS.length - 1;

export interface FeverBuild {
  readonly fever: number;
  readonly outline?: string | undefined;
}

// ----- The course of it --------------------------------------------------------------------

const NORMAL = 37;
const RAISED = 39;

/** The hypothalamus's set point at a count, °C. */
export function setPointAt(t: number): number {
  return (
    NORMAL + (RAISED - NORMAL) * (eased(t, 0.55, 0.95) - eased(t, 3.55, 3.95))
  );
}

/** The body's temperature at a count, °C: it follows the set point, late. */
export function temperatureAt(t: number): number {
  return NORMAL + (RAISED - NORMAL) * (eased(t, 1, 2.85) - eased(t, 3.85, 4.9));
}

/** How far below its set point the body is, 0 to 1: what drives the chills. */
export function coldAt(t: number): number {
  return clamp((setPointAt(t) - temperatureAt(t)) / 1.2);
}

/** How far above its set point the body is, 0 to 1: what drives the sweat. */
export function hotAt(t: number): number {
  return clamp((temperatureAt(t) - setPointAt(t)) / 1.2);
}

/** The germs, 0 to 1: they come, and the body's defenses clear them. */
const germsAt = (t: number): number =>
  eased(t, 0.1, 0.4) * (1 - eased(t, 3, 3.5));
/** The pyrogens in the blood, 0 to 1, while there are germs to answer. */
const pyrogensAt = (t: number): number =>
  eased(t, 0.3, 0.45) * (1 - eased(t, 3.4, 3.8));

// ----- Colors, as the figures and the cells already paint them ---------------------------------

export const HUE = {
  // Skin, as the figures paint it (atlas.ts), paler with its vessels
  // narrowed, redder with them wide.
  skin: "#e7b49c",
  pale: "#efe0d2",
  flushed: "#e58873",
  // The brain inside, as the figures paint it.
  brain: "#efe7dc",
  cortex: "#c9a7a3",
  hypothalamus: "#b98a85",
  cerebellum: PALETTE["purple-light"]!,
  brainstem: PALETTE["orange-light"]!,
  throat: "#f2b6ae",
  muscle: PALETTE.red!,
  heat: PALETTE.orange!,
  gland: BLOOD.base,
  sweat: PALETTE["blue-light"]!,
  pyrogen: PALETTE.purple!,
  // A white blood cell, as Cell paints one.
  whiteCell: "#f0dfe6",
  whiteCellRim: "#a9718c",
  whiteNucleus: "#6b4f86",
  cold: PALETTE["blue-light"]!,
  hot: PALETTE["red-light"]!,
  temperature: PALETTE.red!,
  setPoint: PALETTE.purple!,
  axis: RESPONSE.axis,
} as const;

// ----- The head: the hypothalamus, and the germs in the throat ---------------------------------

const HEAD_AT: Vec = [-1.8, 0.74];
const H = (p: Vec): Vec => [HEAD_AT[0] + p[0], HEAD_AT[1] + p[1]];

/** A head seen from the left, facing right. */
const HEAD: readonly Vec[] = (
  [
    [-0.27, -0.86],
    [-0.3, -0.55],
    [-0.46, -0.3],
    [-0.58, 0.0],
    [-0.58, 0.3],
    [-0.45, 0.55],
    [-0.2, 0.69],
    [0.1, 0.69],
    [0.34, 0.56],
    [0.45, 0.36],
    [0.47, 0.2],
    [0.46, 0.12],
    [0.58, -0.02],
    [0.48, -0.08],
    [0.49, -0.15],
    [0.45, -0.2],
    [0.48, -0.25],
    [0.44, -0.37],
    [0.26, -0.45],
    [0.18, -0.55],
    [0.2, -0.86],
  ] as const satisfies readonly Vec[]
).map(H);

const CEREBRUM: readonly Vec[] = (
  [
    [-0.52, 0.18],
    [-0.5, 0.4],
    [-0.35, 0.56],
    [-0.1, 0.62],
    [0.15, 0.59],
    [0.33, 0.47],
    [0.4, 0.3],
    [0.36, 0.17],
    [0.22, 0.12],
    [0.08, 0.12],
    [-0.04, 0.08],
    [-0.18, 0.1],
    [-0.34, 0.1],
    [-0.47, 0.11],
  ] as const satisfies readonly Vec[]
).map(H);

/** The folds of the cortex, as a few lines. */
const GYRI: readonly Vec[][] = (
  [
    [
      [-0.4, 0.42],
      [-0.28, 0.48],
      [-0.2, 0.4],
    ],
    [
      [-0.1, 0.52],
      [0.0, 0.44],
      [0.1, 0.5],
    ],
    [
      [0.18, 0.4],
      [0.27, 0.33],
      [0.25, 0.24],
    ],
    [
      [-0.36, 0.24],
      [-0.22, 0.3],
      [-0.1, 0.25],
    ],
  ] as const satisfies readonly (readonly Vec[])[]
).map((l) => l.map(H));

const HYPOTHALAMUS: Vec = H([0.02, 0.11]);
const HYPO_R = 0.068;

/** The throat, from the back of the mouth down the neck. */
const THROAT: readonly Vec[] = (
  [
    [0.42, -0.2],
    [0.24, -0.22],
    [0.15, -0.32],
    [0.12, -0.55],
    [0.11, -0.86],
  ] as const satisfies readonly Vec[]
).map(H);

/** An artery up the neck to the base of the brain. */
const ARTERY: readonly Vec[] = (
  [
    [-0.04, -0.86],
    [-0.05, -0.55],
    [-0.03, -0.25],
    [0.0, -0.04],
    [0.02, 0.06],
  ] as const satisfies readonly Vec[]
).map(H);

const GERMS: readonly Vec[] = (
  [
    [0.21, -0.29],
    [0.24, -0.36],
    [0.19, -0.43],
    [0.21, -0.51],
    [0.29, -0.25],
  ] as const satisfies readonly Vec[]
).map(H);
const GERM_R = 0.032;
const WHITE_CELL: Vec = H([0.04, -0.45]);
const WHITE_R = 0.07;

/** A point a share of the way along a line, by length. */
function along(line: readonly Vec[], s: number): Vec {
  const lens = line.slice(1).map((p, i) => {
    const q = line[i]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const total = lens.reduce((a, b) => a + b, 0);
  let left = clamp(s) * total;
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i]! || i === lens.length - 1) {
      const u = lens[i]! === 0 ? 0 : clamp(left / lens[i]!);
      const a = line[i]!;
      const b = line[i + 1]!;
      return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
    }
    left -= lens[i]!;
  }
  return line[line.length - 1]!;
}

/** Where the artery meets the white cell's level: the pyrogens set off from there. */
const SETS_OFF = 0.34;
const PYROGENS = 8;

/** Where each pyrogen is at a count, those there. */
function pyrogensOf(t: number): Vec[] {
  const p = pyrogensAt(t);
  if (p <= 0.02) {
    return [];
  }
  return Array.from({ length: PYROGENS }, (_, k): Vec => {
    // They leave the cell one after another and ride the blood up.
    const go = clamp((t - 0.3 - 0.045 * k) / 0.35);
    const rest = 0.97 - 0.07 * (k % 4);
    const s = lerp(SETS_OFF, rest, go);
    const on = along(ARTERY, s);
    if (go <= 0) {
      return [
        lerp(WHITE_CELL[0], on[0], 0.5),
        WHITE_CELL[1] + 0.03 * libm.sin(k),
      ];
    }
    // At the hypothalamus they gather round it.
    const a = (k / PYROGENS) * TAU + 0.4;
    const round: Vec = [
      HYPOTHALAMUS[0] + (HYPO_R + 0.03) * libm.cos(a),
      HYPOTHALAMUS[1] + (HYPO_R + 0.03) * libm.sin(a),
    ];
    const there = eased(go, 0.75, 1);
    return [lerp(on[0], round[0], there), lerp(on[1], round[1], there)];
  });
}

// ----- The skin, and a muscle under it ---------------------------------------------------------

const SKIN = { left: -0.75, right: 2.45 } as const;
const SURFACE = 1.34;
const BASE = 1.14;
const DERMIS_LOW = 0.28;
const MUSCLE = { low: -0.08, high: 0.28 } as const;
const FIBER_ROWS = [0.2, 0.4, 0.6, 0.8] as const;
const ARTERIOLE = 0.72;
const LOOPS = [-0.42, 0.18, 0.78, 1.38, 1.98] as const;
const GLAND: Vec = [2.2, 0.48];
const PORE: Vec = [2.28, SURFACE];

const xs = (n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(SKIN.left, SKIN.right, i / n));

/** The base of the outer layer, waving up and down between the vessels' loops. */
const baseAt = (x: number): number =>
  BASE + 0.045 * libm.cos(((x - LOOPS[0]) / 0.6) * TAU);

const EPIDERMIS: Vec[] = [
  ...xs(40).map((x): Vec => [x, SURFACE + 0.006 * libm.sin(x * 9)]),
  ...xs(80)
    .toReversed()
    .map((x): Vec => [x, baseAt(x)]),
];

/** The sweat gland's coil, a tube wound on itself. */
const COIL: Vec[] = Array.from({ length: 61 }, (_, i): Vec => {
  const a = (i / 60) * 2 * TAU;
  return [
    GLAND[0] + 0.12 * libm.cos(a) + 0.05 * libm.cos(3.1 * a),
    GLAND[1] + 0.07 * libm.sin(a) + 0.04 * libm.sin(2.7 * a),
  ];
});
/** Its duct, up through the dermis and the outer layer to a pore. */
const DUCT: Vec[] = [
  COIL[COIL.length - 1]!,
  [GLAND[0] + 0.1, GLAND[1] + 0.22],
  [GLAND[0] + 0.05, GLAND[1] + 0.42],
  [PORE[0] - 0.01, baseAt(PORE[0]) - 0.04],
  [PORE[0] + 0.03, (baseAt(PORE[0]) + SURFACE) / 2 - 0.03],
  [PORE[0] - 0.03, (baseAt(PORE[0]) + SURFACE) / 2 + 0.04],
  PORE,
];

/** A capillary loop up into the skin from the arteriole, and back. */
const loopOf = (x: number): Vec[] => [
  [x - 0.07, ARTERIOLE],
  [x - 0.05, BASE - 0.02],
  [x - 0.02, BASE + 0.03],
  [x + 0.02, BASE + 0.03],
  [x + 0.05, BASE - 0.02],
  [x + 0.07, ARTERIOLE],
];

const FIBERS: Vec[][] = Array.from({ length: 9 }, (_, k) => {
  const x0 = lerp(SKIN.left + 0.1, SKIN.right - 0.4, hashed(k, 11));
  const y0 = lerp(DERMIS_LOW + 0.06, BASE - 0.16, hashed(k, 13));
  return [
    [x0, y0],
    [x0 + 0.12, y0 + 0.03],
    [x0 + 0.25, y0 - 0.01],
    [x0 + 0.36, y0 + 0.02],
  ];
});

// ----- The chart of the illness ----------------------------------------------------------------

const CHART = { x0: -2.4, x1: 2.45, y0: -1.3, y1: -0.42 } as const;
const LOW_T = 36.5;
const HIGH_T = 39.8;
const xOf = (t: number): number => lerp(CHART.x0, CHART.x1, t / LAST);
const yOf = (c: number): number =>
  lerp(CHART.y0, CHART.y1, (c - LOW_T) / (HIGH_T - LOW_T));

const FIELD = { left: -2.5, right: 2.5, low: -1.42, high: 1.45 } as const;

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The gaps between two curves where the first is above the second, as loops. */
function gaps(
  upper: (u: number) => number,
  lower: (u: number) => number,
  to: number,
): Vec[][] {
  const n = Math.max(2, Math.ceil((to / LAST) * 160));
  const us = Array.from({ length: n + 1 }, (_, i) => (to * i) / n);
  const out: Vec[][] = [];
  let run: number[] = [];
  const close = () => {
    if (run.length > 1) {
      out.push([
        ...run.map((u): Vec => [xOf(u), yOf(upper(u))]),
        ...run.toReversed().map((u): Vec => [xOf(u), yOf(lower(u))]),
      ]);
    }
    run = [];
  };
  for (const u of us) {
    if (upper(u) - lower(u) > 0.02) {
      run.push(u);
    } else {
      close();
    }
  }
  close();
  return out;
}

/** The middle of the largest of some loops, for a label. */
function middleOf(loops: readonly (readonly Vec[])[]): Vec | undefined {
  const big = loops.toSorted((a, b) => b.length - a.length)[0];
  if (big === undefined) {
    return undefined;
  }
  const half = big.length / 2;
  const top = big[Math.floor(half / 2)]!;
  const bottom = big[big.length - 1 - Math.floor(half / 2)]!;
  return [(top[0] + bottom[0]) / 2, (top[1] + bottom[1]) / 2];
}

function drawing(b: FeverBuild): Drawing {
  const t = b.fever;
  const pen = { cap: "round", join: "round" } as const;
  const cold = coldAt(t);
  const hot = hotAt(t);
  const germs = germsAt(t);
  const pyro = pyrogensOf(t);
  const raised = clamp((setPointAt(t) - NORMAL) / (RAISED - NORMAL));

  // ----- The head.
  const skinTone = mix(
    mix(HUE.skin, HUE.pale, 0.5 * cold),
    HUE.flushed,
    0.4 * hot,
  );
  const head = group({ key: "head" }, [
    soft([HEAD], skinTone, { key: "body" }),
    ...part("throat", [strokes([THROAT], HUE.throat, 0.085, pen)]),
    ...part("brain", [
      soft([CEREBRUM], HUE.brain, { key: "body" }),
      strokes(GYRI, HUE.cortex, 0.018, pen),
      soft(
        [putAll(roundOutline(0.14, 0.085, 0.5, 28), H([-0.38, 0.03]), -0.25)],
        HUE.cerebellum,
        { key: "cerebellum" },
      ),
      strokes(
        [[H([-0.14, 0.1]), H([-0.17, -0.12]), H([-0.22, -0.45])]],
        HUE.brainstem,
        0.08,
        { key: "brainstem", ...pen },
      ),
    ]),
    ...part("artery", [
      strokes([ARTERY], BLOOD.capillary, 0.05, pen),
      strokes([ARTERY], BLOOD.rich, 0.028, { key: "blood", ...pen }),
    ]),
    ...part("hypothalamus", [
      soft(
        [
          putAll(
            roundOutline(HYPO_R, HYPO_R * 0.8, 0.6, 24),
            HYPOTHALAMUS,
            0.3,
          ),
        ],
        mix(HUE.hypothalamus, HUE.setPoint, 0.7 * raised),
        { key: "body" },
      ),
    ]),
    ...part(
      "germs",
      germs <= 0.02
        ? []
        : [
            dots(
              GERMS.map((p) => [p[0], p[1], GERM_R * germs] as const),
              RESPONSE.pathogen,
              { key: "body" },
            ),
            dots(
              GERMS.flatMap((p, k) =>
                [0, 1, 2, 3, 4].map((i) => {
                  const a = (i / 5) * TAU + k;
                  return [
                    p[0] + GERM_R * germs * libm.cos(a),
                    p[1] + GERM_R * germs * libm.sin(a),
                    0.009 * germs,
                  ] as const;
                }),
              ),
              RESPONSE.antigens,
              { key: "antigens" },
            ),
          ],
    ),
    ...part("whiteBloodCell", [
      soft(
        [
          putAll(
            roundOutline(WHITE_R, WHITE_R * 0.9, 1.2, 28),
            WHITE_CELL,
            0.4,
          ),
        ],
        HUE.whiteCell,
        { key: "body" },
      ),
      path(
        P.smooth(
          putAll(
            roundOutline(WHITE_R, WHITE_R * 0.9, 1.2, 28),
            WHITE_CELL,
            0.4,
          ),
          true,
        ),
        { fill: null, stroke: HUE.whiteCellRim, width: 0.012, key: "rim" },
      ),
      soft(
        [
          putAll(
            [
              [-0.035, 0.0],
              [-0.02, 0.025],
              [0.015, 0.03],
              [0.035, 0.01],
              [0.02, -0.005],
              [0.0, 0.0],
              [-0.015, -0.02],
            ],
            WHITE_CELL,
            0.3,
          ),
        ],
        HUE.whiteNucleus,
        { key: "nucleus" },
      ),
    ]),
    ...part(
      "pyrogens",
      pyro.length === 0
        ? []
        : [
            dots(
              pyro.map((p) => [p[0], p[1], 0.019] as const),
              HUE.pyrogen,
            ),
          ],
      pyrogensAt(t),
    ),
  ]);

  // ----- The skin.
  // Narrowed, a vessel carries less blood, so it is thin and pale; widened,
  // it is full and red.
  const wide = 1 - 0.72 * cold + 0.7 * hot;
  const blood = {
    membrane: mix(BLOOD.capillary, HUE.pale, 0.55 * cold),
    lumen: mix(BLOOD.rich, BLOOD.capillary, 0.75 * cold),
  };
  const vessel = (width: number) => ({
    width: width * wide,
    wall: width * wide * 0.27,
  });
  const art = vessel(0.1);
  const cap = vessel(0.06);
  const sweating = clamp(hot * 1.4);
  const shiver = cold;
  const quiver = (y: number, k: number): Vec[] =>
    Array.from({ length: 33 }, (_, i): Vec => {
      const x = lerp(SKIN.left + 0.04, SKIN.right - 0.04, i / 32);
      return [x, y + 0.032 * shiver * libm.sin(i * 2.4 + k)];
    });
  const skin = group({ key: "skin" }, [
    ...part("dermis", [
      facets(
        [
          [
            [SKIN.left, DERMIS_LOW],
            [SKIN.right, DERMIS_LOW],
            [SKIN.right, BASE + 0.05],
            [SKIN.left, BASE + 0.05],
          ],
        ],
        BLOOD.fibers,
        { key: "body" },
      ),
      strokes(FIBERS, BLOOD.fiber, 0.018, pen),
    ]),
    ...part("skinVessels", [
      ...tubes(
        [
          [
            [SKIN.left, ARTERIOLE],
            [SKIN.right, ARTERIOLE],
          ],
        ],
        art.width,
        art.wall,
        blood,
        { cap: "butt", join: "round" },
      ),
      group(
        { key: "capillaries" },
        tubes(LOOPS.map(loopOf), cap.width, cap.wall, blood, pen),
      ),
    ]),
    ...part("sweatGland", [
      ...tubes(
        [COIL, DUCT],
        0.042,
        0.011,
        {
          membrane: HUE.gland,
          lumen: mix(BLOOD.plasma, HUE.sweat, sweating),
        },
        pen,
      ),
    ]),
    ...part("epidermis", [
      facets([EPIDERMIS], skinTone, { key: "body" }),
      strokes(
        [xs(40).map((x): Vec => [x, SURFACE + 0.006 * libm.sin(x * 9)])],
        darker(skinTone, 0.12),
        0.016,
        { key: "surface", ...pen },
      ),
    ]),
    ...part(
      "sweat",
      sweating <= 0.03
        ? []
        : [
            dots(
              [0, -0.38, -0.82, -1.3, -1.86, -2.4].map((dx, k) => {
                const r =
                  (k === 0 ? 0.055 : 0.04 + 0.01 * hashed(k, 21)) * sweating;
                return [PORE[0] + dx, SURFACE + 0.7 * r, r] as const;
              }),
              HUE.sweat,
              { key: "drops" },
            ),
          ],
    ),
    ...part("muscle", [
      facets(
        [
          [
            [SKIN.left, MUSCLE.low],
            [SKIN.right, MUSCLE.low],
            [SKIN.right, MUSCLE.high],
            [SKIN.left, MUSCLE.high],
          ],
        ],
        HUE.muscle,
        { key: "body" },
      ),
      ...(shiver > 0.03
        ? []
        : [
            strokes(
              FIBER_ROWS.map((f, k) =>
                quiver(lerp(MUSCLE.low, MUSCLE.high, f), k),
              ),
              darker(HUE.muscle, 0.12),
              0.014,
              { key: "fibers", ...pen },
            ),
          ]),
    ]),
    // Shivering: the fibers quiver, each in small, quick pulls.
    ...part(
      "shivering",
      shiver <= 0.03
        ? []
        : [
            strokes(
              FIBER_ROWS.map((f, k) =>
                quiver(lerp(MUSCLE.low, MUSCLE.high, f), k),
              ),
              darker(HUE.muscle, 0.22),
              0.018,
              pen,
            ),
          ],
    ),
    ...part(
      "heat",
      shiver <= 0.03
        ? []
        : [
            strokes(
              [0.35, 1.45].map((x) =>
                Array.from({ length: 7 }, (_, i): Vec => [
                  x + 0.035 * libm.sin(i * 1.6),
                  MUSCLE.high + 0.03 + i * 0.045,
                ]),
              ),
              HUE.heat,
              0.022,
              pen,
            ),
          ],
      shiver,
    ),
  ]);

  // ----- The chart.
  const ahead = (f: (u: number) => number, from: number, to: number): Vec[] =>
    Array.from({ length: 161 }, (_, i) => from + ((to - from) * i) / 160).map(
      (u): Vec => [xOf(u), yOf(f(u))],
    );
  const curve = (
    key: string,
    f: (u: number) => number,
    color: string,
    dash?: readonly [number, number],
  ): Element[] => {
    const done = t <= 0 ? [] : ahead(f, 0, t);
    return part(key, [
      path(P.polyline(ahead(f, 0, LAST)), {
        fill: null,
        stroke: HUE.axis,
        width: 0.014,
        opacity: 0.45,
        dash: [0.04, 0.05],
        ...pen,
      }),
      ...(done.length < 2
        ? [dots([[xOf(0), yOf(f(0)), 0.05] as const], color)]
        : [
            path(P.polyline(done), {
              fill: null,
              stroke: color,
              width: 0.042,
              ...(dash === undefined ? {} : { dash: [...dash] }),
              ...pen,
            }),
            dots([[...done.at(-1)!, 0.05] as const], color),
          ]),
    ]);
  };
  const coldGaps = gaps(setPointAt, temperatureAt, t);
  const hotGaps = gaps(temperatureAt, setPointAt, t);
  const ticks = Array.from({ length: LAST + 1 }, (_, i) =>
    P.polyline([
      [xOf(i), CHART.y0],
      [xOf(i), CHART.y0 - 0.06],
    ]),
  );
  const els = [
    head,
    skin,
    ...part("timeline", [
      path(
        [
          P.polyline([
            [CHART.x0, CHART.y1],
            [CHART.x0, CHART.y0],
            [CHART.x1, CHART.y0],
          ]),
          ...ticks,
        ].flat(),
        { fill: null, stroke: HUE.axis, width: 0.02, ...pen },
      ),
    ]),
    ...part("normal", [
      path(
        P.polyline([
          [CHART.x0, yOf(NORMAL)],
          [CHART.x1, yOf(NORMAL)],
        ]),
        {
          fill: null,
          stroke: HUE.axis,
          width: 0.012,
          dash: [0.015, 0.05],
          ...pen,
        },
      ),
    ]),
    ...part(
      "feelsCold",
      coldGaps.length === 0
        ? []
        : [facets(coldGaps, HUE.cold, { opacity: 0.85 })],
    ),
    ...part(
      "feelsHot",
      hotGaps.length === 0 ? [] : [facets(hotGaps, HUE.hot, { opacity: 0.85 })],
    ),
    ...curve("setPoint", setPointAt, HUE.setPoint, [0.09, 0.06]),
    ...curve("temperature", temperatureAt, HUE.temperature),
  ];

  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  return {
    els,
    anchors: {
      head: H([-0.42, 0.52]),
      brain: H([-0.18, 0.46]),
      hypothalamus: HYPOTHALAMUS,
      throat: H([0.12, -0.7]),
      artery: H([-0.05, -0.7]),
      whiteBloodCell: WHITE_CELL,
      ...(germs > 0.5 ? { germs: GERMS[1]! } : {}),
      ...anchorOf("pyrogens", pyro.length > 0 ? pyro[0] : undefined),
      epidermis: [SKIN.left + 0.35, (SURFACE + BASE) / 2],
      dermis: [SKIN.left + 0.3, DERMIS_LOW + 0.12],
      skinVessels: [lerp(LOOPS[1], LOOPS[2], 0.5), ARTERIOLE],
      sweatGland: [GLAND[0] - 0.12, GLAND[1]],
      ...(sweating > 0.03 ? { sweat: [PORE[0] - 0.38, SURFACE + 0.05] } : {}),
      muscle: [SKIN.left + 0.3, (MUSCLE.low + MUSCLE.high) / 2],
      ...(shiver > 0.03
        ? {
            shivering: [-0.2 + 0.27, (MUSCLE.low + MUSCLE.high) / 2],
            heat: [0.35, MUSCLE.high + 0.2],
          }
        : {}),
      timeline: [lerp(CHART.x0, CHART.x1, 0.5), CHART.y0],
      normal: [CHART.x1 - 0.1, yOf(NORMAL)],
      setPoint: [xOf(t), yOf(setPointAt(t))],
      temperature: [xOf(t), yOf(temperatureAt(t))],
      ...anchorOf("feelsCold", middleOf(coldGaps)),
      ...anchorOf("feelsHot", middleOf(hotGaps)),
    },
  };
}

// ----- The component ----------------------------------------------------------------------

const feverProps = z.object({
  /** A fever by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 well, 1 the set point up, 2 climbing, 3 at it, 4 it breaks, 5 well again. */
  fever: z.number().default(0),
  outline: z.string().optional(),
});
type FeverProps = z.infer<typeof feverProps>;

function feverOf(p: FeverProps): FeverBuild {
  if (p.fever < 0 || p.fever > LAST) {
    throw new RenderError(
      `"fever" counts the steps from well, through the fever, to well again, from 0 to ${LAST}, not ${p.fever}`,
      "fever",
    );
  }
  return {
    fever: p.fever,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const feverBuild = (given: Record<string, unknown>): FeverBuild =>
  feverOf(feverProps.parse(given));
export const drawFever = (b: FeverBuild): Element[] => drawing(b).els;
export const feverAnchors = (b: FeverBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function feverAbsent(b: FeverBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    germs: `the germs are there from "fever" 0.2 until the body clears them, by 3.5`,
    pyrogens: `the pyrogens are in the blood from "fever" 0.3 until the germs are gone, by 3.8`,
    shivering: `the muscles shiver while the body is below its set point, from "fever" 0.6 to 2.8`,
    heat: `the shivering makes heat from "fever" 0.6 to 2.8`,
    sweat: `the skin sweats once the set point has fallen and the body is above it, from "fever" 3.7 to 4.8`,
    feelsCold: `the body is below its set point from "fever" 0.6 to 2.8`,
    feelsHot: `the body is above its set point once the fever breaks, from "fever" 3.6`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Fever = component({
  describe:
    "Why the body runs a fever: germs in the throat, a white blood cell sending pyrogens in the blood to the hypothalamus, which turns its set point up; below it the body feels cold, shivers and narrows its skin's vessels, and when the set point falls it feels hot, flushes and sweats; with a chart of the set point and the temperature over the illness.",
  props: feverProps,
  presets: "asset",
  render: (p: FeverProps): Element[] => {
    const b = feverOf(p);
    return [
      group(
        { key: "fever", trueColor: true, scaleWidth: true },
        lined(drawFever(b), b.outline, ["head", "skin"], ["body"]),
      ),
    ];
  },
  anchors: (p: FeverProps) => feverAnchors(feverOf(p)),
  absent: (p: FeverProps) => feverAbsent(feverOf(p)),
  bounds: () =>
    [
      FIELD.left - 0.1,
      FIELD.low - 0.1,
      FIELD.right + 0.1,
      FIELD.high + 0.1,
    ] as const,
});
