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
      const h = Math.atan2(d[across], d[0]);
      last =
        i === 0 ? h : h + 2 * Math.PI * Math.round((last - h) / (2 * Math.PI));
      return [last, Math.asin(clamp(d[up] / Math.max(l, 1e-9), -1, 1)), l];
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
    const flat = l * Math.cos(e);
    const [x, y, z] = [flat * Math.cos(h), flat * Math.sin(h), l * Math.sin(e)];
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
 * hundreds of tentacles.
 */
export function ribbonPath(
  q: readonly Vec[],
  half: (i: number, side: -1 | 1) => number,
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
  return P.smooth(
    [
      ...left,
      [end[0] + way[0] * tip, end[1] + way[1] * tip] as Vec,
      ...right.toReversed(),
    ],
    true,
  );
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
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)] as Vec;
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
  const ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = ang + Math.PI / 2 + (Math.PI * i) / n;
    pts.push([a[0] + r0 * Math.cos(t), a[1] + r0 * Math.sin(t)]);
  }
  for (let i = 0; i <= n; i++) {
    const t = ang - Math.PI / 2 + (Math.PI * i) / n;
    pts.push([c[0] + r1 * Math.cos(t), c[1] + r1 * Math.sin(t)]);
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
