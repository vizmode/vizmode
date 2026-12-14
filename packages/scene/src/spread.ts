/**
 * Connectors that leave or enter one side of a node, spread along it.
 *
 * A connector leaves the middle of the side of its end that faces the
 * other end, or the middle of the band it shares with it. Several that
 * leave one side for different places all left from that one point and
 * ran out of it in one channel, and their labels smeared together. Now
 * the connectors on a side are told apart: where each already leaves
 * from its own place, in an order that crosses none of the others, it
 * keeps it; otherwise they share the side out evenly, in that order.
 *
 * The order is the one in which their routes cross none of the others.
 * Along a side, a route that runs out and turns one way goes nearer the
 * end of the side it turns away from the further out it turns, so each
 * turn passes outside the routes turned before it; one that runs
 * straight out goes between those turning either way, in the order of
 * where it arrives.
 */

import type { Box, Vec } from "./geometry.ts";

/** A side of a box. */
export type Side = "top" | "bottom" | "left" | "right";

/**
 * How far a route may run between its ends before it reads as a detour
 * round the picture rather than a way from one to the other: more than
 * `LONG_ROUTE` times the distance between its ends, and `LONG_SLACK`
 * besides for the turns a short hop takes out of one side and into
 * another (#232). The automatic route takes no such way, and the check
 * warns of one.
 */
export const LONG_ROUTE = 1.75;
export const LONG_SLACK = 1;

/** The length of a route through its points. */
export function routeLength(route: readonly Vec[]): number {
  let length = 0;
  for (let i = 1; i < route.length; i++) {
    length += Math.hypot(
      route[i]![0] - route[i - 1]![0],
      route[i]![1] - route[i - 1]![1],
    );
  }
  return length;
}

/** The longest a route between two points may run; see `LONG_ROUTE`. */
export function longestRoute(from: Vec, to: Vec): number {
  return LONG_ROUTE * Math.hypot(to[0] - from[0], to[1] - from[1]) + LONG_SLACK;
}

/** Routes on one side nearer than this read as one channel. */
export const APART = 0.3;

/** How near a route turns aside after leaving its spread place. */
const JOG = 0.4;

/** How far in from a side's corners a route still meets it. */
const INSET = 0.1;

const E = 1e-6;

/** Which coordinate runs along a side: x along the top and bottom. */
function along(side: Side): 0 | 1 {
  return side === "top" || side === "bottom" ? 0 : 1;
}

/** The way out of a side, as a unit vector. */
function outward(side: Side): Vec {
  switch (side) {
    case "top":
      return [0, 1];
    case "bottom":
      return [0, -1];
    case "left":
      return [-1, 0];
    case "right":
      return [1, 0];
  }
}

/** A side's extent along it, from its low corner to its high one. */
function extent(box: Box, side: Side): [number, number] {
  return along(side) === 0 ? [box.x0, box.x1] : [box.y0, box.y1];
}

/**
 * The side of a box a route leaves square out of, from its first point:
 * the one it lies on and leaves straight out from. None for a route
 * that starts inside the box, as between two that overlap, or at a
 * corner, or that leaves aslant, as a "straight" route to a node off
 * to one side does: slanted lines that meet at one point fan out from
 * it at their own angles, in no channel, and keep their point.
 */
export function sideOf(route: readonly Vec[], box: Box): Side | undefined {
  if (route.length < 2) {
    return undefined;
  }
  const [x, y] = route[0]!;
  const [nx, ny] = route[1]!;
  const on = (v: number, edge: number) => Math.abs(v - edge) < E;
  const within = (v: number, lo: number, hi: number) =>
    v > lo + E && v < hi - E;
  if (on(nx, x) && on(y, box.y1) && within(x, box.x0, box.x1) && ny > y + E) {
    return "top";
  }
  if (on(nx, x) && on(y, box.y0) && within(x, box.x0, box.x1) && ny < y - E) {
    return "bottom";
  }
  if (on(ny, y) && on(x, box.x1) && within(y, box.y0, box.y1) && nx > x + E) {
    return "right";
  }
  if (on(ny, y) && on(x, box.x0) && within(y, box.y0, box.y1) && nx < x - E) {
    return "left";
  }
  return undefined;
}

/** A route leaving a shared side, its first point on it. */
export interface Leaving {
  readonly id: string;
  readonly route: readonly Vec[];
}

/**
 * Where on a side each route leaving it goes, along it: where it leaves
 * already, when every route leaves from a place of its own, APART from
 * the next and in an order that crosses none; otherwise the side shared
 * out evenly in that order, each at the middle of its share. Undefined
 * for a side only one route leaves by.
 */
export function slotsOn(
  box: Box,
  side: Side,
  leaving: readonly Leaving[],
): Map<string, number> | undefined {
  if (leaving.length < 2) {
    return undefined;
  }
  const k = along(side);
  // Each connector works out the order for itself, its peers included,
  // so a tie goes by id, which all of them agree on: two that run side
  // by side between the same two sides take the same order at both.
  const by = (d: number) => (Math.abs(d) < E ? 0 : d);
  const ordered = leaving
    .map((l) => ({ ...l, ...shapeOf(l.route, side) }))
    .sort(
      (p, q) =>
        p.turn - q.turn ||
        by(p.turn < 0 ? p.out - q.out : q.out - p.out) ||
        by(p.arrives - q.arrives) ||
        (p.id < q.id ? -1 : p.id > q.id ? 1 : 0),
    );
  const own = ordered.map((l) => l.route[0]![k]);
  const out = new Map<string, number>();
  if (own.every((t, i) => i === 0 || t - own[i - 1]! >= APART - E)) {
    ordered.forEach((l, i) => out.set(l.id, own[i]!));
    return out;
  }
  const [lo, hi] = extent(box, side);
  ordered.forEach((l, i) =>
    out.set(l.id, lo + ((i + 0.5) * (hi - lo)) / ordered.length),
  );
  return out;
}

/**
 * How a route runs out of a side: which way along the side it first
 * turns (-1, 1, or 0 for none), how far out it runs before it turns,
 * and where along the side it arrives.
 */
function shapeOf(
  route: readonly Vec[],
  side: Side,
): { turn: number; out: number; arrives: number } {
  const k = along(side);
  const n = (1 - k) as 0 | 1;
  const p0 = route[0]!;
  const arrives = route.at(-1)![k];
  for (let i = 1; i < route.length; i++) {
    const d = route[i]![k] - route[i - 1]![k];
    if (Math.abs(d) > E) {
      return {
        turn: Math.sign(d),
        out: Math.abs(route[i - 1]![n] - p0[n]),
        arrives,
      };
    }
  }
  return { turn: 0, out: 0, arrives };
}

/**
 * A route moved to leave its side at `t` along it. Its first run, out
 * of the side, moves with it, and the run after, along the side, grows
 * or shrinks to meet it. A route that runs straight out to its other
 * end moves whole while that end's side still takes it (`far`, the box
 * of an end free to slide); otherwise it turns aside a little way out
 * and runs on to where it went. The route leaves its side square out of
 * it (`sideOf`).
 */
export function moveStart(
  route: readonly Vec[],
  side: Side,
  t: number,
  far: Box | undefined,
): Vec[] {
  const k = along(side);
  const n = (1 - k) as 0 | 1;
  const p0 = route[0]!;
  const p1 = route[1]!;
  const shift = (p: Vec): Vec => (k === 0 ? [t, p[1]] : [p[0], t]);
  if (Math.abs(t - p0[k]) < E) {
    return [...route];
  }
  if (route.length > 2) {
    return [shift(p0), shift(p1), ...route.slice(2)];
  }
  if (far !== undefined) {
    const [lo, hi] = extent(far, side);
    if (t >= lo + INSET && t <= hi - INSET) {
      return [shift(p0), shift(p1)];
    }
  }
  const length = Math.abs(p1[n] - p0[n]);
  const o = outward(side);
  const j = Math.min(JOG, length / 3);
  const a = shift([p0[0] + o[0] * j, p0[1] + o[1] * j]);
  const b: Vec = k === 0 ? [p1[0], a[1]] : [a[0], p1[1]];
  return [shift(p0), a, b, p1];
}

/**
 * A route without its runs of no length, and with the points dropped
 * that lie on a straight run between their neighbors.
 */
export function tidy(route: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (const p of route) {
    const q = out.at(-1);
    if (q !== undefined && Math.hypot(p[0] - q[0], p[1] - q[1]) < E) {
      continue;
    }
    const r = out.at(-2);
    if (
      q !== undefined &&
      r !== undefined &&
      Math.abs((q[0] - r[0]) * (p[1] - r[1]) - (q[1] - r[1]) * (p[0] - r[0])) <
        E &&
      (q[0] - r[0]) * (p[0] - q[0]) + (q[1] - r[1]) * (p[1] - q[1]) > 0
    ) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out.length >= 2 ? out : [...route];
}
