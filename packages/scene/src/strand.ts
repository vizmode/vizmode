/**
 * Strand: a soft limb as a curve of fixed length in space, shared by the
 * plans whose limbs have no joints (cephalopod.ts's arms and tentacles,
 * cnidarian.ts's tentacles and oral arms). A strand is its root, the way
 * it starts, its length, and how it turns at each point along it. Every
 * step is the same length, so whatever it bends to, it is exactly as long
 * as it was; and two poses blend by the angles they point at, never by
 * their points, so it keeps its length between them too.
 *
 * A strand is drawn as a swept sphere: the union of the capsules its
 * steps project to, which is whole however tightly it curls.
 */

import { clamp, lerp } from "./kit.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import type { Camera, V3 } from "./tube.ts";
import {
  add3,
  cross3,
  dot3,
  len3,
  norm3,
  project,
  rotate3,
  scale3,
  sub3,
} from "./tube.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;

/** Steps along a strand: enough that a curl reads round. */
export const STRAND_STEPS = 40;

/** A soft limb's centerline and its radius at each point. */
export interface Thread {
  readonly pts: readonly V3[];
  readonly r: readonly number[];
}

/**
 * A strand that has an underside: the side of it that faces the mouth at
 * each point, where an arm's suckers sit.
 */
export interface Strand extends Thread {
  readonly oral: readonly V3[];
}

/**
 * A curve `length` long from `root` that points along `direction(u)` at
 * each share `u` of its way. Two poses of it blend by blending what
 * `direction` is made from, its angles, so it keeps its length.
 */
export function thread(
  root: V3,
  direction: (u: number) => V3,
  length: number,
  radius: (u: number) => number,
  steps = STRAND_STEPS,
): Thread {
  const du = length / steps;
  let p = root;
  const pts: V3[] = [root];
  const r: number[] = [radius(0)];
  for (let i = 0; i < steps; i++) {
    p = add3(p, scale3(norm3(direction((i + 0.5) / steps)), du));
    pts.push(p);
    r.push(radius((i + 1) / steps));
  }
  return { pts, r };
}

/**
 * A curve `length` long from `root`, starting along `T0`, its tangent
 * turned at each point by `bend` (a rotation, radians per unit length,
 * about the axis it points along). Each step is the same length, so the
 * curve is exactly as long whatever it bends; the oral side turns with
 * the tangent, so the suckers stay on it as an arm curls.
 */
export function strand(
  root: V3,
  T0: V3,
  O0: V3,
  length: number,
  radius: (u: number) => number,
  bend: (u: number, T: V3) => V3,
  steps = STRAND_STEPS,
): Strand {
  const du = length / steps;
  let T = norm3(T0);
  let O = norm3(sub3(O0, scale3(T, dot3(O0, T))), norm3(cross3(T, [0, 0, 1])));
  let p = root;
  const pts: V3[] = [root];
  const oral: V3[] = [O];
  const r: number[] = [radius(0)];
  for (let i = 0; i < steps; i++) {
    const w = bend((i + 0.5) / steps, T);
    const k = len3(w);
    if (k * du > 1e-9) {
      const axis = scale3(w, 1 / k);
      const deg = (k * du) / DEG;
      p = add3(p, scale3(rotate3(T, axis, deg / 2), du));
      T = norm3(rotate3(T, axis, deg));
      O = norm3(rotate3(O, axis, deg));
    } else {
      p = add3(p, scale3(T, du));
    }
    pts.push(p);
    oral.push(O);
    r.push(radius((i + 1) / steps));
  }
  return { pts, oral, r };
}

/** A curve's length, summed along it. */
export function curveLength(pts: readonly V3[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    s += len3(sub3(pts[i]!, pts[i - 1]!));
  }
  return s;
}

/** A rotation turning `T` toward `D` at `k` radians per unit length. */
export function toward(T: V3, D: V3, k: number): V3 {
  const a = cross3(T, D);
  const l = len3(a);
  return l < 1e-9 ? [0, 0, 0] : scale3(a, k / l);
}

/**
 * Two poses of one strand blended as it moves between them: the angles
 * it points at along its length are blended, never its points, so it
 * keeps its length. Each pose is read as its heading round the axis
 * `about` and its slope along that axis at every step, the heading
 * carried on from step to step through whole turns, so a curl unwinds
 * and an arm swings round by its own side. Blended as bare directions
 * instead, an arm swinging from behind to ahead turns by the shortest
 * way, which near a half turn may be down through the bottom.
 */
export function blendCurves(
  a: Strand,
  c: Strand,
  t: number,
  about: "z" | "y" = "z",
): Strand {
  if (t <= 0) {
    return a;
  }
  if (t >= 1) {
    return c;
  }
  const up = about === "z" ? 2 : 1;
  const across = about === "z" ? 1 : 2;
  const angles = (q: Strand): (readonly [number, number, number])[] => {
    let last = 0;
    return q.pts.slice(1).map((p, i) => {
      const d = sub3(p, q.pts[i]!);
      const l = len3(d);
      const h = libm.atan2(d[across], d[0]);
      last =
        i === 0 ? h : h + 2 * Math.PI * Math.round((last - h) / (2 * Math.PI));
      return [last, libm.asin(clamp(d[up] / Math.max(l, 1e-9), -1, 1)), l];
    });
  };
  const from = angles(a);
  const to = angles(c);
  const blend3 = (x: V3, y: V3): V3 =>
    norm3(add3(scale3(x, 1 - t), scale3(y, t)), x);
  let p = add3(scale3(a.pts[0]!, 1 - t), scale3(c.pts[0]!, t));
  const pts: V3[] = [p];
  for (let i = 0; i < from.length; i++) {
    const [h0, e0, l0] = from[i]!;
    const [h1, e1, l1] = to[i]!;
    const h = lerp(h0, h1, t);
    const e = lerp(e0, e1, t);
    const l = lerp(l0, l1, t);
    const flat = l * libm.cos(e);
    const [x, y, z] = [flat * libm.cos(h), flat * libm.sin(h), l * libm.sin(e)];
    p = add3(p, about === "z" ? [x, y, z] : [x, z, y]);
    pts.push(p);
  }
  return {
    pts,
    oral: a.oral.map((o, i) => blend3(o, c.oral[i]!)),
    r: a.r.map((r, i) => lerp(r, c.r[i]!, t)),
  };
}

/** Points counterclockwise, so outlines in one path fill as their union. */
export function ccw(pts: readonly Vec[]): Vec[] {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a < 0 ? pts.slice().reverse() : pts.slice();
}

/**
 * A thin strand's outline as points already on the page, `half` wide
 * either side at each: one smooth shape rounded at its tip, where a
 * swept sphere would take hundreds of points and a jellyfish has
 * hundreds of tentacles. With `tol`, it is drawn through only as many
 * of its points as keep it within that of every one (`P.fitted`).
 */
export function ribbonPath(
  q: readonly Vec[],
  half: (i: number, side: -1 | 1) => number,
  tol = 0,
): P.Path {
  const n = q.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  let way: Vec = [0, -1];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)]!;
    const c = q[Math.min(n, i + 1)]!;
    const d: Vec = [c[0] - a[0], c[1] - a[1]];
    const l = Math.hypot(d[0], d[1]);
    // Seen end on it has no way across the page: the last one stands.
    way = l < 1e-6 ? way : [d[0] / l, d[1] / l];
    const p = q[i]!;
    const [wl, wr] = [half(i, -1), half(i, 1)];
    left.push([p[0] - way[1] * wl, p[1] + way[0] * wl]);
    right.push([p[0] + way[1] * wr, p[1] - way[0] * wr]);
  }
  const end = q[n]!;
  const tip = (half(n, -1) + half(n, 1)) / 2;
  const outline: Vec[] = [
    ...left,
    [end[0] + way[0] * tip, end[1] + way[1] * tip],
    ...right.toReversed(),
  ];
  return tol > 0 ? P.fitted(outline, tol, true) : P.smooth(outline, true);
}

/** A closed outline with its corners rounded over about `r` either side, as flesh rounds them. */
export function softened(pts: readonly Vec[], r: number): Vec[] {
  const at = [0];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    at.push(at[i]! + Math.hypot(q[0] - p[0], q[1] - p[1]));
  });
  const total = at[pts.length]!;
  const n = Math.min(160, Math.max(24, Math.round((3 * total) / r)));
  const even: Vec[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (total * i) / n;
    while (j + 1 < pts.length && at[j + 1]! <= d) {
      j++;
    }
    const t = (d - at[j]!) / (at[j + 1]! - at[j]! || 1);
    const p = pts[j]!;
    const q = pts[(j + 1) % pts.length]!;
    even.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
  }
  const w = [1, 3, 5, 6, 5, 3, 1];
  return even.map((_, i) => {
    let x = 0;
    let y = 0;
    w.forEach((c, m) => {
      const p = even[(i + m - 3 + n) % n]!;
      x += (c * p[0]) / 24;
      y += (c * p[1]) / 24;
    });
    return [x, y];
  });
}

/** A circle's outline as points. */
export function ringPts(c: Vec, r: number, n = 14): Vec[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)] as Vec;
  });
}

/** A segment from a to z, r0 wide at a and r1 at z: the outline a swept sphere projects to. */
export function capsulePts(
  a: Vec,
  c: Vec,
  r0: number,
  r1: number,
  n = 6,
): Vec[] {
  const ang = libm.atan2(c[1] - a[1], c[0] - a[0]);
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = ang + Math.PI / 2 + (Math.PI * i) / n;
    pts.push([a[0] + r0 * libm.cos(t), a[1] + r0 * libm.sin(t)]);
  }
  for (let i = 0; i <= n; i++) {
    const t = ang - Math.PI / 2 + (Math.PI * i) / n;
    pts.push([c[0] + r1 * libm.cos(t), c[1] + r1 * libm.sin(t)]);
  }
  return pts;
}

/**
 * A round tube's outline along a curve, as the camera sees it: the
 * union of the capsules its steps project to, exact for a swept sphere
 * seen orthographically, and whole however tightly it curls.
 */
export function tubePath(
  cam: Camera,
  pts: readonly V3[],
  r: readonly number[],
  caps = 6,
): P.Path {
  const q = pts.map((p) => project(cam, p));
  const out: P.Path[] = [];
  for (let i = 0; i + 1 < q.length; i++) {
    out.push(
      P.polyline(
        ccw(capsulePts(q[i]!, q[i + 1]!, r[i]!, r[i + 1]!, caps)),
        true,
      ),
    );
  }
  return out.flat();
}

/** The handle of a cubic that draws a quarter circle, over its radius. */
const QUARTER = 0.5522847498;

/**
 * The steps of a tube kept where its middle or its radius stands more
 * than `tol` off the line between the steps kept either side (Douglas
 * and Peucker's simplification, with the radius as a third measure).
 */
function keptSteps(
  q: readonly Vec[],
  r: readonly number[],
  tol: number,
): number[] {
  const n = q.length;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [i0, i1] = stack.pop()!;
    const [ax, ay] = q[i0]!;
    const [dx, dy] = [q[i1]![0] - ax, q[i1]![1] - ay];
    const len = Math.hypot(dx, dy);
    let [worst, far] = [-1, 0];
    for (let i = i0 + 1; i < i1; i++) {
      const [px, py] = q[i]!;
      // To the segment, not the line through it, as `P.simplified` does.
      const along =
        len < 1e-12
          ? 0
          : clamp(((px - ax) * dx + (py - ay) * dy) / (len * len), 0, 1);
      const off = Math.hypot(px - ax - along * dx, py - ay - along * dy);
      const t = (i - i0) / (i1 - i0);
      const d = Math.max(off, Math.abs(r[i]! - lerp(r[i0]!, r[i1]!, t)));
      if (d > far) {
        [worst, far] = [i, d];
      }
    }
    if (worst >= 0 && far > tol) {
      keep[worst] = 1;
      stack.push([i0, worst], [worst, i1]);
    }
  }
  return [...keep.keys()].filter((i) => keep[i] === 1);
}

/**
 * A round tube's outline along a curve, as `tubePath` draws it, whole
 * however tightly it curls, in a tenth of the drawing. Its steps are kept
 * only where they stand more than `tol` off the line through their
 * neighbors. Between two kept steps it is a piece whose sides bend with
 * the curve, set off from it either side along the way it heads at each
 * end, and which ends in a true half circle, two cubics: so each piece
 * meets the next on the same line across, heading the same way, with no
 * corner. A piece shorter than the tube is wide, where it curls tighter
 * than its sides could follow, is a capsule round at both ends, as
 * `tubePath`'s are.
 */
export function sweptPath(
  cam: Camera,
  pts: readonly V3[],
  r: readonly number[],
  tol: number,
): P.Path {
  const q = pts.map((p) => project(cam, p));
  const n = q.length - 1;
  const steps = keptSteps(q, r, tol);
  /** The way the curve heads at step `i`, on the page. */
  const heading = (i: number, fallback: Vec): Vec => {
    const [a, c] = [q[Math.max(0, i - 1)]!, q[Math.min(n, i + 1)]!];
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    return l < 1e-12 ? fallback : [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
  };
  /** Whether the piece between kept steps bends with the curve: not where it curls tighter than it is wide. */
  const bends = (i: number, j: number): boolean =>
    Math.hypot(q[j]![0] - q[i]![0], q[j]![1] - q[i]![1]) >=
    2 * Math.max(r[i]!, r[j]!);
  /**
   * The step between two kept ones that strays furthest past `tol` from
   * the curve their piece bends along, or -1: the line between them is
   * within `tol` of the steps, but a curve set off along the ways it
   * heads at its ends need not be.
   */
  const strays = (i: number, j: number): number => {
    const [a, b] = [q[i]!, q[j]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const chord: Vec = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const [ua, ub] = [heading(i, chord), heading(j, chord)];
    const at = [0];
    for (let k = i + 1; k <= j; k++) {
      at.push(
        at.at(-1)! +
          Math.hypot(q[k]![0] - q[k - 1]![0], q[k]![1] - q[k - 1]![1]),
      );
    }
    let [worst, far] = [-1, tol];
    for (let k = i + 1; k < j; k++) {
      const t = at[k - i]! / at.at(-1)!;
      const [h0, h1, h2, h3] = [
        (1 + 2 * t) * libm.pow(1 - t, 2),
        t * libm.pow(1 - t, 2),
        t * t * (3 - 2 * t),
        t * t * (t - 1),
      ];
      const x = h0 * a[0] + h1 * ua[0] * len + h2 * b[0] + h3 * ub[0] * len;
      const y = h0 * a[1] + h1 * ua[1] * len + h2 * b[1] + h3 * ub[1] * len;
      const d = Math.hypot(q[k]![0] - x, q[k]![1] - y);
      if (d > far) {
        [worst, far] = [k, d];
      }
    }
    return worst;
  };
  for (let k = 0; k + 1 < steps.length;) {
    const [i, j] = [steps[k]!, steps[k + 1]!];
    const worst = bends(i, j) ? strays(i, j) : -1;
    if (worst < 0) {
      k++;
    } else {
      steps.splice(k + 1, 0, worst);
    }
  }
  const out = new P.PathBuilder();
  /** A quarter circle round `c` from the way `from` to the way `to`. */
  const arc = (c: Vec, rad: number, from: Vec, to: Vec): void => {
    out.cubicTo(
      c[0] + rad * (from[0] + QUARTER * to[0]),
      c[1] + rad * (from[1] + QUARTER * to[1]),
      c[0] + rad * (to[0] + QUARTER * from[0]),
      c[1] + rad * (to[1] + QUARTER * from[1]),
      c[0] + rad * to[0],
      c[1] + rad * to[1],
    );
  };
  let smoothBefore = false;
  for (let k = 0; k + 1 < steps.length; k++) {
    const [i, j] = [steps[k]!, steps[k + 1]!];
    const [a, b] = [q[i]!, q[j]!];
    const [ra, rb] = [r[i]!, r[j]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const chord: Vec =
      len < 1e-12 ? [1, 0] : [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const smooth = bends(i, j);
    // Its way at either end: the curve's where its sides bend with it,
    // and the chord's for a capsule.
    const [ua, ub] = smooth
      ? [heading(i, chord), heading(j, chord)]
      : [chord, chord];
    const [na, nb]: [Vec, Vec] = [
      [-ua[1], ua[0]],
      [-ub[1], ub[0]],
    ];
    const side = (s: 1 | -1, back: boolean): void => {
      const [p0, p1]: [Vec, Vec] = [
        [a[0] + s * na[0] * ra, a[1] + s * na[1] * ra],
        [b[0] + s * nb[0] * rb, b[1] + s * nb[1] * rb],
      ];
      if (!smooth) {
        const to = back ? p0 : p1;
        out.lineTo(to[0], to[1]);
        return;
      }
      const c0: Vec = [p0[0] + (ua[0] * len) / 3, p0[1] + (ua[1] * len) / 3];
      const c1: Vec = [p1[0] - (ub[0] * len) / 3, p1[1] - (ub[1] * len) / 3];
      if (back) {
        out.cubicTo(c1[0], c1[1], c0[0], c0[1], p0[0], p0[1]);
      } else {
        out.cubicTo(c0[0], c0[1], c1[0], c1[1], p1[0], p1[1]);
      }
    };
    const [back, right]: [Vec, Vec] = [
      [-ua[0], -ua[1]],
      [-nb[0], -nb[1]],
    ];
    out.moveTo(a[0] - na[0] * ra, a[1] - na[1] * ra);
    side(-1, false);
    arc(b, rb, right, ub);
    arc(b, rb, ub, nb);
    side(1, true);
    // A piece that meets a smooth one before it on the same line across
    // starts flat; any other starts round.
    if (!(smooth && smoothBefore)) {
      arc(a, ra, na, back);
      arc(a, ra, back, [-na[0], -na[1]]);
    }
    out.close();
    smoothBefore = smooth;
  }
  return out.build();
}
