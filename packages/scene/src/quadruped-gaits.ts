/**
 * The gaits of a modeled four-legged body (quadruped-modeled.ts), its
 * fast ones and its walk: when each foot is on the ground, how the body
 * heaves and pitches over them, and how far the back bends, as shares of
 * one stride. Each is a gait any build can take, and reads the build's
 * own size.
 *
 * The orders of the feet, which flights a stride has, and how long a
 * foot is down are read from studies of the animals themselves, named
 * beside each (sources.ts); notebooks/assets.md says which numbers are
 * measured and which were judged by looking.
 *
 * A stride is one count, and every motion here is periodic in it, so a
 * whole count draws exactly what none does.
 */

import type { Vec } from "./geometry.ts";
import { lerp, smoothstep, wrap } from "./kit.ts";
import * as libm from "./libm.ts";

/** The gaits that swing the body as well as the legs. */
export const FAST_GAITS = [
  "gallop",
  "rotary",
  "bound",
  "hop",
  "singlefoot",
] as const;

export type FastGait = (typeof FAST_GAITS)[number];

export function isFastGait(name: string | undefined): name is FastGait {
  return (FAST_GAITS as readonly (string | undefined)[]).includes(name);
}

type Foot = "pawFront" | "pawBack" | "pawFrontFar" | "pawBackFar";

/** When a foot comes down, and how long it stays, as shares of a stride. */
interface Footfall {
  readonly down: number;
  readonly duty: number;
}

/** A swing about a mean, highest at `at`, `times` a stride. */
interface Wave {
  readonly at: number;
  readonly by: number;
  readonly times?: number;
}

interface Gait {
  readonly falls: Readonly<Record<Foot, Footfall>>;
  /** The ground one stride covers, over the height of the legs. */
  readonly covers: number;
  /** The shoulder's and hip's mean heights, over the height of the legs. */
  readonly shoulder: number;
  readonly hip: number;
  /** The body's rise and fall, over the height of the legs. */
  readonly heave: readonly Wave[];
  /** The shoulders' rise against the hips', the same way. */
  readonly pitch: Wave;
  /**
   * The bend of the back, in radians from its middle to each end: above
   * 0 arched with the legs gathered, below 0 hollowed and stretched.
   */
  readonly flex: Wave & { readonly mean: number };
  /** The share the trunk lengthens by, and thins, from its length at rest. */
  readonly stretch: Wave;
  /** How high a fore and a hind foot swing, over the height of the legs. */
  readonly lift: readonly [fore: number, hind: number];
  /** Degrees the neck is let down ahead, and tail and ears stream behind. */
  readonly neck: number;
  readonly stream: number;
  readonly ears: number;
  /** Where in the stride the pose is held, and a leap from rest begins. */
  readonly held: number;
  readonly from: number;
}

const GAITS: Readonly<Record<FastGait, Gait>> = {
  // Near hind, far hind, near fore, far fore, then one flight with the
  // legs gathered under (Bertram and Gutmann 2009, the horse's); a foot
  // down for 29% of the stride (Biancardi and Minetti 2012). The back
  // hardly bends.
  gallop: {
    falls: {
      pawBack: { down: 0, duty: 0.29 },
      pawBackFar: { down: 0.13, duty: 0.29 },
      pawFront: { down: 0.34, duty: 0.29 },
      pawFrontFar: { down: 0.5, duty: 0.29 },
    },
    covers: 2.35,
    shoulder: 0.685,
    hip: 0.69,
    heave: [{ at: 0.9, by: 0.045 }],
    pitch: { at: 0.14, by: 0.035 },
    flex: { at: 0.9, mean: 0.02, by: 0.06 },
    stretch: { at: 0.4, by: 0.02 },
    lift: [0.3, 0.12],
    neck: 20,
    stream: 72,
    ears: 14,
    held: 0.36,
    from: 0.2,
  },
  // Near fore, far fore, a flight gathered under an arched back, far
  // hind, near hind, and a flight at full stretch. The times are those
  // measured of galloping cheetahs (Ichikawa and others 2018).
  rotary: {
    falls: {
      pawFront: { down: 0, duty: 0.19 },
      pawFrontFar: { down: 0.135, duty: 0.2 },
      pawBackFar: { down: 0.5, duty: 0.22 },
      pawBack: { down: 0.63, duty: 0.21 },
    },
    covers: 3.3,
    shoulder: 0.675,
    hip: 0.675,
    heave: [{ at: 0.415, by: 0.04, times: 2 }],
    pitch: { at: 0.72, by: 0.035 },
    flex: { at: 0.43, mean: 0.06, by: 0.18 },
    stretch: { at: 0.93, by: 0.09 },
    lift: [0.3, 0.15],
    neck: 24,
    stream: 40,
    ears: 16,
    held: 0.915,
    from: 0.67,
  },
  // Both hind feet, a flight, both forefeet, and the hind again as they
  // leave (Bellardita and Kiehn 2015, the mouse's).
  bound: {
    falls: {
      pawBack: { down: 0, duty: 0.34 },
      pawBackFar: { down: 0, duty: 0.34 },
      pawFront: { down: 0.66, duty: 0.34 },
      pawFrontFar: { down: 0.66, duty: 0.34 },
    },
    covers: 2.5,
    shoulder: 0.6,
    hip: 0.64,
    heave: [{ at: 0.49, by: 0.12 }],
    pitch: { at: 0.28, by: 0.08 },
    flex: { at: 0.99, mean: 0.06, by: 0.2 },
    stretch: { at: 0.49, by: 0.09 },
    lift: [0.24, 0.28],
    neck: 10,
    stream: 24,
    ears: 14,
    held: 0.47,
    from: 0.17,
  },
  // The half bound: the forefeet one just after the other, a flight
  // gathered, and both hind feet down together past where they stood,
  // then the leap (Bertram and Gutmann 2009, the rabbit's).
  hop: {
    falls: {
      pawFront: { down: 0, duty: 0.2 },
      pawFrontFar: { down: 0.09, duty: 0.2 },
      pawBack: { down: 0.48, duty: 0.27 },
      pawBackFar: { down: 0.48, duty: 0.27 },
    },
    covers: 3.1,
    shoulder: 0.62,
    hip: 0.64,
    heave: [
      { at: 0.86, by: 0.12 },
      { at: 0.38, by: 0.07, times: 2 },
    ],
    pitch: { at: 0.7, by: 0.15 },
    flex: { at: 0.41, mean: 0.12, by: 0.26 },
    stretch: { at: 0.9, by: 0.13 },
    lift: [0.24, 0.32],
    neck: 4,
    stream: 10,
    ears: 34,
    held: 0.88,
    from: 0.6,
  },
  // A walk's order at speed, the feet a quarter of a stride apart: near
  // hind, near fore, far hind, far fore. The forefeet stay down longer,
  // so the hindquarters leave the ground and the whole body never does
  // (Hutchinson and others 2006, the elephant's).
  singlefoot: {
    falls: {
      pawBack: { down: 0, duty: 0.44 },
      pawFront: { down: 0.25, duty: 0.52 },
      pawBackFar: { down: 0.5, duty: 0.44 },
      pawFrontFar: { down: 0.75, duty: 0.52 },
    },
    covers: 1.12,
    shoulder: 0.72,
    hip: 0.73,
    heave: [{ at: 0.47, by: 0.012, times: 2 }],
    pitch: { at: 0.1, by: 0.008, times: 2 },
    flex: { at: 0, mean: 0, by: 0 },
    stretch: { at: 0, by: 0 },
    lift: [0.15, 0.14],
    neck: 4,
    stream: 26,
    ears: 0,
    held: 0.36,
    from: 0.1,
  },
};

/** How much longer the legs of a low body are unfolded than tucked. */
const UNFOLDED = { fore: 1.65, hind: 1.95, tall: 1.5 } as const;

/** How much of a stride a leap from rest takes to leave it or settle. */
const SETTLE = 0.16;

function swung(w: Wave, phase: number): number {
  return w.by * libm.cos(2 * Math.PI * (w.times ?? 1) * (phase - w.at));
}

/** A body under way in a fast gait, read by the skeleton. */
export interface Strides {
  /** How far into the gait it is, 0 at rest to 1. */
  readonly t: number;
  /** How the legs lengthen: more than 1 as a low body's unfold. */
  readonly unfoldFore: number;
  readonly unfoldHind: number;
  /** The shoulder's and the hip's heights over the build's own. */
  readonly shoulder: number;
  readonly hip: number;
  readonly flex: number;
  readonly stretch: number;
  readonly neck: number;
  readonly stream: number;
  readonly ears: number;
  /**
   * A foot against the ground below its leg's root, over the height of
   * the legs: how far ahead of it, and how high.
   */
  readonly foot: (foot: Foot) => Vec;
}

/**
 * A body at a count of strides: `running` is how far it is in the pose of
 * a run, whose strides flow one into the next. From any other pose each
 * count is one leap, out of that pose and back into it. Null where
 * nothing moves.
 */
export function stridesOf(
  name: FastGait,
  count: number,
  running: number,
  low: boolean,
): Strides | null {
  const g = GAITS[name];
  const p = wrap(count);
  const leapt = smoothstep(p / SETTLE) * smoothstep((1 - p) / SETTLE);
  const t = lerp(leapt, 1, running);
  if (t === 0) {
    return null;
  }
  const phase = wrap(p + lerp(g.from, g.held, running));
  const tall = low ? UNFOLDED.tall : 1;
  const heave = g.heave.reduce((sum, w) => sum + swung(w, phase), 0);
  const pitch = swung(g.pitch, phase);
  return {
    t,
    unfoldFore: lerp(1, low ? UNFOLDED.fore : 1, t),
    unfoldHind: lerp(1, low ? UNFOLDED.hind : 1, t),
    shoulder: tall * (g.shoulder + heave + pitch),
    hip: tall * (g.hip + heave - pitch),
    flex: t * (g.flex.mean + swung(g.flex, phase)),
    stretch: t * swung(g.stretch, phase),
    neck: t * g.neck,
    ears: t * g.ears,
    stream: t * (g.stream + 0.16 * g.stream * libm.cos(2 * Math.PI * phase)),
    foot: (foot) => {
      const { down, duty } = g.falls[foot];
      const fore = foot === "pawFront" || foot === "pawFrontFar";
      const [x, y] = stepped(
        wrap(phase - down),
        duty,
        g.covers * duty,
        g.lift[fore ? 0 : 1],
      );
      return [tall * x, tall * y];
    },
  };
}

/**
 * A foot `s` of a stride after it came down: carried back under the body
 * at the pace the ground passes, then swung ahead through the air, still
 * moving back as it leaves the ground and again as it meets it.
 */
function stepped(s: number, duty: number, span: number, lift: number): Vec {
  if (s <= duty) {
    return [span * (0.5 - s / duty), 0];
  }
  const u = (s - duty) / (1 - duty);
  // Most of the ground's pace: the foot trails on behind as it leaves,
  // and reaches past where it will land.
  const m = -0.58 * span * ((1 - duty) / duty);
  const u2 = u * u;
  const u3 = u2 * u;
  // Lingering behind, then across under the body, then held out ahead.
  const x =
    span * (smoothstep(smoothstep(u)) - 0.5) +
    m * (u3 - 2 * u2 + u) +
    m * (u3 - u2);
  return [x, lift * libm.sin(Math.PI * u)];
}

/**
 * A four-legged walk, told by its two measures: `lag`, the share of a
 * stride by which a forefoot lands after the hind foot of its own side,
 * and `down`, the share each foot stays on the ground. The feet land
 * near hind, near fore, far hind, far fore. At a lag of a quarter they
 * land evenly, one at a time; the smaller the lag, the more the two legs
 * of a side swing together, and at none it would be a pace. At a half the
 * two on a diagonal land together, as a mole's do.
 */
export interface Walk {
  readonly lag: number;
  readonly down: number;
}

/** The walk of a body given none of its own. */
export const PLAIN_WALK: Walk = { lag: 0.25, down: 0.65 };

const WALK = {
  /**
   * The ground a foot passes back over while it is down, over the height
   * of the legs: a walk whose feet stay down longer covers less a stride.
   */
  span: 0.55,
  /** The shoulder's and the hip's mean heights, low enough to reach. */
  shoulder: 0.734,
  hip: 0.752,
  /** Each end of the body rises over its own foot as it passes under. */
  rise: 0.011,
  lift: [0.13, 0.1],
  /** Degrees the head nods, down as each forefoot lands. */
  nod: 1.6,
} as const;

/** The feet of a walk: the forefeet stay down a little longer. */
export function walkFalls(walk: Walk): Readonly<Record<Foot, Footfall>> {
  const hind = walk.down * 0.97;
  const fore = walk.down * 1.03;
  return {
    pawBack: { down: 0, duty: hind },
    pawFront: { down: walk.lag, duty: fore },
    pawBackFar: { down: 0.5, duty: hind },
    pawFrontFar: { down: 0.5 + walk.lag, duty: fore },
  };
}

/**
 * A body walking at a count of strides, `t` of the way from standing.
 * At a whole count its feet are the most on the ground: a forefoot just
 * down or about to be, the far hind about to leave.
 */
export function walkingOf(walk: Walk, count: number, t: number): Strides {
  const falls = walkFalls(walk);
  const { duty: hindDuty } = falls.pawBack;
  const { duty: foreDuty } = falls.pawFront;
  const phase = wrap(wrap(count) + Math.min(walk.lag, hindDuty - 0.5));
  // Twice a stride, once for each foot of the pair.
  const over = (at: number): number => libm.cos(4 * Math.PI * (phase - at));
  return {
    t,
    unfoldFore: 1,
    unfoldHind: 1,
    shoulder: WALK.shoulder + WALK.rise * over(walk.lag + foreDuty / 2),
    hip: WALK.hip + WALK.rise * over(hindDuty / 2),
    flex: 0,
    stretch: 0,
    neck: t * WALK.nod * over(walk.lag),
    stream: 0,
    ears: 0,
    foot: (foot) => {
      const { down, duty } = falls[foot];
      const fore = foot === "pawFront" || foot === "pawFrontFar";
      return stepped(
        wrap(phase - down),
        duty,
        (WALK.span * duty) / foreDuty,
        WALK.lift[fore ? 0 : 1],
      );
    },
  };
}

/** The feet on the ground at a phase of a gait: for the tests' eyes. */
export function footfalls(
  name: FastGait,
): Readonly<Record<Foot, { readonly down: number; readonly duty: number }>> {
  return GAITS[name].falls;
}

/** The ground a stride covers, over the height of the legs (of a low body, unfolded). */
export function strideCovers(name: FastGait, low: boolean): number {
  return GAITS[name].covers * (low ? UNFOLDED.tall : 1);
}
