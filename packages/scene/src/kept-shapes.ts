/**
 * Kept shapes, posed: what a body plan draws once, apart from the props
 * that pose it, and moves each frame instead of drawing again (#240).
 *
 * A render that runs every frame costs what it builds (made.ts). A body
 * plan whose whole drawing is made anew whenever a pose prop moves
 * builds tens of thousands of numbers a frame, past what a phone draws
 * in time. Most of a body holds its shape while it moves: a claw's
 * finger turns about its joint, a spot rides the skin it is on. So the
 * body is drawn once at its rest pose, in a part kept apart from the
 * pose props (memo.ts's `keptPart`), and each frame takes those shapes
 * by identity, each carried where the pose puts it: a copy of the
 * element with its placement changed, which holds the same outline.
 * Only what truly bends is drawn again.
 *
 * Every shape keeps its key, so a posed drawing has the key paths of
 * the one drawn afresh: transitions match on them.
 */

import type { Element } from "./element.ts";
import { madeBy, makerOf } from "./element.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";

/** A copy of an element with some of its props changed, made by what made it. */
export function restyled<T extends Element>(
  e: T,
  set: Readonly<Partial<Record<string, unknown>>>,
): T {
  return madeBy({ ...e, ...set }, makerOf(e) ?? e.kind);
}

/**
 * A similarity of the plane: turned by `rotate` degrees counterclockwise
 * and sized by `scale` about `pivot`, which then lands at `to`.
 */
export interface Carry {
  readonly pivot: Vec;
  readonly to: Vec;
  readonly rotate: number;
  readonly scale: number;
}

/** Where a carry takes point `p`. */
export function carried(c: Carry, p: Vec): Vec {
  const r = (c.rotate * Math.PI) / 180;
  const x = (p[0] - c.pivot[0]) * c.scale;
  const y = (p[1] - c.pivot[1]) * c.scale;
  return [
    c.to[0] + x * libm.cos(r) - y * libm.sin(r),
    c.to[1] + x * libm.sin(r) + y * libm.cos(r),
  ];
}

/** Whether a carry leaves every point where it was, within a billionth. */
export function stillCarry(c: Carry): boolean {
  return (
    Math.abs(c.rotate) < 1e-9 &&
    Math.abs(c.scale - 1) < 1e-9 &&
    Math.abs(c.to[0] - c.pivot[0]) < 1e-9 &&
    Math.abs(c.to[1] - c.pivot[1]) < 1e-9
  );
}

/**
 * The element carried: the same element when the carry leaves it
 * still, else a copy placed so that its outline, held by identity, is
 * drawn where the carry takes it. An element placed already only by
 * `at` is carried with its offset; one turned or sized already is
 * wrapped by no group, since a group would change its key path, so it
 * must be drawn unplaced or only offset.
 */
export function carry<T extends Element>(e: T, c: Carry): T {
  if (stillCarry(c)) {
    return e;
  }
  if (
    (e.rotate !== undefined && e.rotate !== 0) ||
    (e.scale !== undefined && e.scale !== 1) ||
    e.pivot !== undefined
  ) {
    throw new Error(
      `kept shape "${e.key ?? e.kind}" is turned or sized already, so a carry cannot be set on it`,
    );
  }
  const at = e.at ?? [0, 0];
  // x' = to + R S (x + at - pivot): placed about pivot - at, then moved.
  const pivot: Vec = [c.pivot[0] - at[0], c.pivot[1] - at[1]];
  return restyled(e, {
    pivot,
    at: [c.to[0] - pivot[0], c.to[1] - pivot[1]],
    rotate: c.rotate,
    scale: c.scale,
  });
}

/** A placement as a fit gives it: a scale along the drawing's own axes, a turn, a move. */
export interface Fit {
  readonly at: Vec;
  /** Degrees, counterclockwise. */
  readonly rotate: number;
  readonly scale: Vec;
}

/**
 * The placement nearest to taking each point of `from` to the point of
 * `to` at the same index, by least squares: `at` + R(rotate)·S(scale)·p,
 * about the origin. A shape kept and drawn again a little bent or
 * foreshortened, a fan worm's radiole opening wider than the crown it
 * was kept from, is carried by it within what the points stray. The turn starts from the
 * closed form for the nearest such map and is refined against the
 * points, since the nearest map and the nearest points differ where the
 * shape is thin.
 */
export function fitted(from: readonly Vec[], to: readonly Vec[]): Fit {
  const n = from.length;
  let fx = 0;
  let fy = 0;
  let tx = 0;
  let ty = 0;
  for (let i = 0; i < n; i++) {
    fx += from[i]![0] / n;
    fy += from[i]![1] / n;
    tx += to[i]![0] / n;
    ty += to[i]![1] / n;
  }
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  let a11 = 0;
  let a12 = 0;
  let a21 = 0;
  let a22 = 0;
  for (let i = 0; i < n; i++) {
    const x = from[i]![0] - fx;
    const y = from[i]![1] - fy;
    const u = to[i]![0] - tx;
    const v = to[i]![1] - ty;
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
    a11 += u * x;
    a12 += u * y;
    a21 += v * x;
    a22 += v * y;
  }
  // Each scale, for a turn: what the turned points give along each axis.
  const scales = (th: number): { sx: number; sy: number; e: number } => {
    const c = libm.cos(th);
    const s = libm.sin(th);
    const ax = c * a11 + s * a21;
    const ay = -s * a12 + c * a22;
    const sx = sxx > 1e-24 ? ax / sxx : 1;
    const sy = syy > 1e-24 ? ay / syy : 1;
    return { sx, sy, e: -(sx * ax + sy * ay) };
  };
  // The nearest linear map, then the turn of R·S nearest it.
  const det = sxx * syy - sxy * sxy;
  let th: number;
  if (det > 1e-12 * sxx * syy) {
    const m11 = (a11 * syy - a12 * sxy) / det;
    const m12 = (a12 * sxx - a11 * sxy) / det;
    const m21 = (a21 * syy - a22 * sxy) / det;
    const m22 = (a22 * sxx - a21 * sxy) / det;
    th =
      libm.atan2(
        m11 * m21 - m12 * m22,
        (m11 * m11 - m21 * m21 + m22 * m22 - m12 * m12) / 2,
      ) / 2;
  } else {
    th = libm.atan2(a21 - a12, a11 + a22);
  }
  // Refined: the error is smooth in the turn near its least.
  let lo = th - 0.35;
  let hi = th + 0.35;
  for (let k = 0; k < 24; k++) {
    const a = lo + (hi - lo) / 3;
    const c = hi - (hi - lo) / 3;
    if (scales(a).e < scales(c).e) {
      hi = c;
    } else {
      lo = a;
    }
  }
  th = (lo + hi) / 2;
  const { sx, sy } = scales(th);
  const c = libm.cos(th);
  const s = libm.sin(th);
  return {
    at: [tx - (c * sx * fx - s * sy * fy), ty - (s * sx * fx + c * sy * fy)],
    rotate: (th * 180) / Math.PI,
    scale: [sx, sy],
  };
}
