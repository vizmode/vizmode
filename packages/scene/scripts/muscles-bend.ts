/**
 * The muscles that bend an elbow and the one that straightens it, on the
 * bend hinge.ts gives its bones.
 *
 * A muscle only pulls. Each here keeps hold of its bones at both ends, and
 * its tendon keeps its length, so where the forearm has gone says how long
 * its belly is. A belly keeps its volume: shorter, it is thicker by the
 * square root, its depth out of the picture taking as much as its breadth
 * in it.
 */

import type { FigureMotion } from "../src/figure.ts";
import { BEND, KEYS, elbowOf } from "./hinge.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  apart,
  bendable,
  denser,
  dist,
  dot,
  loopsOf,
  mid,
  pieceOf,
  sub,
  unit,
  warpBy,
} from "./motion.ts";

/** Below this share of its breadth at its broadest, a muscle's lower end is tendon. */
const TENDON = 0.4;
/** How many places a muscle is held at, down its belly and down its tendon. */
const BELLY = 8;
const CORD = 4;
/** How far a belly goes on down before it turns to its bone, as a share of the way. */
const TURN = 0.4;
/** How far apart the points of an outline that bends lie, in pixels. */
const BENDS = 10;

/**
 * What lies before what, seen from the outer side, the farthest first. The
 * triceps goes round the upper arm bone, its outer head before it and its
 * inner one behind, and that bone does not move: so it is drawn before
 * the bone, as it is seen at rest (SEEN).
 */
const ORDER = [
  "scapula",
  "biceps_brachii",
  "ulna",
  "humerus",
  "brachialis",
  "triceps_brachii",
  "radius",
] as const;
const SEEN = "triceps_brachii";

/** A muscle's middle and half its breadth at a height, from its outline. */
interface Level {
  readonly at: Pt;
  readonly half: number;
}

/** A muscle as its outline has it, hanging from its top to its bone. */
function levelsOf(still: Still, key: string) {
  const loops = loopsOf(still.draw({ parts: [key] }), key, "d").map((l) =>
    denser(l, 2),
  );
  const all = loops.flat();
  const [top, low] = [
    all.reduce((a, b) => (b[1] < a[1] ? b : a)),
    all.reduce((a, b) => (b[1] > a[1] ? b : a)),
  ];
  const level = (y: number): Level => {
    const xs = all.filter((p) => Math.abs(p[1] - y) < 4).map(([x]) => x);
    if (xs.length < 2) {
      throw new Error(`${key} has no breadth at ${y}`);
    }
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    return { at: [(x0 + x1) / 2, y], half: (x1 - x0) / 2 };
  };
  const [y0, y1] = [top[1] + (low[1] - top[1]) * 0.015, low[1] - 3];
  // Where its belly ends: up from its lower end, the first height with a belly's breadth.
  const N = 60;
  const levels = Array.from({ length: N + 1 }, (_, i) =>
    level(y0 + ((y1 - y0) * i) / N),
  );
  const broadest = Math.max(...levels.map((l) => l.half));
  const ends = levels.findLast((l) => l.half > TENDON * broadest)!.at[1];
  return { level, y0, y1, ends };
}

/** A way from one place to another, and how long it is. */
interface Way {
  readonly long: number;
  /** Where it is so far along. */
  readonly on: (along: number) => Pt;
}

/** A way through points near one another. */
function through(pts: readonly Pt[]): Way {
  const sums = [0];
  for (let i = 1; i < pts.length; i++) {
    sums.push(sums[i - 1]! + dist(pts[i - 1]!, pts[i]!));
  }
  const long = sums.at(-1)!;
  return {
    long,
    on: (along) => {
      const i = Math.max(
        1,
        sums.findIndex((x) => x >= Math.min(along, long)),
      );
      const step = sums[i]! - sums[i - 1]!;
      return mid(
        pts[i - 1]!,
        pts[i]!,
        step === 0 ? 0 : (along - sums[i - 1]!) / step,
      );
    },
  };
}

const STEPS = 60;

/** From `a`, going down, round smoothly to `b`: a belly, drawn over to its bone. */
function drawnOver(a: Pt, b: Pt): Way {
  const turn = add(a, [0, 1], TURN * dist(a, b));
  return through(
    Array.from({ length: STEPS + 1 }, (_, i) => {
      const f = i / STEPS;
      return mid(mid(a, turn, f), mid(turn, b, f), f);
    }),
  );
}

/**
 * The shortest way from `a` to `b`, round a circle that `b` lies on and
 * never across it: a tendon over the back of the elbow. `way` is the
 * side it goes round by.
 */
function roundTo(a: Pt, b: Pt, at: Pt, way: 1 | -1): Way {
  const r = dist(b, at);
  const d = dist(a, at);
  if (d <= r) {
    return through([a, b]);
  }
  const from = Math.atan2(a[1] - at[1], a[0] - at[0]) + way * Math.acos(r / d);
  let arc = way * (Math.atan2(b[1] - at[1], b[0] - at[0]) - from);
  arc -= Math.round(arc / (2 * Math.PI)) * 2 * Math.PI;
  if (arc <= 0) {
    return through([a, b]);
  }
  return through([
    a,
    ...Array.from({ length: STEPS + 1 }, (_, i): Pt => {
      const angle = from + (way * arc * i) / STEPS;
      return add(at, [Math.cos(angle), Math.sin(angle)], r);
    }),
  ]);
}

/**
 * A muscle's handles, its lower end fixed to a bone that goes by `to`. It
 * goes down its own line as far as its belly's middle, and from there by
 * `reach` to its bone. Its tendon is as long as ever, so the belly is as
 * long as the rest of the way.
 */
function muscle(
  still: Still,
  key: string,
  to: (p: Pt, t: number) => Pt,
  reach: (a: Pt, b: Pt) => Way,
  /** Which way its belly thickens, off its bone: 1 to the right. */
  off: 1 | -1,
) {
  const { level, y0, y1, ends } = levelsOf(still, key);
  const held = level(y1).at;
  const half = (y0 + ends) / 2;
  const upper = through(
    Array.from(
      { length: STEPS + 1 },
      (_, i) => level(y0 + ((half - y0) * i) / STEPS).at,
    ),
  );
  const lower = through(
    Array.from(
      { length: STEPS + 1 },
      (_, i) => level(half + ((y1 - half) * i) / STEPS).at,
    ),
  );
  const rest = upper.long + lower.long;
  const reaches = new Map<number, Way>();
  const reachAt = (t: number) => {
    const had = reaches.get(t) ?? reach(level(half).at, to(held, t));
    reaches.set(t, had);
    return had;
  };
  /** How far along a height is at rest: only the order of them matters. */
  const alongAt = (y: number) =>
    y <= half
      ? (upper.long * (y - y0)) / (half - y0)
      : upper.long + (lower.long * (y - half)) / (y1 - half);
  const cord = rest - alongAt(ends);
  const longer = (t: number) => reachAt(t).long - reachAt(0).long;
  /** The length of its belly at a count, as a share of its own at rest. */
  const share = (t: number) => (rest + longer(t) - cord) / (rest - cord);
  /** Where a place so far along it at rest is at a count, if it were a line. */
  const line = (along: number, t: number): Pt => {
    const now = along <= rest - cord ? along * share(t) : along + longer(t);
    return now <= upper.long
      ? upper.on(now)
      : reachAt(t).on(
          ((now - upper.long) * reachAt(t).long) / (lower.long + longer(t)),
        );
  };
  const wayOf = (along: number, t: number) =>
    unit(
      sub(line(Math.min(rest, along + 4), t), line(Math.max(0, along - 4), t)),
    );
  // Its ends are fixed, so it thickens between them, and off its bone.
  const lean = (along: number) => {
    const f = along / (rest - cord);
    return Math.max(0, Math.min(1, f * 5, (1 - f) * 5));
  };
  // How much thicker between them holds what it held at rest.
  const breadths = Array.from({ length: STEPS + 1 }, (_, i) => {
    const y = y0 + ((ends - y0) * i) / STEPS;
    return { half: level(y).half, lean: lean(alongAt(y)) };
  });
  const thicker = new Map<number, number>();
  const thickerAt = (t: number) => {
    const had = thicker.get(t);
    if (had !== undefined) {
      return had;
    }
    const holds = (more: number) =>
      breadths.reduce((v, b) => v + (b.half * (1 + more * b.lean)) ** 2, 0);
    let [low, high] = [-0.5, 1];
    for (let k = 0; k < 30; k++) {
      const m = (low + high) / 2;
      [low, high] = holds(m) * share(t) < holds(0) ? [m, high] : [low, m];
    }
    thicker.set(t, t === 0 ? 0 : low);
    return thicker.get(t)!;
  };
  const spots = [
    ...Array.from({ length: BELLY }, (_, i) => y0 + ((ends - y0) * i) / BELLY),
    ...Array.from(
      { length: CORD + 1 },
      (_, i) => ends + ((y1 - ends) * i) / CORD,
    ),
  ];
  const handles = spots.flatMap((y): Handle[] => {
    const own = level(y);
    const along = alongAt(y);
    const before = wayOf(along, 0);
    return [-1, 1].map((side) => {
      const p: Pt = [own.at[0] + side * own.half, y];
      return {
        at: p,
        to: (t) => {
          const w = wayOf(along, t);
          const [c, s] = [dot(w, before), before[0] * w[1] - before[1] * w[0]];
          const more = thickerAt(t) * lean(along);
          const d = add(sub(p, line(along, 0)), [side * own.half, 0], more);
          const e = add(d, [off * own.half, 0], more);
          return add(line(along, t), [
            e[0] * c - e[1] * s,
            e[0] * s + e[1] * c,
          ]);
        },
      };
    });
  });
  return { handles: apart(handles, 6), share };
}

/** An elbow's three muscles: two that bend it, and one that straightens it. */
export function elbowMuscles(still: Still): FigureMotion {
  const { axis, front, to, parts, warps } = elbowOf(still);
  const back: 1 | -1 = front === 1 ? -1 : 1;
  const made = new Map(
    (
      [
        ["biceps_brachii", drawnOver, front],
        ["brachialis", drawnOver, front],
        ["triceps_brachii", (a: Pt, b: Pt) => roundTo(a, b, axis, back), back],
      ] as const
    ).map(([key, over, off]) => [
      key as string,
      muscle(still, key, to, over, off),
    ]),
  );
  const names = [...made.keys()];
  return {
    prop: "bend",
    to: BEND,
    parts: ORDER.map((key) => {
      const bone = parts.find((p) => p.key === key);
      const i = names.indexOf(key);
      const piece = () =>
        pieceOf(
          key === SEEN ? still.fig : still.draw({ parts: [key] }),
          key,
          0,
        );
      return (
        bone ?? {
          key,
          pieces: [
            i < 0
              ? piece()
              : bendable({ ...piece(), warp: warps.length + i }, BENDS),
          ],
        }
      );
    }),
    warps: [
      ...warps,
      ...names.map((n) => warpBy(made.get(n)!.handles, BEND, KEYS)),
    ],
  };
}
