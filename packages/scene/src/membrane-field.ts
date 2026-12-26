/**
 * Membranes that join and part, as one field over the plane: below 0 is
 * outside the cell or in one of its compartments, above 0 is the cell's
 * own fluid. A pit that deepens until its neck closes, and a vesicle that
 * opens into another, are then the same field with its circles moved, and
 * which side a point is on is the field's sign.
 */

import type { Vec } from "./geometry.ts";

/** A circle of what is not the cell's own fluid, joined over a width `k` to what it comes near. */
export interface Blob {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly k: number;
}
/** An arm of the cell reaching out, as a thick line. */
export interface Arm {
  readonly along: readonly Vec[];
  readonly r: number;
}
export interface Membranes {
  /** The box that is drawn, and how high the cell's flat surface is in it. */
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly surface: number;
  readonly blobs: readonly Blob[];
  readonly arms?: readonly Arm[];
}

/** The lower of two, rounded over a width where they are near each other. */
const lower = (a: number, b: number, k: number): number => {
  if (k <= 0) {
    return Math.min(a, b);
  }
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const toArm = (a: Arm, x: number, y: number): number => {
  let best = Infinity;
  for (let i = 1; i < a.along.length; i++) {
    const [px, py] = a.along[i - 1]!;
    const [qx, qy] = a.along[i]!;
    const [dx, dy] = [qx - px, qy - py];
    const t = Math.max(
      0,
      Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy)),
    );
    const [ex, ey] = [x - px - t * dx, y - py - t * dy];
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best) - a.r;
};

/** How far a point is into the cell's own fluid: below 0, it isn't in it. */
export function depth(m: Membranes, x: number, y: number): number {
  let f = m.surface - y;
  // Arms that meet are one arm, no thicker where they do.
  const arm = Math.min(...(m.arms ?? []).map((a) => toArm(a, x, y)));
  if (arm < Infinity) {
    f = -lower(-f, arm, 0.3);
  }
  for (const b of m.blobs) {
    const [dx, dy] = [x - b.x, y - b.y];
    f = lower(f, Math.sqrt(dx * dx + dy * dy) - b.r, b.k);
  }
  return f;
}

/** Which way is out of the cell's fluid at a point, a unit long. */
export function outward(m: Membranes, [x, y]: Vec): Vec {
  const e = 0.004;
  const gx = depth(m, x - e, y) - depth(m, x + e, y);
  const gy = depth(m, x, y - e) - depth(m, x, y + e);
  const d = Math.sqrt(gx * gx + gy * gy) || 1;
  return [gx / d, gy / d];
}
/** The point of the membrane nearest a point that is by it. */
export function onto(m: Membranes, p: Vec): Vec {
  let [x, y] = p;
  for (let i = 0; i < 4; i++) {
    const f = depth(m, x, y);
    const [ux, uy] = outward(m, [x, y]);
    x += ux * f;
    y += uy * f;
  }
  return [x, y];
}
/** Where a line from a point outside the cell's fluid first meets it. */
export function meets(m: Membranes, [x, y]: Vec, [ux, uy]: Vec): Vec {
  let d = 0;
  for (let i = 0; i < 40; i++) {
    const f = -depth(m, x + ux * d, y + uy * d);
    if (f < 0.0005) {
      break;
    }
    d += f;
  }
  return [x + ux * d, y + uy * d];
}

export interface Edges {
  /** The cell's surface, from the left edge of the box to the right. */
  readonly surface: readonly Vec[];
  /** Each compartment inside the cell, closed. */
  readonly loops: readonly (readonly Vec[])[];
}
const CELL = 0.09;

/** The lines at each of some depths, by following each across a grid. */
export function edges(m: Membranes, levels: readonly number[]): Edges[] {
  const nx = Math.ceil((m.x1 - m.x0) / CELL);
  const ny = Math.ceil((m.y1 - m.y0) / CELL);
  const [sx, sy] = [(m.x1 - m.x0) / nx, (m.y1 - m.y0) / ny];
  const wide = nx + 1;
  const f = new Float64Array(wide * (ny + 1));
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      f[j * wide + i] = depth(m, m.x0 + i * sx, m.y0 + j * sy);
    }
  }
  return levels.map((level) => {
    // Each crossing of a grid line is a point, known by the line's number.
    const next = new Map<number, number[]>();
    const at = (id: number): Vec => {
      const n = id >> 1;
      const i = n % wide;
      const j = (n - i) / wide;
      const up = (id & 1) === 1;
      const a = f[n]! - level;
      const t = a / (a - (f[up ? n + wide : n + 1]! - level));
      return [m.x0 + (i + (up ? 0 : t)) * sx, m.y0 + (j + (up ? t : 0)) * sy];
    };
    const join = (a: number, b: number): void => {
      (next.get(a) ?? next.set(a, []).get(a)!).push(b);
      (next.get(b) ?? next.set(b, []).get(b)!).push(a);
    };
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const n = j * wide + i;
        const a = f[n]! > level;
        const b = f[n + 1]! > level;
        const c = f[n + wide + 1]! > level;
        const d = f[n + wide]! > level;
        if (a === b && b === c && c === d) {
          continue;
        }
        const crossed: number[] = [];
        if (a !== b) {
          crossed.push(2 * n);
        }
        if (b !== c) {
          crossed.push(2 * (n + 1) + 1);
        }
        if (c !== d) {
          crossed.push(2 * (n + wide));
        }
        if (d !== a) {
          crossed.push(2 * n + 1);
        }
        join(crossed[0]!, crossed[1]!);
        if (crossed.length === 4) {
          join(crossed[2]!, crossed[3]!);
        }
      }
    }
    const done = new Set<number>();
    const follow = (from: number): Vec[] => {
      const line: Vec[] = [];
      let here: number | undefined = from;
      while (here !== undefined) {
        done.add(here);
        line.push(at(here));
        here = next.get(here)!.find((n) => !done.has(n));
      }
      return line;
    };
    const ends = [...next].filter(([, to]) => to.length === 1);
    const surface = ends
      .map(([id]) => (done.has(id) ? [] : follow(id)))
      .reduce<Vec[]>((a, l) => (l.length > a.length ? l : a), []);
    const loops: Vec[][] = [];
    for (const id of next.keys()) {
      if (!done.has(id)) {
        const l = follow(id);
        if (l.length > 5) {
          loops.push(l);
        }
      }
    }
    return {
      surface:
        surface.length > 1 && surface[0]![0] > surface.at(-1)![0]
          ? surface.toReversed()
          : surface,
      loops,
    };
  });
}
