/**
 * The arithmetic of motion over a change's span: where an animated
 * value is part-way through, how far a clock with a changing rate has
 * counted, and how a shake or a flash rises and dies away.
 *
 * Everything here is a pure function of time, so a frame stays a pure
 * function of its chapter and its moment, and seeking, playing and
 * exporting agree.
 */

import type { Ease, ParamMove } from "./beat.ts";
import { animateTargets } from "./beat.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./geometry.ts";
import type { ScheduledChange } from "./schedule.ts";
import { ease } from "./ease.ts";
import * as libm from "./libm.ts";

/**
 * The value an animate gives its param at time `t`, from `from`, the
 * value before it. Through several values, each stage eases from the
 * value before to its own; there and back, each swing eases out and
 * home again; otherwise it eases from `from` to "to" over its span.
 */
export function animateValue(
  step: ParamMove,
  s: ScheduledChange,
  from: number,
  t: number,
): number {
  const kind = s.cue.ease;
  if (typeof step.to === "object" && s.stages !== undefined) {
    const values = step.to;
    let value = from;
    for (const [k, stage] of s.stages.entries()) {
      if (t < stage.start) {
        break;
      }
      const raw = (t - stage.start) / Math.max(1e-6, stage.end - stage.start);
      value = lerp(value, values[k]!, ease(kind, raw));
    }
    return value;
  }
  const to = step.to as number;
  const raw = (t - s.start) / Math.max(1e-6, s.end - s.start);
  if (s.cue.times !== undefined) {
    return lerp(from, to, swing(kind, raw, s.cue.times));
  }
  return lerp(from, to, ease(kind, raw));
}

/**
 * How far out a gesture is at progress `raw` of its span, from 0 at
 * rest to 1 at "to": `times` swings out and home, each half eased.
 */
export function swing(kind: Ease, raw: number, times: number): number {
  if (raw <= 0 || raw >= 1) {
    return 0;
  }
  const u = raw * times;
  const w = u - Math.floor(u);
  return w < 0.5 ? ease(kind, 2 * w) : ease(kind, 2 - 2 * w);
}

/**
 * How finely a changing rate is summed, in samples a second. Each
 * sample takes the rate at its middle, and the last, partial one at
 * the middle of what it covers, so the sum grows continuously with t.
 */
const RATE_SAMPLES = 240;

/**
 * Seconds a clock counts over the first `t` seconds of a chapter, given
 * its rate at the chapter's start and the chapter's changes to it, in
 * the order the player applies them. With none it is `rate * t`; under
 * a change, the rate is summed in short samples.
 */
export function clockElapsed(
  rate: number,
  changes: readonly { step: ParamMove; s: ScheduledChange }[],
  t: number,
): number {
  if (t <= 0) {
    return 0;
  }
  const rateAt = (time: number): number => {
    let r = rate;
    for (const { step, s } of changes) {
      if (time < s.start) {
        continue;
      }
      if (time >= s.end) {
        r = settled(step, r);
      } else {
        r = animateValue(step, s, r, time);
      }
    }
    return r;
  };
  // Between changes the rate holds, so only the spans of changes are
  // summed in samples; the rest is the held rate times its length.
  const cuts = new Set<number>([0, t]);
  for (const { s } of changes) {
    for (const x of [s.start, s.end]) {
      if (x > 0 && x < t) {
        cuts.add(x);
      }
    }
  }
  const points = [...cuts].sort((a, b) => a - b);
  let total = 0;
  for (let k = 0; k + 1 < points.length; k++) {
    const a = points[k]!;
    const b = points[k + 1]!;
    const live = changes.some(({ s }) => s.start < b && s.end > a);
    if (!live) {
      total += rateAt((a + b) / 2) * (b - a);
      continue;
    }
    const h = 1 / RATE_SAMPLES;
    for (let x = a; x < b; x += h) {
      const y = Math.min(b, x + h);
      total += rateAt((x + y) / 2) * (y - x);
    }
  }
  return total;
}

/** Where an animate leaves a value it started at `from`, once it is done. */
function settled(step: ParamMove, from: number): number {
  if (step.back === true || step.times !== undefined) {
    return from;
  }
  const to = animateTargets(step).at(-1);
  return typeof to === "number" ? to : from;
}

/** How long a shake or a flash takes to rise to its height, in seconds. */
const ATTACK = 0.06;

/** How long a lasting shake or flash takes to die away at its end. */
const RELEASE = 0.18;

/**
 * How strong a shake or a flash is at `local` seconds into a span of
 * `length`. A jolt rises at once and dies away over its span; a
 * lasting one, given its span with "over", holds until near its end.
 */
export function envelope(
  local: number,
  length: number,
  lasting: boolean,
): number {
  if (local <= 0 || local >= length) {
    return 0;
  }
  const rise = Math.min(1, local / ATTACK);
  if (lasting) {
    return rise * Math.min(1, (length - local) / RELEASE);
  }
  const u = local / length;
  return rise * (1 - u) * (1 - u);
}

/**
 * Where a shake has moved something, `local` seconds in, for a shake
 * of size 1: a sum of sines at frequencies that never line up, so it
 * reads as a rattle rather than a swing, and is the same on every play.
 */
export function shakeOffset(local: number): Vec {
  const tau = 2 * Math.PI * local;
  return [
    (libm.sin(tau * 13) + 0.6 * libm.sin(tau * 19.3 + 1.1)) / 1.6,
    (libm.sin(tau * 11.7 + 2.3) + 0.6 * libm.sin(tau * 17.1 + 0.4)) / 1.6,
  ];
}
