/**
 * Dots sent along a course from where they come from to where they act or
 * stop, as a motion's flows (motion.ts): a gland's hormones, a gut's
 * signals, a clot. Each comes in at its seat, goes onto the course, stops
 * along it, and, where it is said to be used, goes on to the course's end
 * and into what is there.
 */

import type { FigureFlow, FigureMotion } from "../src/figure.ts";
import { FINE } from "../src/figure.ts";
import { encode } from "./anatomy.ts";
import { lengths, toEdge } from "./midline.ts";
import type { Pt, Still } from "./motion.ts";
import { add, dist, ease, mid, sub, unit, within } from "./motion.ts";

/** Moments to a count. */
const FRAMES = 12;

/** Where a dot is before it has come in, and how far past its use it is gone. */
const GONE = -21;

/** The middle of a set of loops' bounds. */
export function middleOf(loops: readonly (readonly Pt[])[]): Pt {
  const pts = loops.flat();
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
}

/** Places in some loops for `n` dots, nearest a point first, their middle unless said. */
export function seatsIn(
  loops: readonly (readonly Pt[])[],
  n: number,
  r: number,
  { by = r, at = middleOf(loops) }: { by?: number; at?: Pt } = {},
): Pt[] {
  const pts = loops.flat();
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const found: Pt[] = [];
  for (let y = Math.min(...ys); y < Math.max(...ys); y += by) {
    for (let x = Math.min(...xs); x < Math.max(...xs); x += by) {
      const p: Pt = [x, y];
      const loop = loops.find((l) => within([l], p));
      if (loop !== undefined && toEdge(p, loop) > r / 2) {
        found.push(p);
      }
    }
  }
  found.sort((a, b) => dist(a, at) - dist(b, at));
  const room = found.length === 0 ? [at] : found;
  return Array.from({ length: n }, (_, i) => room[i % room.length]!);
}

/** A way for dots, with a file on each side of its middle. */
export interface Course {
  readonly sides: readonly [readonly Pt[], readonly Pt[]];
  readonly length: number;
}

/** The course down a line, `half` wide on each side of it. */
export function courseOf(line: readonly Pt[], half: number): Course {
  const beside = (way: 1 | -1) =>
    line.map((p, i): Pt => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const [dx, dy] = unit(sub(b, a));
      return add(p, [-dy, dx], way * half);
    });
  return { sides: [beside(1), beside(-1)], length: lengths(line).at(-1)! };
}

/** One sending: how many, when, how far each goes, and when they are used. */
export interface Sent {
  readonly n: number;
  readonly at: number;
  /** How far along the k-th row of n stops, of dots `r` round. */
  readonly stop: (k: number, n: number, r: number) => number;
  /** When they are used, where they act: at the course's end. */
  readonly used?: number;
  /** Used where they stopped, and not at the end. */
  readonly there?: boolean;
}

/** Spread along it from one place to another, the first sent the farthest. */
export const along = (a: number, b: number) => (k: number, n: number) =>
  b - ((b - a) * k) / Math.max(1, n - 1);

/** Everything a flow is made from. */
export interface Sending {
  readonly key: string;
  readonly course: Course;
  /** A dot's radius, in the figure's pixels. */
  readonly r: number;
  readonly counts: number;
  /** Where each comes in, over again if there are fewer. */
  readonly seats: readonly Pt[];
  /** How far across the course each file is, 0 to 1. */
  readonly lanes: readonly number[];
  readonly sends: readonly Sent[];
  /** How far along each leaves its seat for the course. */
  readonly from?: number;
}

const fine = (pts: readonly Pt[]) =>
  encode(pts.map(([x, y]) => [x * FINE, y * FINE]));

/** One dot of a flow: where it comes in, and how far along it is at a count. */
export interface Dot {
  readonly seat: Pt;
  readonly lane: number;
  /** Under 0 before it has come in, and past `used` when it is gone. */
  readonly where: (count: number) => number;
  readonly used?: number;
}

/** Dots on a course, as a flow. */
export function dots(
  s: Pick<Sending, "key" | "course" | "r" | "counts" | "from">,
  each: readonly Dot[],
): FigureFlow {
  const { key, course, r, counts, from = r } = s;
  return {
    key,
    system: key,
    d: fine(
      Array.from({ length: 16 }, (_, k): Pt => [
        r * Math.cos((Math.PI * k) / 8),
        r * Math.sin((Math.PI * k) / 8),
      ]),
    ),
    sides: [fine(course.sides[0]), fine(course.sides[1])],
    from,
    goes: 1,
    each: each.map(({ seat: [x, y], lane, where, used }) => ({
      seat: [Math.round(x), Math.round(y)],
      way: encode(
        Array.from({ length: counts * FRAMES + 1 }, (_, f) => [
          Math.round(where(f / FRAMES)),
          Math.round(lane * 100),
        ]),
      ),
      ...(used === undefined ? {} : { used: Math.round(used) }),
    })),
  };
}

/** What is sent along a course, as a flow. */
export function sending(s: Sending): FigureFlow {
  const { r, lanes, course, from = r } = s;
  const all = s.sends.flatMap((x) =>
    Array.from({ length: x.n }, (_, k) => ({ ...x, k })),
  );
  return dots(
    s,
    all.map(({ n, at, stop, used, there: stays, k }, i): Dot => {
      // The last of any number is where it stops a count after `at`.
      const later = (0.2 * k) / Math.max(5, n);
      const comes = at + later;
      const there = Math.max(
        from,
        stop(Math.floor(k / lanes.length), Math.ceil(n / lanes.length), r),
      );
      const end = stays === true ? there : course.length;
      return {
        seat: s.seats[i % s.seats.length]!,
        lane: lanes[k % lanes.length]!,
        used: end,
        where: (t) => {
          if (t < comes + 0.2) {
            return GONE * (1 - ease(t, comes, comes + 0.2));
          }
          const on = there * ease(t, comes + 0.2, comes + 0.8);
          return used === undefined
            ? on
            : on +
                (end - GONE - on) * ease(t, used + later, used + later + 0.5);
        },
      };
    }),
  );
}

/** A motion in which only what is sent moves. */
export const sends = (
  { fig }: Still,
  prop: FigureMotion["prop"],
  to: number,
  flows: readonly FigureFlow[],
): FigureMotion => ({
  prop,
  to,
  parts: fig.parts.map((p) => ({ key: p.key })),
  warps: [],
  flows,
});

/** Points along a line from one to another, `by` apart, without the first. */
export function straight(a: Pt, b: Pt, by: number): Pt[] {
  const n = Math.max(1, Math.round(dist(a, b) / by));
  return Array.from({ length: n }, (_, i) => mid(a, b, (i + 1) / n));
}

/** How far a dot that goes straight from its seat is along when it is there. */
const OUT = 100;

/** One that comes in at a place, and may go straight from it to another. */
export interface Dart {
  readonly seat: Pt;
  readonly comes: number;
  readonly to?: Pt;
  readonly goes?: number;
  /** When it is used, there. */
  readonly used?: number;
}

/** Dots that come in where they are, and go straight out from there. */
export function darting(
  s: Pick<Sending, "key" | "r" | "counts"> & { readonly each: readonly Dart[] },
): FigureFlow {
  const course = courseOf([s.each[0]!.seat, add(s.each[0]!.seat, [0, OUT])], 1);
  const flow = dots(
    { ...s, course },
    s.each.map(({ seat, comes, goes = Infinity, used = Infinity }): Dot => ({
      seat,
      lane: 0.5,
      used: OUT,
      where: (t) =>
        t < comes + 0.25
          ? GONE * (1 - ease(t, comes, comes + 0.25))
          : (goes === Infinity ? 0 : OUT * ease(t, goes, goes + 0.6)) +
            (used === Infinity ? 0 : -GONE * ease(t, used, used + 0.5)),
    })),
  );
  return {
    ...flow,
    goes: OUT,
    each: flow.each.map((dot, i) => {
      const [x, y] = s.each[i]!.to ?? s.each[i]!.seat;
      return { ...dot, at: 0, to: [Math.round(x), Math.round(y)] };
    }),
  };
}
