/**
 * Reading a series of published figures between its points: what
 * `interp` gives in expressions, and where a Plot puts a point bound
 * to a series it draws. Both read the series the way a Plot draws it,
 * straight between points in axis space, so a readout beside a plot on
 * log axes says what the line under the point says.
 */

/** How a series is read between its points and past its ends. */
import * as libm from "./libm.ts";

export interface SeriesOptions {
  /** Straight in log x between points, as on a log x axis. */
  readonly xLog?: boolean;
  /** Straight in log y between points, as on a log y axis. */
  readonly yLog?: boolean;
  /**
   * Past either end: "hold" gives the end's value, as numpy's interp
   * does, and "none" gives NaN, for a curve that stops there.
   */
  readonly beyond?: "hold" | "none";
  /** Each value holds until the next point, as a count does. */
  readonly steps?: boolean;
}

/**
 * Why a series cannot be read on these axes, for the author, or null:
 * a log axis has no place for a value at or below zero.
 */
export function seriesProblem(
  points: readonly (readonly [number, number])[],
  o: SeriesOptions,
): string | null {
  if (points.length === 0) {
    return "the series has no points";
  }
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return `the point [${x}, ${y}] is not two finite numbers`;
    }
    if (o.xLog === true && x <= 0) {
      return `on a log x axis every x must be above 0, and the series has x = ${x}`;
    }
    if (o.yLog === true && y <= 0) {
      return `on a log y axis every y must be above 0, and the series has y = ${y}`;
    }
  }
  return null;
}

/**
 * The value of a series at x: straight between its two neighbors, in
 * log space along an axis that is logarithmic. The points need not be
 * sorted; two at one x make a jump, read as the later one past it.
 */
export function readSeries(
  points: readonly (readonly [number, number])[],
  x: number,
  o: SeriesOptions = {},
): number {
  const tx = (v: number) => (o.xLog === true ? libm.log10(v) : v);
  const ty = (v: number) => (o.yLog === true ? libm.log10(v) : v);
  const fy = (v: number) => (o.yLog === true ? libm.pow(10, v) : v);
  const pts = points
    .map(([px, py]) => [tx(px), ty(py)] as const)
    .filter(([px, py]) => Number.isFinite(px) && Number.isFinite(py))
    .sort((a, b) => a[0] - b[0]);
  const u = tx(x);
  if (pts.length === 0 || Number.isNaN(u)) {
    return NaN;
  }
  const first = pts[0]!;
  const last = pts.at(-1)!;
  if (u < first[0] || u > last[0]) {
    if (o.beyond === "none") {
      return NaN;
    }
    return fy(u < first[0] ? first[1] : last[1]);
  }
  // The last point at or before u, by bisection.
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]![0] <= u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  if (pts[hi]![0] <= u) {
    lo = hi;
  }
  const a = pts[lo]!;
  const b = pts[Math.min(lo + 1, pts.length - 1)]!;
  if (o.steps === true || b[0] === a[0]) {
    return fy(a[1]);
  }
  return fy(a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]));
}
