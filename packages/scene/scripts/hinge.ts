/**
 * A knee and an elbow bending, from the outer side (motion.ts), two
 * counts of it: 0, as it hangs, nearly straight; 1, at a right angle; 2,
 * as far as it goes.
 *
 * Every bone is whole, and only turned and carried. An elbow turns about
 * the middle of the round end of its upper arm bone. A knee does not turn
 * about one point: its shin stays on the thigh bone's round end, which
 * rolls back on it as it bends, and its kneecap, at the end of a tendon
 * that does not stretch, slides on that end's front.
 */

import type { FigureMotion, FigureWarp, MovingPart } from "../src/figure.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  dist,
  dot,
  ease,
  endsOf,
  loopsOf,
  mid,
  pieceOf,
  sub,
  unit,
  warpBy,
} from "./motion.ts";

// What notebooks/anatomy.md has a source for, in degrees and millimeters.
const KNEE_FULL = 140;
const ELBOW_FULL = 148;
/** How far back the thigh bone rolls on the shin by the end: between its outer side's way and its inner's. */
const ROLL = 11.5;
/** How much of the knee's turn its kneecap makes. */
const CAP_SHARE = 0.65;

/** By how far bent its tendon is pulled straight. */
const TAUT = 40;

export const BEND = 2;
export const KEYS = 33;
const RIGHT = 90;

const radians = (d: number) => (d * Math.PI) / 180;

/** A point turned about another, from x toward y. */
const turned = (p: Pt, about: Pt, by: number): Pt => {
  const [x, y] = sub(p, about);
  const [c, s] = [Math.cos(by), Math.sin(by)];
  return add(about, [x * c - y * s, x * s + y * c]);
};

/** The circle nearest to some points (Kåsa). */
function circleOn(pts: readonly Pt[]): { at: Pt; r: number } {
  const n = pts.length;
  const [mx, my] = [0, 1].map(
    (k) => pts.reduce((s, p) => s + p[k]!, 0) / n,
  ) as [number, number];
  let [uu, uv, vv, uz, vz] = [0, 0, 0, 0, 0];
  for (const [x, y] of pts) {
    const [u, v] = [x - mx, y - my];
    const z = u * u + v * v;
    uu += u * u;
    uv += u * v;
    vv += v * v;
    uz += u * z;
    vz += v * z;
  }
  const det = 2 * (uu * vv - uv * uv);
  const [a, b] = [(uz * vv - vz * uv) / det, (vz * uu - uz * uv) / det];
  const at: Pt = [mx + a, my + b];
  return { at, r: pts.reduce((s, p) => s + dist(p, at), 0) / n };
}

/** An outline's points with more between, so none is far from the next. */
const along = (loop: readonly Pt[], by: number): Pt[] =>
  loop.flatMap((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    const n = Math.max(1, Math.ceil(dist(a, b) / by));
    return Array.from({ length: n }, (_, k) => mid(a, b, k / n));
  });

/** How far a point is out of an outline, less than 0 within it. */
function outOf(loop: readonly Pt[], p: Pt): number {
  let best = Infinity;
  let odd = false;
  for (let i = 0; i < loop.length; i++) {
    const [a, b] = [loop[i]!, loop[(i + 1) % loop.length]!];
    const ab = sub(b, a);
    const f = Math.min(1, Math.max(0, dot(sub(p, a), ab) / dot(ab, ab)));
    best = Math.min(best, dist(p, mid(a, b, f)));
    if (a[1] > p[1] !== b[1] > p[1]) {
      odd =
        p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1])
          ? !odd
          : odd;
    }
  }
  return odd ? -best : best;
}

/** A still's bones, each whole and alone. */
function bonesOf(still: Still) {
  const mm = 1 / still.fig.unit!;
  const layer = (key: string) => still.draw({ parts: [key] });
  const loop = (key: string) => {
    const all = loopsOf(layer(key), key, "d");
    return along(
      all.reduce((a, b) => (b.length > a.length ? b : a)),
      3 * mm,
    );
  };
  // The body's front is on the viewer's right in a right limb's view.
  const front: 1 | -1 = still.side === "left" ? -1 : 1;
  return { mm, layer, loop, front };
}

/** How far from straight two bones lie, in degrees, from their shafts. */
function bentAtRest(
  upper: readonly Pt[],
  lower: readonly Pt[],
  joint: Pt,
  mm: number,
) {
  const shaft = (loop: readonly Pt[], from: number, to: number): Pt => {
    const middleAt = (d: number): Pt => {
      const on = loop.filter(
        (p) => Math.abs(p[1] - (joint[1] + d * mm)) < 4 * mm,
      );
      if (on.length < 2) {
        throw new Error(`no shaft ${d} mm from the joint`);
      }
      const xs = on.map(([x]) => x);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, joint[1] + d * mm];
    };
    return unit(sub(middleAt(to), middleAt(from)));
  };
  const a = shaft(upper, -100, -60);
  const b = shaft(lower, 60, 110);
  return (Math.abs(Math.asin(a[0] * b[1] - a[1] * b[0])) * 180) / Math.PI;
}

/** How far it has turned from rest at a count, in degrees. */
const turnAt = (rest: number, full: number) => (t: number) =>
  t <= 1 ? (RIGHT - rest) * t : RIGHT - rest + (full - RIGHT) * (t - 1);

/** Two points of a bone, which say how it has turned and where it is. */
const held = (loop: readonly Pt[], to: (p: Pt, t: number) => Pt): Handle[] => {
  const ends = [
    loop.reduce((a, b) => (b[1] < a[1] ? b : a)),
    loop.reduce((a, b) => (b[1] > a[1] ? b : a)),
  ];
  return ends.map((at) => ({ at, to: (t) => to(at, t) }));
};

/** An elbow's hinge: what its forearm turns about, how it goes, and its bones. */
export interface Elbow {
  readonly mm: number;
  readonly axis: Pt;
  /** Which way the front of the arm is: 1 to the right. */
  readonly front: 1 | -1;
  /** Where a point of the forearm is at a count. */
  readonly to: (p: Pt, t: number) => Pt;
  readonly parts: readonly MovingPart[];
  /** The upper arm's, the ulna's and the radius's. */
  readonly warps: readonly FigureWarp[];
}

/** An elbow: the two bones of the forearm turn as one about the upper arm bone's end. */
export function elbowOf(still: Still): Elbow {
  const { mm, layer, loop, front } = bonesOf(still);
  const [humerus, ulna, radius] = [
    loop("humerus"),
    loop("ulna"),
    loop("radius"),
  ];
  // Its round end: the circle its lowest, foremost edge lies on.
  const low = humerus.reduce((a, b) => (b[1] > a[1] ? b : a));
  let axis: { at: Pt; r: number } = {
    at: [low[0], low[1] - 11 * mm],
    r: 11 * mm,
  };
  for (let k = 0; k < 6; k++) {
    const { at, r } = axis;
    const way = unit([front * 0.6, 1]);
    axis = circleOn(
      humerus.filter(
        (p) =>
          Math.abs(dist(p, at) - r) < 4 * mm &&
          dot(unit(sub(p, at)), way) > 0.35,
      ),
    );
  }
  const turn = turnAt(bentAtRest(humerus, ulna, axis.at, mm), ELBOW_FULL);
  const to = (p: Pt, t: number) =>
    turned(p, axis.at, -front * radians(turn(t)));
  return {
    mm,
    axis: axis.at,
    front,
    to,
    parts: [
      { key: "ulna", pieces: [pieceOf(layer("ulna"), "ulna", 1)] },
      { key: "humerus", pieces: [pieceOf(layer("humerus"), "humerus", 0)] },
      { key: "radius", pieces: [pieceOf(layer("radius"), "radius", 2)] },
    ],
    warps: [
      warpBy([{ at: axis.at, to: () => axis.at }], BEND, 2),
      warpBy(held(ulna, to), BEND, KEYS),
      warpBy(held(radius, to), BEND, KEYS),
    ],
  };
}

/** An elbow's bones, bending. */
export function elbowBend(still: Still): FigureMotion {
  const { parts, warps } = elbowOf(still);
  return { prop: "bend", to: BEND, parts, warps };
}

/** A knee: the shin on the thigh bone's round end, and the kneecap on its front. */
export function kneeBend(still: Still): FigureMotion {
  const { mm, layer, loop, front } = bonesOf(still);
  const [femur, tibia, fibula, patella] = [
    loop("femur"),
    loop("tibia"),
    loop("fibula"),
    loop("patella"),
  ];
  // The round end's back, which the shin turns about.
  const low = femur.reduce((a, b) => (b[1] > a[1] ? b : a));
  const near = femur.filter((p) => low[1] - p[1] < 60 * mm);
  const back = near.reduce((a, b) => (b[0] * front < a[0] * front ? b : a));
  const { at: axis } = circleOn(
    near.filter(
      (p) => p[1] > back[1] - 4 * mm && p[0] * front <= low[0] * front,
    ),
  );
  const turn = turnAt(bentAtRest(femur, tibia, axis, mm), KNEE_FULL);
  const angle = (t: number) => front * radians(turn(t));

  // The shin's top, as a line from its back to its front: what stands up
  // between the two round ends is neither.
  const top = Math.min(...tibia.map(([, y]) => y));
  const head = tibia.filter((p) => p[1] - top < 25 * mm);
  const [x0, x1] = [
    Math.min(...head.map(([x]) => x)),
    Math.max(...head.map(([x]) => x)),
  ];
  const over = (f: number): Pt => {
    const x = x0 + (x1 - x0) * f;
    const y = Math.min(
      ...head.filter((p) => Math.abs(p[0] - x) < 3 * mm).map((p) => p[1]),
    );
    return [x, y];
  };
  const flat = [over(0.17), over(0.83)] as const;
  const line = unit(sub(flat[1], flat[0]));
  const up: Pt = [line[1], -line[0]];
  /** How high the thigh bone stands over that line, once the shin has gone `by`. */
  const height = (go: (p: Pt) => Pt, n: Pt) => {
    const [a, b] = [go(flat[0]), go(flat[1])];
    const way = unit(sub(b, a));
    return Math.min(
      ...femur
        .filter((p) => {
          const f = dot(sub(p, a), way);
          return f > 0 && f < dist(a, b);
        })
        .map((p) => dot(sub(p, a), n)),
    );
  };
  const rest = height((p) => p, up);
  const shins = new Map<number, (p: Pt) => Pt>();
  const shin = (t: number) => {
    const had = shins.get(t);
    if (had !== undefined) {
      return had;
    }
    const by = angle(t);
    const onward = turned([front, 0], [0, 0], by);
    const n = turned(up, [0, 0], by);
    const roll = ROLL * mm * (turn(t) / turn(BEND));
    const on = (p: Pt) => add(turned(p, axis, by), onward, roll);
    const lift = height(on, n) - rest;
    const go = (p: Pt) => add(on(p), n, lift);
    shins.set(t, go);
    return go;
  };

  // The kneecap hangs from the shin's front by its tendon.
  const tip = patella.reduce((a, b) => (b[1] > a[1] ? b : a));
  const knob = tibia
    .filter((p) => p[1] - top > 25 * mm && p[1] - top < 65 * mm)
    .reduce((a, b) => (b[0] * front > a[0] * front ? b : a));
  // At rest it is slack, as in a leg lying down, and the kneecap hangs
  // low. Pulled straight it is as long as the kneecap.
  const slack = dist(tip, knob);
  const taut = dist(...endsOf(patella));
  const clear = (go: (p: Pt) => Pt) =>
    Math.min(...patella.map((p) => outOf(femur, go(p))));
  const touch = clear((p) => p);
  const caps = new Map<number, (p: Pt) => Pt>();
  const cap = (t: number) => {
    const had = caps.get(t);
    if (had !== undefined) {
      return had;
    }
    if (t <= 0) {
      return (p: Pt) => p;
    }
    const from = shin(t)(knob);
    const own = angle(t) * CAP_SHARE;
    const tendon = slack + (taut - slack) * ease(turn(t), 0, TAUT);
    // Swung in on its tendon from before the knee till it touches.
    const at = (swing: number) => {
      const way = turned([front, 0], [0, 0], angle(t) - front * swing);
      const end = add(from, way, tendon);
      return (p: Pt) => add(end, sub(turned(p, tip, own), tip));
    };
    let [out, in_] = [0, 0];
    while (in_ < Math.PI && clear(at(in_)) > touch) {
      out = in_;
      in_ += radians(1);
    }
    for (let k = 0; k < 12; k++) {
      const half = (out + in_) / 2;
      [out, in_] = clear(at(half)) > touch ? [half, in_] : [out, half];
    }
    const go = at(in_);
    caps.set(t, go);
    return go;
  };
  return {
    prop: "bend",
    to: BEND,
    parts: [
      { key: "patella", pieces: [pieceOf(layer("patella"), "patella", 3)] },
      { key: "tibia", pieces: [pieceOf(layer("tibia"), "tibia", 1)] },
      { key: "femur", pieces: [pieceOf(layer("femur"), "femur", 0)] },
      { key: "fibula", pieces: [pieceOf(layer("fibula"), "fibula", 2)] },
    ],
    warps: [
      warpBy([{ at: axis, to: () => axis }], BEND, 2),
      warpBy(
        held(tibia, (p, t) => shin(t)(p)),
        BEND,
        KEYS,
      ),
      warpBy(
        held(fibula, (p, t) => shin(t)(p)),
        BEND,
        KEYS,
      ),
      warpBy(
        held(patella, (p, t) => cap(t)(p)),
        BEND,
        KEYS,
      ),
    ],
  };
}
