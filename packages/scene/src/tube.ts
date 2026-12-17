/**
 * Tube: a long body drawn as a tube along a spine in three dimensions,
 * the shared drawing of the limbless and the sprawling body plans
 * (serpent.ts, reptile.ts). A snake or a lizard lies on the ground and
 * bends side to side, so a flat profile, as Fish draws, would hide the
 * very motion it makes: its S, its coils, its sprawl. So the body is a
 * spine of stations in space, each with a cross-section, an ellipse
 * wider than tall, and the drawing projects it for one of two views:
 *
 * - "side": from the side and a little above (ELEVATION), so a body
 *   lying in an S shows its bends and a coil shows its loops;
 * - "above": straight down, as a field guide draws a snake's pattern or
 *   a gecko on a wall.
 *
 * Markings live on the tube's surface, by the angle round it (0 the
 * midline of the back, 180 the belly) and the station along it, so the
 * same diamonds, bands or stripes show in either view, each foreshortened
 * as it turns away.
 *
 * The body is drawn as a run of short segments, each keyed by its
 * station, so a transition matches each piece of skin to itself. Where
 * the body passes over itself, as a coil does, the segments are drawn far
 * to near (`drawOrder`), the upper pass shading the lower where it lies
 * on it. Each segment reaches a little into the one drawn before it, and
 * each piece of a marking into the same piece there, so no seam shows
 * where segments meet.
 */

import { INTERIOR, painted, toned, tonesOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { madeBy, makerOf } from "./element.ts";
import { madeAnew } from "./made.ts";
import { keepWarm } from "./memo.ts";
import { group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

export type V3 = readonly [number, number, number];

export const VIEWS = ["side", "above"] as const;
export type View = (typeof VIEWS)[number];

/** Degrees above the ground each view looks from. */
export const ELEVATION: Readonly<Record<View, number>> = {
  side: 26,
  above: 90,
};

// ----- Vectors ----------------------------------------------------------------

export const add3 = (a: V3, b: V3): V3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub3 = (a: V3, b: V3): V3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const scale3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a: V3, b: V3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len3 = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export function norm3(a: V3, fallback: V3 = [1, 0, 0]): V3 {
  const l = len3(a);
  return l < 1e-12 ? fallback : scale3(a, 1 / l);
}
export const lerp3 = (a: V3, b: V3, t: number): V3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** `v` turned `degrees` about the unit `axis` (right-handed). */
export function rotate3(v: V3, axis: V3, degrees: number): V3 {
  const a = (degrees * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  const k = dot3(axis, v) * (1 - c);
  const x = cross3(axis, v);
  return [
    v[0] * c + x[0] * s + axis[0] * k,
    v[1] * c + x[1] * s + axis[1] * k,
    v[2] * c + x[2] * s + axis[2] * k,
  ];
}

/** A direction from a heading in the ground plane and a pitch above it, in degrees. */
export function heading3(yaw: number, pitch: number): V3 {
  const y = (yaw * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  return [libm.cos(p) * libm.cos(y), libm.cos(p) * libm.sin(y), libm.sin(p)];
}

// ----- The camera -------------------------------------------------------------

/**
 * How a view sees the world: x to the right, y away from the viewer
 * along the ground, z up. The animal faces +x; facing left mirrors the
 * whole drawing.
 */
export interface Camera {
  readonly cos: number;
  readonly sin: number;
}

export function cameraOf(view: View): Camera {
  const e = (ELEVATION[view] * Math.PI) / 180;
  return { cos: libm.cos(e), sin: libm.sin(e) };
}

export const project = (c: Camera, p: V3): Vec => [
  p[0],
  p[2] * c.cos + p[1] * c.sin,
];

/** How near a point is to the viewer: larger is nearer. */
export const depthOf = (c: Camera, p: V3): number =>
  -p[1] * c.cos + p[2] * c.sin;

/** The direction toward the viewer. */
export const toViewer = (c: Camera): V3 => [0, -c.cos, c.sin];

// ----- The spine ----------------------------------------------------------------

/** A station along the spine: where it is, its frame, its cross-section. */
export interface Station {
  readonly p: V3;
  /** Toward the head. */
  readonly t: V3;
  /** The midline of the back. */
  readonly u: V3;
  /** The animal's left. */
  readonly l: V3;
  /** Half its width, side to side. */
  readonly rx: number;
  /** Half its depth, back to belly. */
  readonly ry: number;
}

/**
 * The stations along points listed head first, each framed: the back
 * is up where the body lies at `rest`, and carried along the spine from
 * there without twisting, so a neck reared upright has its back to the
 * tail, as a snake's has.
 */
export function framed(
  points: readonly V3[],
  rx: readonly number[],
  ry: readonly number[],
  rest: number,
): Station[] {
  const n = points.length;
  const t = points.map((_, i) =>
    norm3(sub3(points[Math.max(0, i - 1)]!, points[Math.min(n - 1, i + 1)]!)),
  );
  const u: V3[] = new Array<V3>(n);
  const from = clamp(Math.round(rest), 0, n - 1);
  const up = (ti: V3, hint: V3): V3 =>
    norm3(sub3(hint, scale3(ti, dot3(hint, ti))), norm3(cross3(ti, [0, 1, 0])));
  u[from] = up(t[from]!, [0, 0, 1]);
  for (let i = from - 1; i >= 0; i--) {
    u[i] = up(t[i]!, u[i + 1]!);
  }
  for (let i = from + 1; i < n; i++) {
    u[i] = up(t[i]!, u[i - 1]!);
  }
  return points.map((p, i) => ({
    p,
    t: t[i]!,
    u: u[i]!,
    l: cross3(u[i]!, t[i]!),
    rx: rx[i]!,
    ry: ry[i]!,
  }));
}

/** A point on a station's surface, `theta` degrees round from the back toward the left. */
export function surface(st: Station, theta: number, grow = 1): V3 {
  const a = (theta * Math.PI) / 180;
  return add3(
    st.p,
    add3(
      scale3(st.l, st.rx * grow * libm.sin(a)),
      scale3(st.u, st.ry * grow * libm.cos(a)),
    ),
  );
}

/** How squarely the surface at `theta` faces the viewer, -1 to 1. */
export function facingAt(c: Camera, st: Station, theta: number): number {
  const a = (theta * Math.PI) / 180;
  const nrm = norm3(
    add3(scale3(st.l, libm.sin(a) / st.rx), scale3(st.u, libm.cos(a) / st.ry)),
  );
  return dot3(nrm, toViewer(c));
}

/** The angle round a station that faces the viewer most squarely. */
export function facingAngle(c: Camera, st: Station): number {
  const v = toViewer(c);
  return (
    (libm.atan2(dot3(st.l, v) / st.rx, dot3(st.u, v) / st.ry) * 180) / Math.PI
  );
}

// ----- Pieces of skin -----------------------------------------------------------

/**
 * A piece of the skin on one segment, in its color, under the key of the
 * part it belongs to: a patch of the surface by its corners, each
 * [along, round]. Along is 0 at the segment's head end and 1 at its tail
 * end, and may run past either, where the segment drawn clips it; round
 * is the angle round the body, 0 the midline of the back, 180 the belly,
 * positive toward the left, and may run past 180. A strip, a piece that
 * runs the segment's length (strip()), has four corners: near end low,
 * near end high, far end high, far end low. Pieces with the same `id` on
 * neighboring segments are one marking, and reach into each other so no
 * seam shows.
 */
export interface Piece {
  readonly part: string;
  readonly id: string;
  readonly color: string;
  readonly at: readonly Corner[];
}

export type Corner = readonly [number, number];

/** A piece running the segment's length, from angles a to b at its head end to a1 to b1 at its tail end. */
export function strip(
  part: string,
  id: string,
  color: string,
  a: number,
  b: number,
  a1 = a,
  b1 = b,
): Piece {
  return {
    part,
    id,
    color,
    at: [
      [0, a],
      [0, b],
      [1, b1],
      [1, a1],
    ],
  };
}

/**
 * The strips of a segment from the strips at its two ends, by id, each
 * closing to a point at an end it does not reach, as a diamond's tip
 * does.
 */
export function piecesBetween(
  at0: readonly Piece[],
  at1: readonly Piece[],
): Piece[] {
  const far = new Map(at1.map((p) => [p.id, p]));
  const out: Piece[] = [];
  for (const p of at0) {
    const q = far.get(p.id);
    const [a, b] = [p.at[0]![1], p.at[1]![1]];
    const m = (a + b) / 2;
    out.push(
      strip(
        p.part,
        p.id,
        p.color,
        a,
        b,
        q?.at[0]?.[1] ?? m,
        q?.at[1]?.[1] ?? m,
      ),
    );
  }
  const near = new Set(at0.map((p) => p.id));
  for (const q of at1) {
    if (!near.has(q.id)) {
      const [a, b] = [q.at[0]![1], q.at[1]![1]];
      const m = (a + b) / 2;
      out.push(strip(q.part, q.id, q.color, m, m, a, b));
    }
  }
  return out;
}

/** The visible range of angles at a station: half the way round, centered on the viewer. */
function visible(c: Camera, st: Station): [number, number] {
  const v = facingAngle(c, st);
  return [v - 90, v + 90];
}

/**
 * How much of the range of angles from a to b shows at a station, or
 * null when it lies round the back. A range of a whole turn or more is
 * the visible side whole.
 */
export function shown(
  c: Camera,
  st: Station,
  a: number,
  b: number,
): [number, number] | null {
  const [lo, hi] = visible(c, st);
  if (b - a >= 360) {
    return [lo, hi];
  }
  const m = near((a + b) / 2, (lo + hi) / 2);
  const x = Math.max(lo, m - (b - a) / 2);
  const y = Math.min(hi, m + (b - a) / 2);
  return y >= x ? [x, y] : null;
}

/** An angle moved by whole turns to lie nearest `to`. */
function near(theta: number, to: number): number {
  return theta + 360 * Math.round((to - theta) / 360);
}

/** Where a corner [along, round] lies, between stations a and b, and whether it shows there. */
function cornerAt(
  c: Camera,
  sa: Station,
  sb: Station,
  f: number,
  theta: number,
  grow: number,
): { readonly p: Vec; readonly side: number } {
  const va = visible(c, sa);
  const vb = visible(c, sb);
  // The visible ranges at neighboring stations, unwrapped to agree.
  const vb0 = near(vb[0], va[0]);
  const lo = lerp(va[0], vb0, f);
  const hi = lo + 180;
  const side = theta < lo ? -1 : theta > hi ? 1 : 0;
  const k = clamp(theta, lo, hi);
  const pa = surface(sa, k, grow);
  const pb = surface(sb, k, grow);
  return {
    p: project(c, [
      lerp(pa[0], pb[0], f),
      lerp(pa[1], pb[1], f),
      lerp(pa[2], pb[2], f),
    ]),
    side,
  };
}

/** A polygon in [along, round] kept to along from `lo` to `hi`. */
function clipAlong(pts: readonly Corner[], lo: number, hi: number): Corner[] {
  let out: Corner[] = pts.slice();
  for (const [edge, keep] of [
    [lo, (t: number) => t >= lo - 1e-9],
    [hi, (t: number) => t <= hi + 1e-9],
  ] as const) {
    const was = out;
    out = [];
    for (let i = 0; i < was.length; i++) {
      const a = was[i]!;
      const b = was[(i + 1) % was.length]!;
      const ina = keep(a[0]);
      const inb = keep(b[0]);
      if (ina) {
        out.push(a);
      }
      if (ina !== inb) {
        const f = (edge - a[0]) / (b[0] - a[0]);
        out.push([edge, lerp(a[1], b[1], f)]);
      }
    }
    if (out.length === 0) {
      return out;
    }
  }
  return out;
}

/** Edges running round the body split into short steps, so each follows the surface. */
function aroundInSteps(pts: readonly Corner[]): Corner[] {
  const out: Corner[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    out.push(a);
    const n = Math.floor(Math.abs(b[1] - a[1]) / 12);
    for (let k = 1; k <= n; k++) {
      const f = k / (n + 1);
      out.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]);
    }
  }
  return out;
}

/**
 * The outline of a piece of skin on the segment from station s0 to s1,
 * kept to along 0 to `upTo`, as far as it shows; along past 1 lies on
 * toward s2, the station behind. Null when none of it shows.
 */
export function pieceOutline(
  c: Camera,
  s0: Station,
  s1: Station,
  s2: Station | undefined,
  at: readonly Corner[],
  upTo = 1,
  grow = 1,
): Vec[] | null {
  // The piece turned whole by whole turns to face the viewer's side, so
  // a range across the belly stays one range.
  const mid = at.reduce((sum, q) => sum + q[1], 0) / at.length;
  const v = facingAngle(c, s0);
  const turn = 360 * Math.round((v - mid) / 360);
  const kept = clipAlong(
    aroundInSteps(at.map(([t, theta]): Corner => [t, theta + turn])),
    0,
    s2 === undefined ? 1 : upTo,
  );
  if (kept.length < 3) {
    return null;
  }
  const pts = kept.map(([t, theta]) =>
    t > 1 && s2 !== undefined
      ? cornerAt(c, s1, s2, t - 1, theta, grow)
      : cornerAt(c, s0, s1, Math.min(t, 1), theta, grow),
  );
  // Every corner past the same edge of what shows: it is round the back.
  if (pts.every((q) => q.side === 1) || pts.every((q) => q.side === -1)) {
    return null;
  }
  return pts.map((q) => q.p);
}

/**
 * The outline of the side of the segment from s0 to s1 that faces the
 * viewer, reaching `back` toward s2: the band between the near halves
 * of its two rings, each traced round, so that where the body runs
 * toward the viewer the band is the crescent that shows, not the box
 * of its silhouette, which would cover the segment beyond it.
 */
export function skinOutline(
  c: Camera,
  s0: Station,
  s1: Station,
  s2?: Station,
  back = 0,
  grow = 1,
): Vec[] {
  const v0 = facingAngle(c, s0);
  const v1 = near(facingAngle(c, s1), v0);
  const ring = (
    sa: Station,
    sb: Station,
    f: number,
    v: number,
    dir: 1 | -1,
  ): Vec[] =>
    Array.from({ length: 13 }, (_, i) => {
      const theta = v + dir * (-90 + 15 * i);
      const pa = surface(sa, theta, grow);
      const pb = surface(sb, theta, grow);
      return project(c, lerp3(pa, pb, f));
    });
  const far =
    back > 0 && s2 !== undefined
      ? ring(s1, s2, back, lerp(v1, near(facingAngle(c, s2), v1), back), -1)
      : ring(s0, s1, 1, v1, -1);
  return [...ring(s0, s1, 0, v0, 1), ...far];
}

/**
 * The outline of the run of segments k to m whole, as `skinOutline`
 * draws each: the near half of station k's ring, the run's side through
 * each station between, the near half of station m + 1's ring, and its
 * other side back. Neighboring segments share the ring between them, so
 * this is the outline of all of them together where no segment of the
 * run folds over another.
 */
export function bandOutline(
  c: Camera,
  st: readonly Station[],
  k: number,
  m: number,
): Vec[] {
  const v: number[] = [facingAngle(c, st[k]!)];
  for (let i = k + 1; i <= m + 1; i++) {
    v.push(near(facingAngle(c, st[i]!), v[v.length - 1]!));
  }
  const ring = (i: number, dir: 1 | -1): Vec[] =>
    Array.from({ length: 13 }, (_, n) =>
      project(c, surface(st[i]!, v[i - k]! + dir * (-90 + 15 * n))),
    );
  const side = (i: number, sd: 1 | -1): Vec =>
    project(c, surface(st[i]!, v[i - k]! + sd * 90));
  const out = ring(k, 1);
  for (let i = k + 1; i <= m; i++) {
    out.push(side(i, 1));
  }
  out.push(...ring(m + 1, -1));
  for (let i = m; i > k; i--) {
    out.push(side(i, -1));
  }
  return out;
}

/** The silhouette of a station's cross-section where the body points at the viewer. */
export function capOutline(c: Camera, st: Station, grow = 1): Vec[] {
  return Array.from({ length: 16 }, (_, i) =>
    project(c, surface(st, (360 * i) / 16, grow)),
  );
}

// ----- Order ------------------------------------------------------------------

/**
 * Something drawn among the body's segments: a capsule on the screen
 * from `a` to `b`, `r` wide either side, at depths `da` and `db` (larger
 * is nearer), `at` along the body, so near neighbors are never ordered
 * by depth, only by `index`.
 */
export interface Drawn {
  readonly index: number;
  readonly a: Vec;
  readonly b: Vec;
  readonly r: number;
  readonly da: number;
  readonly db: number;
  readonly at: number;
  /** How far along the body its neighbors reach. */
  readonly reach: number;
}

/** The parameters of the closest points of two segments, and their distance. */
function closest(
  p: Vec,
  q: Vec,
  r: Vec,
  s: Vec,
): { readonly u: number; readonly v: number; readonly d: number } {
  const d1: Vec = [q[0] - p[0], q[1] - p[1]];
  const d2: Vec = [s[0] - r[0], s[1] - r[1]];
  const w: Vec = [p[0] - r[0], p[1] - r[1]];
  const a = d1[0] * d1[0] + d1[1] * d1[1];
  const e = d2[0] * d2[0] + d2[1] * d2[1];
  const f = d2[0] * w[0] + d2[1] * w[1];
  let u = 0;
  let v = 0;
  if (a < 1e-12 && e < 1e-12) {
    u = 0;
    v = 0;
  } else if (a < 1e-12) {
    v = clamp(f / e);
  } else {
    const c = d1[0] * w[0] + d1[1] * w[1];
    if (e < 1e-12) {
      u = clamp(-c / a);
    } else {
      const b = d1[0] * d2[0] + d1[1] * d2[1];
      const den = a * e - b * b;
      u = den > 1e-12 ? clamp((b * f - c * e) / den) : 0;
      v = (b * u + f) / e;
      if (v < 0) {
        v = 0;
        u = clamp(-c / a);
      } else if (v > 1) {
        v = 1;
        u = clamp((b - c) / a);
      }
    }
  }
  const x: Vec = [p[0] + d1[0] * u, p[1] + d1[1] * u];
  const y: Vec = [r[0] + d2[0] * v, r[1] + d2[1] * v];
  return { u, v, d: Math.hypot(x[0] - y[0], x[1] - y[1]) };
}

/**
 * The order to draw things in, far to near where they overlap on the
 * screen and are not neighbors along the body, else by index; and for
 * each, the indices of what it lies over, so it can shade them.
 */
export function drawOrder(items: readonly Drawn[]): {
  readonly order: number[];
  readonly over: Map<number, number[]>;
} {
  const n = items.length;
  const after: number[][] = items.map(() => []);
  const count = new Array<number>(n).fill(0);
  const over = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const A = items[i]!;
      const B = items[j]!;
      if (Math.abs(A.at - B.at) < Math.max(A.reach, B.reach)) {
        continue;
      }
      const k = closest(A.a, A.b, B.a, B.b);
      if (k.d >= A.r + B.r) {
        continue;
      }
      const dA = lerp(A.da, A.db, k.u);
      const dB = lerp(B.da, B.db, k.v);
      if (Math.abs(dA - dB) < 1e-9) {
        continue;
      }
      const [far, near] = dA < dB ? [i, j] : [j, i];
      after[far]!.push(near);
      count[near]!++;
      over.set(near, [...(over.get(near) ?? []), far]);
    }
  }
  // Kahn's, lowest index first: with nothing overlapping, the given order.
  const ready: number[] = [];
  for (let i = 0; i < n; i++) {
    if (count[i] === 0) {
      ready.push(i);
    }
  }
  const order: number[] = [];
  const done = new Array<boolean>(n).fill(false);
  while (order.length < n) {
    let pick: number;
    if (ready.length > 0) {
      ready.sort((x, y) => items[x]!.index - items[y]!.index);
      pick = ready.shift()!;
    } else {
      // A cycle, three passes each over the next: break it at the first.
      pick = items
        .map((_, i) => i)
        .filter((i) => done[i] !== true)
        .sort((x, y) => items[x]!.index - items[y]!.index)[0]!;
    }
    if (done[pick] === true) {
      continue;
    }
    done[pick] = true;
    order.push(pick);
    for (const m of after[pick]!) {
      if (--count[m]! === 0 && done[m] !== true) {
        ready.push(m);
      }
    }
  }
  return { order, over };
}

// ----- Tones --------------------------------------------------------------------

/**
 * A color toned by how near it is: `k` from -1 (as far as a far limb,
 * a step into shade) to 1 (a step into light), as flat illustration
 * tells near from far. Kept per color, since every segment asks.
 */
export function tonerOf(): (color: string, k: number) => string {
  const cache = new Map<string, ReturnType<typeof tonesOf>>();
  return (color, k) => {
    let t = cache.get(color);
    if (t === undefined) {
      t = tonesOf(color);
      cache.set(color, t);
    }
    const q = Math.round(clamp(k, -1, 1) * 32) / 32;
    return q >= 0 ? mix(t.base, t.lit, q) : mix(t.base, t.shade, -q);
  };
}

// ----- Segments -----------------------------------------------------------------

/** What draws one segment of the body. */
export interface SegmentStyle {
  /** The part the segment belongs to: body, tail, hood. */
  readonly part: string;
  readonly skin: string;
  readonly pieces: readonly Piece[];
  /** -1 far to 1 near: the step into shade or light. */
  readonly tone: number;
}

/** Why counterclockwise matters: a clip of several outlines unions them. */
function ccw(pts: Vec[]): Vec[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area < 0 ? pts.slice().reverse() : pts;
}

/** Segments drawn lately, by what they were drawn from (`segmentKey`). */
const DRAWN = new Map<string, Element>();

/** As many segments as a few bodies have, drawn at two frames. */
const KEPT_SEGMENTS = 4096;

/** Keeps a segment drawn, or drawn again, as the last one to let go. */
function keepDrawn(key: string, el: Element): void {
  DRAWN.delete(key);
  DRAWN.set(key, el);
  if (DRAWN.size > KEPT_SEGMENTS) {
    DRAWN.delete(DRAWN.keys().next().value!);
  }
}

/**
 * A digest of everything segment j is drawn from: two 32-bit hashes
 * over the bits of every number and the characters of every name, so
 * two segments drawn from the same things share it, and two drawn from
 * different things, as near as matters, never do.
 */
function segmentKey(
  c: Camera,
  st: readonly Station[],
  styles: readonly SegmentStyle[],
  j: number,
  lies: readonly number[],
  outline: string | undefined,
  tol: number,
): string {
  const h = new Digest();
  h.num(c.cos)
    .num(c.sin)
    .num(tol)
    .text(outline ?? "");
  for (const x of [st[j], st[j + 1], st[j + 2]]) {
    h.station(x);
  }
  for (const s of [styles[j]!, styles[j + 1]]) {
    if (s === undefined) {
      h.num(-1);
      continue;
    }
    h.text(s.part).text(s.skin).num(s.tone).num(s.pieces.length);
    for (const p of s.pieces) {
      h.text(p.part).text(p.id).text(p.color).num(p.at.length);
      for (const [t, theta] of p.at) {
        h.num(t).num(theta);
      }
    }
  }
  h.num(lies.length);
  for (const k of lies) {
    h.station(st[k]).station(st[k + 1]);
  }
  return h.key();
}

/** Two running 32-bit hashes, FNV-1a and a multiply-rotate. */
class Digest {
  #a = 0x811c9dc5;
  #b = 0x9e3779b9;
  readonly #f = new Float64Array(1);
  readonly #u = new Uint32Array(this.#f.buffer);
  #word(w: number): void {
    this.#a = Math.imul(this.#a ^ w, 0x01000193) >>> 0;
    this.#b = Math.imul((this.#b ^ w) >>> 0, 0x85ebca6b);
    this.#b = ((this.#b << 13) | (this.#b >>> 19)) >>> 0;
  }
  num(x: number): this {
    this.#f[0] = x;
    this.#word(this.#u[0]!);
    this.#word(this.#u[1]!);
    return this;
  }
  text(s: string): this {
    this.#word(s.length);
    for (let i = 0; i < s.length; i++) {
      this.#word(s.charCodeAt(i));
    }
    return this;
  }
  station(x: Station | undefined): this {
    if (x === undefined) {
      return this.num(-2);
    }
    for (const v of [x.p, x.t, x.u, x.l]) {
      this.num(v[0]).num(v[1]).num(v[2]);
    }
    return this.num(x.rx).num(x.ry);
  }
  key(): string {
    return `${this.#a.toString(36)}.${this.#b.toString(36)}`;
  }
}

/** How far each segment reaches into the one drawn before it, as a share of it. */
const SEAM = 0.15;

/**
 * The marks of a body's segments, segment j between stations j and
 * j + 1 (station 0 the head end), in the order given, each keyed
 * `s<j>/<part>`. `under` lists, for a segment, the segments it lies
 * over: it shades them along its edges, clipped to them, a shadow where
 * one pass of the body rests on another.
 *
 * Two things keep what a frame builds small where a count moves the
 * body (#240). With `fine.tol` above 0, each outline keeps only the
 * points that stand more than `tol` off the chord between the points
 * kept beside them, a ring round the body seen nearly edge on being
 * close to a line, and a shadow is clipped to each run of segments it
 * falls on as one outline (`bandOutline`). With `fine.keep`, a segment
 * drawn from the same stations, style and segments under it as a
 * segment drawn before is the element drawn then, so a count that moves
 * part of the body builds that part.
 */
export function drawSegments(
  c: Camera,
  st: readonly Station[],
  styles: readonly SegmentStyle[],
  order: readonly number[],
  under: ReadonlyMap<number, readonly number[]>,
  tone: (color: string, k: number) => string,
  outline?: string,
  fine: {
    readonly tol?: number;
    readonly keep?: boolean;
    readonly rest?: Rest;
  } = {},
): Map<number, Element> {
  const tol = fine.tol ?? 0;
  const out = new Map<number, Element>();
  const fit = (pts: Vec[], within = tol): Vec[] =>
    within > 0 ? P.simplifiedLoop(pts, within) : pts;
  const shape = (pts: Vec[], opts: Parameters<typeof polygon>[1]): Element =>
    polygon(tol > 0 ? P.simplifiedLoop(pts, tol) : pts, opts);
  /**
   * What segment j's shadow is clipped to: the segments it lies over, its
   * points mapped by `to`, its outlines kept `within` of where they are.
   */
  const clipOf = (
    st: readonly Station[],
    lies: readonly number[],
    to: (q: Vec) => Vec = (q) => q,
    within = tol,
    box?: Bounds,
  ): P.Path => {
    // Finely, each run of segments it lies over is one outline.
    const runs: [number, number][] = [];
    for (const k of tol > 0 ? [...lies].sort((a, b) => a - b) : lies) {
      const last = runs[runs.length - 1];
      if (tol > 0 && last?.[1] === k - 1) {
        last[1] = k;
      } else {
        runs.push([k, k]);
      }
    }
    return runs.flatMap(([k, m]) => {
      const run = ccw(
        k === m ? skinOutline(c, st[k]!, st[k + 1]!) : bandOutline(c, st, k, m),
      );
      const kept = box === undefined ? run : inBox(run, box);
      return kept.length < 3 ? [] : P.polyline(fit(kept, within).map(to), true);
    });
  };
  /** Segment j's shadow: its outline grown, dark, to lie on what is under it. */
  const fillOf = (st: readonly Station[], j: number): Element =>
    shape(skinOutline(c, st[j]!, st[j + 1]!, undefined, 0, 1.32), {
      key: "fill",
      fill: "#0d0a08",
      stroke: null,
      opacity: 0.3,
    });
  const drawn = (
    st: readonly Station[],
    styles: readonly SegmentStyle[],
    j: number,
    lies: readonly number[],
  ): Element => {
    const s = styles[j]!;
    const s0 = st[j]!;
    const s1 = st[j + 1]!;
    const s2 = st[j + 2];
    const key =
      fine.keep === true
        ? segmentKey(c, st, styles, j, lies, outline, tol)
        : undefined;
    const was = key === undefined ? undefined : DRAWN.get(key);
    if (was !== undefined) {
      keepDrawn(key!, was);
      return was;
    }
    // The same marking on the segment behind, where it goes on.
    const behind = new Map(
      (styles[j + 1]?.pieces ?? []).map((p) => [p.id, p] as const),
    );
    const els: Element[] = [];
    if (lies.length > 0) {
      els.push(
        group({ key: "shadow", clip: clipOf(st, lies) }, [fillOf(st, j)]),
      );
    }
    els.push(
      shape(skinOutline(c, s0, s1, s2, s2 === undefined ? 0 : SEAM), {
        key: "skin",
        fill: tone(s.skin, s.tone),
        stroke: null,
      }),
    );
    // A segment seen end on, a neck reared toward the viewer, shows its
    // cross-section.
    const end = endOn(c, s0, s1);
    if (end !== undefined) {
      els.push(
        shape(capOutline(c, end === 0 ? s0 : s1), {
          key: "cap",
          fill: tone(s.skin, s.tone),
          stroke: null,
        }),
      );
    }
    const byPart = new Map<string, Element[]>();
    for (const [layer, p] of s.pieces.entries()) {
      const on = behind.get(p.id);
      let at = p.at;
      // Reaching into the same marking behind, each layer further than
      // the one under it, so its edge lies inside that one's, never on it.
      const r = SEAM * (1.6 + 0.3 * layer);
      const isStrip = (q: Piece): boolean =>
        q.at.length === 4 &&
        q.at[0]![0] === 0 &&
        q.at[1]![0] === 0 &&
        q.at[2]![0] === 1 &&
        q.at[3]![0] === 1;
      if (on !== undefined && s2 !== undefined && isStrip(p) && isStrip(on)) {
        const ext = (mine: Corner, to: Corner): Corner => [
          1 + r,
          lerp(mine[1], to[1], r),
        ];
        at = [
          p.at[0]!,
          p.at[1]!,
          ext(p.at[2]!, on.at[2]!),
          ext(p.at[3]!, on.at[3]!),
        ];
      }
      const o = pieceOutline(c, s0, s1, s2, at, on === undefined ? 1 : 1 + r);
      if (o === null) {
        continue;
      }
      const list = byPart.get(p.part) ?? [];
      list.push(
        shape(o, {
          key: p.id,
          fill: tone(p.color, s.tone),
          stroke: null,
        }),
      );
      byPart.set(p.part, list);
    }
    for (const [part, list] of byPart) {
      els.push(group({ key: part }, list));
    }
    if (outline !== undefined) {
      // A cartoon's line along the tube's two sides, never across it, so
      // the body reads as one where it runs on and apart where it
      // crosses itself.
      const v0 = facingAngle(c, s0);
      const v1 = near(facingAngle(c, s1), v0);
      for (const sd of [-1, 1] as const) {
        els.push(
          path(
            P.polyline([
              project(c, surface(s0, v0 + sd * 90)),
              project(c, surface(s1, v1 + sd * 90)),
            ]),
            {
              key: sd > 0 ? "contourL" : "contourR",
              color: outline,
              width: 0,
              pen: INTERIOR,
              cap: "round",
            },
          ),
        );
      }
    }
    // A segment's skin and markings hold no text: they are pieces of one
    // body, overlapping on purpose so no seam shows.
    const el = group({ key: `s${j}`, container: false }, [
      group({ key: s.part }, els),
    ]);
    if (key !== undefined) {
      keepDrawn(key, el);
    }
    return el;
  };
  const rest = fine.rest;
  for (const j of order) {
    const lies = under.get(j) ?? [];
    const el =
      rest !== undefined
        ? carried(
            c,
            st,
            styles,
            rest,
            j,
            tone,
            () => segmentAt(rest, j),
            lies.length === 0
              ? undefined
              : {
                  lies,
                  clip: (to, box) =>
                    clipOf(st, lies, to, Math.max(tol, rest.tol), box),
                  atRest: (box) =>
                    clipOf(
                      rest.st,
                      lies,
                      undefined,
                      Math.max(tol, rest.tol),
                      box,
                    ),
                  fill: () => fillOf(rest.st, j),
                  bounds: () =>
                    boundsOf(
                      skinOutline(
                        c,
                        rest.st[j]!,
                        rest.st[j + 1]!,
                        undefined,
                        0,
                        1.32,
                      ),
                    ),
                },
          )
        : undefined;
    out.set(j, el ?? drawn(st, styles, j, lies));
  }
  return out;
}

/**
 * A body at rest, its stations and styles, to carry its segments from
 * (`drawSegments`), and how far a segment may stray from where it is
 * drawn afresh.
 */
export interface Rest {
  readonly st: readonly Station[];
  readonly styles: readonly SegmentStyle[];
  readonly tol: number;
  /** Each segment as drawn at rest, drawn when first asked (`segmentAt`). */
  readonly els: (Element | undefined)[];
  /** Each segment's shadow fill at rest, drawn when first carried. */
  readonly fills: (Element | undefined)[];
  /** Where each segment's shadow fill lies at rest. */
  readonly bounds: (Bounds | undefined)[];
  /** Each segment's shadow at rest, by what it lies over, drawn when first carried whole. */
  readonly shades: Map<string, Element | undefined>;
  /** Segment j drawn at rest, alone. */
  readonly draw: (j: number) => Element;
  /** What holds what is drawn at rest, and counts it. */
  readonly of: Waves;
}

/** Segment j of a body at rest, drawn the first time it is asked for. */
function segmentAt(r: Rest, j: number): Element {
  let el = r.els[j];
  if (el === undefined) {
    el = r.draw(j);
    r.els[j] = el;
    r.of.els.push(el);
    r.of.spent += madeAnew(el);
  }
  return el;
}

/** A body at rest whose segments are drawn as they are asked for. */
export function restOf(
  c: Camera,
  st: readonly Station[],
  styles: readonly SegmentStyle[],
  tone: (color: string, k: number) => string,
  outline: string | undefined,
  tol: number,
  of: Waves,
): Rest {
  const none = new Map<number, number[]>();
  return {
    st,
    styles,
    tol: of.fit ?? tol,
    els: [],
    fills: [],
    bounds: [],
    shades: new Map(),
    of,
    draw: (j) =>
      drawSegments(c, st, styles, [j], none, tone, outline, {
        tol,
        keep: true,
      }).get(j)!,
  };
}

/**
 * A value that bends a body, and the points of it kept (`Waves`): a
 * count's cycle, `per` points to a cycle, or a drive's range, a point
 * every 1 / `per` from the value the body is kept at, so that body is
 * one of them.
 */
export interface Wave {
  readonly per: number;
  readonly cycle?: boolean;
}

/** The point of `wave` nearest `v`, the body being kept at `from`. */
function nearestPoint(wave: Wave, v: number, from: number): number {
  if (wave.cycle === true) {
    const k = Math.round((v - Math.floor(v)) * wave.per) % wave.per;
    return k / wave.per;
  }
  return clamp(from + Math.round((v - from) * wave.per) / wave.per);
}

/**
 * The bodies drawn so far for one build at points of the values that
 * bend it (`Wave`), kept apart from those values by the plan. A body's
 * segments are drawn the first time a frame carries them, so a count's
 * cycle repeated draws nothing new, and each frame draws a few of those
 * of the next point a moving value is coming to, so no frame draws a
 * whole body. `els` holds every segment drawn, so a frame that carries
 * them holds them (#240).
 */
export interface Waves {
  /**
   * The values that bend the body, the prop that sets each (its value
   * the prop's own, a count or a drive from 0 to 1), and where the build
   * holds each when its prop is not given.
   */
  readonly waves: readonly Wave[];
  readonly props: readonly string[];
  readonly from: readonly number[];
  readonly body: (at: readonly number[]) => {
    readonly c: Camera;
    readonly st: readonly Station[];
    readonly styles: readonly SegmentStyle[];
  };
  readonly tone: (color: string, k: number) => string;
  readonly outline: string | undefined;
  /** The outlines' tolerance, as the body is drawn (`drawSegments`' `fine.tol`). */
  readonly tol: number;
  /**
   * How far a carried segment may stray, where it differs from `tol`: a
   * body drawn exactly is still carried within a tolerance.
   */
  readonly fit?: number;
  readonly at: Map<string, Rest>;
  readonly els: Element[];
  /** The numbers drawn at rest since the frame began (`waveAt`). */
  spent: number;
}

/** How many bodies a `Waves` keeps, the least recently used let go. */
const KEPT_BODIES = 72;

/**
 * How many numbers a frame draws at rest, those it carries first and
 * then those of the points to come: with what the frame builds itself,
 * within a phone's 4 ms.
 */
const AHEAD = 7000;

function bodyAt(w: Waves, at: readonly number[]): Rest {
  const key = at.join(" ");
  const was = w.at.get(key);
  if (was !== undefined) {
    w.at.delete(key);
    w.at.set(key, was);
    return was;
  }
  const { c, st, styles } = w.body(at);
  const r = restOf(c, st, styles, w.tone, w.outline, w.tol, w);
  w.at.set(key, r);
  if (w.at.size > KEPT_BODIES) {
    w.at.delete(w.at.keys().next().value!);
    w.els.length = 0;
    for (const b of w.at.values()) {
      for (const el of [...b.els, ...b.fills, ...b.shades.values()]) {
        if (el !== undefined) {
          w.els.push(el);
        }
      }
    }
  }
  return r;
}

/** Every `Waves` a kept part returned, by the elements it returned. */
const WAVES = new WeakMap<readonly Element[], Waves>();

/**
 * Registers `w` as what its kept part returned, for `wavesOf`, and says
 * what a beat will ask of it (memo.ts's `keepWarm`).
 */
export function keepWaves(w: Waves): readonly Element[] {
  WAVES.set(w.els, w);
  // Before a beat plays, each point its frames will be carried from,
  // over the range each value runs, is drawn whole, a point a step.
  return keepWarm(w.els, (range) => {
    const lo = w.props.map((p, i) => range(p)?.[0] ?? w.from[i]!);
    const hi = w.props.map((p, i) => range(p)?.[1] ?? w.from[i]!);
    return wavePoints(w, lo, hi).map((at) => () => warmWave(w, at));
  });
}

/** The `Waves` a kept part returned, if it returned one. */
export function wavesOf(kept: unknown): Waves | undefined {
  return Array.isArray(kept) ? WAVES.get(kept) : undefined;
}

/**
 * The points a body is carried from while its values run between `lo`
 * and `hi` (each in `Waves.waves`' order; a value that holds still has
 * lo = hi): for a cycle, every point the run passes nearest, all of
 * them once it runs a whole lap; for a drive, those between its two
 * ends. A frame's points are always among them, so drawing these whole
 * (`warmWave`) before a beat plays leaves its frames nothing to draw at
 * rest. At most `cap` points, the rest left to be drawn as played.
 */
export function wavePoints(
  w: Waves,
  lo: readonly number[],
  hi: readonly number[],
  cap = KEPT_BODIES,
): number[][] {
  const axes = w.waves.map((wave, i) => {
    const a = Math.min(lo[i]!, hi[i]!);
    const z = Math.max(lo[i]!, hi[i]!);
    const from = w.from[i]!;
    const out = new Set<number>([nearestPoint(wave, a, from)]);
    for (let k = Math.ceil(a * wave.per); k / wave.per <= z; k++) {
      out.add(nearestPoint(wave, k / wave.per, from));
    }
    out.add(nearestPoint(wave, z, from));
    return [...out];
  });
  let all: number[][] = [[]];
  for (const axis of axes) {
    all = all.flatMap((p) => axis.map((x) => [...p, x]));
    if (all.length > cap) {
      all = all.slice(0, cap);
    }
  }
  return all;
}

/** Draws the body at point `at` (from `wavePoints`) whole. */
export function warmWave(w: Waves, at: readonly number[]): void {
  const r = bodyAt(w, at);
  for (let j = 0; j < r.st.length - 1; j++) {
    segmentAt(r, j);
  }
}

/** Where the values `v` are, each at its nearest point. */
function pointsOf(w: Waves, v: readonly number[]): number[] {
  return v.map((x, i) => nearestPoint(w.waves[i]!, x, w.from[i]!));
}

/** The body at the point nearest the values `v`, to carry a frame's segments from. */
export function waveAt(w: Waves, v: readonly number[]): Rest {
  w.spent = 0;
  return bodyAt(w, pointsOf(w, v));
}

/**
 * After a frame is carried (`waveAt`), segments drawn ahead at the
 * points either side of each value that lies off its points, so moving,
 * the nearer first, as many as the frame has left of `AHEAD`.
 */
export function drawAhead(w: Waves, v: readonly number[]): void {
  const at = pointsOf(w, v);
  for (let i = 0; i < at.length && w.spent < AHEAD; i++) {
    const wave = w.waves[i]!;
    const off = (v[i]! - at[i]!) * wave.per;
    const lap = wave.cycle === true ? off - Math.round(off) : off;
    if (Math.abs(lap) < 1e-9) {
      continue;
    }
    const side = lap > 0 ? 1 : -1;
    for (const d of [side, -side]) {
      const to = at.with(i, at[i]! + d / wave.per);
      const step = to[i]!;
      if (wave.cycle !== true && (step < -1e-9 || step > 1 + 1e-9)) {
        continue;
      }
      // The neighbor as `nearestPoint` gives it, number for number, so
      // that it is the point a frame there asks for.
      const near = bodyAt(w, to.with(i, nearestPoint(wave, step, w.from[i]!)));
      for (let j = 0; j < near.st.length - 1 && w.spent < AHEAD; j++) {
        segmentAt(near, j);
      }
    }
  }
  // The frame's own body stays the most recently used.
  bodyAt(w, at);
}

/** Which end of segment s0-s1 shows its cross-section, seen end on: 0, 1 or none. */
function endOn(c: Camera, s0: Station, s1: Station): 0 | 1 | undefined {
  const a = project(c, s0.p);
  const b = project(c, s1.p);
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= 0.35 * len3(sub3(s1.p, s0.p))) {
    return undefined;
  }
  return depthOf(c, s0.p) >= depthOf(c, s1.p) ? 0 : 1;
}

/** Whether two stations are the same, number for number. */
function sameStation(a: Station, b: Station): boolean {
  return (
    a.rx === b.rx &&
    a.ry === b.ry &&
    [0, 1, 2].every(
      (i) =>
        a.p[i] === b.p[i] &&
        a.t[i] === b.t[i] &&
        a.u[i] === b.u[i] &&
        a.l[i] === b.l[i],
    )
  );
}

/** Angles either side of where a ring faces the camera that a fit is taken at. */
const FACING = [-80, -50, -25, 0, 25, 50, 80];

/** A box: its least x and y, then its greatest. */
type Bounds = readonly [number, number, number, number];

/** The box round some points, grown by a hair so what lies on its edge lies inside. */
function boundsOf(pts: readonly Vec[]): Bounds {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const e = 1e-6 * Math.max(1, x1 - x0, y1 - y0);
  return [x0 - e, y0 - e, x1 + e, y1 + e];
}

/**
 * The part of a closed outline inside a box (Sutherland and Hodgman's
 * clipping, an edge of the box at a time): what it covers in the box,
 * the same; nothing outside.
 */
function inBox(pts: readonly Vec[], [x0, y0, x1, y1]: Bounds): Vec[] {
  const edges: [(q: Vec) => number][] = [
    [(q) => q[0] - x0],
    [(q) => x1 - q[0]],
    [(q) => q[1] - y0],
    [(q) => y1 - q[1]],
  ];
  let out: Vec[] = [...pts];
  for (const [inside] of edges) {
    const was = out;
    out = [];
    for (let i = 0; i < was.length; i++) {
      const a = was[i]!;
      const b = was[(i + 1) % was.length]!;
      const da = inside(a);
      const db = inside(b);
      if (da >= 0) {
        out.push(a);
      }
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    if (out.length === 0) {
      return out;
    }
  }
  return out;
}

/** Where a segment's outline is checked, carried: round each ring from where it faces the eye. */
const RIM = [-90, -60, -30, 30, 60, 90];

/**
 * Segment j as drawn at rest, carried to where it lies now by the plane
 * map that takes its rings at rest nearest to its rings now, its paint
 * toned as it is now: when every point of its rings lands within the
 * rest's `tol` of where it is, and it shows its cross-section as it did
 * at rest. Otherwise nothing, and the segment is drawn afresh.
 *
 * A segment is short and holds its shape as the body bends, and seen
 * from where the camera is a short stretch of tube turned or moved is
 * very nearly the same stretch mapped in the plane. So a crawl, whose
 * every segment moves each frame, builds a placement for each segment
 * and not its outlines.
 */
function carried(
  c: Camera,
  st: readonly Station[],
  styles: readonly SegmentStyle[],
  rest: Rest,
  j: number,
  tone: (color: string, k: number) => string,
  draw: () => Element,
  shadow?: {
    /** The segments it lies over. */
    readonly lies: readonly number[];
    /**
     * Its clip now, as near as the carry and cut to `box`, its points
     * mapped by `to`.
     */
    readonly clip: (to: (q: Vec) => Vec, box: Bounds) => P.Path;
    /** Its clip at rest, as near as the carry and cut to `box`. */
    readonly atRest: (box: Bounds) => P.Path;
    readonly fill: () => Element;
    /** Where its fill lies at rest. */
    readonly bounds: () => Bounds;
  },
): Element | undefined {
  if ((st[j + 2] === undefined) !== (rest.st[j + 2] === undefined)) {
    return undefined;
  }
  if (
    [j, j + 1, j + 2].every(
      (k) => st[k] === undefined || sameStation(st[k], rest.st[k]!),
    )
  ) {
    // Where it lies at rest, it is drawn as at rest, unless it shades.
    return shadow === undefined ? draw() : undefined;
  }
  const from: Vec[] = [];
  const to: Vec[] = [];
  for (const k of [j, j + 1]) {
    const v = facingAngle(c, st[k]!);
    for (const theta of FACING.map((d) => v + d)) {
      from.push(project(c, surface(rest.st[k]!, theta)));
      to.push(project(c, surface(st[k]!, theta)));
    }
  }
  const m = planeFit(from, to);
  if (m === undefined || m.err > rest.tol) {
    return undefined;
  }
  // The map carries the skin's markings, which lie where they lie on it;
  // its outline is where the surface turns away from the eye, which
  // slides round it as the segment turns. Carried, the outline at rest
  // must land on the outline now as near: a segment turned towards the
  // eye, or turned about its length, is drawn anew.
  const lands = (k: number): boolean => {
    const vr = facingAngle(c, rest.st[k]!);
    const vn = facingAngle(c, st[k]!);
    return RIM.every((d) => {
      const [x, y] = project(c, surface(rest.st[k]!, vr + d));
      const [u, v] = project(c, surface(st[k]!, vn + d));
      return (
        Math.hypot(m.p * x + m.q * y + m.e - u, m.r * x + m.s * y + m.f - v) <=
        rest.tol
      );
    });
  };
  if (!lands(j) || !lands(j + 1)) {
    return undefined;
  }
  const was = draw();
  const s = styles[j]!;
  const r = rest.styles[j]!;
  const paint = new Map<string, string>();
  if (s.tone !== r.tone) {
    paint.set(tone(r.skin, r.tone), tone(s.skin, s.tone));
    for (const p of r.pieces) {
      paint.set(tone(p.color, r.tone), tone(p.color, s.tone));
    }
  }
  const repaint = (e: Element): Element => {
    if (e.kind === "group") {
      const children = e.children.map(repaint);
      return children.every((x, i) => x === e.children[i])
        ? e
        : madeBy({ ...e, children }, makerOf(e) ?? e.kind);
    }
    const fill = (e as { readonly fill?: unknown }).fill;
    const now = typeof fill === "string" ? paint.get(fill) : undefined;
    return now === undefined
      ? e
      : madeBy({ ...e, fill: now } as Element, makerOf(e) ?? e.kind);
  };
  if (was.kind !== "group" || was.children.length !== 1) {
    return undefined;
  }
  const inner = was.children[0]!;
  if (inner.kind !== "group") {
    return undefined;
  }
  // A shadow falls where it falls now, under the carried skin: its fill
  // is the segment's own, drawn at rest and carried with it. Where what
  // it lies over lands by the same map as near, its clip at rest is its
  // clip now, and the shadow is kept whole; otherwise what it is clipped
  // to now is taken back through the map to the segment at rest.
  let shade: Element | undefined;
  if (shadow !== undefined) {
    let fill = rest.fills[j];
    if (fill === undefined) {
      fill = shadow.fill();
      rest.fills[j] = fill;
      rest.of.els.push(fill);
    }
    // Only what lies under the fill clips it: the clip is cut to the box
    // the fill lies in, and where nothing of it lies there the shadow
    // falls on nothing.
    let b = rest.bounds[j];
    if (b === undefined) {
      b = shadow.bounds();
      rest.bounds[j] = b;
    }
    const shaded = (clip: P.Path): Element | undefined =>
      clip.length === 0 ? undefined : group({ key: "shadow", clip }, [fill]);
    if (shadow.lies.every((k) => lands(k) && lands(k + 1))) {
      const id = `${j}:${shadow.lies.join(",")}`;
      if (!rest.shades.has(id)) {
        const kept = shaded(shadow.atRest(b));
        rest.shades.set(id, kept);
        if (kept !== undefined) {
          rest.of.els.push(kept);
          rest.of.spent += madeAnew(kept);
        }
      }
      shade = rest.shades.get(id);
    } else {
      const corners: Vec[] = [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[2], b[3]],
        [b[0], b[3]],
      ];
      const det = m.p * m.s - m.q * m.r;
      shade = shaded(
        shadow.clip(
          ([x, y]) => [
            (m.s * (x - m.e) - m.q * (y - m.f)) / det,
            (m.p * (y - m.f) - m.r * (x - m.e)) / det,
          ],
          boundsOf(
            corners.map(([x, y]) => [
              m.p * x + m.q * y + m.e,
              m.r * x + m.s * y + m.f,
            ]),
          ),
        ),
      );
    }
  }
  const part = repaint(inner) as typeof inner;
  // The map as a turn, a stretch along two axes and a turn: the outer
  // two on the segment's group, the inner on the group of its part.
  return madeBy(
    {
      ...was,
      at: [m.e, m.f],
      rotate: m.outer,
      scale: [m.sx, m.sy],
      children: [
        madeBy(
          {
            ...part,
            rotate: m.inner,
            ...(shade === undefined
              ? {}
              : { children: [shade, ...part.children] }),
          },
          makerOf(inner) ?? inner.kind,
        ),
      ],
    },
    makerOf(was) ?? was.kind,
  );
}

/**
 * The plane map nearest to taking each point of `from` to the point of
 * `to` beside it, by least squares, as a turn by `inner` degrees, a
 * stretch by sx along x and sy along y, a turn by `outer` and a move by
 * (e, f); and the farthest any point lands from where it should. None
 * where the map would mirror or flatten.
 */
function planeFit(
  from: readonly Vec[],
  to: readonly Vec[],
):
  | {
      readonly p: number;
      readonly q: number;
      readonly r: number;
      readonly s: number;
      readonly e: number;
      readonly f: number;
      readonly outer: number;
      readonly inner: number;
      readonly sx: number;
      readonly sy: number;
      readonly err: number;
    }
  | undefined {
  const n = from.length;
  let fx = 0;
  let fy = 0;
  let tx = 0;
  let ty = 0;
  for (let i = 0; i < n; i++) {
    fx += from[i]![0];
    fy += from[i]![1];
    tx += to[i]![0];
    ty += to[i]![1];
  }
  [fx, fy, tx, ty] = [fx / n, fy / n, tx / n, ty / n];
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  let ux = 0;
  let uy = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const x = from[i]![0] - fx;
    const y = from[i]![1] - fy;
    const u = to[i]![0] - tx;
    const v = to[i]![1] - ty;
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
    ux += u * x;
    uy += u * y;
    vx += v * x;
    vy += v * y;
  }
  const det = sxx * syy - sxy * sxy;
  if (!(Math.abs(det) > 1e-18)) {
    return undefined;
  }
  // x' = p x + q y, y' = r x + s y.
  const p = (ux * syy - uy * sxy) / det;
  const q = (uy * sxx - ux * sxy) / det;
  const r = (vx * syy - vy * sxy) / det;
  const s = (vy * sxx - vx * sxy) / det;
  if (!(p * s - q * r > 0)) {
    return undefined;
  }
  let err = 0;
  for (let i = 0; i < n; i++) {
    const x = from[i]![0] - fx;
    const y = from[i]![1] - fy;
    err = Math.max(
      err,
      Math.hypot(
        p * x + q * y + tx - to[i]![0],
        r * x + s * y + ty - to[i]![1],
      ),
    );
  }
  // A = R(phi) diag(sx, sy) R(theta).
  const E = (p + s) / 2;
  const F = (p - s) / 2;
  const G = (r + q) / 2;
  const H = (r - q) / 2;
  const Q = Math.hypot(E, H);
  const R = Math.hypot(F, G);
  const a1 = libm.atan2(G, F);
  const a2 = libm.atan2(H, E);
  const theta = (a2 - a1) / 2;
  const phi = (a2 + a1) / 2;
  const deg = 180 / Math.PI;
  return {
    p,
    q,
    r,
    s,
    e: tx - (p * fx + q * fy),
    f: ty - (r * fx + s * fy),
    outer: phi * deg,
    inner: theta * deg,
    sx: Q + R,
    sy: Q - R,
    err,
  };
}

/** The outline of a run of stations between two angles, as far as each shows. */
export function runOutline(
  c: Camera,
  st: readonly Station[],
  a: number,
  b: number,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (const x of st) {
    const r = shown(c, x, a, b);
    if (r !== null) {
      left.push(project(c, surface(x, r[0])));
      right.push(project(c, surface(x, r[1])));
    }
  }
  return [...left, ...right.reverse()];
}

/** A point on a run of stations: `u` from its first (0) to its last (1), `theta` round it. */
export function onRun(
  st: readonly Station[],
  u: number,
  theta: number,
  grow = 1,
): V3 {
  const n = st.length - 1;
  const k = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(k));
  return lerp3(
    surface(st[i]!, theta, grow),
    surface(st[i + 1]!, theta, grow),
    k - i,
  );
}

/** A profile through points [u, v], eased between them, flat past its ends. */
export function profile(pts: readonly (readonly [number, number])[]) {
  return (u: number): number => {
    if (u <= pts[0]![0]) {
      return pts[0]![1];
    }
    for (let i = 1; i < pts.length; i++) {
      const [u0, v0] = pts[i - 1]!;
      const [u1, v1] = pts[i]!;
      if (u <= u1) {
        const k = (u - u0) / (u1 - u0);
        return v0 + (v1 - v0) * ((1 - libm.cos(Math.PI * k)) / 2);
      }
    }
    return pts[pts.length - 1]![1];
  };
}

/**
 * Two bones from `root` reaching `to`, `a` and `b` long, the joint
 * between them bent toward `pole`: a sprawling leg's elbow or knee,
 * out and up. Returns the joint and where the end comes to.
 */
export function twoBone3(
  root: V3,
  to: V3,
  a: number,
  b: number,
  pole: V3,
): { readonly joint: V3; readonly end: V3 } {
  const d = sub3(to, root);
  const reach = Math.min(len3(d), (a + b) * 0.999);
  const dir = norm3(d);
  const end = add3(root, scale3(dir, reach));
  const x = (a * a - b * b + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(0, a * a - x * x));
  const side = norm3(sub3(pole, scale3(dir, dot3(pole, dir))), [0, 0, 1]);
  return { joint: add3(root, add3(scale3(dir, x), scale3(side, h))), end };
}

/** A darker line color on a skin, or a lighter one on a dark skin. */
export function edgeOf(color: string, dark: boolean): string {
  return toned(color, dark ? 0.12 : -0.18, 0.01);
}

/** A segment from a to z, r0 wide at a and r1 at z: the outline a swept sphere projects to. */
export function capsule(
  a: Vec,
  z: Vec,
  r0: number,
  r1: number,
  key: string,
  fill: string,
  outline?: string,
): Element {
  const dx = z[0] - a[0];
  const dy = z[1] - a[1];
  const ang = libm.atan2(dy, dx);
  const pts: Vec[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = ang + Math.PI / 2 + (Math.PI * i) / 8;
    pts.push([a[0] + r0 * libm.cos(t), a[1] + r0 * libm.sin(t)]);
  }
  for (let i = 0; i <= 8; i++) {
    const t = ang - Math.PI / 2 + (Math.PI * i) / 8;
    pts.push([z[0] + r1 * libm.cos(t), z[1] + r1 * libm.sin(t)]);
  }
  return polygon(pts, { key, ...painted(outline)(fill) });
}

// ----- Flat parts and patches ------------------------------------------------

/**
 * A flat part standing off a body: a fin, a fluke, a flipper. Its
 * shape lies in the plane of S (out along its span) and C (back along
 * its chord), points [s, c] in spans from its root, listed from the
 * root's leading end round the tip to its trailing end. It is `thick`
 * of its span through at the root, thinning to nothing at the tip, so
 * seen edge on it is a thin lens, never a line.
 */
export interface Blade {
  readonly root: V3;
  readonly S: V3;
  readonly C: V3;
  readonly span: number;
  readonly shape: readonly (readonly [number, number])[];
  readonly thick: number;
}

/** A point of a blade's plane, s along its span and c along its chord, in spans. */
export const bladePoint = (b: Blade, s: number, c: number): V3 =>
  add3(b.root, add3(scale3(b.S, s * b.span), scale3(b.C, c * b.span)));

/** The blade's face normal, the side S × C points to. */
export const bladeNormal = (b: Blade): V3 => norm3(cross3(b.S, b.C), [0, 0, 1]);

/**
 * The blade's outline as the camera sees it: its leading edge a half
 * thickness to one side of its plane and its trailing edge to the
 * other, so a fin seen from above, edge on, is a lens.
 */
export function bladeOutline(c: Camera, b: Blade): Vec[] {
  const n = bladeNormal(b);
  let tip = 0;
  for (const [i, p] of b.shape.entries()) {
    if (p[0] > b.shape[tip]![0]) {
      tip = i;
    }
  }
  return b.shape.map(([s, ch], i) =>
    project(
      c,
      add3(
        bladePoint(b, s, ch),
        scale3(n, (i <= tip ? 0.5 : -0.5) * b.thick * b.span * (1 - s)),
      ),
    ),
  );
}

/** Whether p lies inside the polygon, by the even-odd rule. */
export function insidePolygon(poly: readonly Vec[], p: Vec): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (
      yi > p[1] !== yj > p[1] &&
      p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * A polygon kept where `f` is zero or more, each edge that crosses cut
 * where f, taken as linear along it, is zero (Sutherland and Hodgman
 * against a curve): what shows of a patch, cut at the line where its
 * surface turns away.
 */
export function clipWhere<T extends readonly number[]>(
  pts: readonly T[],
  f: (p: T) => number,
  mix2: (a: T, b: T, t: number) => T,
): T[] {
  const out: T[] = [];
  const n = pts.length;
  const fs = pts.map(f);
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const fa = fs[i]!;
    const fb = fs[(i + 1) % n]!;
    if (fa >= 0) {
      out.push(a);
    }
    if (fa >= 0 !== fb >= 0) {
      out.push(mix2(a, b, fa / (fa - fb)));
    }
  }
  return out;
}

/**
 * A patch of skin on a run of stations, as the camera sees it: its
 * outline as points [k, theta], k a station's index (fractional between
 * two) and theta the angle round the body, kept to the half that faces
 * the viewer at each station, so a patch turning out of sight is cut at
 * the body's edge. Null when none of it shows.
 */
export function patchOn(
  c: Camera,
  st: readonly Station[],
  pts: readonly (readonly [number, number])[],
  grow = 1,
): Vec[] | null {
  const n = st.length - 1;
  const at = (k: number): { readonly i: number; readonly f: number } => {
    const x = clamp(k, 0, n);
    const i = Math.min(n - 1, Math.floor(x));
    return { i, f: x - i };
  };
  const view = (k: number): number => {
    const { i, f } = at(k);
    const a = facingAngle(c, st[i]!);
    return lerp(a, near(facingAngle(c, st[i + 1]!), a), f);
  };
  // The whole patch turned by whole turns toward the side that faces
  // the viewer, so a range across the belly stays one range.
  const v0 = view(pts.reduce((s, p) => s + p[0], 0) / pts.length);
  const mid = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const turn = 360 * Math.round((v0 - mid) / 360);
  const turned = pts.map(
    ([k, t]): readonly [number, number] => [k, t + turn] as const,
  );
  const mix2 = (
    a: readonly [number, number],
    b: readonly [number, number],
    t: number,
  ): readonly [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const dense = turned.flatMap((p, i) => {
    const q = turned[(i + 1) % turned.length]!;
    const steps = Math.max(
      1,
      Math.ceil(Math.max(Math.abs(q[1] - p[1]) / 8, Math.abs(q[0] - p[0]))),
    );
    return Array.from({ length: steps }, (_, s) => mix2(p, q, s / steps));
  });
  const lo = clipWhere(dense, (p) => p[1] - (view(p[0]) - 88), mix2);
  const kept = clipWhere(lo, (p) => view(p[0]) + 88 - p[1], mix2);
  if (kept.length < 3) {
    return null;
  }
  return kept.map(([k, t]) => {
    const { i, f } = at(k);
    return project(
      c,
      lerp3(surface(st[i]!, t, grow), surface(st[i + 1]!, t, grow), f),
    );
  });
}
