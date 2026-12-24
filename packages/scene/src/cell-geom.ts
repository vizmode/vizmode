/**
 * A cell's outlines and the marks its organelles are drawn with (cell.ts).
 *
 * A cell is 2 long whatever its size, as every body plan's drawing is.
 * Each form's outline is a closed loop of points, counter-clockwise;
 * one dividing is a surface of revolution about the line between its
 * two halves, so its outline is a half width at each place along it.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const TAU = 2 * Math.PI;
export const DEG = Math.PI / 180;

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
export const dist = (a: Vec, b: Vec): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a: Vec, b: Vec, t = 0.5): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
/** A point `r` from `c` at `a` radians. */
export const spoke = (c: Vec, r: number, a: number): Vec => [
  c[0] + r * libm.cos(a),
  c[1] + r * libm.sin(a),
];
/** A local point turned by `a` radians, sized by `k` and moved to `c`. */
export const put = (p: Vec, c: Vec, a: number, k = 1): Vec => {
  const co = libm.cos(a) * k;
  const si = libm.sin(a) * k;
  return [c[0] + p[0] * co - p[1] * si, c[1] + p[0] * si + p[1] * co];
};
export const putAll = (
  pts: readonly Vec[],
  c: Vec,
  a: number,
  k = 1,
): Vec[] => {
  const co = libm.cos(a) * k;
  const si = libm.sin(a) * k;
  return pts.map(([x, y]) => [c[0] + x * co - y * si, c[1] + x * si + y * co]);
};

/** How far `t` is from `a` to `b`, eased, 0 before and 1 after. */
export const ramp = (t: number, a: number, b: number): number =>
  smoothstep(clamp((t - a) / (b - a)));

/**
 * Where one of many is as it and its sisters part from the one they were,
 * each division halving who is with it.
 */
export function parted(
  k: number,
  from: Vec,
  to: readonly Vec[],
  t: number,
): Vec {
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
    at = mid(at, middle, ramp(t, g * 0.25, g * 0.25 + 0.36));
    mates = next;
  }
  return mid(at, to[k]!, ramp(t, 0.75, 1));
}

// ----- Loops --------------------------------------------------------------------

/** The box round some points. */
export function boxOf(pts: readonly Vec[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** The outward normal at each point of a counter-clockwise loop. */
export function normals(loop: readonly Vec[]): Vec[] {
  const n = loop.length;
  return loop.map((_, i) => {
    const a = loop[(i + n - 1) % n]!;
    const b = loop[(i + 1) % n]!;
    const d = dist(a, b) || 1;
    return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
  });
}

/** A loop drawn in by `d` all round, or out where `d` is negative. */
export function inset(loop: readonly Vec[], d: number): Vec[] {
  const ns = normals(loop);
  return loop.map(([x, y], i) => [x - ns[i]![0] * d, y - ns[i]![1] * d]);
}

/** Whether a point is inside a loop. */
export function inside(loop: readonly Vec[], [x, y]: Vec): boolean {
  let odd = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [ax, ay] = loop[i]!;
    const [bx, by] = loop[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      odd = !odd;
    }
  }
  return odd;
}

/** How far a point is from a line through `pts`, closed or not. */
export function distanceTo(
  pts: readonly Vec[],
  [x, y]: Vec,
  closed = true,
): number {
  let best = Infinity;
  const n = pts.length;
  for (let i = closed ? 0 : 1; i < n; i++) {
    const [ax, ay] = pts[(i + n - 1) % n]!;
    const [bx, by] = pts[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    const ex = ax + t * dx - x;
    const ey = ay + t * dy - y;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
}

/** A loop's points evenly by length, `n` of them, with where each begins. */
export function around(loop: readonly Vec[], n: number, shift = 0): Vec[] {
  const at = [0];
  for (let i = 1; i <= loop.length; i++) {
    at.push(at[i - 1]! + dist(loop[i - 1]!, loop[i % loop.length]!));
  }
  const total = at.at(-1)!;
  const out: Vec[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (((i + shift) / n) % 1) * total;
    if (d < at[j]!) {
      j = 0;
    }
    while (j < loop.length - 1 && at[j + 1]! < d) {
      j++;
    }
    const f = (d - at[j]!) / (at[j + 1]! - at[j]! || 1);
    out.push(mid(loop[j]!, loop[(j + 1) % loop.length]!, f));
  }
  return out;
}

/** The part of an open line from share `a` to share `b` of its length. */
export function stretch(line: readonly Vec[], a: number, b: number): Vec[] {
  const at = [0];
  for (let i = 1; i < line.length; i++) {
    at.push(at[i - 1]! + dist(line[i - 1]!, line[i]!));
  }
  const total = at.at(-1)!;
  const point = (s: number): Vec => {
    let j = 0;
    while (j < line.length - 2 && at[j + 1]! < s) {
      j++;
    }
    return mid(
      line[j]!,
      line[j + 1]!,
      clamp((s - at[j]!) / (at[j + 1]! - at[j]! || 1)),
    );
  };
  const s0 = a * total;
  const s1 = b * total;
  return [
    point(s0),
    ...line.filter((_, i) => at[i]! > s0 + 1e-6 && at[i]! < s1 - 1e-6),
    point(s1),
  ];
}

/**
 * A ribbon along a line, `half` its half width at each share of it, its
 * ends rounded.
 */
export function ribbon(
  line: readonly Vec[],
  half: (u: number) => number,
): Vec[] {
  const n = line.length;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(n - 1, i + 1)]!;
    const d = dist(a, b) || 1;
    const h = half(i / (n - 1));
    const nx = (-(b[1] - a[1]) / d) * h;
    const ny = ((b[0] - a[0]) / d) * h;
    left.push([line[i]![0] + nx, line[i]![1] + ny]);
    right.push([line[i]![0] - nx, line[i]![1] - ny]);
  }
  const cap = (c: Vec, from: Vec): Vec[] => {
    const r = dist(c, from);
    const a0 = libm.atan2(from[1] - c[1], from[0] - c[0]);
    return [1, 2, 3].map((k) => spoke(c, r, a0 - (k / 4) * Math.PI));
  };
  return [
    ...left,
    ...cap(line[n - 1]!, left[n - 1]!),
    ...right.reverse(),
    ...cap(line[0]!, right.at(-1)!),
  ];
}

// ----- Outlines -------------------------------------------------------------------

/** A round cell's outline at rest: half axes `a` and `b`, a little uneven. */
export function roundOutline(
  a: number,
  b: number,
  uneven: number,
  n = 48,
): Vec[] {
  return Array.from({ length: n }, (_, i): Vec => {
    const t = (i / n) * TAU;
    const k =
      1 +
      uneven *
        (0.022 * libm.sin(2 * t + 0.5) +
          0.02 * libm.sin(3 * t + 0.8) +
          0.007 * libm.sin(5 * t + 2.2));
    return [a * k * libm.cos(t), b * k * libm.sin(t)];
  });
}

/** A box with rounded corners, its sides bowed a little: a walled cell's. */
export function boxOutline(a: number, b: number, n = 88): Vec[] {
  const fine = Array.from({ length: 360 }, (_, i): Vec => {
    const t = ((i + 0.5) / 360) * TAU;
    const c = libm.cos(t);
    const s = libm.sin(t);
    // A superellipse: nearly straight sides, corners well rounded.
    const r = libm.pow(
      libm.pow(Math.abs(c), 7) + libm.pow(Math.abs(s), 7),
      -1 / 7,
    );
    const lean = 0.035 * s * r;
    return [
      a * (r * c + lean + 0.012 * libm.sin(3 * s * r)),
      b * (r * s + 0.02 * libm.sin(2.2 * c * r + 0.6)),
    ];
  });
  return around(fine, n);
}

/** One of the two bodies a dividing cell is drawn from: a circle on its axis. */
export interface Lobe {
  readonly x: number;
  readonly r: number;
}

/**
 * The outline of two lobes joined by a neck of half width `neck`, along
 * x. A `neck` under `apart` draws them as two loops, each its own.
 */
export function lobed(
  left: Lobe,
  right: Lobe,
  neck: number,
  apart = 0.03,
): Vec[][] {
  const halfAt = (l: Lobe, x: number): number =>
    Math.sqrt(Math.max(0, l.r * l.r - (x - l.x) * (x - l.x)));
  const loop = (h: (x: number) => number, x0: number, x1: number): Vec[] => {
    const n = 44;
    const top: Vec[] = [];
    const bottom: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      const x = (x0 + x1) / 2 - ((x1 - x0) / 2) * libm.cos((i / n) * Math.PI);
      const y = h(x);
      bottom.push([x, -y]);
      if (i > 0 && i < n) {
        top.push([x, y]);
      }
    }
    return [...bottom, ...top.reverse()];
  };
  const joined = right.x - right.r < left.x + left.r;
  if (neck < apart || (!joined && neck <= 0)) {
    return [left, right].map((l) =>
      loop((x) => halfAt(l, x), l.x - l.r, l.x + l.r),
    );
  }
  const widest = Math.max(left.r, right.r);
  const h = (x: number): number => {
    const body = Math.max(halfAt(left, x), halfAt(right, x));
    if (x <= left.x || x >= right.x) {
      return body;
    }
    // The neck runs into each lobe, rounded where they meet.
    const k = 0.5 * Math.min(left.r, right.r);
    const near = Math.max(0, k - Math.abs(body - neck));
    return Math.min(widest, Math.max(body, neck) + (near * near) / (4 * k));
  };
  return [loop(h, left.x - left.r, right.x + right.r)];
}

/**
 * The outline of a rod `2 * a` long with round ends, pinched at its
 * middle by `pinch`, 0 to 1: at 1 two rods end to end, `gap` apart.
 * `deep` draws the layer that far in from its surface, or out where it
 * is negative, the layers keeping their thickness round the pinch.
 */
export function rodOutline(
  a: number,
  r: number,
  pinch: number,
  gap = 0,
  deep = 0,
): Vec[][] {
  const R = r - deep;
  const cap = (d: number): number =>
    d >= R ? R : Math.sqrt(Math.max(0, R * R - (R - d) * (R - d)));
  const A = a + gap / 2 - deep;
  const s = gap / 2 + deep;
  // A layer outside the surface joins the two until the gap has room for it.
  const waist = Math.max(0, (1 - pinch) * r - s) / R;
  // Sampled closely where it is round.
  const round = (x: number, way: number): number[] =>
    Array.from(
      { length: 13 },
      (_, i) => x + way * R * (1 - libm.cos((i / 12) * (Math.PI / 2))),
    );
  const loop = (xs: readonly number[], h: (x: number) => number): Vec[] => [
    ...xs.map((x): Vec => [x, -h(x)]),
    ...xs
      .slice(1, -1)
      .map((x): Vec => [x, h(x)])
      .reverse(),
  ];
  const flat = (x0: number, x1: number): number[] =>
    Array.from({ length: 7 }, (_, i) => lerp(x0, x1, (i + 1) / 8));
  if (pinch > 0 && waist < 0.03) {
    const one = loop(
      [...round(s, 1), ...flat(s + R, A - R), ...round(A, -1).reverse()],
      (x) => Math.min(cap(x - s), cap(A - x)),
    );
    return [one.map(([x, y]): Vec => [-x, -y]), one];
  }
  const h = (x: number): number =>
    Math.min(
      cap(A - Math.abs(x)),
      lerp(cap(Math.max(0, Math.abs(x) - s * (1 - waist))), R, waist),
    );
  const right = [...round(0, 1), ...flat(R, A - R), ...round(A, -1).reverse()];
  return [
    loop(
      [
        ...right
          .slice(1)
          .map((x) => -x)
          .reverse(),
        ...right,
      ],
      h,
    ),
  ];
}

// ----- Marks ---------------------------------------------------------------------

export const closedAll = (loops: readonly (readonly Vec[])[]): P.Path =>
  loops.flatMap((l) => P.polyline(l, true));

/** Loops filled as one shape, their corners kept. */
export const facets = (
  loops: readonly (readonly Vec[])[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element => path(closedAll(loops), { fill, stroke: null, ...extra });

/** Loops filled as smooth curves through their points, as one shape. */
export const soft = (
  loops: readonly (readonly Vec[])[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    loops.flatMap((l) => P.smooth(l, true)),
    { fill, stroke: null, ...extra },
  );

const PEN = { fill: null, cap: "round", join: "round" } as const;

/** Lines through few points each, smoothed, drawn as one. */
export const strokes = (
  lines: readonly (readonly Vec[])[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    lines.flatMap((l) => P.smooth(l)),
    { ...PEN, stroke: color, width, ...extra },
  );

/** Smooth closed lines drawn as one. */
export const rings = (
  loops: readonly (readonly Vec[])[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    loops.flatMap((l) => P.smooth(l, true)),
    { ...PEN, stroke: color, width, ...extra },
  );

/** Round dots as one shape: `[x, y, r]` each. */
export const dots = (
  at: readonly (readonly [number, number, number])[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    at.flatMap(([x, y, r]) => P.circle(x, y, r)),
    { fill, stroke: null, ...extra },
  );

/** Round dots' edges as one line. */
export const hoops = (
  at: readonly (readonly [number, number, number])[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    at.flatMap(([x, y, r]) => P.circle(x, y, r)),
    { ...PEN, stroke: color, width, ...extra },
  );

/**
 * Tubes of membrane round a lumen: the lines drawn wide in the
 * membrane's color, then narrower in the lumen's, so tubes that meet
 * open into one another.
 */
export const tubes = (
  lines: readonly (readonly Vec[])[],
  width: number,
  membrane: number,
  colors: { readonly membrane: string; readonly lumen: string },
  extra: Record<string, unknown> = {},
): Element[] => [
  strokes(lines, colors.membrane, width, extra),
  strokes(lines, colors.lumen, width - 2 * membrane, extra),
];

/** A color a step darker, as the side of a cut body away from the light. */
export const darker = (c: string, by = 0.1): string => toned(c, -by, 0.01);
export const lighter = (c: string, by = 0.06): string => toned(c, by, -0.005);
