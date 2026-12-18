/**
 * The edge of a coat of long soft hair, which frays its outline: a furry
 * bee's or moth's pile, the fringe of a full tail. Tufts stand out of a
 * line, lean toward its end and taper to points, each a little unlike
 * the next and the same every time.
 */

import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";

/** An uneven number from 0 to 1 for each whole one, the same every time. */
function uneven(i: number, seed: number): number {
  return 0.5 + 0.5 * libm.sin(i * 12.9898 + seed * 78.233 + 1.7);
}

export interface Tufts {
  /** How far a tuft stands out, or that at `t` along the line. */
  readonly long: number | ((t: number) => number);
  /** How much of the line one tuft stands on. */
  readonly every: number;
  /** How far its point leans toward the line's end, as a share of `long`. */
  readonly lean?: number;
  readonly seed?: number;
}

/**
 * A line with tufts standing out of it, on its left as it runs (1) or on
 * its right (-1): the points of an outline that frays there.
 */
export function frayed(line: readonly Vec[], side: 1 | -1, o: Tufts): Vec[] {
  const run: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    run.push(run[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = run.at(-1)!;
  if (total < 1e-9) {
    return [...line];
  }
  const n = Math.max(1, Math.round(total / o.every));
  const seed = o.seed ?? 0;
  const at = (s: number): { p: Vec; d: Vec } => {
    let k = 0;
    while (k < run.length - 2 && run[k + 1]! < s) {
      k++;
    }
    const [a, b] = [line[k]!, line[k + 1]!];
    const d = run[k + 1]! - run[k]! || 1;
    const t = Math.max(0, Math.min(1, (s - run[k]!) / d));
    return {
      p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
      d: [(b[0] - a[0]) / d, (b[1] - a[1]) / d],
    };
  };
  const out: Vec[] = [line[0]!];
  for (let i = 0; i < n; i++) {
    const s0 = (i / n) * total;
    const each = total / n;
    const { p, d } = at(s0 + 0.55 * each);
    const t = (s0 + 0.5 * each) / total;
    const long =
      (typeof o.long === "number" ? o.long : o.long(t)) *
      (0.7 + 0.5 * uneven(i, seed));
    const lean = (o.lean ?? 0.8) * long * (0.8 + 0.4 * uneven(i + 31, seed));
    out.push([
      p[0] - side * d[1] * long + d[0] * lean,
      p[1] + side * d[0] * long + d[1] * lean,
    ]);
    out.push(at(s0 + each).p);
  }
  return out;
}
