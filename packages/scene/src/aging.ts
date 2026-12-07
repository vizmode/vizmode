/**
 * A person's age, continuous: Person's "age" as years, or the two words
 * it took before, "child" and "adult".
 *
 * The words keep their drawings exactly: "child" is the CHILD build and
 * "adult" the ADULT one, with no sign of age. A number reaches the same
 * two builds at 7 and from 18 to 30, so a story can move from "adult"
 * to 45 and back. Between them the figure grows: a toddler at 2 and
 * under, the child at 7, the grown body at 18. Past 30 it ages: the
 * hair grays at the temples and then all over, lines come to the face,
 * the hairline climbs, and from about 60 the body stoops and settles a
 * little shorter. Each sign is a number from 0 to 1 that rises
 * smoothly with the years, so a set from 20 to 45 that blends the age
 * draws every year between.
 */

import type { BipedBuild, Facing, Joint } from "./biped.ts";
import { ADULT, CHILD } from "./biped.ts";
import { clamp, smoothstep } from "./kit.ts";

/** Person's "age": a word, or years. */
export type Age = "adult" | "child" | number;

/** The years each word stands for, where a blend to or from it starts. */
export const AGE_YEARS: Readonly<Record<"adult" | "child", number>> = {
  child: 7,
  adult: 30,
};

/** The oldest age drawn; older ones draw as this. */
export const OLDEST = 100;

/** The most years "age" takes. */
export const MOST_YEARS = 120;

/** A toddler: a large head on a short, round body. */
const TODDLER: BipedBuild = {
  r: 0.27,
  neck: 0.03,
  shoulders: 0.44,
  shoulderX: 0.17,
  torsoW: 0.5,
  torsoLow: 0.06,
  hipX: 0.1,
  upper: 0.24,
  fore: 0.21,
  armW: 0.13,
  hand: 0.072,
  thigh: 0.26,
  shin: 0.22,
  legW: 0.17,
  footX: 0.1,
  footY: 0.06,
  half: 0.45,
};

/** What age does to a figure, each 0 at its youngest. */
export interface Aging {
  readonly years: number;
  readonly build: BipedBuild;
  /** Gray at the temples, 0 to 1. */
  readonly temples: number;
  /** The whole head of hair gray, 0 to 1, and then white. */
  readonly gray: number;
  readonly white: number;
  /** Lines on the face, 0 to 1. */
  readonly lines: number;
  /** How far the hairline has climbed, 0 to 1. */
  readonly recede: number;
  /** How bent the back is, 0 to 1. */
  readonly stoop: number;
}

const NONE = {
  temples: 0,
  gray: 0,
  white: 0,
  lines: 0,
  recede: 0,
  stoop: 0,
} as const;

/** The years an age stands for. */
export function yearsOf(age: Age): number {
  return typeof age === "number" ? age : AGE_YEARS[age];
}

/** `t` of the way from one build to another, each measure mixed. */
function mixBuild(a: BipedBuild, b: BipedBuild, t: number): BipedBuild {
  const out: Record<string, number> = {};
  for (const k of Object.keys(a) as (keyof BipedBuild)[]) {
    out[k] = a[k] + (b[k] - a[k]) * t;
  }
  return out as unknown as BipedBuild;
}

/** Smoothly 0 at `from` years and 1 at `to`. */
function ramp(years: number, from: number, to: number): number {
  return smoothstep((years - from) / (to - from));
}

/**
 * What an age does to a figure. The words, and the years that match
 * them, give their builds as they are, untouched, so every figure drawn
 * before age was a number draws the same.
 */
export function aging(age: Age): Aging {
  if (age === "adult") {
    return { years: AGE_YEARS.adult, build: ADULT, ...NONE };
  }
  if (age === "child") {
    return { years: AGE_YEARS.child, build: CHILD, ...NONE };
  }
  const years = clamp(age, 0, OLDEST);
  if (years === AGE_YEARS.child) {
    return { years, build: CHILD, ...NONE };
  }
  if (years < AGE_YEARS.child) {
    const t = clamp((years - 2) / (AGE_YEARS.child - 2));
    return { years, build: mixBuild(TODDLER, CHILD, t), ...NONE };
  }
  if (years < 18) {
    // Growing: slowly at first, then the spurt of the early teens.
    const t = smoothstep((years - AGE_YEARS.child) / (18 - AGE_YEARS.child));
    return { years, build: mixBuild(CHILD, ADULT, t), ...NONE };
  }
  if (years <= AGE_YEARS.adult) {
    return { years, build: ADULT, ...NONE };
  }
  const stoop = ramp(years, 58, 92);
  // Settling: the back curls and the neck sinks into the shoulders, so
  // the figure stands a little shorter, and broadens a touch at middle
  // age. These are small; the stoop itself is a pose (stoopJoints).
  const settle = ramp(years, 40, 62);
  const build: BipedBuild = {
    ...ADULT,
    neck: ADULT.neck * (1 - 0.7 * stoop),
    shoulders: ADULT.shoulders * (1 - 0.06 * stoop),
    torsoW: ADULT.torsoW * (1 + 0.04 * settle),
    thigh: ADULT.thigh * (1 - 0.02 * stoop),
    shin: ADULT.shin * (1 - 0.02 * stoop),
  };
  return {
    years,
    build,
    temples: ramp(years, 32, 50),
    gray: ramp(years, 46, 72),
    white: ramp(years, 72, 92),
    lines: ramp(years, 35, 74),
    recede: ramp(years, 50, 86),
    stoop,
  };
}

/**
 * The years `t` of the way between two ages, as a set blends them. An
 * age that does not change stays as it is, word or number, so the
 * words keep their exact drawings.
 */
export function ageBetween(from: Age, to: Age, t: number): Age {
  if (from === to) {
    return to;
  }
  if (t >= 1) {
    return to;
  }
  if (t <= 0) {
    return from;
  }
  const a = yearsOf(from);
  return a + (yearsOf(to) - a) * t;
}

/**
 * How much of its stoop a figure shows in a pose: all of it standing,
 * some of it sitting or kneeling, none lying on its back.
 */
const STOOP_IN: Readonly<Record<string, number>> = {
  sit: 0.6,
  ride: 0.5,
  kneel: 0.5,
  crouch: 0.3,
  lie: 0,
};

/**
 * A stoop as degrees on the joints, `stoop` from 0 to 1 and `pose` the
 * one the figure is carried into by `amount`. In profile the back bends
 * forward, the head tips back up to look ahead, the arms hang a little
 * forward and the knees give. Facing the viewer a bend forward would
 * show as a lean to one side, so there it shows in the build, as a
 * shorter neck and back, and in the knees, foreshortened (`stoopShort`).
 */
export function stoopJoints(
  stoop: number,
  facing: Facing,
  pose: string,
  amount: number,
): Partial<Record<Joint, number>> {
  const s = stoop * (1 + amount * ((STOOP_IN[pose] ?? 1) - 1));
  if (s === 0 || facing === "front") {
    return {};
  }
  // Facing right, forward is clockwise for the back and the head, and
  // positive for the limbs of the picture's right, negative for its
  // left's. The near arm (the left bones, drawn over the body) is turned
  // back against the bend, so it hangs straight down from its shoulder;
  // the far one, drawn behind, mostly stays along the body's front, so
  // it never swings out from it. Both elbows give a little.
  const right: Partial<Record<Joint, number>> = {
    lean: -13 * s,
    head: 10 * s,
    armL: -13 * s,
    armR: 4 * s,
    elbowR: 10 * s,
    elbowL: -10 * s,
    legR: 9 * s,
    kneeR: -15 * s,
    legL: -9 * s,
    kneeL: 15 * s,
  };
  if (facing === "right") {
    return right;
  }
  const left: Partial<Record<Joint, number>> = {};
  for (const [k, v] of Object.entries(right) as [Joint, number][]) {
    const swapped = k.endsWith("L")
      ? (`${k.slice(0, -1)}R` as Joint)
      : k.endsWith("R")
        ? (`${k.slice(0, -1)}L` as Joint)
        : k;
    left[swapped] = k === "head" || k === "lean" ? -v : v;
  }
  return left;
}

/**
 * Facing the viewer, how short the thighs look as the knees give with
 * a stoop, from 1.
 */
export function stoopShort(stoop: number, facing: Facing): number {
  return facing === "front" ? 1 - 0.05 * stoop : 1;
}
