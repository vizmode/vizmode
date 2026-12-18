/**
 * A turtle through its life, for a species whose build says what its
 * "young" look like (notebooks/assets.md, "Two lives: the salmon and the
 * sea turtle"): a clutch buried in the sand, one egg tearing as its
 * hatchling comes out, and from there a turtle, which changes by degrees
 * to the adult. Each stage is drawn at about one size; none is to scale.
 */

import { painted } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const TURTLE_STAGES = [
  "egg",
  "hatching",
  "hatchling",
  "juvenile",
  "adult",
] as const;

/** The grown turtle's place among them. */
export const TURTLE_ADULT = 4;

/** What a turtle looks like at one stage, over its build. */
export type TurtleLook = {
  readonly carapace: string;
  readonly accent: string;
  readonly seams: string;
  readonly plastron: string;
  readonly skin: string;
  readonly beak: string;
  readonly headAccent: string;
  readonly width: number;
  readonly height: number;
  readonly head: number;
  readonly eye: number;
  readonly flippers: number;
  /** How large it is drawn beside the adult: room for a bigger head. */
  readonly size: number;
};

/** What a turtle's young are: its build's "young". */
export interface TurtleYoung {
  readonly eggColor: string;
  readonly hatchling: TurtleLook;
  readonly juvenile: TurtleLook;
}

/** The box a nest is drawn in: the adult's. */
export interface Beach {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

const SAND = "#dcc594";
const DAMP = "#b79a62";
const HOLLOW = "#7d6540";

/** The beach's surface at u across it, 0 to 1. */
const dune = (b: Beach, u: number): number =>
  b.y1 - 0.06 * (b.y1 - b.y0) * (1 + 0.5 * libm.sin(5.2 * u + 0.6));

/** A clutch at the bottom of a hole in a beach, cut through to show it. */
export function drawNest(b: Beach, color: string, outline?: string): Element[] {
  const h = b.y1 - b.y0;
  const cx = (b.x0 + b.x1) / 2;
  const r = 0.083 * h;
  // A flask: a narrow way down and a round chamber under it.
  const side: Vec[] = [
    [0.15, 0.95],
    [0.14, 0.78],
    [0.2, 0.66],
    [0.37, 0.52],
    [0.43, 0.34],
    [0.36, 0.17],
    [0.2, 0.1],
  ].map(([x, y]): Vec => [x! * h, b.y0 + y! * h]);
  const way = [
    ...side.map(([x, y]): Vec => [cx - x, y]),
    ...side.toReversed().map(([x, y]): Vec => [cx + x, y]),
  ];
  const eggs: Vec[] = [];
  [4, 5, 4, 3].forEach((n, j) => {
    for (let i = 0; i < n; i++) {
      eggs.push([
        cx + (i - (n - 1) / 2) * 1.98 * r,
        b.y0 + 0.205 * h + j * 1.72 * r,
      ]);
    }
  });
  return [
    path(
      P.polyline(
        [
          [b.x0, b.y0],
          ...Array.from({ length: 25 }, (_, i): Vec => [
            lerp(b.x0, b.x1, i / 24),
            dune(b, i / 24),
          ]),
          [b.x1, b.y0],
        ],
        true,
      ),
      { key: "sand", ...painted(outline)(SAND) },
    ),
    group({ key: "nest" }, [
      path(P.smooth(way, true), { key: "fill", fill: DAMP, stroke: null }),
      ellipse(0.395 * h, 0.25 * h, {
        key: "chamber",
        at: [cx, b.y0 + 0.36 * h],
        fill: HOLLOW,
        stroke: null,
      }),
    ]),
    group(
      { key: "egg" },
      eggs.map((at, i) =>
        group({ key: `egg${i}`, at }, [
          circle(r, { key: "shell", ...painted(outline)(color) }),
          ellipse(r * 0.34, r * 0.22, {
            key: "glint",
            at: [-0.32 * r, 0.42 * r],
            fill: "#ffffff",
            stroke: null,
          }),
        ]),
      ),
    ),
  ];
}

/** How an egg torn open sits in its beach, and the hatchling in it. */
export function hatchingPlace(b: Beach): {
  readonly egg: Vec;
  readonly r: number;
  readonly at: Vec;
  readonly scale: number;
  readonly tilt: number;
} {
  const h = b.y1 - b.y0;
  const w = b.x1 - b.x0;
  const r = Math.min(0.36 * h, 0.29 * w);
  const egg: Vec = [b.x0 + 0.04 * w + r, b.y0 + 0.1 * h + r];
  return {
    egg,
    r,
    at: [egg[0] + 0.44 * r, egg[1] - 0.12 * r],
    scale: 0.86 * r,
    tilt: 12,
  };
}

/** One egg, up close, torn open round the hatchling coming out of it. */
export function drawHatching(
  b: Beach,
  color: string,
  inside: string,
  hatchling: readonly Element[],
  outline?: string,
): Element[] {
  const { egg, r, at, scale, tilt } = hatchingPlace(b);
  const h = b.y1 - b.y0;
  // The tear down the shell, ragged: leathery, it rips and does not crack.
  const tear = [1, 0.62, 0.3, 0, -0.3, -0.62, -1].map((v, i): Vec => {
    const x = 0.34 + 0.24 * Math.abs(v) + (i % 2 === 0 ? 0.05 : -0.07);
    const w = Math.sqrt(Math.max(0, 1 - x * x));
    return [x * r, v * w * r];
  });
  const round = Array.from({ length: 41 }, (_, i): Vec => {
    const a0 = libm.atan2(tear.at(-1)![1], tear.at(-1)![0]);
    const a1 = libm.atan2(tear[0]![1], tear[0]![0]);
    const a = lerp(a0, a1 - 2 * Math.PI, i / 40);
    return [r * libm.cos(a), r * libm.sin(a)];
  });
  return [
    path(
      P.polyline(
        [
          [b.x0, b.y0],
          ...Array.from({ length: 25 }, (_, i): Vec => [
            lerp(b.x0, b.x1, i / 24),
            b.y0 + h * (0.13 + 0.02 * libm.sin(i * 0.5)),
          ]),
          [b.x1, b.y0],
        ],
        true,
      ),
      { key: "sand", ...painted(outline)(SAND) },
    ),
    circle(r, { key: "eggInside", at: egg, fill: inside, stroke: null }),
    group({ key: "hatchling", at, rotate: tilt, scale }, [...hatchling]),
    group({ key: "egg", at: egg }, [
      polygon([...round, ...tear], {
        key: "shell",
        ...painted(outline)(color),
      }),
      ellipse(r * 0.2, r * 0.12, {
        key: "glint",
        at: [-0.42 * r, 0.56 * r],
        fill: "#ffffff",
        stroke: null,
      }),
    ]),
  ];
}
