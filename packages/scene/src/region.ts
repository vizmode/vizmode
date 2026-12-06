/**
 * The area a mark paints, flattened to polygons in scene space, for the
 * lints that ask whether a point lies inside a shape: text hidden under
 * a later fill, a part poking out of its container, two parts that
 * overlap. Curves are flattened finely enough for those questions, not
 * for drawing.
 */

import type { Box } from "./geometry.ts";
import { apply, intersects } from "./geometry.ts";
import type { Mark } from "./mark.ts";

/**
 * A mark's outline in scene space: one closed ring per subpath, as
 * flat `[x0, y0, x1, y1, …]` lists, filled by the nonzero rule as SVG
 * and canvas fill them.
 */
export interface Region {
  readonly rings: readonly Float64Array[];
  readonly box: Box;
}

/**
 * Flattens the subpaths of a mark that enclose area: every subpath of
 * a filled mark, since a fill closes an open subpath, and the closed
 * subpaths of a mark that is only stroked. Null when none does.
 */
export function regionOf(mark: Mark, box: Box): Region | null {
  const filled = mark.fill !== null && mark.fill[3] > 0;
  const rings: Float64Array[] = [];
  for (const sub of mark.path) {
    if ((filled || sub.closed) && sub.pts.length >= 8) {
      rings.push(flattenSubpath(mark, sub.pts));
    }
  }
  return rings.length === 0 ? null : { rings, box };
}

/** Scene units between points, flattening curves and sampling outlines. */
const STEP = 0.05;

function flattenSubpath(mark: Mark, p: readonly number[]): Float64Array {
  const out: number[] = [];
  const push = (x: number, y: number) => {
    const [sx, sy] = apply(mark.matrix, x, y);
    out.push(sx, sy);
  };
  push(p[0]!, p[1]!);
  for (let i = 2; i + 5 < p.length; i += 6) {
    const x0 = p[i - 2]!;
    const y0 = p[i - 1]!;
    const x3 = p[i + 4]!;
    const y3 = p[i + 5]!;
    // A segment whose controls lie on its chord is a straight line, the
    // case of every polygon edge, so it needs no points between.
    if (
      onChord(x0, y0, x3, y3, p[i]!, p[i + 1]!) &&
      onChord(x0, y0, x3, y3, p[i + 2]!, p[i + 3]!)
    ) {
      push(x3, y3);
      continue;
    }
    const n = Math.min(
      16,
      Math.max(
        2,
        Math.ceil(
          scaleOf(mark) *
            (Math.hypot(p[i]! - x0, p[i + 1]! - y0) +
              Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!) +
              Math.hypot(x3 - p[i + 2]!, y3 - p[i + 3]!)) *
            (1 / (2 * STEP)),
        ),
      ),
    );
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      push(
        a * x0 + b * p[i]! + c * p[i + 2]! + d * x3,
        a * y0 + b * p[i + 1]! + c * p[i + 3]! + d * y3,
      );
    }
  }
  return Float64Array.from(out);
}

function onChord(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
): boolean {
  const cross = (x1 - x0) * (cy - y0) - (y1 - y0) * (cx - x0);
  const length = Math.hypot(x1 - x0, y1 - y0);
  return Math.abs(cross) <= 1e-9 + 1e-6 * length * length;
}

/** How much a mark's matrix enlarges lengths, roughly. */
function scaleOf(mark: Mark): number {
  const m = mark.matrix;
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

/** Whether a point lies in the region's paint, by the nonzero rule. */
export function contains(region: Region, x: number, y: number): boolean {
  const b = region.box;
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) {
    return false;
  }
  let winding = 0;
  for (const r of region.rings) {
    const n = r.length;
    for (let i = 0; i < n; i += 2) {
      const ax = r[i]!;
      const ay = r[i + 1]!;
      const bx = r[(i + 2) % n]!;
      const by = r[(i + 3) % n]!;
      if (ay <= y) {
        if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) {
          winding++;
        }
      } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) {
        winding--;
      }
    }
  }
  return winding !== 0;
}

/** The distance from a point to the nearest edge of a region. */
export function edgeDistance(region: Region, x: number, y: number): number {
  let best = Infinity;
  for (const r of region.rings) {
    const n = r.length;
    for (let i = 0; i < n; i += 2) {
      const ax = r[i]!;
      const ay = r[i + 1]!;
      const dx = r[(i + 2) % n]! - ax;
      const dy = r[(i + 3) % n]! - ay;
      const len = dx * dx + dy * dy;
      const t =
        len === 0
          ? 0
          : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
  }
  return best;
}

/** The distance from a point to a box, zero inside it. */
export function boxDistance(box: Box, x: number, y: number): number {
  const dx = Math.max(box.x0 - x, 0, x - box.x1);
  const dy = Math.max(box.y0 - y, 0, y - box.y1);
  return Math.hypot(dx, dy);
}

/**
 * Points along a mark's outline in scene space, about STEP apart and
 * at most `limit` of them, spread evenly over the whole outline when
 * it is longer than that.
 */
export function outlinePoints(
  mark: Mark,
  limit = 400,
): readonly [number, number][] {
  const filled = mark.fill !== null && mark.fill[3] > 0;
  const rings: Float64Array[] = mark.path
    .filter((sub) => sub.pts.length >= 8)
    .map((sub) => {
      const ring = flattenSubpath(mark, sub.pts);
      // A shape's edge runs back to its start, even where the path
      // leaves that last side for the fill or the close to draw.
      return sub.closed || filled
        ? Float64Array.of(...ring, ring[0]!, ring[1]!)
        : ring;
    });
  let length = 0;
  for (const r of rings) {
    for (let i = 2; i < r.length; i += 2) {
      length += Math.hypot(r[i]! - r[i - 2]!, r[i + 1]! - r[i - 1]!);
    }
  }
  const step = Math.max(STEP, length / limit);
  const out: [number, number][] = [];
  for (const r of rings) {
    out.push([r[0]!, r[1]!]);
    let carry = 0;
    for (let i = 2; i < r.length; i += 2) {
      const ax = r[i - 2]!;
      const ay = r[i - 1]!;
      const seg = Math.hypot(r[i]! - ax, r[i + 1]! - ay);
      let at = step - carry;
      while (at <= seg) {
        const t = at / seg;
        out.push([ax + t * (r[i]! - ax), ay + t * (r[i + 1]! - ay)]);
        at += step;
      }
      carry = seg - (at - step);
    }
  }
  return out;
}

/** Regions of marks, built on first use and kept for the frame's lint. */
export class Regions {
  readonly #marks: readonly Mark[];
  readonly #bounds: readonly Box[];
  readonly #built = new Map<number, Region | null>();

  constructor(marks: readonly Mark[], bounds: readonly Box[]) {
    this.#marks = marks;
    this.#bounds = bounds;
  }

  of(index: number): Region | null {
    let r = this.#built.get(index);
    if (r === undefined) {
      r = regionOf(this.#marks[index]!, this.#bounds[index]!);
      this.#built.set(index, r);
    }
    return r;
  }

  /** Whether any of these marks paints the point. */
  cover(indices: readonly number[], x: number, y: number): boolean {
    return indices.some((i) => {
      const b = this.#bounds[i]!;
      return (
        x >= b.x0 &&
        x <= b.x1 &&
        y >= b.y0 &&
        y <= b.y1 &&
        contains(this.of(i)!, x, y)
      );
    });
  }

  /**
   * How deep a point lies inside these marks' paint: its distance to
   * the nearest edge of the deepest shape holding it, or 0 when none
   * does. It measures how far two parts would have to move apart.
   */
  depth(indices: readonly number[], x: number, y: number): number {
    let deepest = 0;
    for (const i of indices) {
      const region = this.of(i)!;
      if (contains(region, x, y)) {
        deepest = Math.max(deepest, edgeDistance(region, x, y));
      }
    }
    return deepest;
  }

  /**
   * How far a point lies outside these marks' paint: its distance to
   * the nearest of them, or 0 when one holds it.
   */
  gap(indices: readonly number[], x: number, y: number): number {
    if (this.cover(indices, x, y)) {
      return 0;
    }
    let best = Infinity;
    for (const i of indices) {
      if (boxDistance(this.#bounds[i]!, x, y) < best) {
        best = Math.min(best, edgeDistance(this.of(i)!, x, y));
      }
    }
    return best;
  }

  /** The marks among these whose bounds meet a box. */
  near(indices: readonly number[], box: Box): number[] {
    return indices.filter((i) => intersects(this.#bounds[i]!, box));
  }
}
