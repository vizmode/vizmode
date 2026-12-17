/**
 * Folding paper: a sheet, a sequence of folds, and where every part of
 * the paper is at each moment of it.
 *
 * A fold is given as origami diagrams give it, on the model as it lies
 * after the folds before it: a line across the model, the side that
 * moves, valley (toward the viewer) or mountain (away), and which
 * layers. The paper is a set of flat facets, each a polygon in the
 * paper's own coordinates with a rigid motion placing it in the model.
 * A fold cuts the facets it moves along its line, so creases are where
 * facets meet, and a later fold along a crease hinges there.
 *
 * The model's coordinates are those of the diagram: x right, y up, and
 * z toward the viewer, so a stack of layers is a run of heights a hair
 * apart. A valley fold turns its flap about a hinge just above the
 * layers it covers, so the flap lands on top of them; a mountain fold
 * about one just below, so it lands beneath. That gap is the thickness
 * the paper would have, and it is what keeps layers in order when the
 * model is turned.
 *
 * Folds that happen together, as in a collapse or a petal fold, are one
 * step with several folds, each turning its own flap. A flap that rides
 * on another (the sides of a petal on the petal) is carried by it: list
 * it first, and the fold whose flap it hangs from turns it too. Between
 * the start and the end of such a step, rigid facets part along edges
 * the folds pull different ways, where real paper would bend, and the
 * drawing bends them back together (skin). At the end of every step the
 * paper must be whole, and a sequence that tears it is refused, naming
 * the step.
 *
 * Everything here is pure, and the result of a sequence is the same
 * for the same folds, so facets keep their keys from frame to frame.
 */

import * as libm from "./libm.ts";

export type V2 = readonly [number, number];
export type V3 = readonly [number, number, number];

// ----- Helpers for components of one's own ----------------------------------

/**
 * The part of a polygon to the left of the line from `a` to `b`, the
 * points on it kept. Points may carry more coordinates than x and y,
 * such as a height, which are interpolated where an edge is cut.
 */
export function clip<T extends readonly number[]>(
  points: readonly T[],
  a: V2,
  b: V2,
): T[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const side = (p: T) => dx * (p[1]! - a[1]) - dy * (p[0]! - a[0]);
  const out: T[] = [];
  for (let k = 0; k < points.length; k++) {
    const p = points[k]!;
    const q = points[(k + 1) % points.length]!;
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) {
      out.push(p);
    }
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
      const t = sp / (sp - sq);
      out.push(p.map((v, i) => v + ((q[i] ?? v) - v) * t) as unknown as T);
    }
  }
  return out;
}

/** The mirror image of `p` in the line through `a` and `b`. */
export function reflect(p: V2, a: V2, b: V2): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) {
    return [p[0], p[1]];
  }
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  const fx = a[0] + t * dx;
  const fy = a[1] + t * dy;
  return [2 * fx - p[0], 2 * fy - p[1]];
}

/**
 * `p` turned by `degrees` about the axis through `a` and `b`,
 * counter-clockwise looking from `b` back toward `a`.
 */
export function rotateAbout(
  p: V3,
  a: V3,
  b: V3,
  degrees: number,
): [number, number, number] {
  const u = unit3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  if (u === null) {
    return [p[0], p[1], p[2]];
  }
  const q = apply(turnAbout(a, u, (degrees * Math.PI) / 180), p);
  return [q[0], q[1], q[2]];
}

// ----- Rigid motions ----------------------------------------------------------

/** x' = R x + t, with R a rotation, row by row. */
export interface Rigid {
  readonly r: readonly number[];
  readonly t: V3;
}

const IDENTITY: Rigid = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };

function apply(m: Rigid, p: V3): V3 {
  const r = m.r;
  return [
    r[0]! * p[0] + r[1]! * p[1] + r[2]! * p[2] + m.t[0],
    r[3]! * p[0] + r[4]! * p[1] + r[5]! * p[2] + m.t[1],
    r[6]! * p[0] + r[7]! * p[1] + r[8]! * p[2] + m.t[2],
  ];
}

/** `b` after `a`: x → b(a(x)). */
function then(a: Rigid, b: Rigid): Rigid {
  const x = a.r;
  const y = b.r;
  const r: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      r.push(
        y[i * 3]! * x[j]! +
          y[i * 3 + 1]! * x[3 + j]! +
          y[i * 3 + 2]! * x[6 + j]!,
      );
    }
  }
  return { r, t: apply(b, a.t) };
}

/** A turn by `angle` radians about the axis through `o` along unit `u`. */
function turnAbout(o: V3, u: V3, angle: number): Rigid {
  const c = libm.cos(angle);
  const s = libm.sin(angle);
  const k = 1 - c;
  const [x, y, z] = u;
  const r = [
    c + x * x * k,
    x * y * k - z * s,
    x * z * k + y * s,
    y * x * k + z * s,
    c + y * y * k,
    y * z * k - x * s,
    z * x * k - y * s,
    z * y * k + x * s,
    c + z * z * k,
  ];
  const ro = apply({ r, t: [0, 0, 0] }, o);
  return { r, t: [o[0] - ro[0], o[1] - ro[1], o[2] - ro[2]] };
}

function lift(dz: number): Rigid {
  return { r: IDENTITY.r, t: [0, 0, dz] };
}

function unit3(v: V3): V3 | null {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l < 1e-12 ? null : [v[0] / l, v[1] / l, v[2] / l];
}

// ----- The sequence as given -------------------------------------------------

/** A point of the model: [x, y] where it lies now, or a named paper point. */
export type PointRef = V2 | string;

export interface FoldSpec {
  /** The fold line, through two points of the model as it lies. */
  readonly line?: readonly [PointRef, PointRef];
  /** Fold so the first point lands on the second. */
  readonly bring?: readonly [PointRef, PointRef];
  /** A point on the side that moves; for layers, on the flap that moves. */
  readonly side?: PointRef;
  readonly kind: "valley" | "mountain" | "reverse";
  /** Degrees, at the end of the step. */
  readonly angle: number;
  readonly layers:
    | "all"
    | "stack"
    | "flap"
    | "back"
    | number
    | readonly number[];
  /** The part of its step it moves in, as fractions of the step. */
  readonly during: readonly [number, number];
  readonly arrow: boolean;
  /** Where its errors point, such as "folds.3" or "folds.6.folds.1". */
  readonly prop: string;
}

export type StepSpec =
  | {
      readonly kind: "fold";
      readonly folds: readonly FoldSpec[];
      /** Fold and unfold again, leaving the creases. */
      readonly unfold: boolean;
      readonly prop: string;
    }
  | {
      readonly kind: "turn";
      /** Turned over left to right, rather than turned in its plane. */
      readonly over: boolean;
      /** Degrees counter-clockwise, for a turn in the plane. */
      readonly degrees: number;
      readonly prop: string;
    };

export interface SheetSpec {
  /** The paper's outline, counter-clockwise, convex. */
  readonly shape: readonly V2[];
  /** Named points in paper coordinates, the corners and center among them. */
  readonly points: Readonly<Record<string, V2>>;
  readonly steps: readonly StepSpec[];
}

/** A problem with the folds, for the author, naming the prop at fault. */
export class FoldError extends Error {
  readonly prop: string;

  constructor(message: string, prop: string) {
    super(message);
    this.name = "FoldError";
    this.prop = prop;
  }
}

// ----- Facets -----------------------------------------------------------------

/** A flat piece of the paper, bounded by creases and the paper's edge. */
export interface Facet {
  /** Kept for as long as the piece is not cut again. */
  readonly key: string;
  /** Its outline in paper coordinates, counter-clockwise. */
  readonly paper: readonly V2[];
  /** Where it is: paper (x, y, 0) to the model. */
  readonly m: Rigid;
}

/** A facet's corners in the model. */
export function placed(f: Facet): V3[] {
  return f.paper.map((p) => apply(f.m, [p[0], p[1], 0]));
}

/** The side of the paper a facet shows the viewer: its front's normal. */
export function normal(m: Rigid): V3 {
  return [m.r[2]!, m.r[5]!, m.r[8]!];
}

function flat(m: Rigid): boolean {
  return Math.abs(m.r[8]!) > 1 - 1e-9;
}

// ----- Motions ---------------------------------------------------------------

/** One fold of a step: a flap turning about its hinge. */
export interface Turning {
  readonly origin: V3;
  readonly dir: V3;
  /** Radians at the end, signed by the right-hand rule about dir. */
  readonly angle: number;
  /** The facets it turns, by their place in the step's facets. */
  readonly members: readonly number[];
  readonly during: readonly [number, number];
  readonly kind: "valley" | "mountain";
  /** The fold line across the flap, in the model's x and y. */
  readonly hinge: readonly [V2, V2];
  /**
   * Its height. A flap folded flat turns about a hinge just above (or
   * below) the layers it lands on; one folded only partway, as a wing
   * is, about one at its own top (or bottom), so it stays against the
   * paper it hangs from. The flap turns whole, its layers together.
   */
  readonly height: number;
  /** The paper point the diagram's arrow follows, and its facet. */
  readonly track?: { readonly facet: number; readonly paper: V2 };
  readonly arrow: boolean;
}

export type Motion =
  | {
      readonly kind: "fold";
      /** The paper as the step starts, cut where its folds cut it. */
      readonly facets: readonly Facet[];
      readonly turns: readonly Turning[];
      readonly unfold: boolean;
      /** Each facet's change in height by the end, packing the layers. */
      readonly lifts: readonly number[];
      readonly prop: string;
    }
  | {
      readonly kind: "turn";
      readonly facets: readonly Facet[];
      readonly over: boolean;
      readonly angle: number;
      readonly prop: string;
    };

/** A sequence worked out: the paper at rest after each step, and the steps. */
export interface Folding {
  /** rest[0] is the flat sheet; rest[i] the paper after step i. */
  readonly rest: readonly (readonly Facet[])[];
  readonly motions: readonly Motion[];
  /** The paper's size: the longest distance across it. */
  readonly size: number;
  /** The layers' spacing. */
  readonly gap: number;
  readonly points: Readonly<Record<string, V2>>;
}

/**
 * Eases a fold in and out, so steps driven by one param counting them
 * read as separate motions.
 */
export function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/**
 * How far through a fold that is made and then undone: folded by 40%
 * of the step, held, and open again by its end.
 */
function bump(t: number): number {
  return t < 0.5 ? smooth(t / 0.4) : smooth((1 - t) / 0.4);
}

/**
 * How far a fold has turned at `t` through its step: eased across its
 * own part of the step, and for a fold that is undone, there and back.
 */
function share(
  t: number,
  during: readonly [number, number],
  unfold: boolean,
): number {
  const [a, b] = during;
  const u =
    b <= a ? (t < a ? 0 : 1) : Math.min(1, Math.max(0, (t - a) / (b - a)));
  return unfold ? bump(u) : smooth(u);
}

/** The paper partway through a motion, t from 0 to 1. */
export function partway(motion: Motion, t: number): Facet[] {
  if (motion.kind === "turn") {
    const e = smooth(t);
    const r = motion.over
      ? turnAbout([0, 0, 0], [0, 1, 0], Math.PI * e)
      : turnAbout([0, 0, 0], [0, 0, 1], motion.angle * e);
    return motion.facets.map((f) => ({ ...f, m: then(f.m, r) }));
  }
  // Each facet's turns, in the order the step lists them.
  const which: Rigid[][] = motion.facets.map(() => []);
  for (const s of motion.turns) {
    const k = share(t, s.during, motion.unfold);
    const r = turnAbout(s.origin, s.dir, s.angle * k);
    for (const j of s.members) {
      which[j]!.push(r);
    }
  }
  const settle = motion.unfold ? 0 : smooth(t);
  return motion.facets.map((f, j) => {
    let m = f.m;
    for (const r of which[j]!) {
      m = then(m, r);
    }
    const dz = motion.lifts[j]! * settle;
    return dz === 0 ? { ...f, m } : { ...f, m: then(m, lift(dz)) };
  });
}

/**
 * The facets' corners as drawn partway through a step: where folds made
 * together pull a corner several ways at once, as a collapse does, each
 * facet's copy of it is drawn toward where they all are, so the paper
 * bends between them rather than tearing. Copies a layer's thickness
 * apart are left alone, so the paper at rest is drawn as it lies.
 */
export function skin(
  facets: readonly Facet[],
  start: readonly Facet[],
  folding: Folding,
): V3[][] {
  const polys = facets.map(placed);
  const tol = folding.size * 1e-5;
  const copies = new Map<string, { k: number; n: number }[]>();
  facets.forEach((f, k) => {
    f.paper.forEach((p, n) => {
      const id = `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)}`;
      const list = copies.get(id);
      if (list === undefined) {
        copies.set(id, [{ k, n }]);
      } else {
        list.push({ k, n });
      }
    });
  });
  // Apart by less than the thickness of the stack as the step began is
  // how layers lie; apart by a twentieth of the paper more is a tear,
  // fully mended.
  let lo = Infinity;
  let hi = -Infinity;
  for (const poly of start.map(placed)) {
    for (const q of poly) {
      lo = Math.min(lo, q[2]);
      hi = Math.max(hi, q[2]);
    }
  }
  const near = (hi - lo) * 2 + folding.gap * 2;
  const far = near + folding.size * 0.05;
  const out = polys.map((poly) => [...poly]);
  for (const list of copies.values()) {
    if (list.length < 2) {
      continue;
    }
    const at = list.map(({ k, n }) => polys[k]![n]!);
    const sum = (c: 0 | 1 | 2) => at.reduce((s, q) => s + q[c], 0);
    const mean: V3 = [
      sum(0) / at.length,
      sum(1) / at.length,
      sum(2) / at.length,
    ];
    let spread = 0;
    for (const q of at) {
      spread = Math.max(
        spread,
        Math.hypot(q[0] - mean[0], q[1] - mean[1], q[2] - mean[2]),
      );
    }
    const w = smooth((2 * spread - near) / (far - near));
    if (w <= 0) {
      continue;
    }
    list.forEach(({ k, n }, c) => {
      const q = at[c]!;
      out[k]![n] = [
        q[0] + (mean[0] - q[0]) * w,
        q[1] + (mean[1] - q[1]) * w,
        q[2] + (mean[2] - q[2]) * w,
      ];
    });
  }
  return out;
}

/**
 * The paper at `step`, counting folds from 0 (flat) to the number of
 * steps (all done); a fraction is partway through the next.
 */
export function at(folding: Folding, step: number): Facet[] {
  const n = folding.motions.length;
  if (!(step > 0)) {
    return [...folding.rest[0]!];
  }
  if (step >= n) {
    return [...folding.rest[n]!];
  }
  const i = Math.floor(step);
  const t = step - i;
  return t === 0 ? [...folding.rest[i]!] : partway(folding.motions[i]!, t);
}

// ----- Working out a sequence -------------------------------------------------

/** The most facets a sheet may be cut into. */
const MAX_FACETS = 1500;

interface Line {
  readonly a: V2;
  readonly b: V2;
  /** Unit direction. */
  readonly u: V2;
}

function lineThrough(a: V2, b: V2): Line | null {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return l < 1e-12 ? null : { a, b, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
}

/** Signed distance from the line, positive on its left. */
function offset(l: Line, p: V2 | V3): number {
  return l.u[0] * (p[1] - l.a[1]) - l.u[1] * (p[0] - l.a[0]);
}

/** Works out a sequence of folds, or says what is wrong with it. */
export function foldSheet(spec: SheetSpec): Folding {
  const shape = spec.shape;
  let size = 0;
  for (const p of shape) {
    for (const q of shape) {
      size = Math.max(size, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
  }
  const ctx: Work = {
    size,
    tol: size * 1e-7,
    snap: size * 2e-4,
    gap: size * 0.001,
    next: 1,
    points: spec.points,
  };
  let facets: Facet[] = [{ key: "f0", paper: shape, m: IDENTITY }];
  const rest: Facet[][] = [facets];
  const motions: Motion[] = [];
  for (const step of spec.steps) {
    let motion: Motion;
    let end: Facet[];
    if (step.kind === "turn") {
      motion = {
        kind: "turn",
        facets,
        over: step.over,
        angle: (step.degrees * Math.PI) / 180,
        prop: step.prop,
      };
      end = partway(motion, 1);
    } else {
      const folded = foldStep(facets, step, ctx);
      motion = folded;
      end = partway(motion, 1);
      // A fold made and undone must hold together while it is made.
      checkWhole(folded, step.unfold ? partway(motion, 0.5) : end, ctx);
    }
    motions.push(motion);
    facets = end;
    rest.push(facets);
  }
  return { rest, motions, size, gap: ctx.gap, points: spec.points };
}

interface Work {
  readonly size: number;
  /** Closer than this is the same. */
  readonly tol: number;
  /** A corner closer than this to a fold line lies on it. */
  readonly snap: number;
  readonly gap: number;
  next: number;
  readonly points: Readonly<Record<string, V2>>;
}

/** Where a point of the model is now: given, or a named paper point. */
function resolve(
  ref: PointRef,
  facets: readonly Facet[],
  ctx: Work,
  prop: string,
): V2 {
  if (typeof ref !== "string") {
    return ref;
  }
  const p = ctx.points[ref];
  if (p === undefined) {
    const names = Object.keys(ctx.points);
    throw new FoldError(
      `"${ref}" is not a point of the sheet; name it in "points" ([x, y] on the flat paper), or use one of ${names.map((n) => `"${n}"`).join(", ")}`,
      prop,
    );
  }
  const q = whereIs(p, facets, ctx.tol * 100);
  if (q === null) {
    throw new FoldError(
      `the point "${ref}", [${p.join(", ")}] on the flat paper, is off the paper`,
      prop,
    );
  }
  return [q[0], q[1]];
}

/**
 * Where a point of the flat paper is in the model: on the first facet
 * holding it, so a point on a crease, which several facets hold, is
 * read the same way every time.
 */
export function whereIs(
  p: V2,
  facets: readonly Facet[],
  tol: number,
): V3 | null {
  for (const f of facets) {
    if (inside(f.paper, p, tol)) {
      return apply(f.m, [p[0], p[1], 0]);
    }
  }
  return null;
}

/** Whether p lies in a convex polygon, either way round, or on its edge. */
function inside(poly: readonly (V2 | V3)[], p: V2 | V3, tol: number): boolean {
  let pos = false;
  let neg = false;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k]!;
    const b = poly[(k + 1) % poly.length]!;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l = Math.hypot(ex, ey);
    if (l < 1e-15) {
      continue;
    }
    const s = (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / l;
    if (s > tol) {
      pos = true;
    } else if (s < -tol) {
      neg = true;
    }
    if (pos && neg) {
      return false;
    }
  }
  return true;
}

/** A facet's height where it covers (x, y), or null if it stands on edge. */
function heightAt(f: Facet, p: V2): number | null {
  const n = normal(f.m);
  if (Math.abs(n[2]) < 0.2) {
    return null;
  }
  const q = f.m.t;
  return q[2] - (n[0] * (p[0] - q[0]) + n[1] * (p[1] - q[1])) / n[2];
}

/** Splits a paper outline where an affine function of it changes sign. */
function splitBy(
  paper: readonly V2[],
  value: (p: V2) => number,
): { plus: V2[]; minus: V2[] } {
  const plus: V2[] = [];
  const minus: V2[] = [];
  const vs = paper.map(value);
  for (let k = 0; k < paper.length; k++) {
    const p = paper[k]!;
    const q = paper[(k + 1) % paper.length]!;
    const a = vs[k]!;
    const b = vs[(k + 1) % paper.length]!;
    if (a >= 0) {
      plus.push(p);
    }
    if (a <= 0) {
      minus.push(p);
    }
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
      const t = a / (a - b);
      const c: V2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      plus.push(c);
      minus.push(c);
    }
  }
  return { plus, minus };
}

function area(poly: readonly (V2 | V3)[]): number {
  let s = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k]!;
    const q = poly[(k + 1) % poly.length]!;
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

/**
 * Where two facets' outlines on the paper share an edge, as its two
 * ends, or null when they meet at most at a point.
 */
function sharedEdge(
  p: readonly V2[],
  q: readonly V2[],
  tol: number,
): readonly [V2, V2] | null {
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    const l = lineThrough(a, b);
    if (l === null) {
      continue;
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let j = 0; j < q.length; j++) {
      const c = q[j]!;
      const d = q[(j + 1) % q.length]!;
      if (Math.abs(offset(l, c)) > tol || Math.abs(offset(l, d)) > tol) {
        continue;
      }
      const along = (r: V2) => (r[0] - a[0]) * l.u[0] + (r[1] - a[1]) * l.u[1];
      const lo = Math.max(0, Math.min(along(c), along(d)));
      const hi = Math.min(len, Math.max(along(c), along(d)));
      if (hi - lo > tol * 10) {
        return [
          [a[0] + l.u[0] * lo, a[1] + l.u[1] * lo],
          [a[0] + l.u[0] * hi, a[1] + l.u[1] * hi],
        ];
      }
    }
  }
  return null;
}

/** Whether two convex polygons overlap in x and y by more than touching. */
function overlaps(
  p: readonly (V2 | V3)[],
  q: readonly (V2 | V3)[],
  tol: number,
): boolean {
  for (const poly of [p, q]) {
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k]!;
      const b = poly[(k + 1) % poly.length]!;
      const nx = a[1] - b[1];
      const ny = b[0] - a[0];
      const l = Math.hypot(nx, ny);
      if (l < 1e-15) {
        continue;
      }
      let p0 = Infinity;
      let p1 = -Infinity;
      for (const r of p) {
        const v = (r[0] * nx + r[1] * ny) / l;
        p0 = Math.min(p0, v);
        p1 = Math.max(p1, v);
      }
      let q0 = Infinity;
      let q1 = -Infinity;
      for (const r of q) {
        const v = (r[0] * nx + r[1] * ny) / l;
        q0 = Math.min(q0, v);
        q1 = Math.max(q1, v);
      }
      if (p1 <= q0 + tol || q1 <= p0 + tol) {
        return false;
      }
    }
  }
  return true;
}

function fmt(p: V2 | V3): string {
  const r = (v: number) => String(Math.round(v * 100) / 100);
  return `[${r(p[0])}, ${r(p[1])}]`;
}

/** One fold of a step, with its line and flap worked out. */
interface Planned {
  readonly spec: FoldSpec;
  readonly line: Line;
  /** 1 when the left of the line moves, -1 the right. */
  readonly sense: number;
  /** Where the flap is picked, for layers. */
  readonly at: V2 | null;
}

/**
 * Plans a fold step: cuts the facets its folds move, finds each fold's
 * flap, and sets each hinge's height by folding the step through once.
 */
function foldStep(
  start: readonly Facet[],
  step: Extract<StepSpec, { kind: "fold" }>,
  ctx: Work,
): Extract<Motion, { kind: "fold" }> {
  const plans: Planned[] = step.folds.map((spec) => plan(spec, start, ctx));
  let facets: Facet[] = [...start];
  // Each fold's flap, by facet key; a key cut later passes its places
  // on to both halves.
  const flaps: Set<string>[] = [];
  for (const pl of plans) {
    const { facets: cut, moving, born } = cutFlap(facets, pl, plans, ctx);
    for (const [parent, child] of born) {
      for (const f of flaps) {
        if (f.has(parent)) {
          f.add(child);
        }
      }
    }
    // Each fold of a step turns paper of its own; a flap riding on
    // another is carried by it, not folded twice.
    flaps.forEach((f, s) => {
      if ([...moving].some((k) => f.has(k))) {
        throw new FoldError(
          `this fold moves paper that ${plans[s]!.spec.prop} moves too; folds made together each turn a flap of their own, so pick other layers, or a line that frees the flap`,
          pl.spec.prop,
        );
      }
    });
    facets = cut;
    flaps.push(moving);
  }
  if (facets.length > MAX_FACETS) {
    throw new FoldError(
      `the folds cut the paper into more than ${MAX_FACETS} pieces; fold fewer layers at a time`,
      step.prop,
    );
  }
  const index = new Map(facets.map((f, i) => [f.key, i]));
  const members = flaps.map((s) => new Set([...s].map((k) => index.get(k)!)));
  // A flap hanging from another's flap by its hinge goes where that one
  // goes: the sides of a petal ride on the petal.
  const hinged = plans.map((pl, s) => partners(facets, members[s]!, pl, ctx));
  for (let j = 0; j < plans.length; j++) {
    for (let s = 0; s < j; s++) {
      if ([...hinged[s]!].some((i) => members[j]!.has(i))) {
        for (const i of members[s]!) {
          members[j]!.add(i);
        }
      }
    }
  }
  // Fold the step through once at full angle, setting each hinge's
  // height from the layers its flap passes over as it then lies.
  let now: Facet[] = facets;
  const turns: Turning[] = [];
  plans.forEach((pl, s) => {
    const parts =
      pl.spec.kind === "reverse"
        ? reverseHalves(now, members[s]!, pl, ctx)
        : [{ members: members[s]!, kind: pl.spec.kind, height: undefined }];
    for (const part of parts) {
      const turning = hinge(now, part.members, pl, part.kind, part.height, ctx);
      turns.push(turning);
      const r = turnAbout(turning.origin, turning.dir, turning.angle);
      const after = [...now];
      for (const i of turning.members) {
        after[i] = { ...now[i]!, m: then(now[i]!.m, r) };
      }
      now = after;
    }
  });
  const lifts = step.unfold ? facets.map(() => 0) : pack(now, ctx);
  return {
    kind: "fold",
    facets,
    turns,
    unfold: step.unfold,
    lifts,
    prop: step.prop,
  };
}

/** A fold's line, the side that moves and where its flap is picked. */
function plan(spec: FoldSpec, facets: readonly Facet[], ctx: Work): Planned {
  let a: V2;
  let b: V2;
  let at: V2 | null = null;
  if (spec.bring !== undefined) {
    const from = resolve(spec.bring[0], facets, ctx, `${spec.prop}.bring`);
    const to = resolve(spec.bring[1], facets, ctx, `${spec.prop}.bring`);
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < ctx.tol * 100) {
      throw new FoldError(
        `"bring" names two points already in the same place, ${fmt(from)}; bring a point to another`,
        `${spec.prop}.bring`,
      );
    }
    // The line that folds one onto the other is the perpendicular
    // bisector, running so the point brought lies on its left.
    const mx = (from[0] + to[0]) / 2;
    const my = (from[1] + to[1]) / 2;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    a = [mx - dy, my + dx];
    b = [mx + dy, my - dx];
    at = from;
  } else if (spec.line !== undefined) {
    a = resolve(spec.line[0], facets, ctx, `${spec.prop}.line`);
    b = resolve(spec.line[1], facets, ctx, `${spec.prop}.line`);
  } else {
    throw new FoldError(
      'a fold needs "line": [[x1, y1], [x2, y2]], the fold line through two points of the model, or "bring": [p, q], to fold point p onto q',
      spec.prop,
    );
  }
  const line = lineThrough(a, b);
  if (line === null) {
    throw new FoldError(
      `the fold line runs from ${fmt(a)} to the same point; give two different points`,
      `${spec.prop}.line`,
    );
  }
  if (spec.side !== undefined) {
    at = resolve(spec.side, facets, ctx, `${spec.prop}.side`);
  }
  let sense = 1;
  if (at !== null) {
    const d = offset(line, at);
    if (Math.abs(d) < ctx.size * 1e-4) {
      throw new FoldError(
        `"side" ${fmt(at)} lies on the fold line; give a point on the side that folds`,
        `${spec.prop}.side`,
      );
    }
    sense = Math.sign(d);
  }
  if (spec.layers !== "all" && at === null) {
    throw new FoldError(
      'to fold only some layers, say which flap with "side": a point on it, on the side that folds',
      `${spec.prop}.layers`,
    );
  }
  return { spec, line, sense, at };
}

/**
 * Cuts the facets one fold moves along its line, and finds its flap:
 * every facet on the side that moves, or for some layers, those layers
 * where "side" points, and whatever lies flat against them up to a
 * crease the step folds along.
 */
function cutFlap(
  facets: readonly Facet[],
  pl: Planned,
  plans: readonly Planned[],
  ctx: Work,
): { facets: Facet[]; moving: Set<string>; born: [string, string][] } {
  const { line, sense, spec } = pl;
  // Each facet's part on the side that moves, if it has one.
  const parts = facets.map((f) => {
    // A corner a hair from the line is on it: coordinates written to a
    // few places would otherwise shave slivers off the facets they miss.
    const value = (p: V2) => {
      const v = sense * offset(line, apply(f.m, [p[0], p[1], 0]));
      return Math.abs(v) < ctx.snap ? 0 : v;
    };
    const vs = f.paper.map(value);
    const hi = Math.max(...vs);
    const lo = Math.min(...vs);
    if (hi <= 0) {
      return null;
    }
    if (lo >= 0) {
      return { whole: true, paper: f.paper, rest: null as V2[] | null };
    }
    const { plus, minus } = splitBy(f.paper, value);
    if (Math.abs(area(plus)) < ctx.snap * ctx.size) {
      return null;
    }
    if (Math.abs(area(minus)) < ctx.snap * ctx.size) {
      return { whole: true, paper: f.paper, rest: null };
    }
    return { whole: false, paper: plus, rest: minus };
  });
  let chosen: Set<number>;
  if (spec.layers === "all") {
    chosen = new Set(parts.flatMap((p, i) => (p === null ? [] : [i])));
  } else {
    chosen = pickLayers(facets, parts, pl, plans, ctx);
  }
  if (chosen.size === 0) {
    throw new FoldError(
      `nothing folds: no paper lies on the side of the line from ${fmt(line.a)} to ${fmt(line.b)} that moves`,
      spec.prop,
    );
  }
  const out: Facet[] = [];
  const moving = new Set<string>();
  const born: [string, string][] = [];
  facets.forEach((f, i) => {
    const part = parts[i];
    if (part === null || part === undefined || !chosen.has(i)) {
      out.push(f);
      return;
    }
    if (part.whole) {
      out.push(f);
      moving.add(f.key);
      return;
    }
    // The part that stays keeps the key; the flap is new.
    const key = `f${ctx.next++}`;
    out.push({ ...f, paper: part.rest! });
    out.push({ key, paper: part.paper, m: f.m });
    moving.add(key);
    born.push([f.key, key]);
  });
  return { facets: out, moving, born };
}

/**
 * The facets of the layers a fold names at its "side" point, counted
 * from the viewer, grown across the creases they lie flat against
 * that the step does not fold along.
 */
function pickLayers(
  facets: readonly Facet[],
  parts: readonly ({ paper: readonly V2[] } | null)[],
  pl: Planned,
  plans: readonly Planned[],
  ctx: Work,
): Set<number> {
  const at = pl.at!;
  const spec = pl.spec;
  const here: { i: number; z: number }[] = [];
  facets.forEach((f, i) => {
    if (parts[i] === null) {
      return;
    }
    const z = heightAt(f, at);
    if (z !== null && inside(placed(f), at, ctx.tol * 1000)) {
      here.push({ i, z });
    }
  });
  if (here.length === 0) {
    throw new FoldError(
      `there is no paper at "side" ${fmt(at)} to fold; point at the flap that moves`,
      `${spec.prop}.side`,
    );
  }
  here.sort((p, q) => q.z - p.z || p.i - q.i);
  const levels: number[][] = [];
  let last = Infinity;
  for (const h of here) {
    if (last - h.z > ctx.gap / 2) {
      levels.push([]);
    }
    levels.at(-1)!.push(h.i);
    last = h.z;
  }
  const n = levels.length;
  // Which pieces on the side that moves are joined, and whether flat,
  // as a crease is, or folded, as two layers are at a folded edge.
  // Joins along a line this step folds on do not count: those are the
  // hinges of its flaps.
  const lines = plans.map((p) => p.line);
  const joined: { j: number; flat: boolean }[][] = facets.map(() => []);
  for (let i = 0; i < facets.length; i++) {
    const pi = parts[i];
    if (pi === null || pi === undefined) {
      continue;
    }
    for (let j = i + 1; j < facets.length; j++) {
      const pj = parts[j];
      if (pj === null || pj === undefined) {
        continue;
      }
      const e = sharedEdge(pi.paper, pj.paper, ctx.tol * 100);
      if (e === null) {
        continue;
      }
      const ends = e.map((p) => apply(facets[i]!.m, [p[0], p[1], 0]));
      if (
        lines.some((l) =>
          ends.every((q) => Math.abs(offset(l, q)) < ctx.snap * 10),
        )
      ) {
        continue;
      }
      const flat = coplanar(facets[i]!.m, facets[j]!.m, ctx);
      joined[i]!.push({ j, flat });
      joined[j]!.push({ j: i, flat });
    }
  }
  // A layer is the pieces at the point and those creased flat to them.
  const grow = (seeds: Iterable<number>): Set<number> => {
    const out = new Set(seeds);
    const queue = [...out];
    while (queue.length > 0) {
      for (const { j, flat } of joined[queue.pop()!]!) {
        if (flat && !out.has(j)) {
          out.add(j);
          queue.push(j);
        }
      }
    }
    return out;
  };
  if (spec.layers === "flap" || spec.layers === "back") {
    // A flap is the fewest layers from the front (or the back) that
    // come away without tearing: with everything joined to them on this
    // side, which must not reach a layer deeper at the point.
    const order = spec.layers === "flap" ? levels : [...levels].reverse();
    for (let k = 1; k <= n; k++) {
      const deeper = new Set(order.slice(k).flat());
      const chosen = new Set(order.slice(0, k).flat());
      const queue = [...chosen];
      let loose = true;
      while (queue.length > 0 && loose) {
        for (const { j } of joined[queue.pop()!]!) {
          if (deeper.has(j)) {
            loose = false;
            break;
          }
          if (!chosen.has(j)) {
            chosen.add(j);
            queue.push(j);
          }
        }
      }
      if (loose) {
        return chosen;
      }
    }
  }
  const wanted =
    spec.layers === "stack"
      ? levels.map((_, k) => k + 1)
      : typeof spec.layers === "number"
        ? Array.from({ length: spec.layers }, (_, k) => k + 1)
        : (spec.layers as readonly number[]);
  const seeds = new Set<number>();
  for (const w of wanted) {
    const k = w > 0 ? w - 1 : n + w;
    if (w === 0 || k < 0 || k >= n) {
      throw new FoldError(
        `there ${n === 1 ? "is 1 layer" : `are ${n} layers`} at "side" ${fmt(at)}, so layer ${w} is not there; count from 1 at the front, or from -1 at the back`,
        `${spec.prop}.layers`,
      );
    }
    for (const i of levels[k]!) {
      seeds.add(i);
    }
  }
  return grow(seeds);
}

/** Whether two facets lie in one plane, facing the same way. */
function coplanar(a: Rigid, b: Rigid, ctx: Work): boolean {
  const na = normal(a);
  const nb = normal(b);
  if (na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2] < 1 - 1e-6) {
    return false;
  }
  const d =
    na[0] * (b.t[0] - a.t[0]) +
    na[1] * (b.t[1] - a.t[1]) +
    na[2] * (b.t[2] - a.t[2]);
  return Math.abs(d) < ctx.gap / 4;
}

/** The facets a flap hangs from: those across its hinge from it. */
function partners(
  facets: readonly Facet[],
  members: ReadonlySet<number>,
  pl: Planned,
  ctx: Work,
): Set<number> {
  const out = new Set<number>();
  for (const i of members) {
    const fi = facets[i]!;
    facets.forEach((fj, j) => {
      if (members.has(j) || out.has(j)) {
        return;
      }
      const e = sharedEdge(fi.paper, fj.paper, ctx.tol * 100);
      if (e === null) {
        return;
      }
      const ends = e.map((p) => apply(fi.m, [p[0], p[1], 0]));
      if (ends.every((q) => Math.abs(offset(pl.line, q)) < ctx.size * 1e-5)) {
        out.add(j);
      }
    });
  }
  return out;
}

/** A facet's lowest and highest points. */
function heights(f: Facet): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of placed(f)) {
    lo = Math.min(lo, p[2]);
    hi = Math.max(hi, p[2]);
  }
  return [lo, hi];
}

/**
 * An inside reverse fold: the flap's front layers fold back and its
 * back layers forward, each about a hinge between the two halves, so
 * the flap's tip turns inside, between them.
 */
function reverseHalves(
  facets: readonly Facet[],
  members: ReadonlySet<number>,
  pl: Planned,
  ctx: Work,
): { members: Set<number>; kind: "valley" | "mountain"; height: number }[] {
  const zs = [...members].map((i) => {
    const [lo, hi] = heights(facets[i]!);
    return { i, z: (lo + hi) / 2 };
  });
  const top = Math.max(...zs.map((p) => p.z));
  const bottom = Math.min(...zs.map((p) => p.z));
  if (top - bottom < ctx.gap / 2) {
    throw new FoldError(
      'a reverse fold turns a flap of two or more layers inside out; this flap has one layer. Fold more layers ("layers": "all"), or use "valley" or "mountain"',
      `${pl.spec.prop}.kind`,
    );
  }
  const mid = (top + bottom) / 2;
  const front = new Set(zs.filter((p) => p.z >= mid).map((p) => p.i));
  const back = new Set(zs.filter((p) => p.z < mid).map((p) => p.i));
  const frontLow = Math.min(...[...front].map((i) => heights(facets[i]!)[0]));
  const backHigh = Math.max(...[...back].map((i) => heights(facets[i]!)[1]));
  return [
    { members: back, kind: "valley", height: backHigh + ctx.gap / 4 },
    { members: front, kind: "mountain", height: frontLow - ctx.gap / 4 },
  ];
}

/**
 * A fold's hinge: its line at a height just above the layers its flap
 * folds over, for a valley, or just below, for a mountain; its angle;
 * and the point its arrow follows, the flap's farthest from the hinge.
 */
function hinge(
  facets: readonly Facet[],
  members: ReadonlySet<number>,
  pl: Planned,
  kind: "valley" | "mountain",
  given: number | undefined,
  ctx: Work,
): Turning {
  const { line, sense, spec } = pl;
  const flap = [...members].map((i) => placed(facets[i]!));
  let height = given;
  if (height === undefined) {
    const landing = flap.map((poly) =>
      poly.map((p) => {
        const q = reflect([p[0], p[1]], line.a, line.b);
        return [q[0], q[1], p[2]] as V3;
      }),
    );
    let lo = Infinity;
    let hi = -Infinity;
    facets.forEach((f, i) => {
      const poly = placed(f);
      if (
        members.has(i) ||
        flap.some((q) => overlaps(q, poly, ctx.tol * 100)) ||
        landing.some((q) => overlaps(q, poly, ctx.tol * 100))
      ) {
        for (const p of poly) {
          lo = Math.min(lo, p[2]);
          hi = Math.max(hi, p[2]);
        }
      }
    });
    let top = -Infinity;
    let bottom = Infinity;
    for (const poly of flap) {
      for (const p of poly) {
        top = Math.max(top, p[2]);
        bottom = Math.min(bottom, p[2]);
      }
    }
    const over = kind === "valley" ? hi + ctx.gap / 2 : lo - ctx.gap / 2;
    const own = kind === "valley" ? top + ctx.gap / 2 : bottom - ctx.gap / 2;
    // From the flap's own top for a fold up to a right angle, to the
    // top of what it lands on for one made flat.
    const w = Math.min(1, Math.max(0, (Math.abs(spec.angle) - 90) / 90));
    height = own + (over - own) * w;
  }
  // Valley turns the flap up toward the viewer: counter-clockwise about
  // the line's direction when the left side moves.
  const angle =
    ((spec.angle * Math.PI) / 180) * sense * (kind === "valley" ? 1 : -1);
  // The fold line across the flap: where the flap's edges meet it.
  let t0 = Infinity;
  let t1 = -Infinity;
  let far = -1;
  let track: { facet: number; paper: V2 } | undefined;
  for (const i of members) {
    const f = facets[i]!;
    f.paper.forEach((p, k) => {
      const q = apply(f.m, [p[0], p[1], 0]);
      const d = sense * offset(line, q);
      const t = (q[0] - line.a[0]) * line.u[0] + (q[1] - line.a[1]) * line.u[1];
      if (d < ctx.size * 1e-5) {
        t0 = Math.min(t0, t);
        t1 = Math.max(t1, t);
      }
      // The point farthest out, and of those the topmost, so the arrow
      // starts where the reader sees the flap.
      const score = d + q[2] * 1e-3;
      if (score > far) {
        far = score;
        track = { facet: i, paper: f.paper[k]! };
      }
    });
  }
  const along = (t: number): V2 => [
    line.a[0] + line.u[0] * t,
    line.a[1] + line.u[1] * t,
  ];
  const hingeLine: readonly [V2, V2] =
    t0 <= t1 ? [along(t0), along(t1)] : [line.a, line.b];
  return {
    origin: [line.a[0], line.a[1], height],
    dir: [line.u[0], line.u[1], 0],
    angle,
    members: [...members].sort((p, q) => p - q),
    during: spec.during,
    kind,
    hinge: hingeLine,
    height,
    ...(track === undefined ? {} : { track }),
    arrow: spec.arrow,
  };
}

/**
 * Packs the layers of a step's end: each flat facet drops to just above
 * the highest facet beneath it that it covers, so layers stay in their
 * order a hair apart however many folds stacked them. Facets standing
 * at an angle keep their heights. Returns each facet's change.
 */
function pack(end: readonly Facet[], ctx: Work): number[] {
  const out = end.map(() => 0);
  const flats = end.flatMap((f, i) =>
    flat(f.m) ? [{ i, poly: placed(f), z: heights(f)[1] }] : [],
  );
  if (flats.length === 0) {
    return out;
  }
  // A layer creased flat is several facets that must stay in one plane,
  // so they move as one: grouped by the creases joining them.
  const group = flats.map((_, k) => k);
  const root = (k: number): number => {
    while (group[k] !== k) {
      k = group[k] = group[group[k]!]!;
    }
    return k;
  };
  for (let a = 0; a < flats.length; a++) {
    for (let b = a + 1; b < flats.length; b++) {
      const fa = end[flats[a]!.i]!;
      const fb = end[flats[b]!.i]!;
      if (
        coplanar(fa.m, fb.m, ctx) &&
        sharedEdge(fa.paper, fb.paper, ctx.tol * 100) !== null
      ) {
        group[root(a)] = root(b);
      }
    }
  }
  const groups = new Map<number, number[]>();
  flats.forEach((_, k) => {
    const r = root(k);
    groups.set(r, [...(groups.get(r) ?? []), k]);
  });
  const layers = [...groups.values()].map((ks) => ({
    ks,
    z: Math.max(...ks.map((k) => flats[k]!.z)),
  }));
  layers.sort((p, q) => p.z - q.z || p.ks[0]! - q.ks[0]!);
  const floor = layers[0]!.z;
  const level: number[] = [];
  layers.forEach((layer, n) => {
    let z = floor;
    for (let m = 0; m < n; m++) {
      const below = layers[m]!;
      const covers = layer.ks.some((k) =>
        below.ks.some((j) =>
          overlaps(flats[k]!.poly, flats[j]!.poly, ctx.tol * 100),
        ),
      );
      if (covers) {
        z = Math.max(z, level[m]! + ctx.gap);
      }
    }
    level.push(z);
    for (const k of layer.ks) {
      out[flats[k]!.i] = z - flats[k]!.z;
    }
  });
  return out;
}

/**
 * Refuses a step that leaves the paper torn: two facets joined on the
 * flat paper whose shared edge is no longer in one place.
 */
function checkWhole(
  motion: Extract<Motion, { kind: "fold" }>,
  end: readonly Facet[],
  ctx: Work,
): void {
  const moved = new Set(motion.turns.flatMap((s) => s.members));
  const hinges = motion.turns.map((s) =>
    lineThrough(
      [s.origin[0], s.origin[1]],
      [s.origin[0] + s.dir[0], s.origin[1] + s.dir[1]],
    )!,
  );
  const start = motion.facets;
  for (const i of moved) {
    const a = end[i]!;
    for (let j = 0; j < end.length; j++) {
      if (j === i || (moved.has(j) && j < i)) {
        continue;
      }
      const b = end[j]!;
      const e = sharedEdge(a.paper, b.paper, ctx.tol * 100);
      if (e === null) {
        continue;
      }
      // An edge along one of the step's own fold lines is a hinge: its
      // two sides part by no more than the paper's thickness wraps.
      const ends = e.map((p) => apply(start[i]!.m, [p[0], p[1], 0]));
      if (
        hinges.some((l) =>
          ends.every((q) => Math.abs(offset(l, q)) < ctx.snap * 10),
        )
      ) {
        continue;
      }
      // Layers lying parallel are apart by the paper's thickness, so
      // only how far apart they are across their plane counts; at an
      // angle, the hinge's wrap allows a little more.
      const na = normal(a.m);
      const nb = normal(b.m);
      const parallel =
        Math.abs(na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]) > 1 - 1e-6;
      for (const p of e) {
        const pa = apply(a.m, [p[0], p[1], 0]);
        const pb = apply(b.m, [p[0], p[1], 0]);
        const dx = pa[0] - pb[0];
        const dy = pa[1] - pb[1];
        const dz = pa[2] - pb[2];
        const along = parallel ? dx * na[0] + dy * na[1] + dz * na[2] : 0;
        const d = Math.sqrt(
          Math.max(0, dx * dx + dy * dy + dz * dz - along * along),
        );
        if (d > (parallel ? ctx.size * 1e-4 : ctx.size * 0.02)) {
          const s = (q: V2) => fmt(apply(start[i]!.m, [q[0], q[1], 0]));
          throw new FoldError(
            `this fold tears the paper: it moves a layer but not the layer joined to it along the edge from ${s(e[0])} to ${s(e[1])}. A flap moves with every layer joined to it on its side of the line: fold more layers ("layers" counts them from the front at "side"), or "all"`,
            motion.prop,
          );
        }
      }
    }
  }
}
