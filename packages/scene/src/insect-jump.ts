/**
 * A jumping insect's hind legs, and the jump (notebooks/assets.md, "Jumpers
 * and singers").
 *
 * No muscle shortens fast enough to throw an insect as far as a locust or a
 * flea goes. It bends its legs, holds them shut, and pulls against a spring
 * for a long while; then it lets go, and the spring straightens the legs
 * all at once. Where the spring is and what it straightens are the two
 * kinds: at the knee, or over the hip.
 */

import { cycle, clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";

export const JUMPERS = ["knee", "hip"] as const;
export type Jumper = (typeof JUMPERS)[number];

/** A jump's moments, of a count from 0 to 1. */
const BENT = 0.14;
const RELEASE = 0.5;
const OFF = 0.56;
const DOWN = 0.88;

/** Where a jump is, each part of it a share. */
export interface Jump {
  /** The hind legs folded, from standing: 1 shut. */
  readonly bent: number;
  /** The spring drawn, slowly, while the legs are held: 1 ready. */
  readonly load: number;
  /** The legs straightened by it: 1 as the feet leave the ground. */
  readonly push: number;
  /** The way through the air, from leaving the ground to landing. */
  readonly air: number;
  /** The legs taking up the landing: 1 at its deepest. */
  readonly landing: number;
  /** The way from landing back to standing. */
  readonly settled: number;
}

export const STANDING: Jump = {
  bent: 0,
  load: 0,
  push: 0,
  air: 0,
  landing: 0,
  settled: 1,
};

/** A count of jumps as where the jump is; every whole count stands. */
export function jumpAt(hops: number): Jump {
  const p = cycle(hops).phase;
  if (p === 0) {
    return STANDING;
  }
  const push = clamp((p - RELEASE) / (OFF - RELEASE));
  const settle = clamp((p - DOWN) / (1 - DOWN));
  return {
    bent: p < OFF ? smoothstep(p / BENT) : 0,
    // Let go all at once: gone by the time the legs are half straight.
    load:
      p < RELEASE
        ? smoothstep((p - BENT) / (RELEASE - BENT - 0.04))
        : clamp(1 - 2 * push),
    // A spring pushes hardest at first, so speed builds through the push.
    push: p < OFF ? push * push : 1,
    air: clamp((p - OFF) / (DOWN - OFF)),
    landing: p < DOWN ? 0 : libm.sin(Math.PI * smoothstep(settle)),
    settled: p < DOWN ? 0 : settle,
  };
}

/** A jump's counts at its extremes, for a box that holds all of it. */
export const JUMP_MOMENTS = [
  BENT,
  RELEASE,
  0.53,
  OFF,
  0.6,
  0.66,
  0.72,
  0.78,
  0.84,
  DOWN,
  0.94,
] as const;

/** How high the body is above where it stands, `off` as the feet leave. */
export function liftAt(j: Jump, off: number, rise: number): number {
  return j.air === 0
    ? off * j.push
    : off * (1 - j.air) + 4 * rise * j.air * (1 - j.air);
}

/** The body's pitch through a jump, in degrees, more than 0 its front up. */
export function pitchAt(j: Jump): number {
  if (j === STANDING) {
    return 0;
  }
  if (j.air === 0) {
    return 8 * j.bent + 20 * j.push;
  }
  return j.air < 1
    ? lerp(28, -10, smoothstep(j.air))
    : -10 * (1 - smoothstep(j.settled));
}

/** How far the hind legs are straightened back: in the push, then trailing. */
export function thrownAt(j: Jump): number {
  return j.air === 0
    ? j.push
    : j.air < 1
      ? 1 - smoothstep((j.air - 0.15) / 0.7)
      : 0;
}

/** How many strokes of the legs one chirp is. */
const STROKES = 4;

/** A count of chirps as how far the legs are raised to sing, and their stroke. */
export function chirpAt(chirps: number): {
  readonly raised: number;
  /** The thigh's stroke along the wing, -1 to 1. */
  readonly stroke: number;
} {
  const p = cycle(chirps).phase;
  const raised = smoothstep(p / 0.14) * smoothstep((1 - p) / 0.14);
  const t = clamp((p - 0.12) / 0.76);
  return { raised, stroke: raised * libm.sin(2 * Math.PI * STROKES * t) };
}

/** Half the thigh's depth along it, a share of its length: a locust's club. */
export function thigh(u: number): number {
  const full = [
    [0, 0.055],
    [0.1, 0.1],
    [0.28, 0.12],
    [0.55, 0.088],
    [0.8, 0.044],
    [0.92, 0.036],
    [1, 0.046],
  ] as const;
  for (let i = 1; i < full.length; i++) {
    const [a, z] = [full[i - 1]!, full[i]!];
    if (u <= z[0]) {
      return lerp(a[1], z[1], smoothstep((u - a[0]) / (z[0] - a[0])));
    }
  }
  return full.at(-1)![1];
}
