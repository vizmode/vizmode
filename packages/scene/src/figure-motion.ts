/**
 * How an Anatomy figure moves (figure.ts's FigureMotion): where its
 * motion has come to, and each piece's loops there.
 *
 * A piece follows a warp, a few handles and where each has gone. One
 * handle carries it along. Two carry it and turn it, as a bone on its
 * joint: what lies between them keeps its shape. Three or more bend it:
 * every point of it follows the handles by the thin-plate spline, the
 * smoothest map that takes each handle exactly where it goes, so a wall
 * between two that part is stretched and never torn.
 *
 * A warp's handles are known at moments evenly apart, and pass smoothly
 * through each (Catmull-Rom). What follows from a piece's loops alone is
 * kept, and a warp that hasn't moved since the last frame keeps its
 * pieces as they were.
 */

import type { FigureFlow, FigureMotion, FigureWarp } from "./figure.ts";
import { FINE, decodeLoop } from "./figure.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";

/** Where a warp's handles have gone: the same object until they move. */
export interface Pose {
  readonly warp: Warp;
  readonly to: readonly Vec[];
}

interface Warp {
  readonly at: readonly Vec[];
  readonly keys: readonly (readonly Vec[])[];
  /** The spline's matrix inverted, by rows, for three handles or more. */
  readonly inverse?: readonly Float64Array[];
}

const points = (enc: string): Vec[] =>
  decodeLoop(enc).map(([x, y]): Vec => [x / FINE, y / FINE]);

/** The spline's kernel, of a distance across and up: r² log r, doubled. */
const bend = (dx: number, dy: number) => {
  const r2 = dx * dx + dy * dy;
  return r2 === 0 ? 0 : r2 * libm.log(r2);
};

/** A matrix inverted, by Gauss and Jordan, its largest pivots first. */
function inverted(m: readonly (readonly number[])[]): Float64Array[] {
  const n = m.length;
  const rows = m.map((row, i) =>
    Float64Array.from([...row, ...row.map((_, j) => (i === j ? 1 : 0))]),
  );
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) {
      if (Math.abs(rows[r]![c]!) > Math.abs(rows[best]![c]!)) {
        best = r;
      }
    }
    const pivot = rows[best]!;
    rows[best] = rows[c]!;
    rows[c] = pivot;
    const by = pivot[c]!;
    for (let j = c; j < 2 * n; j++) {
      pivot[j] = pivot[j]! / by;
    }
    for (const row of rows) {
      const f = row[c]!;
      if (row === pivot || f === 0) {
        continue;
      }
      for (let j = c; j < 2 * n; j++) {
        row[j] = row[j]! - f * pivot[j]!;
      }
    }
  }
  return rows.map((row) => row.slice(n));
}

function warpOf(w: FigureWarp): Warp {
  const at = points(w.at);
  const keys = w.to.map(points);
  if (at.length < 3) {
    return { at, keys };
  }
  const square = at.map(([x, y]) => [
    ...at.map(([u, v]) => bend(x - u, y - v)),
    1,
    x,
    y,
  ]);
  const side = [0, 1, 2].map((k) => [
    ...square.map((row) => row[at.length + k]!),
    0,
    0,
    0,
  ]);
  return { at, keys, inverse: inverted([...square, ...side]) };
}

const warps = new WeakMap<FigureMotion, readonly Warp[]>();
const poses = new WeakMap<Warp, Pose>();

/** Where a motion's count has come to, from 0 to its end. */
export function comeTo(m: FigureMotion, count: number): number {
  return m.round === true
    ? count - Math.floor(count / m.to) * m.to
    : Math.min(Math.max(count, 0), m.to);
}

/** Where each of a motion's warps has gone by a count. */
export function posesAt(m: FigureMotion, count: number): readonly Pose[] {
  let made = warps.get(m);
  if (made === undefined) {
    made = m.warps.map(warpOf);
    warps.set(m, made);
  }
  return made.map((warp) => {
    const n = warp.keys.length - 1;
    const s = (comeTo(m, count) / m.to) * n;
    const i = Math.min(Math.floor(s), Math.max(0, n - 1));
    const f = s - i;
    const key = (k: number) =>
      warp.keys[
        m.round === true
          ? (k + n) % Math.max(1, n)
          : Math.min(Math.max(k, 0), n)
      ]!;
    const [a, b, c, d] = [key(i - 1), key(i), key(i + 1), key(i + 2)];
    const along = (j: number, k: 0 | 1) => {
      const [p, q, r, t] = [a[j]![k], b[j]![k], c[j]![k], d[j]![k]];
      return (
        q +
        (f / 2) *
          (r - p + f * (2 * p - 5 * q + 4 * r - t + f * (3 * (q - r) + t - p)))
      );
    };
    const to = warp.at.map((_, j): Vec => [along(j, 0), along(j, 1)]);
    const had = poses.get(warp);
    if (
      had?.to.every((p, j) => p[0] === to[j]![0] && p[1] === to[j]![1]) === true
    ) {
      return had;
    }
    const pose = { warp, to };
    poses.set(warp, pose);
    return pose;
  });
}

/** How much of each handle's going a loop's points take, by warp. */
const shares = new WeakMap<Warp, Map<string, readonly Float64Array[]>>();

function sharesOf(warp: Warp, enc: string): readonly Float64Array[] {
  let byLoop = shares.get(warp);
  if (byLoop === undefined) {
    byLoop = new Map();
    shares.set(warp, byLoop);
  }
  let found = byLoop.get(enc);
  if (found === undefined) {
    const n = warp.at.length;
    const rows = warp.inverse!;
    found = decodeLoop(enc).map(([x, y]) => {
      const by = [...warp.at.map(([u, v]) => bend(x - u, y - v)), 1, x, y];
      return Float64Array.from({ length: n }, (_, j) =>
        by.reduce((sum, b, k) => sum + b * rows[k]![j]!, 0),
      );
    });
    byLoop.set(enc, found);
  }
  return found;
}

/** A loop's points where a pose has taken them, in the figure's pixels. */
export function posed({ warp, to }: Pose, enc: string): Vec[] {
  const { at } = warp;
  if (at.length >= 3) {
    return sharesOf(warp, enc).map((share): Vec => {
      let x = 0;
      let y = 0;
      for (let j = 0; j < at.length; j++) {
        x += share[j]! * to[j]![0];
        y += share[j]! * to[j]![1];
      }
      return [x, y];
    });
  }
  const [p, q] = at as readonly [Vec, Vec?];
  const [u, v] = to as readonly [Vec, Vec?];
  // How two handles turn it, and draw it out: (v − u) / (q − p).
  let [c, s] = [1, 0];
  if (q !== undefined && v !== undefined) {
    const [ax, ay] = [q[0] - p[0], q[1] - p[1]];
    const [bx, by] = [v[0] - u[0], v[1] - u[1]];
    const size = ax * ax + ay * ay;
    c = (ax * bx + ay * by) / size;
    s = (ax * by - ay * bx) / size;
  }
  return decodeLoop(enc).map(([x, y]): Vec => {
    const [dx, dy] = [x - p[0], y - p[1]];
    return [u[0] + c * dx - s * dy, u[1] + s * dx + c * dy];
  });
}

/** What each of a spline's terms comes to at a pose, and a straight one's. */
const terms = new WeakMap<Pose, readonly Vec[]>();

/** A point where a pose that bends has taken it. */
function bent(pose: Pose, [x, y]: Vec): Vec {
  const { warp, to } = pose;
  let by = terms.get(pose);
  if (by === undefined) {
    by = warp.inverse!.map((row) =>
      to.reduce<Vec>(
        ([u, v], p, j) => [u + row[j]! * p[0], v + row[j]! * p[1]],
        [0, 0],
      ),
    );
    terms.set(pose, by);
  }
  const n = warp.at.length;
  return by.reduce<Vec>(
    ([u, v], [p, q], k) => {
      const at = warp.at[k];
      const w =
        at !== undefined
          ? bend(x - at[0], y - at[1])
          : k === n
            ? 1
            : k === n + 1
              ? x
              : y;
      return [u + w * p, v + w * q];
    },
    [0, 0],
  );
}

/** The two files of a flow, and how far along each of their points is. */
interface Course {
  readonly sides: readonly [readonly Vec[], readonly Vec[]];
  readonly along: readonly number[];
  readonly shape: readonly Vec[];
}

const courses = new WeakMap<FigureFlow, Course>();

const between = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

/** From 0 to 1, starting and ending gently. */
const gently = (t: number): number => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

function courseOf(f: FigureFlow): Course {
  const had = courses.get(f);
  if (had !== undefined) {
    return had;
  }
  const [left, right] = [points(f.sides[0]), points(f.sides[1])];
  let s = 0;
  let was: Vec | undefined;
  const along = left.map((p, i) => {
    const now = between(p, right[i]!, 0.5);
    if (was !== undefined) {
      const [dx, dy] = [now[0] - was[0], now[1] - was[1]];
      s += Math.sqrt(dx * dx + dy * dy);
    }
    was = now;
    return s;
  });
  const made: Course = { sides: [left, right], along, shape: points(f.d) };
  courses.set(f, made);
  return made;
}

const ways = new Map<string, readonly Vec[]>();

function wayOf(enc: string): readonly Vec[] {
  let way = ways.get(enc);
  if (way === undefined) {
    way = decodeLoop(enc);
    ways.set(enc, way);
  }
  return way;
}

/** How far a thing takes to come in, before it starts along the course. */
const COMES = 20;

/**
 * The outlines of what a motion's flow has in it at a count, in the
 * figure's pixels: each that has come in, along its course or at rest
 * where it went out to, and moved as its warp moves what is round it.
 */
export function flowed(m: FigureMotion, f: FigureFlow, count: number): Vec[][] {
  const { sides, along, shape } = courseOf(f);
  const on = (d: number, lane: number): Vec => {
    let [lo, hi] = [0, along.length - 1];
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1;
      if (along[k]! <= d) {
        lo = k;
      } else {
        hi = k;
      }
    }
    const t = Math.min(1, (d - along[lo]!) / (along[hi]! - along[lo]!));
    return between(
      between(sides[0][lo]!, sides[0][hi]!, t),
      between(sides[1][lo]!, sides[1][hi]!, t),
      lane,
    );
  };
  const t = comeTo(m, count) / m.to;
  const pose = f.warp === undefined ? undefined : posesAt(m, count)[f.warp];
  return f.each.flatMap(({ seat, way, at, to, used }) => {
    const stops = wayOf(way);
    const k = Math.min(Math.floor(t * (stops.length - 1)), stops.length - 2);
    const [s, across] = between(
      stops[k]!,
      stops[k + 1]!,
      t * (stops.length - 1) - k,
    );
    const lane = across / 100;
    const size =
      gently((s + COMES) / COMES) *
      (used === undefined ? 1 : gently((used + COMES - s) / COMES));
    if (size === 0) {
      return [];
    }
    const d = Math.min(s, at ?? s, used ?? s);
    const run =
      d < f.from
        ? between(seat, on(f.from, lane), gently(d / f.from))
        : on(d, lane);
    const there =
      at === undefined || to === undefined || s <= at
        ? run
        : between(run, to, gently((s - at) / f.goes));
    const [x, y] = pose === undefined ? there : bent(pose, there);
    return [shape.map(([u, v]): Vec => [x + u * size, y + v * size])];
  });
}
