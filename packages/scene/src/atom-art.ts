/**
 * What the drawings of chemistry are drawn with (atoms.ts, reactions.ts): atoms and
 * their particles as spheres lit from the upper left, an electron's
 * cloud as it would be seen through, and light on a dark ground.
 *
 * The cloud is hydrogen's own. `seenThrough` adds up all of it that lies
 * along the line of sight, so it is densest in the middle and has no edge.
 */

import { dots } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import { hex } from "./electric-art.ts";
import type { Gradient } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { radial } from "./gradient.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** A sphere's own colors: where the light falls, all over, and at its edge. */
export type Tones = readonly [lit: string, own: string, dark: string];
export type Puff = readonly [x: number, y: number, r: number];

/** What each is painted with. An atom's color only tells it from the others. */
export const ATOM: Readonly<
  Record<
    | "hydrogen"
    | "carbon"
    | "oxygen"
    | "sodium"
    | "chlorine"
    | "iron"
    | "proton"
    | "neutron"
    | "pudding",
    Tones
  >
> = {
  hydrogen: ["#ffffff", "#dde4ec", "#8594a5"],
  carbon: ["#bcc6d0", "#66727f", "#323b46"],
  oxygen: ["#ffc2b6", "#dc5f51", "#992f26"],
  sodium: ["#eadcfb", "#a987d6", "#68459a"],
  chlorine: ["#dcf5cf", "#86c46f", "#3f7a35"],
  iron: ["#eceff2", "#8f9aa5", "#48525d"],
  proton: ["#ffb9ae", "#d9493e", "#8f241d"],
  neutron: ["#e9eef4", "#98a2ae", "#56616e"],
  pudding: ["#ffe2c9", "#eda878", "#b26a3d"],
};

/** The paint of a sphere with its middle at `at`. */
export const lit = (
  [x, y]: Vec,
  r: number,
  [light, own, dark]: Tones,
): Gradient =>
  radial(
    [x, y],
    r,
    [
      [0, light],
      [0.42, own],
      [0.8, own],
      [1, dark],
    ],
    { focus: [x - 0.38 * r, y + 0.42 * r] },
  );
/** One sphere. */
export const sphere = (
  key: string,
  at: Vec,
  r: number,
  tones: Tones,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.circle(at[0], at[1], r), {
    fill: lit(at, r, tones),
    stroke: null,
    key,
    ...extra,
  });
/** Many, each lit by itself. */
export const spheres = (
  key: string,
  at: readonly Puff[],
  tones: Tones,
): Element[] =>
  at.length === 0
    ? []
    : [
        group(
          { key },
          at.map(([x, y, r], i) =>
            sphere(`${i}`, [x, y], r, tones, { container: false }),
          ),
        ),
      ];
/** Plus signs, or minus, on what carries a charge. */
export const signs = (
  key: string,
  at: readonly Puff[],
  plus = true,
  color = "#ffffff",
): Element[] =>
  at.length === 0
    ? []
    : [
        path(
          at.flatMap(([x, y, r]) => [
            ...P.polyline([
              [x - 0.4 * r, y],
              [x + 0.4 * r, y],
            ]),
            ...(plus
              ? P.polyline([
                  [x, y - 0.4 * r],
                  [x, y + 0.4 * r],
                ])
              : []),
          ]),
          {
            key,
            fill: null,
            stroke: color,
            width: 0.17 * at.reduce((w, q) => Math.max(w, q[2]), 0),
            cap: "round",
          },
        ),
      ];

/**
 * How much of hydrogen's cloud lies along the line of sight, `q` Bohr
 * radii from the middle, where 1 is as much as there is at the middle.
 */
export const seenThrough = (q: number): number => {
  const n = 240;
  const d = 9 / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const z = i * d;
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * libm.exp(-2 * Math.sqrt(q * q + z * z));
  }
  return (2 * sum * d) / 3;
};
/** The cloud, out to `r`, where a Bohr radius is drawn `k` long. */
export const cloud = (
  key: string,
  at: Vec,
  r: number,
  k: number,
  color: string,
  strength = 1,
): Element =>
  path(P.circle(at[0], at[1], r), {
    key,
    fill: radial(
      at,
      r,
      Array.from({ length: 21 }, (_, i) => {
        const t = i / 20;
        return [t, `${color}${hex(strength * seenThrough((t * r) / k))}`] as [
          number,
          string,
        ];
      }),
    ),
    stroke: null,
    container: false,
  });

/** Light around a point, fading to nothing, kept inside a box where one is given. */
export const glow = (
  key: string,
  at: Vec,
  r: number,
  color: string,
  strength = 0.6,
  within?: readonly [x0: number, y0: number, x1: number, y1: number],
): Element => {
  const [x0, y0, x1, y1] = within ?? [-Infinity, -Infinity, Infinity, Infinity];
  const [a, b] = [Math.max(x0, at[0] - r), Math.max(y0, at[1] - r)];
  const [c, d] = [Math.min(x1, at[0] + r), Math.min(y1, at[1] + r)];
  return path(
    within === undefined
      ? P.circle(at[0], at[1], r)
      : P.rect(a, b, c - a, d - b, 0),
    {
      key,
      fill: radial(at, r, [
        [0, `${color}${hex(strength)}`],
        [0.35, `${color}${hex(0.5 * strength)}`],
        [0.7, `${color}${hex(0.13 * strength)}`],
        [1, `${color}00`],
      ]),
      stroke: null,
      container: false,
    },
  );
};

/** The dark round window the smallest things are seen in, and its rim. */
export const NIGHT = ["#22344f", "#141d2b"] as const;
export const windowOn = (at: Vec, r: number): Element[] => [
  path(P.circle(at[0], at[1], r), {
    key: "body",
    fill: radial(at, r, [
      [0, NIGHT[0]],
      [1, NIGHT[1]],
    ]),
    stroke: null,
  }),
];
export const windowRim = (at: Vec, r: number): Element =>
  path(P.circle(at[0], at[1], r), {
    key: "windowRim",
    fill: null,
    stroke: "#7f9db5",
    width: 0.05,
  });
/** Small lights of one color. */
export const sparks = (
  key: string,
  at: readonly Puff[],
  color: string,
  opacity = 1,
): Element[] =>
  at.length === 0 ? [] : [dots(at, color, { key, opacity, container: false })];
