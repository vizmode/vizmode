/**
 * Points, affine matrices and boxes in scene coordinates.
 *
 * Scene space is y-up with its origin at the center of the frame. The
 * logical frame is 16 units wide and 9 tall, whatever the viewport.
 */

/** A point or vector `[x, y]`. */
import * as libm from "./libm.ts";

export type Vec = readonly [number, number];

/**
 * An affine matrix `[a, b, c, d, e, f]`, mapping `(x, y)` to
 * `(a x + c y + e, b x + d y + f)`, the same layout SVG uses.
 */
export type Matrix = readonly [number, number, number, number, number, number];

/** An axis-aligned box. Empty boxes have `x0 > x1`. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The logical frame's width in scene units. */
export const FRAME_WIDTH = 16;

/** The logical frame's height in scene units. */
export const FRAME_HEIGHT = 9;

/** The frame as a box centered on the origin. */
export const FRAME: Box = {
  x0: -FRAME_WIDTH / 2,
  y0: -FRAME_HEIGHT / 2,
  x1: FRAME_WIDTH / 2,
  y1: FRAME_HEIGHT / 2,
};

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/**
 * A number rounded to a millionth, before anything that jumps on it:
 * rounding to a coarser step, flooring, or comparing for which of two
 * draws first. V8 computes Math.sin, cos, atan2, pow, exp and log to
 * different last bits on arm64 and x86-64 (#168, notebooks/ci.md), so
 * a number that exact arithmetic puts on a step's edge, or on a tie,
 * would land on one side on a Mac and on the other in production.
 * Settled, it lands on the same side everywhere. The edges of a
 * millionth's own step lie halfway between millionths, where no value
 * a drawing lands on exactly (0, 0.5, 1/8, an integer) does.
 */
export function settle(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

export const EMPTY_BOX: Box = {
  x0: Infinity,
  y0: Infinity,
  x1: -Infinity,
  y1: -Infinity,
};

/** Returns the product `m · n`, which applies `n` first and then `m`. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function translate(x: number, y: number): Matrix {
  return [1, 0, 0, 1, x, y];
}

export function scale(sx: number, sy: number = sx): Matrix {
  return [sx, 0, 0, sy, 0, 0];
}

/** A counter-clockwise rotation by `radians`, as scene space is y-up. */
export function rotate(radians: number): Matrix {
  const c = libm.cos(radians);
  const s = libm.sin(radians);
  return [c, s, -s, c, 0, 0];
}

export function apply(m: Matrix, x: number, y: number): Vec {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2];
  if (det === 0) {
    throw new RangeError("matrix is singular");
  }
  const a = m[3] / det;
  const b = -m[1] / det;
  const c = -m[2] / det;
  const d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

/**
 * The components of an affine matrix, as translation, rotation, scale
 * and shear. Interpolating these, rather than the six entries, makes a
 * rotating object turn rather than collapse through zero.
 */
export interface Decomposed {
  readonly tx: number;
  readonly ty: number;
  readonly rotation: number;
  readonly sx: number;
  readonly sy: number;
  readonly shear: number;
}

export function decompose(m: Matrix): Decomposed {
  const [a, b, c, d, e, f] = m;
  const sx = Math.hypot(a, b);
  const rotation = libm.atan2(b, a);
  const cos = libm.cos(-rotation);
  const sin = libm.sin(-rotation);
  // Undo the rotation to read the shear and the y scale.
  const c1 = cos * c - sin * d;
  const d1 = sin * c + cos * d;
  const sy = d1;
  const shear = sy === 0 ? 0 : c1 / sy;
  return { tx: e, ty: f, rotation, sx, sy, shear };
}

export function compose(p: Decomposed): Matrix {
  return multiply(multiply(translate(p.tx, p.ty), rotate(p.rotation)), [
    p.sx,
    0,
    p.shear * p.sy,
    p.sy,
    0,
    0,
  ]);
}

/** The mean scale a matrix applies to lengths. */
export function meanScale(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

export function isEmpty(box: Box): boolean {
  return box.x0 > box.x1 || box.y0 > box.y1;
}

export function union(a: Box, b: Box): Box {
  return {
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  };
}

export function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** The area two boxes share, 0 when they are disjoint. */
export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

export function boxWidth(box: Box): number {
  return isEmpty(box) ? 0 : box.x1 - box.x0;
}

export function boxHeight(box: Box): number {
  return isEmpty(box) ? 0 : box.y1 - box.y0;
}

/** Maps a box through a matrix and returns the box that bounds the result. */
export function transformBox(m: Matrix, box: Box): Box {
  if (isEmpty(box)) {
    return box;
  }
  let out = EMPTY_BOX;
  for (const [x, y] of [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x0, box.y1],
    [box.x1, box.y1],
  ] as const) {
    const [px, py] = apply(m, x, y);
    out = union(out, { x0: px, y0: py, x1: px, y1: py });
  }
  return out;
}

/**
 * Where the middle of a level label `w` wide and `h` tall goes beside a
 * straight line through a point, from that point: on the side the unit
 * normal `n` points to, with its nearest corner `gap` clear of the line.
 * Of the places that clear it, the label is moved straight across,
 * level with the point, or straight up or down, over or under it,
 * whichever leaves it nearer. Moved out along the normal instead, a
 * long label beside a diagonal stood level with one end of the line,
 * and read as labeling that end.
 */
export function besideLine(w: number, h: number, n: Vec, gap: number): Vec {
  const away = (Math.abs(n[0]) * w) / 2 + (Math.abs(n[1]) * h) / 2 + gap;
  const tiny = 1e-6;
  const across = Math.abs(n[0]) > tiny ? away / n[0] : Number.POSITIVE_INFINITY;
  const up = Math.abs(n[1]) > tiny ? away / n[1] : Number.POSITIVE_INFINITY;
  return Math.abs(across) - w / 2 <= Math.abs(up) - h / 2
    ? [across, 0]
    : [0, up];
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpolates an angle along the shorter way round. */
export function lerpAngle(a: number, b: number, t: number): number {
  let delta = (b - a) % (2 * Math.PI);
  if (delta > Math.PI) {
    delta -= 2 * Math.PI;
  } else if (delta < -Math.PI) {
    delta += 2 * Math.PI;
  }
  return a + delta * t;
}

/**
 * Interpolates two matrices as a rigid motion and a change of shape:
 * the turn from one to the other is made about the point it leaves in
 * place, so a part turning about a hinge stays on it all the way, and
 * the scale and shear each matrix gives in its own frame are blended.
 * A move with no turn goes in a straight line.
 */
export function lerpRigid(m: Matrix, n: Matrix, t: number): Matrix {
  const p = decompose(m);
  const q = decompose(n);
  const turn = lerpAngle(p.rotation, q.rotation, 1) - p.rotation;
  const shape = {
    sx: lerp(p.sx, q.sx, t),
    sy: lerp(p.sy, q.sy, t),
    shear: lerp(p.shear, q.shear, t),
  };
  if (Math.abs(turn) < 1e-6) {
    return compose({
      tx: lerp(p.tx, q.tx, t),
      ty: lerp(p.ty, q.ty, t),
      rotation: p.rotation + turn * t,
      ...shape,
    });
  }
  // The turn takes p's origin to q's: x ↦ R (x - p) + q. The point it
  // leaves in place, c = R (c - p) + q, solves (I - R) c = q - R p.
  const cos = libm.cos(turn);
  const sin = libm.sin(turn);
  const rx = q.tx - (cos * p.tx - sin * p.ty);
  const ry = q.ty - (sin * p.tx + cos * p.ty);
  const k = 1 - cos;
  const det = k * k + sin * sin;
  const cx = (k * rx - sin * ry) / det;
  const cy = (sin * rx + k * ry) / det;
  // p's origin carried part of the way round c.
  const a = turn * t;
  const ca = libm.cos(a);
  const sa = libm.sin(a);
  const dx = p.tx - cx;
  const dy = p.ty - cy;
  return compose({
    tx: cx + ca * dx - sa * dy,
    ty: cy + sa * dx + ca * dy,
    rotation: p.rotation + a,
    ...shape,
  });
}

/**
 * The matrix of an element's placement: sized by `scale` and turned by
 * `degrees` counter-clockwise about `pivot`, then moved by `at`.
 */
export function placeMatrix(
  at: Vec | undefined,
  pivot: Vec | undefined,
  degrees: number | undefined,
  size: number | Vec | undefined,
): Matrix {
  let m = IDENTITY;
  if (at !== undefined) {
    m = translate(at[0], at[1]);
  }
  const [px, py] = pivot ?? [0, 0];
  m = multiply(m, translate(px, py));
  if (degrees !== undefined && degrees !== 0) {
    m = multiply(m, rotate((degrees * Math.PI) / 180));
  }
  if (size !== undefined) {
    const s: Vec = typeof size === "number" ? [size, size] : size;
    m = multiply(m, scale(s[0], s[1]));
  }
  return multiply(m, translate(-px, -py));
}

export function lerpMatrix(m: Matrix, n: Matrix, t: number): Matrix {
  const p = decompose(m);
  const q = decompose(n);
  return compose({
    tx: lerp(p.tx, q.tx, t),
    ty: lerp(p.ty, q.ty, t),
    rotation: lerpAngle(p.rotation, q.rotation, t),
    sx: lerp(p.sx, q.sx, t),
    sy: lerp(p.sy, q.sy, t),
    shear: lerp(p.shear, q.shear, t),
  });
}
