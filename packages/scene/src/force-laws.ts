/**
 * How things move, worked out from Newton's laws in closed form: sliding
 * to a stop, pushed along, falling through air, pulled by the Earth from
 * a distance, shot sideways from high up, and brought to rest. Meters,
 * seconds, kilograms and newtons, but where it says kilometers.
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";

/** What a kilogram weighs on Earth, in newtons: standard gravity. */
export const G = 9.806_65;
/** The pull between two kilograms a meter apart, in newtons. */
export const BIG_G = 6.6743e-11;
/** The Earth: its mean radius in kilometers, and its pull, G times its mass, in cubic kilometers a second squared. */
export const EARTH = { radius: 6371, pull: 398_600, mass: 5.9722e24 } as const;

/** Something let go at a speed on a level surface: how far it has gone by a time, and how fast it still goes. */
export function slide(
  speed: number,
  friction: number,
  t: number,
): { readonly far: number; readonly fast: number } {
  const slows = friction * G;
  const stops = slows === 0 ? Infinity : speed / slows;
  const s = Math.min(t, stops);
  return { far: speed * s - (slows * s * s) / 2, fast: speed - slows * s };
}
/** How far something slides before it stops. */
export const stopsIn = (speed: number, friction: number): number =>
  (speed * speed) / (2 * friction * G);

/** Something pushed from rest by a steady force with nothing in its way. */
export function pushed(
  force: number,
  mass: number,
  t: number,
): { readonly gains: number; readonly far: number; readonly fast: number } {
  const gains = force / mass;
  return { gains, far: (gains * t * t) / 2, fast: gains * t };
}

/** The most a thing falls at: where the air's push, by its mass, its area, its shape and the air's density, is its weight. */
export const mostSpeed = (
  mass: number,
  area: number,
  shape: number,
  air = 1.217,
): number => Math.sqrt((2 * mass * G) / (air * shape * area));
/** Something falling from rest through air that pushes back as the square of its speed. With no most, there is no air. */
export function falling(
  most: number,
  t: number,
): { readonly far: number; readonly fast: number; readonly drag: number } {
  if (most === Infinity) {
    return { far: (G * t * t) / 2, fast: G * t, drag: 0 };
  }
  const u = (G * t) / most;
  const fast = most * libm.tanh(u);
  // The logarithm of cosh, written so that it holds when u is large.
  const far =
    ((most * most) / G) * (u + libm.log1p(libm.exp(-2 * u)) - libm.log(2));
  // As a share of its weight.
  return { far, fast, drag: (fast / most) * (fast / most) };
}
/** When something falling from rest through air has gone a distance. */
export function fallsBy(most: number, far: number): number {
  let [a, b] = [0, 1];
  while (falling(most, b).far < far) {
    b *= 2;
  }
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (falling(most, m).far < far) {
      a = m;
    } else {
      b = m;
    }
  }
  return b;
}

/** The Earth's pull at a height in kilometers, as a share of what it is on the ground. */
export const pullAt = (height: number): number => {
  const k = EARTH.radius / (EARTH.radius + height);
  return k * k;
};
/** The pull between two masses at a distance, in newtons. */
export const pullBetween = (a: number, b: number, apart: number): number =>
  (BIG_G * a * b) / (apart * apart);

/** How fast something must go sideways at a height to go around, in kilometers a second. */
export const aroundAt = (height: number): number =>
  Math.sqrt(EARTH.pull / (EARTH.radius + height));
/** How fast it must go never to come back. */
export const awayAt = (height: number): number => Math.SQRT2 * aroundAt(height);

/**
 * The path of something shot sideways at a height in kilometers and a
 * speed in kilometers a second, with no air: points from the middle of
 * the Earth, in kilometers, the first straight up, the way it goes to
 * the right. It is part of an ellipse, or past the speed of no return
 * of an open curve, to where it lands or comes around, or until it is
 * `out` kilometers off.
 */
export function shot(
  height: number,
  speed: number,
  out = 60_000,
): {
  readonly path: readonly Vec[];
  readonly ends: "lands" | "around" | "away";
  /** How far around the Earth it lands, in degrees. */
  readonly turns: number;
} {
  const start = EARTH.radius + height;
  const swing = start * speed;
  const p = (swing * swing) / EARTH.pull;
  // More than 0 when it starts at its nearest, and less at its farthest.
  const long = p / start - 1;
  const far = (a: number): number => p / (1 + long * libm.cos(a));
  const lands = long < 0 && p / (1 - long) < EARTH.radius;
  const away = long >= 1;
  const end = lands
    ? libm.acos((p / EARTH.radius - 1) / long)
    : away
      ? libm.acos((p / out - 1) / long)
      : 2 * Math.PI;
  const n = 120;
  return {
    path: Array.from({ length: n + 1 }, (_, i): Vec => {
      const a = (end * i) / n;
      const r = far(a);
      return [r * libm.sin(a), r * libm.cos(a)];
    }),
    ends: lands ? "lands" : away ? "away" : "around",
    turns: (end * 180) / Math.PI,
  };
}

/** What brings a mass from a speed to rest in a time: the force, and how far it goes while it stops. */
export const brought = (
  mass: number,
  speed: number,
  time: number,
): { readonly force: number; readonly far: number } => ({
  force: (mass * speed) / time,
  far: (speed * time) / 2,
});
