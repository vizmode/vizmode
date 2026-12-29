/**
 * The light of a scene, measured on a grid and spread as an eye that
 * doesn't see it sharply spreads it: mixed as light, not as ink, so a
 * bright thing counts for what it gives.
 */

import { parseColor } from "./color.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";

export type RGB = readonly [number, number, number];
const toLight = (v: number): number =>
  v <= 0.04045 ? v / 12.92 : libm.pow((v + 0.055) / 1.055, 2.4);
export const toInk = (v: number): number =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * libm.pow(v, 1 / 2.4) - 0.055;
export const light = (color: string): RGB => {
  const [r, g, b] = parseColor(color);
  return [toLight(r), toLight(g), toLight(b)];
};

/** Where a scene is measured: from its middle, so far each way, a point every `step`. */
export interface Grid {
  readonly wide: number;
  readonly high: number;
  readonly step: number;
}
export const colsOf = (g: Grid): number =>
  Math.round((2 * g.wide) / g.step) + 1;
export const rowsOf = (g: Grid): number =>
  Math.round((2 * g.high) / g.step) + 1;

/** One pass along rows or columns: each point the mean of those round it, weighted by a bell. */
function spread(
  grid: Grid,
  from: Float64Array,
  sigma: number,
  tall: boolean,
): Float64Array {
  const [cols, rows] = [colsOf(grid), rowsOf(grid)];
  const s = sigma / grid.step;
  const reach = Math.ceil(3 * s);
  const bell = Array.from({ length: reach + 1 }, (_, d) =>
    libm.exp((-d * d) / (2 * s * s)),
  );
  const whole = bell.reduce((a, b, d) => a + (d === 0 ? b : 2 * b), 0);
  const out = new Float64Array(from.length);
  const [n, lines] = tall ? [rows, cols] : [cols, rows];
  const at = (line: number, i: number): number =>
    3 * (tall ? i * cols + line : line * cols + i);
  for (let line = 0; line < lines; line++) {
    for (let i = 0; i < n; i++) {
      for (let d = -reach; d <= reach; d++) {
        const q = at(line, clamp(i + d, 0, n - 1));
        const w = bell[Math.abs(d)]! / whole;
        for (let k = 0; k < 3; k++) {
          out[at(line, i) + k]! += w * from[q + k]!;
        }
      }
    }
  }
  return out;
}

/** The widths a scene is spread to, each the last by a set ratio; one between two is mixed. */
const LEAST = 0.6;
const RATIO = 1.25;

/**
 * A scene's light, spread by a bell of any width: `scene` gives three
 * numbers to a point, rows from the top. Measured once, and once more for
 * each width asked of it.
 */
export function spreader(
  grid: Grid,
  scene: () => Float64Array,
): (sigma: number) => (p: Vec) => RGB {
  const [cols, rows] = [colsOf(grid), rowsOf(grid)];
  const spreads = new Map<number, Float64Array>();
  const spreadTo = (level: number): Float64Array => {
    let all = spreads.get(level);
    if (all === undefined) {
      const sigma = LEAST * libm.pow(RATIO, level);
      all = spread(grid, spread(grid, scene(), sigma, false), sigma, true);
      spreads.set(level, all);
    }
    return all;
  };
  return (sigma) => {
    const level = libm.log(Math.max(LEAST, sigma) / LEAST) / libm.log(RATIO);
    const low = Math.floor(level);
    const [a, b] = [spreadTo(low), spreadTo(low + 1)];
    return ([u, v]) => {
      const x = clamp((u + grid.wide) / grid.step, 0, cols - 1.001);
      const y = clamp((grid.high - v) / grid.step, 0, rows - 1.001);
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const one = (from: Float64Array, k: number): number => {
        const q = (di: number, dj: number): number =>
          from[3 * ((j + dj) * cols + i + di) + k]!;
        return lerp(
          lerp(q(0, 0), q(1, 0), x - i),
          lerp(q(0, 1), q(1, 1), x - i),
          y - j,
        );
      };
      const each = (k: number): number =>
        lerp(one(a, k), one(b, k), level - low);
      return [each(0), each(1), each(2)];
    };
  };
}
