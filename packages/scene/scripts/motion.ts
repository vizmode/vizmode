/**
 * How the figures that move do (src/figure-motion.ts draws it): a spec
 * names its motion, and the motion is made here from the figure's own
 * outlines. Nothing is drawn by hand: each motion finds its landmarks on
 * the outlines, says where each goes by numbers notebooks/anatomy.md
 * gives a source for or calls judged, and draws again, whole, what the
 * motion uncovers.
 */

import type { FigureMotion, FigureWarp, MovingPiece } from "../src/figure.ts";
import { FINE, decodeLoop } from "../src/figure.ts";
import type { FigureSide } from "./anatomy.ts";
import { encode } from "./anatomy.ts";
import { chestBreath } from "./breath.ts";
import { stomachDigest } from "./digest.ts";
import { lungClot } from "./embolus.ts";
import { eyeFocus, pupilOpens } from "./eye-motion.ts";
import { chambersBeat, leftSideBeat } from "./heartbeat.ts";
import { elbowBend, kneeBend } from "./hinge.ts";
import { stressHormones, thyroidHormones } from "./hormones.ts";
import { gutMicrobes } from "./microbes.ts";
import { elbowMuscles } from "./muscles-bend.ts";
import { acidReflux } from "./reflux.ts";
import { gulletSwallow } from "./swallow.ts";
import { nephronUrine } from "./urine.ts";

export type Pt = readonly [number, number];

/**
 * Some of a figure's parts drawn as the figure has them, at its frame
 * and cut by its planes, with nothing before them.
 */
export interface Layer {
  readonly parts: readonly string[];
  /** Cut parts traced without their cut faces: only what lies behind. */
  readonly uncut?: readonly string[];
  /** One mesh alone of each of these parts, by its place among its own. */
  readonly mesh?: Readonly<Record<string, number>>;
}

/** What a motion is made from: its figure, and layers of it. */
export interface Still {
  readonly fig: FigureSide;
  readonly draw: (layer: Layer) => FigureSide;
  /** Which of the body's two it is, in a figure drawn for each. */
  readonly side?: "right" | "left";
}

const MOTIONS = {
  chambers_beat: chambersBeat,
  left_side_beat: leftSideBeat,
  chest_breath: chestBreath,
  gullet_swallow: gulletSwallow,
  nephron_urine: nephronUrine,
  stomach_digest: stomachDigest,
  acid_reflux: acidReflux,
  gut_microbiome: gutMicrobes,
  pulmonary_embolism: lungClot,
  stress_hormones: stressHormones,
  thyroid_hormones: thyroidHormones,
  eye_focus: eyeFocus,
  pupil_opens: pupilOpens,
  elbow_bend: elbowBend,
  elbow_muscles: elbowMuscles,
  knee_bend: kneeBend,
} satisfies Record<string, (still: Still) => FigureMotion>;

export type MotionName = keyof typeof MOTIONS;

export function motionOf(name: MotionName, still: Still): FigureMotion {
  return MOTIONS[name](still);
}

// ----- Warps -------------------------------------------------------------------

/** A list of points as a warp has them. */
const list = (pts: readonly Pt[]) =>
  encode(pts.map(([x, y]) => [x * FINE, y * FINE]));

/** A landmark, and where it is at a count. */
export interface Handle {
  readonly at: Pt;
  readonly to: (count: number) => Pt;
}

/** A warp by its handles, known at each of `keys` counts from 0 to `to`. */
export function warpBy(
  handles: readonly Handle[],
  to: number,
  keys: number,
): FigureWarp {
  return {
    at: list(handles.map((h) => h.at)),
    to: Array.from({ length: keys }, (_, i) =>
      list(handles.map((h) => h.to((to * i) / (keys - 1)))),
    ),
  };
}

/** A part as a layer draws it, as one piece. */
export function pieceOf(
  side: FigureSide,
  key: string,
  warp: number,
): MovingPiece {
  const p = side.parts.find((q) => q.key === key);
  if (p === undefined) {
    throw new Error(`the motion's layer draws no ${key}`);
  }
  return {
    warp,
    d: p.d,
    ...(p.shadow.length === 0 ? {} : { shadow: p.shadow }),
    ...(p.light.length === 0 ? {} : { light: p.light }),
    ...(p.section === undefined || p.section.length === 0
      ? {}
      : { section: p.section }),
  };
}

/** An outline with a point at least every `by` pixels. */
export const denser = (
  loop: readonly Pt[],
  by: number,
  stays?: (p: Pt) => boolean,
): Pt[] =>
  loop.flatMap((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    const n =
      stays?.(a) === true && stays(b)
        ? 1
        : Math.max(1, Math.ceil(dist(a, b) / by));
    return Array.from({ length: n }, (_, k) => mid(a, b, k / n));
  });

/**
 * A piece with a point at least every `by` pixels of its outlines: where
 * a straight edge has none, a warp has nothing there to bend. An edge
 * between two points that stay is left as it is.
 */
export function bendable(
  piece: MovingPiece,
  by: number,
  stays?: (p: Pt) => boolean,
): MovingPiece {
  const dense = (loops: readonly string[]) =>
    loops.map((enc) =>
      encode(
        denser(decodeLoop(enc) as Pt[], by, stays).map(
          ([x, y]): [number, number] => [x, y],
        ),
      ),
    );
  return {
    ...piece,
    d: dense(piece.d),
    ...(piece.shadow === undefined ? {} : { shadow: dense(piece.shadow) }),
    ...(piece.light === undefined ? {} : { light: dense(piece.light) }),
    ...(piece.section === undefined ? {} : { section: dense(piece.section) }),
  };
}

/** The handles that stand apart: two on one spot would pull two ways. */
export const apart = (handles: readonly Handle[], by: number): Handle[] =>
  handles.filter(
    (h, i) => !handles.slice(0, i).some((g) => dist(g.at, h.at) < by),
  );

/** The loops of a part that a test of one takes, in each of its layers. */
export function piecesWhere(
  side: FigureSide,
  key: string,
  takes: (loop: readonly Pt[]) => boolean,
): Omit<MovingPiece, "warp"> {
  const p = side.parts.find((q) => q.key === key)!;
  const of = (loops: readonly string[]) =>
    loops.filter((l) => takes(decodeLoop(l) as Pt[]));
  return { d: of(p.d), shadow: of(p.shadow), light: of(p.light) };
}

// ----- Outlines ----------------------------------------------------------------

export const add = (a: Pt, b: Pt, k = 1): Pt => [
  a[0] + k * b[0],
  a[1] + k * b[1],
];
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a: Pt, b: Pt, t = 0.5): Pt => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
export const unit = (a: Pt): Pt => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n];
};

/** Smoothly from 0 at `a` to 1 at `b`. */
export const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** A part's loops, of one of its layers. */
export function loopsOf(
  side: FigureSide,
  key: string,
  of: "d" | "section",
): Pt[][] {
  const p = side.parts.find((q) => q.key === key);
  return (p?.[of] ?? []).map((l) => decodeLoop(l) as Pt[]);
}

/** Whether a point lies within loops, a hole being a loop within one. */
export function within(loops: readonly (readonly Pt[])[], [x, y]: Pt): boolean {
  let odd = false;
  for (const l of loops) {
    for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
      const [ax, ay] = l[i]!;
      const [bx, by] = l[j]!;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
        odd = !odd;
      }
    }
  }
  return odd;
}

/** A loop's two points farthest apart. */
export function endsOf(loop: readonly Pt[]): readonly [Pt, Pt] {
  let best: readonly [Pt, Pt] = [loop[0]!, loop[0]!];
  for (const a of loop) {
    for (const b of loop) {
      if (dist(a, b) > dist(...best)) {
        best = [a, b];
      }
    }
  }
  return best;
}

/**
 * A strip's two ends, however it curls: the two points half its outline
 * apart from which its sides run closest together.
 */
export function endsOfStrip(loop: readonly Pt[]): readonly [Pt, Pt] {
  const N = 80;
  const lengths = loop.map((p, i) => dist(p, loop[(i + 1) % loop.length]!));
  const all = lengths.reduce((a, b) => a + b, 0);
  const round: Pt[] = [];
  let i = 0;
  let before = 0;
  for (let k = 0; k < N; k++) {
    const s = (all * k) / N;
    while (before + lengths[i]! < s) {
      before += lengths[i++]!;
    }
    round.push(
      mid(loop[i]!, loop[(i + 1) % loop.length]!, (s - before) / lengths[i]!),
    );
  }
  const apartAt = (k: number) => {
    let sum = 0;
    for (let j = 1; j < N / 2; j++) {
      sum += dist(round[(k + j) % N]!, round[(k - j + N) % N]!);
    }
    return sum;
  };
  let best = 0;
  for (let k = 1; k < N / 2; k++) {
    if (apartAt(k) < apartAt(best)) {
      best = k;
    }
  }
  return [round[best]!, round[best + N / 2]!];
}

/**
 * The runs of tissue along a ray out of a point, each where it starts
 * and ends, to `far`. A gap of a few pixels is none.
 */
export function runsAlong(
  tissue: (p: Pt) => boolean,
  from: Pt,
  way: Pt,
  far: number,
): (readonly [number, number])[] {
  const runs: [number, number][] = [];
  for (let r = 0; r < far; r++) {
    if (!tissue(add(from, way, r))) {
      continue;
    }
    const last = runs.at(-1);
    if (last !== undefined && r - last[1] < 10) {
      last[1] = r;
    } else {
      runs.push([r, r]);
    }
  }
  return runs.filter(([a, b]) => b - a > 3);
}
