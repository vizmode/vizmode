/**
 * Wires for a circuit: orthogonal routes from one terminal to another
 * that leave each terminal the way its lead points, keep off the bodies
 * of the parts, and keep off the wires already laid.
 *
 * The routes are found on a sparse lattice, the lines through every
 * terminal, every point a wire must pass, and every body's edges at a
 * clearance, with the lines midway between them: an orthogonal
 * visibility graph. A* over it, with a cost for each turn, gives the
 * route a person draws: as few corners as it can, then as short as it
 * can. Everything is in grid units, and nothing here draws.
 */

import type { Box, Vec } from "./geometry.ts";

/** A place a wire starts or ends: a terminal, or a point it passes. */
export interface End {
  readonly at: Vec;
  /**
   * The way the terminal's lead points out of its part, a unit vector
   * along an axis; undefined for a point, which a wire may leave in any
   * direction.
   */
  readonly out?: Vec;
}

/** How far a wire runs straight out of a terminal before it may turn. */
export const STUB = 0.25;

/** The cost of a turn, in grid units of wire. */
const TURN = 0.6;

/** The cost of a wire running along one laid before, per grid unit. */
const ALONG = 6;

/** The cost of a wire crossing one laid before. */
const CROSS = 0.35;

/** The cost of passing the stub of a terminal that is not an end. */
const NEAR_TERMINAL = 1.5;

const EPS = 1e-6;

/** A route that kept clear, or the plain one drawn when none could. */
export interface Route {
  readonly points: Vec[];
  /** True when no clear route was found and an L was drawn instead. */
  readonly blocked: boolean;
}

/**
 * The field the routes are found in: the bodies to keep off and the
 * terminals not to pass through, and the wires laid so far, which
 * later routes keep off. Route the wires in order through one field.
 */
export class Field {
  readonly #bodies: readonly Box[];
  readonly #terminals: readonly End[];
  readonly #laid: [Vec, Vec][] = [];
  readonly #xs: number[];
  readonly #ys: number[];

  constructor(
    bodies: readonly Box[],
    terminals: readonly End[],
    points: readonly Vec[],
  ) {
    this.#bodies = bodies;
    this.#terminals = terminals;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const t of terminals) {
      xs.push(t.at[0]);
      ys.push(t.at[1]);
      if (t.out !== undefined) {
        xs.push(t.at[0] + STUB * t.out[0]);
        ys.push(t.at[1] + STUB * t.out[1]);
      }
    }
    for (const p of points) {
      xs.push(p[0]);
      ys.push(p[1]);
    }
    for (const b of bodies) {
      xs.push(b.x0 - STUB, b.x1 + STUB);
      ys.push(b.y0 - STUB, b.y1 + STUB);
    }
    this.#xs = lattice(xs);
    this.#ys = lattice(ys);
  }

  /** Lays a route through `ends`, in order, and returns it. */
  route(ends: readonly End[]): Route {
    const points: Vec[] = [ends[0]!.at];
    let heading: Vec | undefined;
    let blocked = false;
    for (let i = 0; i + 1 < ends.length; i++) {
      const from = ends[i]!;
      const to = ends[i + 1]!;
      if (same(from.at, to.at)) {
        continue;
      }
      const leg = this.#leg(from, to, i === 0 ? undefined : heading);
      if (leg === null) {
        blocked = true;
        points.push(...elbow(from, to).slice(1));
      } else {
        points.push(...leg.slice(1));
      }
      const n = points.length;
      heading = n > 1 ? direction(points[n - 2]!, points[n - 1]!) : heading;
    }
    const simple = simplify(points);
    for (let i = 0; i + 1 < simple.length; i++) {
      this.#laid.push([simple[i]!, simple[i + 1]!]);
    }
    return { points: simple, blocked };
  }

  /**
   * Where a wire starts from a terminal: the end of its stub, when the
   * stub runs clear, with the stub's direction; or the terminal itself,
   * free to leave any way, when another part's body or terminal sits on
   * the stub, as where two parts meet end to end.
   */
  #exit(end: End): { at: Vec; heading?: Vec; stub: boolean } {
    if (end.out === undefined) {
      return { at: end.at, stub: false };
    }
    const tip: Vec = [
      end.at[0] + STUB * end.out[0],
      end.at[1] + STUB * end.out[1],
    ];
    const clear =
      !this.#crossesBody(end.at, tip) &&
      !this.#terminals.some(
        (t) => !same(t.at, end.at) && onSegment(t.at, end.at, tip),
      );
    return clear
      ? { at: tip, heading: end.out, stub: true }
      : { at: end.at, stub: false };
  }

  #leg(from: End, to: End, heading: Vec | undefined): Vec[] | null {
    const start = this.#exit(from);
    const goal = this.#exit(to);
    const xs = this.#xs;
    const ys = this.#ys;
    const xi = (x: number) => xs.findIndex((v) => Math.abs(v - x) < EPS);
    const yi = (y: number) => ys.findIndex((v) => Math.abs(v - y) < EPS);
    const sx = xi(start.at[0]);
    const sy = yi(start.at[1]);
    const gx = xi(goal.at[0]);
    const gy = yi(goal.at[1]);
    if (sx < 0 || sy < 0 || gx < 0 || gy < 0) {
      return null;
    }
    const W = xs.length;
    const H = ys.length;
    // Directions: 0 right, 1 up, 2 left, 3 down.
    const DX = [1, 0, -1, 0];
    const DY = [0, 1, 0, -1];
    const dirOf = (v: Vec | undefined): number =>
      v === undefined
        ? -1
        : Math.abs(v[0]) > Math.abs(v[1])
          ? v[0] > 0
            ? 0
            : 2
          : v[1] > 0
            ? 1
            : 3;
    const startDir = dirOf(start.heading ?? heading);
    // The direction the wire must arrive at the goal's stub end in, to
    // run on into the terminal: against the terminal's lead.
    const goalDir = goal.stub ? (dirOf(to.out) + 2) % 4 : -1;
    const ends = new Set([key(from.at), key(to.at)]);
    const blockedNode = (i: number, j: number): boolean => {
      const p: Vec = [xs[i]!, ys[j]!];
      if (this.#insideBody(p)) {
        return true;
      }
      // Never through another terminal, which would join the wire to it.
      return this.#terminals.some((t) => !ends.has(key(t.at)) && same(t.at, p));
    };
    const near = (p: Vec): boolean =>
      this.#terminals.some(
        (t) =>
          t.out !== undefined &&
          !ends.has(key(t.at)) &&
          same(p, [t.at[0] + STUB * t.out[0], t.at[1] + STUB * t.out[1]]),
      );
    const n = W * H * 4;
    const cost = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const heap = new Heap();
    const h = (i: number, j: number) =>
      Math.abs(xs[i]! - xs[gx]!) + Math.abs(ys[j]! - ys[gy]!);
    const state = (i: number, j: number, d: number) => (j * W + i) * 4 + d;
    // A start with no heading may leave any way: each is a start.
    const firsts = startDir < 0 ? [0, 1, 2, 3] : [startDir];
    for (const d of firsts) {
      const s = state(sx, sy, d);
      cost[s] = 0;
      heap.push(h(sx, sy), s);
    }
    let found = -1;
    while (heap.size > 0) {
      const s = heap.pop();
      const d = s % 4;
      const cell = (s - d) / 4;
      const i = cell % W;
      const j = (cell - i) / W;
      if (i === gx && j === gy) {
        found = s;
        break;
      }
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) {
          continue;
        }
        const ni = i + DX[nd]!;
        const nj = j + DY[nd]!;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) {
          continue;
        }
        if (blockedNode(ni, nj) && !(ni === gx && nj === gy)) {
          continue;
        }
        const a: Vec = [xs[i]!, ys[j]!];
        const b: Vec = [xs[ni]!, ys[nj]!];
        if (this.#crossesBody(a, b)) {
          continue;
        }
        const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
        let c = cost[s]! + len + (nd === d ? 0 : TURN);
        c += this.#crowding(a, b);
        if (near(b) && !(ni === gx && nj === gy)) {
          c += NEAR_TERMINAL;
        }
        if (ni === gx && nj === gy && goalDir >= 0 && nd !== goalDir) {
          c += TURN;
        }
        const ns = state(ni, nj, nd);
        if (c < cost[ns]! - EPS) {
          cost[ns] = c;
          prev[ns] = s;
          heap.push(c + h(ni, nj), ns);
        }
      }
    }
    if (found < 0) {
      return null;
    }
    const cells: Vec[] = [];
    for (let s = found; s >= 0; s = prev[s]!) {
      const cell = (s - (s % 4)) / 4;
      const i = cell % W;
      cells.push([xs[i]!, ys[(cell - i) / W]!]);
    }
    cells.reverse();
    const out: Vec[] = [from.at];
    if (start.stub) {
      out.push(start.at);
    }
    out.push(...cells);
    if (goal.stub) {
      out.push(to.at);
    }
    return dedupe(out);
  }

  /** What running from `a` to `b` costs for the wires already laid. */
  #crowding(a: Vec, b: Vec): number {
    let c = 0;
    for (const [p, q] of this.#laid) {
      const along = overlap(a, b, p, q);
      if (along > EPS) {
        c += ALONG * along;
      } else if (crosses(a, b, p, q)) {
        c += CROSS;
      }
    }
    return c;
  }

  #insideBody(p: Vec): boolean {
    return this.#bodies.some(
      (b) =>
        p[0] > b.x0 + EPS &&
        p[0] < b.x1 - EPS &&
        p[1] > b.y0 + EPS &&
        p[1] < b.y1 - EPS,
    );
  }

  /** Whether the axis-aligned segment passes through a body's inside. */
  #crossesBody(a: Vec, b: Vec): boolean {
    const x0 = Math.min(a[0], b[0]);
    const x1 = Math.max(a[0], b[0]);
    const y0 = Math.min(a[1], b[1]);
    const y1 = Math.max(a[1], b[1]);
    return this.#bodies.some(
      (box) =>
        x1 > box.x0 + EPS &&
        x0 < box.x1 - EPS &&
        y1 > box.y0 + EPS &&
        y0 < box.y1 - EPS,
    );
  }
}

/**
 * The lattice lines along one axis: the values given, the lines midway
 * between neighbors, and a line beyond each end, sorted and distinct.
 */
function lattice(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const distinct: number[] = [];
  for (const v of sorted) {
    if (distinct.length === 0 || v - distinct.at(-1)! > EPS) {
      distinct.push(v);
    }
  }
  if (distinct.length === 0) {
    return [0];
  }
  const out: number[] = [distinct[0]! - 0.5];
  distinct.forEach((v, i) => {
    if (i > 0) {
      out.push((distinct[i - 1]! + v) / 2);
    }
    out.push(v);
  });
  out.push(distinct.at(-1)! + 0.5);
  return out;
}

/** A plain route when no clear one exists: out of the start, then across. */
function elbow(from: End, to: End): Vec[] {
  const [ax, ay] = from.at;
  const [bx, by] = to.at;
  if (Math.abs(ax - bx) < EPS || Math.abs(ay - by) < EPS) {
    return [from.at, to.at];
  }
  const vertical = from.out !== undefined && Math.abs(from.out[1]) > 0.5;
  return [from.at, vertical ? [ax, by] : [bx, ay], to.at];
}

/** The points with repeats and the middles of straight runs taken out. */
export function simplify(points: readonly Vec[]): Vec[] {
  const out = dedupe(points);
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const c = out[i + 1]!;
    if (collinear(a, b, c)) {
      out.splice(i, 1);
    }
  }
  return out;
}

function dedupe(points: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (const p of points) {
    if (out.length === 0 || !same(out.at(-1)!, p)) {
      out.push(p);
    }
  }
  return out;
}

/** Whether b lies on the straight run from a to c, going on the same way. */
function collinear(a: Vec, b: Vec, c: Vec): boolean {
  const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
  return Math.abs(cross) < EPS && dot > 0;
}

function direction(a: Vec, b: Vec): Vec {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
}

export function same(a: Vec, b: Vec): boolean {
  return Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
}

export function key(p: Vec): string {
  return `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;
}

/** Whether p lies on the segment from a to b, ends included. */
export function onSegment(p: Vec, a: Vec, b: Vec): boolean {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > EPS) {
    return false;
  }
  return (
    p[0] >= Math.min(a[0], b[0]) - EPS &&
    p[0] <= Math.max(a[0], b[0]) + EPS &&
    p[1] >= Math.min(a[1], b[1]) - EPS &&
    p[1] <= Math.max(a[1], b[1]) + EPS
  );
}

/** How long two axis-aligned segments run along one line together. */
function overlap(a: Vec, b: Vec, p: Vec, q: Vec): number {
  const horizontal = (u: Vec, v: Vec) => Math.abs(u[1] - v[1]) < EPS;
  if (horizontal(a, b) && horizontal(p, q) && Math.abs(a[1] - p[1]) < EPS) {
    const lo = Math.max(Math.min(a[0], b[0]), Math.min(p[0], q[0]));
    const hi = Math.min(Math.max(a[0], b[0]), Math.max(p[0], q[0]));
    return Math.max(0, hi - lo);
  }
  const vertical = (u: Vec, v: Vec) => Math.abs(u[0] - v[0]) < EPS;
  if (vertical(a, b) && vertical(p, q) && Math.abs(a[0] - p[0]) < EPS) {
    const lo = Math.max(Math.min(a[1], b[1]), Math.min(p[1], q[1]));
    const hi = Math.min(Math.max(a[1], b[1]), Math.max(p[1], q[1]));
    return Math.max(0, hi - lo);
  }
  return 0;
}

/** Whether a horizontal and a vertical segment cross inside both. */
function crosses(a: Vec, b: Vec, p: Vec, q: Vec): boolean {
  const h1 = Math.abs(a[1] - b[1]) < EPS;
  const h2 = Math.abs(p[1] - q[1]) < EPS;
  if (h1 === h2) {
    return false;
  }
  const [h0, h1e, v0, v1] = h1 ? [a, b, p, q] : [p, q, a, b];
  const y = h0[1];
  const x = v0[0];
  return (
    x > Math.min(h0[0], h1e[0]) + EPS &&
    x < Math.max(h0[0], h1e[0]) - EPS &&
    y > Math.min(v0[1], v1[1]) + EPS &&
    y < Math.max(v0[1], v1[1]) - EPS
  );
}

/** A binary min-heap of states by priority, first pushed first on ties. */
class Heap {
  #pri: number[] = [];
  #val: number[] = [];
  #ord: number[] = [];
  #n = 0;

  get size(): number {
    return this.#pri.length;
  }

  push(priority: number, value: number): void {
    this.#pri.push(priority);
    this.#val.push(value);
    this.#ord.push(this.#n++);
    let i = this.#pri.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.#less(i, p)) {
        break;
      }
      this.#swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.#val[0]!;
    const last = this.#pri.length - 1;
    this.#swap(0, last);
    this.#pri.pop();
    this.#val.pop();
    this.#ord.pop();
    let i = 0;
    while (true) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < this.#pri.length && this.#less(l, m)) {
        m = l;
      }
      if (r < this.#pri.length && this.#less(r, m)) {
        m = r;
      }
      if (m === i) {
        break;
      }
      this.#swap(i, m);
      i = m;
    }
    return top;
  }

  #less(i: number, j: number): boolean {
    const a = this.#pri[i]!;
    const b = this.#pri[j]!;
    return (
      a < b - EPS || (Math.abs(a - b) <= EPS && this.#ord[i]! < this.#ord[j]!)
    );
  }

  #swap(i: number, j: number): void {
    [this.#pri[i], this.#pri[j]] = [this.#pri[j]!, this.#pri[i]!];
    [this.#val[i], this.#val[j]] = [this.#val[j]!, this.#val[i]!];
    [this.#ord[i], this.#ord[j]] = [this.#ord[j]!, this.#ord[i]!];
  }
}
