/**
 * The timing kit: what a mechanism's component needs to turn one
 * param into many coordinated motions. An engine, a clock or a loom
 * runs on a phase, the fraction of its cycle done, and each part acts
 * during its own window of that cycle. Sessions wrote these helpers by
 * hand in every such component; here they are once, small and pure,
 * so the same phase gives the same picture everywhere.
 */

import type { Ease } from "./beat.ts";
import type { Vec } from "./geometry.ts";
import { ease } from "./ease.ts";
import * as libm from "./libm.ts";

/** Holds `x` between `lo` and `hi`, 0 and 1 unless told otherwise. */
export function clamp(x: number, lo = 0, hi = 1): number {
  return Math.min(hi, Math.max(lo, x));
}

/** The number `t` of the way from `a` to `b`; not clamped. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Eases 0 to 1 with no speed at either end, flat outside 0..1. */
export function smoothstep(t: number): number {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
}

/**
 * Maps `x` from the range `a0..a1` onto `b0..b1`, held at the ends:
 * `remap(phase, 0.2, 0.5, 0, 90)` turns a part through 90 degrees while
 * the phase goes from 0.2 to 0.5, and leaves it at 0 before and 90 after.
 */
export function remap(
  x: number,
  a0: number,
  a1: number,
  b0 = 0,
  b1 = 1,
): number {
  if (a1 === a0) {
    return x < a0 ? b0 : b1;
  }
  return lerp(b0, b1, clamp((x - a0) / (a1 - a0)));
}

/**
 * A part's window of the cycle: 0 before phase `a`, rising to 1 by `b`
 * with the beat's easings ("smooth" by default, or "linear", "in",
 * "out", "snap"), and 1 after. `1 - window(ph, 0.8, 0.9)` falls instead.
 */
export function window(
  phase: number,
  a: number,
  b: number,
  easing: Ease = "smooth",
): number {
  if (b <= a) {
    return phase < a ? 0 : 1;
  }
  return ease(easing, (phase - a) / (b - a));
}

/**
 * How much a phase from `a` to `b` shows at `s`: 1 inside, 0 outside,
 * crossfading over `fade` centered on each end. Two phases that share
 * an end add up to 1 there, so one gives way to the next with neither
 * a moment where both are whole nor one where neither shows. An end
 * at -Infinity or Infinity is open: `between(s, -Infinity, 0.4)` is
 * whole from the start, where a phase from 0 would be half faded in.
 */
export function between(s: number, a: number, b: number, fade = 0.05): number {
  if (!(b > a)) {
    return 0;
  }
  const risen = (edge: number): number =>
    fade > 0 ? smoothstep((s - edge) / fade + 0.5) : s >= edge ? 1 : 0;
  return Math.max(0, risen(a) - risen(b));
}

/**
 * The phase within a cycle, in `[0, period)`: 3.25 turns is phase 0.25.
 * A value a hair below a whole number counts as the whole number, so
 * an animation that lands on 4 by summing steps reads phase 0, not 1.
 */
export function wrap(x: number, period = 1): number {
  const r = x - Math.floor(x / period) * period;
  return period - r < 1e-9 * Math.max(1, Math.abs(period)) ? 0 : r;
}

/**
 * A count of cycles split into the whole cycles done and the phase of
 * the one under way: `cycle(3.25)` is `{ n: 3, phase: 0.25 }`.
 */
export function cycle(
  x: number,
  period = 1,
): { readonly n: number; readonly phase: number } {
  const phase = wrap(x, period);
  return { n: Math.round((x - phase) / period), phase: phase / period };
}

/** A triangle wave of the phase: 0 at 0, 1 at 0.5, back to 0 at 1. */
export function triangle(phase: number): number {
  return 1 - Math.abs(1 - 2 * wrap(phase));
}

/** A square wave of the phase: 1 for the first `duty` of each cycle, else 0. */
export function square(phase: number, duty = 0.5): number {
  return wrap(phase) < duty ? 1 : 0;
}

/** The point at distance `r` and `degrees` counter-clockwise from +x. */
export function polar(r: number, degrees: number, center: Vec = [0, 0]): Vec {
  const a = (degrees * Math.PI) / 180;
  return [center[0] + r * libm.cos(a), center[1] + r * libm.sin(a)];
}
