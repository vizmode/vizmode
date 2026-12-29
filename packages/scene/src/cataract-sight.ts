/**
 * One street by day and by night, as it is and as an eye with a clouded
 * lens gives it (cataract.ts). It is worked out, not blurred by eye. Of
 * the light that comes to the lens a share is scattered (`scattered`) and
 * lies over the whole picture as a veil; the rest is spread a little, and
 * the lens's yellow holds back more of the blue. By night the lamps are
 * hundreds of times brighter than the street, so the share of their light
 * that is scattered is what is seen: a glare round each, and a ring.
 */

import type { RGBA } from "./color.ts";
import { formatColor } from "./color.ts";
import { facets } from "./cell-geom.ts";
import { box } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { oval } from "./plant-geom.ts";
import {
  type RGB,
  colsOf,
  light,
  rowsOf,
  spreader,
  toInk,
} from "./spread-light.ts";
import { insidePolygon } from "./tube.ts";

/** Half the street's width and height, in degrees. */
export const WIDE = 50;
export const HIGH = 35;

/** The share of the light that a lens this clouded scatters, from 0, clear, to 1. */
export const MOST = 0.8;
export const scattered = (cloud: number): number => MOST * cloud;
/** How much of its red, green and blue the light keeps. */
export const kept = (cloud: number): RGB => [
  1 - 0.06 * cloud,
  1 - 0.14 * cloud,
  1 - 0.46 * cloud,
];

// ----- The street ---------------------------------------------------------------------------

interface Shape {
  readonly key: string;
  readonly loop: readonly Vec[];
  readonly day: string;
  readonly night: string;
}
const HORIZON = -4;
const disc = (x: number, y: number, r: number): Vec[] => oval([x, y], r, r, 28);
const same = (
  key: string,
  day: string,
  night: string,
  loops: readonly (readonly Vec[])[],
): Shape[] => loops.map((loop) => ({ key, loop, day, night }));

export const SHAPES: readonly Shape[] = [
  ...same("sky", "#74bfee", "#18213c", [box(-WIDE, HORIZON, WIDE, HIGH)]),
  ...same("grass", "#6fb04a", "#16261f", [box(-WIDE, -HIGH, WIDE, HORIZON)]),
  ...same("road", "#8c9197", "#3d4553", [
    [
      [6, HORIZON],
      [14, HORIZON],
      [44, -HIGH],
      [-22, -HIGH],
    ],
  ]),
  ...same("house", "#f3dcae", "#4c4640", [box(-44, -10, -16, 11)]),
  ...same("roof", "#c8432c", "#3a2524", [
    [
      [-48, 11],
      [-12, 11],
      [-30, 25],
    ],
  ]),
  ...same("door", "#2360bd", "#1a2743", [box(-24, -10, -18.5, 2)]),
  ...same("window", "#d9eef8", "#e9c069", [
    box(-41, -2, -34, 6),
    box(-32, -2, -26, 6),
  ]),
  ...same("trunk", "#7a4e2c", "#241d1a", [box(35, -9, 38.5, 6)]),
  ...same("leaves", "#2f8a45", "#15291f", [
    disc(31, 10, 7.5),
    disc(42, 10, 7.5),
    disc(36.5, 17, 9),
  ]),
  ...same("post", "#5d6670", "#39414d", [box(23.4, -10, 24.6, 22)]),
  ...same("hair", "#3d2a20", "#191514", [disc(-4, 4.4, 3.1)]),
  ...same("face", "#e2ab84", "#6d564a", [disc(-4, 3.3, 2.6)]),
  ...same("coat", "#7a3fc0", "#33264a", [
    [
      [-7.8, -1],
      [-6, 1],
      [-2, 1],
      [-0.2, -1],
      [0.4, -13],
      [-8.4, -13],
    ],
  ]),
  ...same("legs", "#34405c", "#191f2e", [
    box(-6.8, -21, -4.6, -13),
    box(-3.4, -21, -1.2, -13),
  ]),
  ...same("car", "#e8a81e", "#5a4a26", [
    [
      [2.5, -19],
      [2.5, -11],
      [5, -9.5],
      [7, -4],
      [17, -4],
      [19, -9.5],
      [21.5, -11],
      [21.5, -19],
    ],
  ]),
  ...same("glass", "#bfe0ee", "#2d3a4a", [
    [
      [6.6, -9.5],
      [8.2, -5.2],
      [15.8, -5.2],
      [17.4, -9.5],
    ],
  ]),
  ...same("tires", "#2b2f36", "#101318", [
    box(3.4, -21.5, 6.6, -19),
    box(17.4, -21.5, 20.6, -19),
  ]),
];
/** Its lamps, lit by night: where, how large, and how many times brighter than white they are. */
export const LAMPS: readonly {
  readonly at: Vec;
  readonly r: number;
  readonly power: number;
}[] = [
  { at: [5.6, -14], r: 1.35, power: 190 },
  { at: [18.4, -14], r: 1.35, power: 190 },
  { at: [24, 23], r: 1.6, power: 110 },
];
const LAMP_DAY = "#f6f3e6";
const LAMP_NIGHT = "#fff6da";

/** The street as it is, each place in it put where `to` has it. */
const street = (night: boolean, to: (p: Vec) => Vec): Element[] => [
  ...SHAPES.map((s, i) =>
    facets([s.loop.map(to)], night ? s.night : s.day, { key: `${s.key}${i}` }),
  ),
  ...LAMPS.map((l, i) =>
    facets(
      [disc(l.at[0], l.at[1], l.r).map(to)],
      night ? LAMP_NIGHT : LAMP_DAY,
      {
        key: `lamp${i}`,
      },
    ),
  ),
];

// ----- The same street, measured --------------------------------------------------------------

const GRID = { wide: WIDE, high: HIGH, step: 1 } as const;
const measure = (night: boolean): (() => Float64Array) => {
  let measured: Float64Array | undefined;
  return () => {
    if (measured !== undefined) {
      return measured;
    }
    const over = [
      ...SHAPES.map((s) => ({
        loop: s.loop,
        color: light(night ? s.night : s.day),
      })),
      ...LAMPS.map((l) => ({
        loop: disc(l.at[0], l.at[1], l.r),
        color: light(night ? LAMP_NIGHT : LAMP_DAY),
      })),
    ].map(({ loop, color }) => {
      const [us, vs] = [loop.map((p) => p[0]), loop.map((p) => p[1])];
      return {
        loop,
        color,
        box: [
          Math.min(...us),
          Math.min(...vs),
          Math.max(...us),
          Math.max(...vs),
        ],
      } as const;
    });
    const [cols, rows] = [colsOf(GRID), rowsOf(GRID)];
    const out = new Float64Array(cols * rows * 3);
    // Four looks to a point, so a thin thing counts for its share.
    const looks: readonly Vec[] = [
      [-0.25, -0.25],
      [0.25, -0.25],
      [-0.25, 0.25],
      [0.25, 0.25],
    ];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        for (const [du, dv] of looks) {
          const p: Vec = [
            clamp(-WIDE + (i + du) * GRID.step, -WIDE + 0.01, WIDE - 0.01),
            clamp(HIGH - (j + dv) * GRID.step, -HIGH + 0.01, HIGH - 0.01),
          ];
          let c: RGB = [0, 0, 0];
          for (const { loop, color, box: b } of over) {
            if (
              p[0] >= b[0] &&
              p[0] <= b[2] &&
              p[1] >= b[1] &&
              p[1] <= b[3] &&
              insidePolygon(loop, p)
            ) {
              c = color;
            }
          }
          for (let k = 0; k < 3; k++) {
            out[3 * (j * cols + i) + k]! += c[k]! / looks.length;
          }
        }
      }
    }
    measured = out;
    return out;
  };
};
const BY_DAY = spreader(GRID, measure(false));
const BY_NIGHT = spreader(GRID, measure(true));

/** How far a clouded lens spreads the light it doesn't scatter, and how far the veil of what it does, in degrees. */
const blurOf = (cloud: number): number => 0.35 + 2.4 * cloud;
const VEIL = 17;
/** Of a lamp's scattered light, how much lies round it, by how far off: a glare that thins out, and a ring. */
const GLARE = { core: 3, ring: 8.5, thin: 1.5 } as const;
const glareAt = (r: number): number => {
  const glow = 0.0021 / (1 + (r * r) / (GLARE.core * GLARE.core));
  const off = (r - GLARE.ring) / GLARE.thin;
  return glow + 0.0003 * libm.exp(-off * off);
};

/** The light at a place of the picture, for an eye whose lens is this clouded. */
export function seenAt(cloud: number, night: boolean): (p: Vec) => RGB {
  const of = night ? BY_NIGHT : BY_DAY;
  const [near, veil] = [of(blurOf(cloud)), of(VEIL)];
  const s = scattered(cloud);
  const keep = kept(cloud);
  const lamp = light(LAMP_NIGHT);
  return (p) => {
    const [a, b] = [near(p), veil(p)];
    const glare = night
      ? s *
        LAMPS.reduce(
          (sum, l) =>
            sum +
            l.power *
              Math.PI *
              l.r *
              l.r *
              glareAt(Math.hypot(p[0] - l.at[0], p[1] - l.at[1])),
          0,
        )
      : 0;
    const each = (k: 0 | 1 | 2): number =>
      keep[k] * (lerp(a[k], b[k], s) + glare * lamp[k]);
    return [each(0), each(1), each(2)];
  };
}

/** Rows and columns the picture is drawn in: more by night, for the rings. */
const drawnIn = (night: boolean): { rows: number; stops: number } =>
  night ? { rows: 105, stops: 81 } : { rows: 84, stops: 61 };

export interface Pane {
  /** Its middle, and how large a degree is. */
  readonly x: number;
  readonly y: number;
  readonly k: number;
}
/** Light as it is drawn: no brighter than white. */
export const shown = (v: number): number => toInk(clamp(v));

/** The street as an eye with a lens this clouded gives it, in a pane. */
export function picture(
  key: string,
  { x, y, k }: Pane,
  cloud: number,
  night: boolean,
  opacity = 1,
): Element[] {
  if (opacity <= 0.01) {
    return [];
  }
  // A clear lens gives the street as it is.
  const worked = clamp(cloud / 0.08);
  const [w, h] = [WIDE * k, HIGH * k];
  const frame = box(x - w, y - h, x + w, y + h);
  const to = ([u, v]: Vec): Vec => [x + u * k, y + v * k];
  const at = worked > 0.01 ? seenAt(cloud, night) : undefined;
  const { rows, stops: across } = drawnIn(night);
  const tall = (2 * h) / rows;
  return [
    group({ key, ...(opacity < 0.99 ? { opacity } : {}) }, [
      facets([box(x - w, y - h, x + w, y + h)], "#8c9197", { key: "body" }),
      ...(at === undefined
        ? []
        : [
            group(
              { key: "cells", clip: frame, container: false },
              Array.from({ length: rows }, (_, j) => {
                const v = HIGH - ((j + 0.5) * 2 * HIGH) / rows;
                const stops = Array.from({ length: across }, (_s, i) => {
                  const t = i / (across - 1);
                  const [r, g, b] = at([lerp(-WIDE, WIDE, t), v]);
                  const c: RGBA = [shown(r), shown(g), shown(b), 1];
                  return [t, formatColor(c)] as const;
                });
                // Each line runs on to the foot, under all the next ones, so
                // no gap shows between them however small they are drawn.
                return path(P.rect(x - w, y - h, 2 * w, 2 * h - j * tall), {
                  key: `row${j}`,
                  fill: {
                    gradient: "linear",
                    from: [x - w, 0],
                    to: [x + w, 0],
                    stops,
                  },
                  stroke: null,
                });
              }),
            ),
          ]),
      ...(worked < 0.99
        ? [
            group(
              {
                key: "sharp",
                clip: frame,
                container: false,
                ...(worked > 0.01 ? { opacity: 1 - worked } : {}),
              },
              street(night, to),
            ),
          ]
        : []),
      path(P.rect(x - w, y - h, 2 * w, 2 * h), {
        key: "frame",
        fill: null,
        stroke: "#64727e",
        width: 0.04,
      }),
    ]),
  ];
}
