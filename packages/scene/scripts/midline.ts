/**
 * The way down the middle of a tube, found on its outline, for a motion
 * that sends something along it (urine.ts, digest.ts).
 */

import type { Pt } from "./motion.ts";
import { add, dist, mid, sub } from "./motion.ts";

export type Loop = readonly Pt[];

export const inside = (p: Pt, loop: Loop): boolean => {
  let within = false;
  loop.forEach(([ax, ay], i) => {
    const [bx, by] = loop[(i + 1) % loop.length]!;
    if (ay > p[1] !== by > p[1]) {
      within = p[0] < ax + ((bx - ax) * (p[1] - ay)) / (by - ay) !== within;
    }
  });
  return within;
};

export const toEdge = (p: Pt, loop: Loop): number =>
  Math.min(
    ...loop.map((a, i) => {
      const b = loop[(i + 1) % loop.length]!;
      const d = sub(b, a);
      const size = d[0] ** 2 + d[1] ** 2;
      const t =
        size === 0 ? 0 : ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / size;
      return dist(p, add(a, d, Math.min(1, Math.max(0, t))));
    }),
  );

/** The middles of where two outlines meet: their nearest points. */
export const door = (a: Loop, b: Loop): Pt => {
  const near = a.map((p) => ({ p, d: toEdge(p, b) })).sort((p, q) => p.d - q.d);
  const least = near[0]!.d;
  const at = near.filter(({ d }) => d < least + 3).map(({ p }) => p);
  return [
    at.reduce((s, p) => s + p[0], 0) / at.length,
    at.reduce((s, p) => s + p[1], 0) / at.length,
  ];
};

export const apart = (a: Loop, b: Loop): number =>
  Math.min(...a.map((p) => toEdge(p, b)));

/** The way down the middle of one outline, from a point of it to another. */
export function middle(loop: Loop, from: Pt, to: Pt): Pt[] {
  const STEP = 3;
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs) - STEP, Math.min(...ys) - STEP];
  const w = Math.ceil((Math.max(...xs) - x0) / STEP) + 2;
  const h = Math.ceil((Math.max(...ys) - y0) / STEP) + 2;
  const at = (k: number): Pt => [
    x0 + (k % w) * STEP,
    y0 + Math.floor(k / w) * STEP,
  ];
  const deep = Float64Array.from({ length: w * h }, (_, k) =>
    inside(at(k), loop) ? toEdge(at(k), loop) : 0,
  );
  const nearest = (p: Pt): number => {
    let best = -1;
    for (let k = 0; k < w * h; k++) {
      if (deep[k]! > 0 && (best < 0 || dist(at(k), p) < dist(at(best), p))) {
        best = k;
      }
    }
    return best;
  };
  // The shortest way, each step longer the nearer it is to a wall.
  const [a, b] = [nearest(from), nearest(to)];
  const far = new Float64Array(w * h).fill(Infinity);
  const back = new Int32Array(w * h).fill(-1);
  const open = new Set([a]);
  far[a] = 0;
  while (open.size > 0) {
    let k = -1;
    for (const o of open) {
      if (k < 0 || far[o]! < far[k]!) {
        k = o;
      }
    }
    open.delete(k);
    if (k === b) {
      break;
    }
    for (const dy of [-1, 0, 1]) {
      for (const dx of [-1, 0, 1]) {
        const j = k + dy * w + dx;
        if (j === k || !(deep[j]! > 0)) {
          continue;
        }
        const on = far[k]! + Math.hypot(dx, dy) * (1 + (14 / deep[j]!) ** 3);
        if (on < far[j]!) {
          far[j] = on;
          back[j] = k;
          open.add(j);
        }
      }
    }
  }
  const way: Pt[] = [];
  for (let k = b; k >= 0; k = back[k]!) {
    way.unshift(at(k));
  }
  return way;
}

export const lengths = (pts: readonly Pt[]): number[] => {
  let s = 0;
  return pts.map((p, i) => (s += i === 0 ? 0 : dist(p, pts[i - 1]!)));
};

/** The same way with its points `by` apart. */
export function evenly(pts: readonly Pt[], by: number): Pt[] {
  const s = lengths(pts);
  const n = Math.round(s.at(-1)! / by);
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = (s.at(-1)! * i) / n;
    const j = Math.max(
      1,
      s.findIndex((v) => v >= d - 1e-9),
    );
    return mid(pts[j - 1]!, pts[j]!, (d - s[j - 1]!) / (s[j]! - s[j - 1]!));
  });
}

export const smoothed = (pts: readonly Pt[], times: number): Pt[] => {
  let out = [...pts];
  for (let k = 0; k < times; k++) {
    out = out.map((p, i) =>
      i === 0 || i === out.length - 1
        ? p
        : mid(p, mid(out[i - 1]!, out[i + 1]!), 0.5),
    );
  }
  return out;
};
