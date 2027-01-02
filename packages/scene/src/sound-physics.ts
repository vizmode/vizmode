/**
 * What sound does, worked out (notebooks/assets.md, "Sound and waves"): how
 * fast it goes and how far air moves in it, what decibels count, a string's
 * shapes and how notes are made of them, resonance, the Doppler effect, and
 * the way water moves under a wave. sound-waves.ts draws from here.
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";

const TAU = 2 * Math.PI;

// ----- How fast ---------------------------------------------------------------------------------------------------

/**
 * How fast sound goes in dry air at so many degrees Celsius, in meters a
 * second: from how springy air is (1.4 times its pressure) and how heavy.
 */
export const inAir = (celsius: number): number =>
  Math.sqrt((1.4 * 8.314462618 * (celsius + 273.15)) / 0.0289652);
/** At 20 °C, in meters a second: air, water (NIST), and a common steel (Evident's tables for steel 1020). */
export const SPEEDS = { air: inAir(20), water: 1482.3, steel: 5890 } as const;
/** How heavy a cubic meter of each is, in kilograms. */
export const HEAVY = { air: 1.204, water: 998.2, steel: 7850 } as const;
/** How hard each is to squeeze, in pascals: its weight times its speed squared. */
export const stiff = (what: keyof typeof SPEEDS): number =>
  HEAVY[what] * SPEEDS[what] * SPEEDS[what];

// ----- How loud ---------------------------------------------------------------------------------------------------

/** The faintest sound most young people hear, in pascals: 0 decibels. */
export const FAINTEST = 20e-6;
/** How far a sound of so many decibels pushes air from its usual pressure, in pascals. */
export const pushOf = (decibels: number): number =>
  FAINTEST * libm.pow(10, decibels / 20);
/** How many times the energy a sound so many decibels louder carries. */
export const energyOf = (louder: number): number => libm.pow(10, louder / 10);
/** How far a bit of air goes to each side in a sound, in meters. */
export const swingOf = (decibels: number, hertz: number): number =>
  (pushOf(decibels) * Math.SQRT2) / (HEAVY.air * SPEEDS.air * TAU * hertz);
/**
 * How long a week is safe at a loudness, in hours, by the World Health
 * Organization: 40 hours at 80 decibels, and half as long for each 3 more.
 */
export const safeHours = (decibels: number): number =>
  40 / libm.pow(2, (decibels - 80) / 3);

// ----- Waves in air -----------------------------------------------------------------------------------------------

/** A wave going right: how long it is, how far it moves each bit, and where it starts. */
export interface Wave {
  readonly from: number;
  readonly long: number;
  readonly swing: number;
}
/** How much of its swing a wave has at a place, as it arrives there. */
const arrived = (w: Wave, x: number, turns: number): number => {
  const into = (turns - (x - w.from) / w.long) * 2;
  const t = Math.max(0, Math.min(1, into));
  return t * t * (3 - 2 * t);
};
/** How far the bit of air whose place is `x` is from it, after so many turns of the wave. */
export const movedAt = (w: Wave, x: number, turns: number): number =>
  w.swing *
  arrived(w, x, turns) *
  libm.sin(TAU * (turns - (x - w.from) / w.long));
/** How squeezed the air is there, from -1 to 1: most where each bit is in the middle of its way forward. */
export const squeezedAt = (w: Wave, x: number, turns: number): number =>
  arrived(w, x, turns) * libm.cos(TAU * (turns - (x - w.from) / w.long));

// ----- Strings and notes ------------------------------------------------------------------------------------------

/** One of a string's own shapes, `n` halves of a wave along it, at a place from 0 to 1 and a time in its own turns. */
export const shapeOf = (n: number, along: number, turns: number): number =>
  libm.sin(n * Math.PI * along) * libm.cos(TAU * turns);
/**
 * How strong each overtone of the same A is, and where in its turn it
 * starts, measured here from two recordings of the University of Iowa: a
 * violin bowed on its D string and a flute, both loud and without vibrato.
 */
export const VIOLIN = [
  [1, 0.0],
  [0.805, 5.59],
  [0.371, 1.29],
  [0.584, 3.88],
  [0.334, 4.26],
  [0.269, 3.99],
  [0.215, 0.05],
  [0.181, 1.1],
  [0.35, 3.17],
  [0.206, 3.11],
  [0.082, 0.14],
  [0.019, 1.35],
] as const;
export const FLUTE = [
  [0.557, 0.0],
  [1, 6.25],
  [0.659, 3.93],
  [0.098, 3.84],
  [0.024, 2.14],
  [0.148, 0.27],
  [0.013, 1.29],
  [0.002, 1.63],
  [0.01, 3.83],
  [0.007, 4.52],
  [0.002, 2.62],
  [0.004, 1.7],
] as const;
/** What overtones make together, over turns of the lowest. */
export const together = (
  parts: readonly (readonly [much: number, start: number])[],
  turns: number,
): number =>
  parts.reduce(
    (sum, [much, start], i) =>
      sum + much * libm.sin(TAU * (i + 1) * turns + start),
    0,
  );

// ----- Resonance --------------------------------------------------------------------------------------------------

/**
 * How high a swing goes after each push, in the height of one push, when it
 * is pushed once every `every` of its own swings and keeps `keeps` of its
 * height from one swing to the next.
 */
export function swingUp(
  pushes: number,
  every: number,
  keeps = 0.9,
): readonly number[] {
  let [x, y] = [0, 0];
  const kept = libm.pow(keeps, every);
  const [c, s] = [libm.cos(TAU * every), libm.sin(TAU * every)];
  return Array.from({ length: pushes }, () => {
    [x, y] = [kept * (x * c - y * s) + 1, kept * (x * s + y * c)];
    return Math.hypot(x, y);
  });
}

// ----- A sound that moves -----------------------------------------------------------------------------------------

/** How many times as often its crests reach you, from a thing that goes at `speed`, when the way to you is at an angle whose cosine is `toward`. */
export const shiftOf = (speed: number, toward: number): number =>
  1 / (1 - (speed / SPEEDS.air) * toward);
/**
 * What is heard at a moment beside a straight road, `aside` meters from it,
 * when something passes at `speed` and is nearest at 0 seconds. The sound
 * heard now left it earlier, and how much earlier is worked out.
 */
export function heardAt(seconds: number, speed: number, aside: number): number {
  const c = SPEEDS.air;
  // When it left: c (now - then) is how far it was then.
  const [a, b, d] = [
    c * c - speed * speed,
    c * c * seconds,
    c * c * seconds * seconds - aside * aside,
  ];
  const then = (b - Math.sqrt(b * b - a * d)) / a;
  const far = Math.hypot(speed * then, aside);
  return shiftOf(speed, (-speed * then) / far);
}

// ----- Water ------------------------------------------------------------------------------------------------------

/**
 * Where a bit of water is under a wave going right over deep water, when
 * its place at rest is `x` along and `deep` below the surface: it goes
 * around a circle, and the deeper, the smaller.
 */
export function waterAt(
  [x, deep]: Vec,
  long: number,
  high: number,
  turns: number,
): Vec {
  const k = TAU / long;
  const r = high * libm.exp(-k * deep);
  const a = k * x - TAU * turns;
  return [x - r * libm.sin(a), -deep + r * libm.cos(a)];
}
