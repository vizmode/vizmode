/**
 * Healing: how a cut heals, after the clot (notebooks/assets.md, "how a
 * cut heals"). A patch of skin is cut through its outer layer into the
 * one under it, and closed by its clot, as Clot draws one close up. White
 * cells come and clear it; new tissue grows up from the bottom, fibroblasts
 * laying collagen in it and new vessels growing in, while the outer layer
 * creeps in under the scab from the edges; the cut is drawn together, and
 * over months the collagen is relaid in parallel and the vessels pruned,
 * leaving a scar with no hair or sweat gland. A chart below draws the
 * scar's strength against the skin's.
 */

import { HUES as CLOT } from "./clot.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  hoops,
  soft,
  strokes,
  tubes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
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

/** The places `heal` rests at. */
export const HEAL_STEPS = [
  "minutes: the cut closed by its clot, the bleeding stopped",
  "the first days: inflammation, white cells clearing germs and debris, the clot's top drying into a scab",
  "days 3 to 14: new tissue, fibroblasts laying collagen and new vessels growing in, the skin creeping in under the scab",
  "about three weeks: the skin closed, the scab off, the cut drawn together",
  "months: remodeling, the collagen relaid in parallel, the vessels pruned, the scar fading",
  "a year on: a pale scar with no hair or sweat gland, about 80% as strong as the skin",
] as const;
const LAST = HEAL_STEPS.length - 1;

export interface HealingBuild {
  readonly heal: number;
  readonly outline?: string | undefined;
}

// ----- The course of it --------------------------------------------------------------------

/** The white cells that come first, 0 to 1. */
export const neutrophilsAt = (t: number): number =>
  eased(t, 0.25, 0.8) * (1 - eased(t, 1.4, 1.95));
/** The larger white cells that follow, and clear the clot, 0 to 1. */
export const macrophagesAt = (t: number): number =>
  eased(t, 0.7, 1.25) * (1 - eased(t, 2.4, 3));
/** How far the new tissue has filled the cut from its floor, 0 to 1. */
export const fillAt = (t: number): number => eased(t, 1.2, 2.3);
/** How far the outer layer has crept in under the scab, 0 to 1. */
export const creptAt = (t: number): number => eased(t, 1.5, 2.55);
/** How dry the clot's top is, 0 to 1. */
const dryAt = (t: number): number => eased(t, 0.5, 1.4);
/** The scab, there until it falls off once the skin under it has closed. */
export const scabAt = (t: number): number => 1 - eased(t, 2.6, 2.95);
/** How far the cut has been drawn together, 0 to 1. */
const drawnAt = (t: number): number => eased(t, 2.55, 3.6);
/** How far the collagen has been relaid, 0 to 1. */
export const relaidAt = (t: number): number => eased(t, 3.3, 4.7);
/** The new vessels, 0 to 1: they grow in, and most are pruned. */
export const newVesselsAt = (t: number): number =>
  eased(t, 1.4, 1.95) * (1 - 0.82 * eased(t, 3.5, 4.8));

/**
 * The scar's strength, a share of the skin's: a fifth at three weeks and
 * four fifths after a year (Wikipedia, "Wound healing"), and no more.
 */
const STRENGTH = [0, 0.01, 0.06, 0.2, 0.6, 0.8] as const;
/** Its slope at each step, the harmonic mean of the two sides', so the curve only ever rises. */
const SLOPES: readonly number[] = STRENGTH.map((y, i) => {
  const before = i === 0 ? undefined : y - STRENGTH[i - 1]!;
  const after = i === LAST ? undefined : STRENGTH[i + 1]! - y;
  if (before === undefined || after === undefined) {
    return before ?? after ?? 0;
  }
  return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
});
export function strengthAt(t: number): number {
  const u = clamp(t, 0, LAST);
  const i = Math.min(Math.floor(u), LAST - 1);
  const h = u - i;
  const a = STRENGTH[i]!;
  const b = STRENGTH[i + 1]!;
  const h2 = h * h;
  const h3 = h2 * h;
  return (
    (2 * h3 - 3 * h2 + 1) * a +
    (h3 - 2 * h2 + h) * SLOPES[i]! +
    (-2 * h3 + 3 * h2) * b +
    (h3 - h2) * SLOPES[i + 1]!
  );
}

// ----- Colors: the skin as Fever paints it, the clot as Clot does ------------------------------

const HUE = {
  skin: FEVER.skin,
  dermis: BLOOD.fibers,
  fiber: BLOOD.fiber,
  fat: "#f3dca0",
  fatEdge: "#d9b96a",
  clot: darker(BLOOD.rich, 0.08),
  scab: "#7a4a32",
  fibrin: CLOT.fibrin,
  red: BLOOD.rich,
  collagen: CLOT.collagen,
  granulation: "#d96c72",
  scar: "#eed6c8",
  fibroblast: "#b8743d",
  fibroblastNucleus: "#7a4f8f",
  whiteCell: FEVER.whiteCell,
  whiteCellRim: FEVER.whiteCellRim,
  whiteNucleus: FEVER.whiteNucleus,
  hair: "#4a3426",
  follicle: "#d99a84",
  gland: FEVER.gland,
  lumen: BLOOD.plasma,
  strength: RESPONSE.curve,
  axis: RESPONSE.axis,
} as const;

// ----- Where things are -------------------------------------------------------------------

const SKIN = { left: -2.45, right: 2.45 } as const;
const SURFACE = 1.2;
const DERMIS_LOW = -0.3;
const FAT_LOW = -0.58;
/** The plexus of vessels in the dermis, cut where the cut goes. */
const VESSEL = 0.72;
const LOOPS = [-2.15, -1.75, -1.1, -0.75, 0.75, 1.1, 1.85, 2.2] as const;
/** The cut's floor, in the dermis, and its half width at the surface. */
const FLOOR = -0.08;
const MOUTH = 0.55;
const HAIR = -1.45;
const GLAND: Vec = [1.5, -0.08];
const PORE: Vec = [1.42, SURFACE];

/** Half the cut's width at a height, as far as it is drawn together. */
function halfAt(y: number, t: number): number {
  const u = clamp((y - FLOOR) / (SURFACE - FLOOR));
  return MOUTH * (1 - 0.3 * drawnAt(t)) * libm.pow(u, 0.75);
}

/** The base of the outer layer: ridged in whole skin, flat over a scar. */
const ridgedAt = (x: number): number =>
  1.03 + 0.045 * libm.cos((x / 0.5) * TAU);
const FLAT = 1.1;

const xs = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

/** The cut from its floor up one side and down the other, from `low` up. */
function cutLoop(low: number, high: number, t: number): Vec[] {
  const ys = xs(Math.max(low, FLOOR), high, 16);
  return [
    ...ys.map((y): Vec => [halfAt(y, t), y]),
    ...ys.toReversed().map((y): Vec => [-halfAt(y, t), y]),
  ];
}

/** The clot's dome over the cut, from one lip to the other. */
function domeOf(t: number, from: number, rise: number): Vec[] {
  const w = halfAt(SURFACE, t) + 0.05;
  return xs(w, -w, 16).map((x): Vec => [
    x,
    from + rise * (1 - (x / w) * (x / w)),
  ]);
}

/** Points in the cut, `u` across (-1 to 1) and `v` up (0 to 1). */
function inCut(u: number, v: number, t: number): Vec {
  const y = lerp(FLOOR + 0.06, SURFACE - 0.06, v);
  return [u * halfAt(y, t) * 0.78, y];
}

const NEUTROPHILS: readonly (readonly [number, number])[] = [
  [-0.4, 0.38],
  [0.3, 0.3],
  [0.0, 0.62],
  [-0.2, 0.8],
  [0.5, 0.72],
  [0.15, 0.18],
];
const MACROPHAGES: readonly (readonly [number, number])[] = [
  [-0.35, 0.55],
  [0.4, 0.5],
  [0.05, 0.3],
  [-0.05, 0.85],
];
const FIBROBLASTS: readonly (readonly [number, number, number])[] = [
  [-0.5, 0.12, 0.6],
  [0.35, 0.2, -0.4],
  [-0.1, 0.36, 1.2],
  [0.45, 0.46, 0.2],
  [-0.4, 0.58, -0.9],
  [0.1, 0.7, 0.5],
  [-0.15, 0.86, -0.2],
];
const COLLAGEN = 11;

// ----- The chart -----------------------------------------------------------------------------

const CHART = { x0: -2.4, x1: 2.45, y0: -1.32, y1: -0.78 } as const;
const xOf = (t: number): number => lerp(CHART.x0, CHART.x1, t / LAST);
const yOf = (s: number): number => lerp(CHART.y0, CHART.y1, s);

const FIELD = { left: -2.5, right: 2.5, low: -1.42, high: 1.45 } as const;

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: HealingBuild): Drawing {
  const t = b.heal;
  const pen = { cap: "round", join: "round" } as const;
  const fill = fillAt(t);
  const crept = creptAt(t);
  const scab = scabAt(t);
  const relaid = relaidAt(t);
  const inflamed = Math.max(neutrophilsAt(t), macrophagesAt(t));
  const top = halfAt(SURFACE, t);
  const level = lerp(FLOOR, SURFACE - 0.04, fill);
  // The new outer layer is thin as it creeps, and thickens once closed.
  const thick = lerp(0.05, SURFACE - FLAT, eased(t, 2.5, 3.3));
  // It creeps in under the scab, and is the surface once the scab is off.
  const under = 0.14 * scab;

  // ----- Whole skin either side.
  const edge = (y: number) => halfAt(y, t);
  const outer = (side: 1 | -1): Vec[] => {
    const from = side * (top + 0.002);
    const to = side * SKIN.right;
    return [
      ...xs(from, to, 30).map((x): Vec => [x, SURFACE]),
      ...xs(to, from, 30).map((x): Vec => [x, ridgedAt(x)]),
    ];
  };
  const dermis = (side: 1 | -1): Vec[] => {
    const ys = xs(FLOOR, SURFACE, 12);
    return [
      [side * SKIN.right, DERMIS_LOW],
      [side * SKIN.right, SURFACE],
      ...ys.toReversed().map((y): Vec => [side * (edge(y) + 0.002), y]),
      [0, FLOOR],
      [0, DERMIS_LOW],
    ];
  };
  const fibers: Vec[][] = Array.from({ length: 14 }, (_, k) => {
    const side = k % 2 === 0 ? -1 : 1;
    const x0 = side * lerp(0.75, 2.1, hashed(k, 11));
    const y0 = lerp(DERMIS_LOW + 0.08, 0.88, hashed(k, 13));
    const a = hashed(k, 17) * Math.PI;
    return [-1, -0.4, 0.3, 1].map((s, i): Vec => [
      x0 + 0.17 * s * libm.cos(a),
      y0 + 0.17 * s * libm.sin(a) + 0.02 * (i % 2),
    ]);
  });
  const lobules: Vec[][] = Array.from({ length: 11 }, (_, k) => {
    const cx = lerp(SKIN.left + 0.22, SKIN.right - 0.22, k / 10);
    const cy = (DERMIS_LOW + FAT_LOW) / 2;
    return Array.from({ length: 14 }, (_, i): Vec => {
      const a = (i / 14) * TAU;
      return [
        cx + 0.2 * libm.cos(a),
        cy + 0.12 * libm.sin(a) * (1 + 0.1 * hashed(k, i)),
      ];
    });
  });
  const wide = 1 + 0.45 * inflamed;
  const blood = { membrane: BLOOD.capillary, lumen: BLOOD.rich };
  const plexus = (side: 1 | -1): Vec[] => [
    [side * SKIN.right, VESSEL],
    [side * (edge(VESSEL) + 0.02), VESSEL],
  ];
  const loopOf = (x: number): Vec[] => [
    [x - 0.06, VESSEL],
    [x - 0.04, ridgedAt(x) - 0.03],
    [x, ridgedAt(x) + 0.01],
    [x + 0.04, ridgedAt(x) - 0.03],
    [x + 0.06, VESSEL],
  ];
  const follicle: Vec[] = [
    [HAIR - 0.12, -0.12],
    [HAIR - 0.06, 0.4],
    [HAIR + 0.02, 0.85],
    [HAIR + 0.07, SURFACE],
  ];
  const shaft: Vec[] = [
    [HAIR - 0.1, -0.08],
    [HAIR - 0.04, 0.45],
    [HAIR + 0.04, 0.9],
    [HAIR + 0.1, SURFACE + 0.02],
    [HAIR + 0.24, SURFACE + 0.16],
    [HAIR + 0.45, SURFACE + 0.22],
  ];
  const coil: Vec[] = Array.from({ length: 49 }, (_, i): Vec => {
    const a = (i / 48) * 2 * TAU;
    return [
      GLAND[0] + 0.11 * libm.cos(a) + 0.04 * libm.cos(3.1 * a),
      GLAND[1] + 0.065 * libm.sin(a) + 0.035 * libm.sin(2.7 * a),
    ];
  });
  const duct: Vec[] = [
    coil[coil.length - 1]!,
    [GLAND[0] + 0.02, GLAND[1] + 0.35],
    [GLAND[0] - 0.05, 0.7],
    [PORE[0] + 0.02, 1.0],
    PORE,
  ];
  const skin = group({ key: "skin" }, [
    ...part("fat", [
      soft(lobules, HUE.fat, { key: "body" }),
      ...lobules.map((l, k) =>
        path(P.smooth(l, true), {
          fill: null,
          stroke: HUE.fatEdge,
          width: 0.012,
          key: `edge${k}`,
        }),
      ),
    ]),
    ...part("dermis", [
      facets([dermis(-1), dermis(1)], HUE.dermis, { key: "body" }),
      strokes(fibers, HUE.fiber, 0.018, pen),
    ]),
    ...part("skinVessels", [
      ...tubes([plexus(-1), plexus(1)], 0.085 * wide, 0.022 * wide, blood, {
        cap: "butt",
        join: "round",
      }),
      group(
        { key: "capillaries" },
        tubes(LOOPS.map(loopOf), 0.05 * wide, 0.013 * wide, blood, pen),
      ),
    ]),
    ...part("hairFollicle", [
      strokes([follicle], HUE.follicle, 0.11, { key: "body", ...pen }),
      strokes([shaft], HUE.hair, 0.028, { key: "hair", ...pen }),
    ]),
    ...part("sweatGland", [
      ...tubes(
        [coil, duct],
        0.042,
        0.011,
        {
          membrane: HUE.gland,
          lumen: HUE.lumen,
        },
        pen,
      ),
    ]),
    ...part("epidermis", [
      facets([outer(-1), outer(1)], HUE.skin, { key: "body" }),
      strokes(
        [
          xs(-SKIN.right, -top, 20).map((x): Vec => [x, SURFACE]),
          xs(top, SKIN.right, 20).map((x): Vec => [x, SURFACE]),
        ],
        darker(HUE.skin, 0.12),
        0.016,
        { key: "surface", ...pen },
      ),
    ]),
  ]);

  // ----- The cut, and what fills it.
  const clotLow = level;
  const clot = clotLow >= SURFACE - 0.06 ? [] : [cutLoop(clotLow, SURFACE, t)];
  const redsIn = Array.from({ length: 22 }, (_, k) => {
    const p = inCut(
      lerp(-1, 1, hashed(k, 31)),
      lerp(0.02, 1, hashed(k, 37)),
      t,
    );
    return [p[0], p[1], 0.03] as const;
  }).filter(([, y]) => y > clotLow + 0.03 && y < SURFACE - 0.05);
  const threads: Vec[][] = Array.from({ length: 9 }, (_, k) => {
    const v = lerp(0.1, 0.95, k / 8);
    const y = lerp(FLOOR + 0.06, SURFACE - 0.06, v);
    const w = halfAt(y, t) * 0.9;
    return [
      [-w, y + 0.03 * hashed(k, 41)] as Vec,
      [-w / 3, y - 0.04 + 0.08 * hashed(k, 43)] as Vec,
      [w / 3, y - 0.04 + 0.08 * hashed(k, 47)] as Vec,
      [w, y + 0.03 * hashed(k, 53)] as Vec,
    ];
  }).filter((l) => l[0]![1] > clotLow + 0.02);
  const dome = domeOf(t, SURFACE - 0.1, 0.22);
  const scabLoop: Vec[] = [
    ...xs(-top - 0.05, top + 0.05, 12).map((x): Vec => [
      x,
      SURFACE - 0.1 + 0.02 * libm.sin(x * 17),
    ]),
    ...dome,
  ];
  const wound = group({ key: "wound" }, [
    ...part(
      "scar",
      // Whole under the new tissue as that fades, so nothing shows through.
      [facets([cutLoop(FLOOR, SURFACE, t)], HUE.scar, { key: "body" })],
      t >= 3.4 ? 1 : 0,
    ),
    ...part(
      "granulation",
      [
        facets([cutLoop(FLOOR, level, t)], HUE.granulation, { key: "body" }),
        dots(
          Array.from({ length: 26 }, (_, k) => {
            const p = inCut(lerp(-1, 1, hashed(k, 61)), hashed(k, 67), t);
            return [p[0], p[1], 0.018] as const;
          }).filter(([, y]) => y < level - 0.03),
          darker(HUE.granulation, 0.12),
          { key: "grain" },
        ),
      ],
      (fill > 0.02 ? 1 : 0) * (1 - eased(t, 3.4, 4.4)),
    ),
    ...part(
      "trappedCells",
      redsIn.length === 0
        ? []
        : [
            facets(clot, HUE.clot, { key: "body" }),
            dots(redsIn, HUE.red, { key: "cells" }),
          ],
    ),
    ...part(
      "fibrin",
      threads.length === 0 ? [] : [strokes(threads, HUE.fibrin, 0.014, pen)],
    ),
    ...part(
      "collagen",
      [
        strokes(
          Array.from({ length: COLLAGEN }, (_, k) => {
            const v = lerp(0.06, 0.94, (k + 0.5) / COLLAGEN);
            const y = lerp(FLOOR + 0.03, SURFACE - 0.08, v);
            const w = halfAt(y, t) * 0.85;
            // Laid at random first, then relaid in parallel, along the skin.
            const a = lerp((hashed(k, 71) - 0.5) * 2.2, 0, relaid);
            const half = Math.min(w, lerp(0.09, w, relaid));
            const cx = lerp((hashed(k, 73) - 0.5) * (w - half), 0, relaid);
            return xs(-1, 1, 6).map((s, i): Vec => [
              cx + s * half * libm.cos(a),
              y +
                s * half * libm.sin(a) +
                0.012 * (1 - relaid) * libm.sin(i * 2.1 + k),
            ]);
          }).filter((l) => l[0]![1] < level - 0.02 || t >= 3),
          darker(HUE.collagen, 0.2),
          lerp(0.017, 0.03, relaid),
          pen,
        ),
      ],
      eased(t, 1.5, 2.0),
    ),
    ...part(
      "newVessels",
      [
        ...tubes(
          (
            [
              [
                [-edge(VESSEL) - 0.03, VESSEL],
                [-0.15, VESSEL + 0.12],
                [0.12, VESSEL + 0.1],
                [edge(VESSEL) + 0.03, VESSEL],
              ],
              [
                [-0.12, VESSEL + 0.07],
                [-0.15, VESSEL + 0.24],
                [-0.04, VESSEL + 0.31],
                [0.06, VESSEL + 0.24],
                [0.08, VESSEL + 0.07],
              ],
            ] as Vec[][]
          )
            .map((l) => l.filter(([, y]) => y < level + 0.04))
            .filter((l) => l.length > 1),
          0.045,
          0.012,
          blood,
          pen,
        ),
      ],
      newVesselsAt(t),
    ),
    ...part(
      "fibroblasts",
      [
        strokes(
          FIBROBLASTS.filter(([, v]) => v < fill * 0.95).map(([u, v, a]) => {
            const [x, y] = inCut(u, v, t);
            const turn = lerp(a, 0, relaid);
            return [-1, 0, 1].map((s): Vec => [
              x + 0.1 * s * libm.cos(turn),
              y + 0.1 * s * libm.sin(turn),
            ]);
          }),
          HUE.fibroblast,
          0.045,
          pen,
        ),
        dots(
          FIBROBLASTS.filter(([, v]) => v < fill * 0.95).map(([u, v]) => {
            const [x, y] = inCut(u, v, t);
            return [x, y, 0.021] as const;
          }),
          HUE.fibroblastNucleus,
          { key: "nuclei" },
        ),
      ],
      fill <= 0.1 ? 0 : 1 - 0.55 * eased(t, 3.6, 4.8),
    ),
    ...part(
      "neutrophils",
      [
        dots(
          NEUTROPHILS.map(([u, v]) => {
            const [x, y] = inCut(u, v, t);
            return [x, y, 0.052] as const;
          }),
          HUE.whiteCell,
          { key: "body" },
        ),
        hoops(
          NEUTROPHILS.map(([u, v]) => {
            const [x, y] = inCut(u, v, t);
            return [x, y, 0.052] as const;
          }),
          HUE.whiteCellRim,
          0.008,
          { key: "rim" },
        ),
        dots(
          NEUTROPHILS.flatMap(([u, v]) => {
            const [x, y] = inCut(u, v, t);
            return [-1, 0, 1].map(
              (s) => [x + 0.019 * s, y + 0.01 * (s * s), 0.014] as const,
            );
          }),
          HUE.whiteNucleus,
          { key: "nuclei" },
        ),
      ],
      neutrophilsAt(t),
    ),
    ...part(
      "macrophages",
      [
        soft(
          MACROPHAGES.map(([u, v], k) => {
            const [x, y] = inCut(u, v, t);
            return Array.from({ length: 12 }, (_, i): Vec => {
              const a = (i / 12) * TAU;
              const r = 0.08 * (1 + 0.18 * libm.sin(3 * a + k));
              return [x + r * libm.cos(a), y + r * 0.85 * libm.sin(a)];
            });
          }),
          mix(HUE.whiteCell, HUE.whiteCellRim, 0.25),
          { key: "body" },
        ),
        dots(
          MACROPHAGES.map(([u, v]) => {
            const [x, y] = inCut(u, v, t);
            return [x + 0.016, y, 0.03] as const;
          }),
          HUE.whiteNucleus,
          { key: "nuclei" },
        ),
      ],
      macrophagesAt(t),
    ),
    ...part(
      "newSkin",
      crept <= 0.02
        ? []
        : [
            facets(
              crept >= 0.98
                ? [
                    [
                      [-top - 0.01, SURFACE - under],
                      [top + 0.01, SURFACE - under],
                      [top + 0.01, SURFACE - under - thick],
                      [-top - 0.01, SURFACE - under - thick],
                    ],
                  ]
                : ([-1, 1] as const).map((side): Vec[] => {
                    const tip = side * top * (1 - crept);
                    return [
                      [side * (top + 0.01), SURFACE - under],
                      [tip, SURFACE - under],
                      [tip, SURFACE - under - 0.45 * thick],
                      [side * (top + 0.01), SURFACE - under - thick],
                    ];
                  }),
              mix(HUE.skin, HUE.scar, 0.25),
              { key: "body" },
            ),
          ],
    ),
    ...part(
      "scab",
      [
        soft([scabLoop], mix(HUE.clot, HUE.scab, dryAt(t)), { key: "body" }),
        dots(
          Array.from({ length: 7 }, (_, k) => {
            const x = lerp(-top, top, (k + 0.5) / 7);
            return [
              x,
              SURFACE -
                0.04 +
                0.1 * (1 - (x / top) * (x / top)) * (0.4 + 0.5 * hashed(k, 83)),
              0.026,
            ] as const;
          }),
          darker(mix(HUE.red, HUE.scab, dryAt(t)), 0.08),
          { key: "cells" },
        ),
      ],
      scab,
    ),
  ]);

  // ----- The chart.
  const ahead = (from: number, to: number): Vec[] =>
    Array.from({ length: 121 }, (_, i) => from + ((to - from) * i) / 120).map(
      (u): Vec => [xOf(u), yOf(strengthAt(u))],
    );
  const done = t <= 0 ? [] : ahead(0, t);
  const ticks = Array.from({ length: LAST + 1 }, (_, i) =>
    P.polyline([
      [xOf(i), CHART.y0],
      [xOf(i), CHART.y0 - 0.06],
    ]),
  );
  const chart = [
    ...part("timeline", [
      path(
        [
          P.polyline([
            [CHART.x0, CHART.y1 + 0.04],
            [CHART.x0, CHART.y0],
            [CHART.x1, CHART.y0],
          ]),
          ...ticks,
        ].flat(),
        { fill: null, stroke: HUE.axis, width: 0.02, ...pen },
      ),
    ]),
    ...part("unwounded", [
      path(
        P.polyline([
          [CHART.x0, yOf(1)],
          [CHART.x1, yOf(1)],
        ]),
        {
          fill: null,
          stroke: darker(HUE.skin, 0.2),
          width: 0.03,
          dash: [0.06, 0.05],
          ...pen,
        },
      ),
    ]),
    ...part("strength", [
      path(P.polyline(ahead(0, LAST)), {
        fill: null,
        stroke: HUE.axis,
        width: 0.014,
        opacity: 0.45,
        dash: [0.04, 0.05],
        ...pen,
      }),
      ...(done.length < 2
        ? [dots([[xOf(0), yOf(0), 0.05] as const], HUE.strength)]
        : [
            path(P.polyline(done), {
              fill: null,
              stroke: HUE.strength,
              width: 0.042,
              ...pen,
            }),
            dots([[...done.at(-1)!, 0.05] as const], HUE.strength),
          ]),
    ]),
  ];

  const at = (u: number, v: number): Vec => inCut(u, v, t);
  return {
    els: [skin, wound, ...chart],
    anchors: {
      epidermis: [-2.0, (SURFACE + 1.03) / 2],
      dermis: [-2.05, 0.55],
      fat: [SKIN.left + 0.22, (DERMIS_LOW + FAT_LOW) / 2],
      skinVessels: [1.5, VESSEL],
      hairFollicle: [HAIR - 0.06, 0.4],
      sweatGland: [GLAND[0] - 0.1, GLAND[1]],
      wound: [0, SURFACE],
      ...(clot.length > 0 && redsIn.length > 0
        ? { trappedCells: [redsIn[0]![0], redsIn[0]![1]] }
        : {}),
      ...(threads.length > 0 ? { fibrin: threads.at(-1)![1]! } : {}),
      ...(scab > 0.5 ? { scab: [0, SURFACE + 0.08] } : {}),
      ...(neutrophilsAt(t) > 0.5 ? { neutrophils: at(0.3, 0.3) } : {}),
      ...(macrophagesAt(t) > 0.5 ? { macrophages: at(0.4, 0.5) } : {}),
      ...(fill > 0.3 && t < 4 ? { granulation: at(0, 0.12) } : {}),
      ...(fill > 0.3 && t < 4.8 ? { fibroblasts: at(-0.1, 0.36) } : {}),
      ...(t > 2.2 ? { collagen: at(0.3, 0.6) } : {}),
      ...(newVesselsAt(t) > 0.5 ? { newVessels: [-0.15, VESSEL + 0.24] } : {}),
      ...(crept > 0.3
        ? { newSkin: [-top * (1 - crept * 0.5), FLAT + 0.04] }
        : {}),
      ...(t > 3.9 ? { scar: at(0, 0.5) } : {}),
      timeline: [lerp(CHART.x0, CHART.x1, 0.5), CHART.y0],
      unwounded: [CHART.x1 - 0.1, yOf(1)],
      strength: [xOf(t), yOf(strengthAt(t))],
    },
  };
}

// ----- The component ----------------------------------------------------------------------

const healingProps = z.object({
  /** A healing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the clot, 1 inflammation, 2 new tissue, 3 closed, 4 remodeling, 5 a year on. */
  heal: z.number().default(0),
  outline: z.string().optional(),
});
type HealingProps = z.infer<typeof healingProps>;

function healingOf(p: HealingProps): HealingBuild {
  if (p.heal < 0 || p.heal > LAST) {
    throw new RenderError(
      `"heal" counts the steps from the cut closed by its clot to the scar a year on, from 0 to ${LAST}, not ${p.heal}`,
      "heal",
    );
  }
  return {
    heal: p.heal,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const healingBuild = (given: Record<string, unknown>): HealingBuild =>
  healingOf(healingProps.parse(given));
export const drawHealing = (b: HealingBuild): Element[] => drawing(b).els;
export const healingAnchors = (
  b: HealingBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function healingAbsent(b: HealingBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    trappedCells: `the clot fills the cut until new tissue takes its place, by "heal" 2.1`,
    fibrin: `the clot's threads are there until new tissue takes their place, by "heal" 2.1`,
    scab: `the scab dries from "heal" 0.5 and falls off once the skin under it has closed, by 2.9`,
    neutrophils: `the first white cells come from "heal" 0.4 and are gone by 1.9`,
    macrophages: `the larger white cells come from "heal" 0.8 and are gone by 2.9`,
    granulation: `new tissue fills the cut from "heal" 1.4 and becomes scar by 4.3`,
    fibroblasts: `fibroblasts come with the new tissue, from "heal" 1.5`,
    collagen: `the fibroblasts lay collagen from "heal" 1.6`,
    newVessels: `new vessels grow in from "heal" 1.5`,
    newSkin: `the skin creeps in under the scab from "heal" 1.7`,
    scar: `the new tissue is a scar from "heal" 3.4`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Healing = component({
  describe:
    "How a cut heals, after the clot: a patch of skin cut into its dermis and closed by its clot; white cells come and clear it; new tissue grows up from the bottom, fibroblasts laying collagen and new vessels growing in, while the skin creeps in under the scab; the cut is drawn together, and over months the collagen is relaid in parallel, leaving a scar with no hair or sweat gland; with a chart of the scar's strength against the skin's.",
  props: healingProps,
  presets: "asset",
  render: (p: HealingProps): Element[] => {
    const b = healingOf(p);
    return [
      group(
        { key: "healing", trueColor: true, scaleWidth: true },
        lined(drawHealing(b), b.outline, ["skin", "wound"], ["body"]),
      ),
    ];
  },
  anchors: (p: HealingProps) => healingAnchors(healingOf(p)),
  absent: (p: HealingProps) => healingAbsent(healingOf(p)),
  bounds: () =>
    [
      FIELD.left - 0.1,
      FIELD.low - 0.1,
      FIELD.right + 0.1,
      FIELD.high + 0.1,
    ] as const,
});
