/**
 * How an amoeboid cell takes in its food (cell.ts), an amoeba a ciliate
 * or a white blood cell a bacterium: its prey lies against it, it puts
 * out a cup of pseudopods round it, the cup closes, and what was the
 * cell's surface is now the wall of a vacuole within it, into which its
 * lysosomes empty. Every step is the same for both, and only the prey,
 * and what is emptied into the vacuole, are the cell's own.
 */

import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  TAU,
  add,
  around,
  darker,
  dist,
  dots,
  lighter,
  mid,
  put,
  putAll,
  ramp,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import type { CellBuild } from "./cell-types.ts";
import { PREY } from "./cell-types.ts";

/** The places `engulf` rests at, the last before it comes round to the first. */
export const ENGULF_STEPS: readonly string[] = [
  "at rest",
  "its prey against it",
  "its pseudopods round its prey",
  "its prey closed in a vacuole",
  "its lysosomes emptied into the vacuole",
];

/** How deep the cup's wall is, a fold of the cell's surface. */
const FOLD = 0.085;

/** A meal at a moment: where it is, and what is round it. */
export interface Meal {
  /** How far through the steps, from 0 up to the last. */
  readonly e: number;
  readonly at: Vec;
  /** The way from the meal in to the cell. */
  readonly home: number;
  /** The radius of the room round the prey, and how deep the cup is. */
  readonly r: number;
  readonly fold: number;
  /** How far round the prey the cup reaches, radians to either side. */
  readonly round: number;
  readonly closed: boolean;
}

/**
 * The meal of a cell at rest `rest` long along each way out of its
 * middle, taken in from `from` (radians) and carried to `to`, or
 * undefined while there is none.
 */
export function mealOf(
  b: CellBuild,
  edge: (a: number) => number,
  from: number,
  to: Vec,
): Meal | undefined {
  const n = ENGULF_STEPS.length;
  const e = b.engulf - Math.floor(b.engulf / n) * n;
  if (e === 0) {
    return undefined;
  }
  const r0 = (PREY[b.prey].long / b.size) * 1.1 + 0.03;
  // It lies against the cell, and is held off as the cup takes its room.
  const beside = (PREY[b.prey].wide / b.size) * 1.1 + 0.02;
  const room = lerp(beside, r0, ramp(e, 1, 1.5));
  const stand = spoke([0, 0], edge(from) + room - 0.005, from);
  const come = 0.2 * (1 - ramp(e, 0, 0.8));
  const gone = ramp(e, 4.2, 4.97);
  return {
    e,
    at: mid(add(stand, spoke([0, 0], come, from)), to, ramp(e, 3, 3.85)),
    home: from + Math.PI,
    r: room * (1 - 0.12 * ramp(e, 3, 4)) * (1 - 0.98 * gone),
    fold: FOLD * ramp(e, 1, 1.4),
    // Most of the way round at its rest, and then closed.
    round:
      (Math.PI - FOLD / 2 / r0) *
      (0.72 * ramp(e, 1.05, 2) + 0.28 * ramp(e, 2.05, 2.96)),
    closed: e >= 3,
  };
}

/**
 * A cell's outline with the cup grown from it, or with the bulge the
 * closed vacuole still makes in it. The outline goes round the cell's
 * middle, so what of it the cup covers is one run of its points.
 */
export function cupped(loop: readonly Vec[], m: Meal): Vec[] {
  const R = m.r + m.fold;
  const n = loop.length;
  const near = loop.map((p) => dist(p, m.at));
  let first = 0;
  near.forEach((d, i) => {
    if (d < near[first]!) {
      first = i;
    }
  });
  if (near[first]! >= R || m.fold < 0.002) {
    return [...loop];
  }
  let i0 = first;
  let i1 = first;
  for (let k = 0; k < n && near[(i0 + n - 1) % n]! < R; k++) {
    i0 = (i0 + n - 1) % n;
  }
  for (let k = 0; k < n && near[(i1 + 1) % n]! < R; k++) {
    i1 = (i1 + 1) % n;
  }
  const cross = (inward: number, outward: number): Vec =>
    mid(
      loop[inward]!,
      loop[outward]!,
      (R - near[inward]!) / (near[outward]! - near[inward]! || 1),
    );
  const before = (i0 + n - 1) % n;
  const after = (i1 + 1) % n;
  const a = cross(i0, before);
  const z = cross(i1, after);
  const out: Vec[] = [];
  for (let i = after; ; i = (i + 1) % n) {
    out.push(loop[i]!);
    if (i === before) {
      break;
    }
  }
  /** A point's way round the meal from the cell, -pi to pi. */
  const way = (p: Vec): number => {
    const t = libm.atan2(p[1] - m.at[1], p[0] - m.at[0]) - m.home;
    return t - Math.round(t / TAU) * TAU;
  };
  const arc = (r: number, t0: number, t1: number): Vec[] => {
    const k = Math.max(2, Math.ceil((Math.abs(t1 - t0) * r) / 0.016));
    return Array.from({ length: k + 1 }, (_, i) =>
      spoke(m.at, r, m.home + lerp(t0, t1, i / k)),
    );
  };
  // Counter-clockwise the outline comes to the meal from the side where
  // the way round is positive, and leaves on the other.
  const [ta, tz] = [way(a), way(z)];
  if (m.closed) {
    return [...out, ...arc(R, ta, tz + TAU)];
  }
  const ups = Math.max(m.round, ta + 0.02);
  const downs = Math.max(m.round, -tz + 0.02);
  /** The round end of a fold, from its outer face to its inner or back. */
  const tip = (t: number, start: number): Vec[] => {
    const c = spoke(m.at, m.r + m.fold / 2, m.home + t);
    return [1, 2, 3].map((k) =>
      spoke(c, m.fold / 2, m.home + t + start + (k / 4) * Math.PI),
    );
  };
  return [
    ...out,
    ...arc(R, ta, ups),
    ...tip(ups, 0),
    ...arc(m.r, ups, -downs),
    ...tip(-downs, Math.PI),
    ...arc(R, -downs, tz),
  ];
}

/**
 * What the box holds of a meal: the room its cup takes, let in as the
 * prey comes, so the box grows and shrinks with it and never jumps.
 */
export const mealReach = (m: Meal): Vec[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    mid(
      [0, 0],
      spoke(m.at, (m.closed ? m.r + m.fold : m.r + FOLD) + 0.02, (i / 8) * TAU),
      ramp(m.e, 0, 0.6),
    ),
  );

/** The fold of clear cytoplasm round the prey, while the cup is open. */
export function cupOf(m: Meal): Vec[] | undefined {
  if (m.closed || m.round < 0.25 || m.fold < 0.04) {
    return undefined;
  }
  const line = Array.from({ length: 33 }, (_, i) =>
    spoke(m.at, m.r + m.fold / 2, m.home + lerp(-m.round, m.round, i / 32)),
  );
  return ribbon(line, () => m.fold / 2 - 0.016);
}

/** Moves what the vacuole has come to lie on out round it. */
export const aside = (m: Meal | undefined, p: Vec, r = 0): Vec => {
  if (m === undefined || !m.closed) {
    return p;
  }
  const d = dist(p, m.at);
  const least = m.r + r + 0.02;
  return d >= least
    ? p
    : spoke(m.at, least, libm.atan2(p[1] - m.at[1], p[0] - m.at[0]));
};

/** The vacuole the cup closed into, its wall what was the cell's membrane. */
export function vacuole(b: CellBuild, m: Meal): Element[] {
  if (!m.closed) {
    return [];
  }
  const c = b.colors;
  const loop = around(
    Array.from({ length: 40 }, (_, i) => spoke(m.at, m.r, (i / 40) * TAU)),
    40,
  );
  const acid = ramp(m.e, 3.4, 4);
  return [
    soft(
      [loop],
      mix(mix(c.surface, "#ffffff", 0.45), c.foodVacuoles, 0.3 * acid),
    ),
    rings([loop], c.membrane, Math.min(0.026, m.r * 0.5)),
  ];
}

/** The prey: whole, then broken down in the vacuole. */
export function prey(b: CellBuild, m: Meal): Element[] {
  const c = b.colors.prey;
  const half = PREY[b.prey].long / b.size;
  const wide = PREY[b.prey].wide / b.size;
  const turn = m.home + Math.PI / 2 - 0.35;
  const set = (pts: readonly Vec[]): Vec[] => putAll(pts, m.at, turn);
  const broken = ramp(m.e, 3.7, 4.35);
  const left = 1 - ramp(m.e, 4.3, 4.9);
  const shown = ramp(m.e, 0, 0.35) * (1 - broken);
  const bits = Array.from({ length: 9 }, (_, i) => {
    const p = spoke(
      m.at,
      Math.min(m.r * 0.62, half * (0.3 + 0.6 * hashed(i, 4))),
      i * 2.4 + 0.5,
    );
    return [p[0], p[1], wide * (0.2 + 0.16 * hashed(i, 5)) * left] as const;
  });
  return [
    ...(shown <= 0.01
      ? []
      : [
          group(
            shown >= 0.99 ? {} : { opacity: shown },
            b.prey === "bacterium"
              ? rod(half, wide, c, set)
              : slipper(half, wide, c, set),
          ),
        ]),
    ...(broken * left <= 0.02
      ? []
      : [dots(bits, darker(c, 0.04), { opacity: broken })]),
  ];
}

/** A rod-shaped bacterium: its envelope, and its DNA coiled within. */
function rod(
  half: number,
  wide: number,
  c: string,
  set: (pts: readonly Vec[]) => Vec[],
): Element[] {
  const line: Vec[] = [-1, -0.5, 0, 0.5, 1].map((u) => [u * (half - wide), 0]);
  const coil = Array.from({ length: 17 }, (_, i): Vec => {
    const u = i / 16;
    return [
      lerp(-0.62, 0.62, u) * (half - wide * 0.5),
      wide * 0.4 * libm.sin(i * 1.9),
    ];
  });
  return [
    soft([set(ribbon(line, () => wide))], darker(c, 0.1)),
    soft([set(ribbon(line, () => wide * 0.7))], mix(c, "#ffffff", 0.5)),
    strokes([set(coil)], darker(c, 0.14), wide * 0.22),
  ];
}

/** A small ciliate: rows of cilia, a mouth toward its front, a nucleus. */
function slipper(
  half: number,
  wide: number,
  c: string,
  set: (pts: readonly Vec[]) => Vec[],
): Element[] {
  const body = Array.from({ length: 24 }, (_, i): Vec => {
    const a = (i / 24) * TAU;
    const x = libm.cos(a);
    return [half * x, wide * libm.sin(a) * (1 - 0.18 * x)];
  });
  const hairs = body.map((p, i): Vec[] => {
    const a = (i / 24) * TAU;
    return [p, put([0.022, 0.006], p, a)];
  });
  return [
    strokes(hairs.map(set), darker(c, 0.08), 0.0065),
    soft([set(body)], darker(c, 0.08)),
    soft(
      [set(body.map(([x, y]): Vec => [x * 0.86, y * 0.78]))],
      mix(c, "#ffffff", 0.45),
    ),
    soft(
      [
        set(
          [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
            spoke([-half * 0.25, 0], wide * 0.4, (i / 8) * TAU),
          ),
        ),
      ],
      darker(c, 0.02),
    ),
    strokes(
      [
        set([
          [half * 0.62, wide * 0.55],
          [half * 0.45, wide * 0.2],
          [half * 0.28, wide * 0.3],
        ]),
      ],
      lighter(darker(c, 0.16), 0),
      0.011,
    ),
  ];
}

/** How far through emptying into the vacuole the nearest lysosomes are, and how far back. */
export const emptying = (
  m: Meal | undefined,
): { readonly go: number; readonly gone: number } =>
  m === undefined
    ? { go: 0, gone: 0 }
    : {
        go: ramp(m.e, 3.25, 3.85),
        gone: ramp(m.e, 3.75, 4) * (1 - ramp(m.e, 4.4, 5)),
      };
