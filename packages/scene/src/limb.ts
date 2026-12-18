/**
 * Outlines of a body's thick parts, which body plans share: a limb's
 * segment between two joints, a neck along a line, and the edge of a
 * coat that stands out in puffs, as wool or loose feathers do.
 */

import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** Points along a closed smooth curve through `pts`, `each` to a span. */
export function dense(pts: readonly Vec[], each = 8): Vec[] {
  const out: Vec[] = [];
  const n = pts.length;
  const at = (i: number): Vec => pts[((i % n) + n) % n]!;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < each; j++) {
      const t = j / each;
      const f = (p: number, q: number, r: number, s: number): number =>
        0.5 *
        (2 * q +
          (r - p) * t +
          (2 * p - 5 * q + 4 * r - s) * t * t +
          (3 * q - p - 3 * r + s) * t * t * t);
      out.push([f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])]);
    }
  }
  return out;
}

/**
 * A closed outline as wool grows on it: puffs `size` long standing
 * `high` out of it, each meeting the next in a crease.
 */
export function woolly(
  pts: readonly Vec[],
  size: number,
  high: number,
): P.Path {
  const line = dense(pts);
  let total = 0;
  const run: number[] = [0];
  for (let i = 1; i <= line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i % line.length]!;
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    run.push(total);
  }
  // Out of the outline whichever way round its points run.
  let area = 0;
  for (let i = 0; i < line.length; i++) {
    const a = line[i]!;
    const b = line[(i + 1) % line.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const side = area > 0 ? 1 : -1;
  const puffs = Math.max(6, Math.round(total / size));
  const steps = 6;
  const out: Vec[] = [];
  let k = 0;
  for (let i = 0; i < puffs * steps; i++) {
    const s = (i / (puffs * steps)) * total;
    while (run[k + 1]! < s) {
      k++;
    }
    const a = line[k % line.length]!;
    const b = line[(k + 1) % line.length]!;
    const d = run[k + 1]! - run[k]! || 1;
    const t = (s - run[k]!) / d;
    const nx = ((b[1] - a[1]) / d) * side;
    const ny = (-(b[0] - a[0]) / d) * side;
    const h = high * Math.sqrt(libm.sin((Math.PI * (i % steps)) / steps));
    out.push([lerp(a[0], b[0], t) + nx * h, lerp(a[1], b[1], t) + ny * h]);
  }
  return P.polyline(out, true);
}

/** A limb's segment: from a circle of radius `ra` at `a` to `rc` at `c`. */
export function capsule(
  a: Vec,
  c: Vec,
  ra: number,
  rc: number,
  n = 18,
): P.Path {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(ra - rc) + 1e-6) {
    const big = ra > rc ? a : c;
    return P.circle(big[0], big[1], Math.max(ra, rc));
  }
  const along = libm.atan2(dy, dx);
  const lean = libm.acos((ra - rc) / d);
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = along + lean + ((2 * Math.PI - 2 * lean) * i) / n;
    pts.push([a[0] + ra * libm.cos(t), a[1] + ra * libm.sin(t)]);
  }
  for (let i = 0; i <= n; i++) {
    const t = along - lean + (2 * lean * i) / n;
    pts.push([c[0] + rc * libm.cos(t), c[1] + rc * libm.sin(t)]);
  }
  return P.polyline(pts, true);
}

/** A tapered tube along a line, round at its ends, `widths` along it. */
export function tube(line: readonly Vec[], widths: readonly number[]): P.Path {
  const n = line.length - 1;
  const at = (i: number): number => {
    const x = (i / n) * (widths.length - 1);
    const j = Math.min(Math.floor(x), widths.length - 2);
    return lerp(widths[j]!, widths[j + 1]!, x - j) / 2;
  };
  return line
    .slice(1)
    .flatMap((c, i) => capsule(line[i]!, c, at(i), at(i + 1), 10));
}
