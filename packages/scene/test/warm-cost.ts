/**
 * What each moment of a beat's warming builds, and what its figures
 * hold after, counted in numbers as the frame-cost check counts a
 * frame (core's frame-cost.ts, scene's made.ts): never timed, so the
 * same on every computer and under any load.
 */

import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import type { Library } from "../src/component.ts";
import { madeAnew } from "../src/made.ts";
import type { Rendered } from "../src/element.ts";
import { withCosts } from "../src/memo.ts";
import type { EvaluateOptions } from "../src/evaluate.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import type { Shaper } from "../src/shape.ts";
import { libmCalls } from "../src/libm.ts";
import { partsOf, warming } from "../src/warm.ts";

/**
 * What a moment costs on the M1 Max, in nanoseconds: each number it
 * builds, and each call it makes to the scene's transcendental
 * functions (libm.ts), where a figure's drawing spends most of its
 * time. Fitted to 113 timed moments of the warming of 22 beats across
 * the plans (notebooks/authoring.md, 2026-12-17).
 */
export const NUMBER_NS = 155;
export const LIBM_NS = 116;

/**
 * Nanoseconds of the M1 Max a warming step may cost: 50 ms on a mid
 * phone, the long task past which a still page visibly stops answering
 * a scroll or a press, slowed four times for the phone as core's
 * frame-cost.ts slows the M1 Max.
 */
export const STEP_NS = 50e6 / 4;

/**
 * Numbers a figure's kept drawings may hold once its beat is warmed:
 * 16 MB at about 10.5 bytes a number, as the heap holds them. A phone
 * tab is killed at a few hundred MB, often less on iOS; a story of a
 * dozen figures keeping 16 MB each holds about 200 MB of them.
 */
export const FIGURE_NUMBERS = 1_500_000;

/**
 * Counts the numbers among `roots` that `seen` does not hold, and
 * notes them in it. An array seen before is walked again past the
 * length it had then, as a part kept apart grows by pushing what it
 * draws (memo.ts's `keepWarm`).
 */
function builtAnew(
  roots: readonly unknown[],
  seen: Map<object, number>,
): number {
  let n = 0;
  const stack: [unknown, boolean][] = roots.map((r) => [r, false]);
  const visited = new Set<object>();
  while (stack.length > 0) {
    const [v, counted] = stack.pop()!;
    if (typeof v === "number") {
      n += counted ? 1 : 0;
      continue;
    }
    if (typeof v === "string") {
      n += counted ? Math.ceil(v.length / 8) : 0;
      continue;
    }
    if (
      v === null ||
      typeof v !== "object" ||
      visited.has(v) ||
      ArrayBuffer.isView(v)
    ) {
      continue;
    }
    visited.add(v);
    const was = seen.get(v);
    const values: unknown[] = Array.isArray(v) ? v : Object.values(v);
    seen.set(v, values.length);
    if (was === undefined) {
      for (const x of values) {
        stack.push([x, true]);
      }
    } else if (Array.isArray(v)) {
      values.forEach((x, i) => stack.push([x, i >= was]));
    } else {
      for (const x of values) {
        if (typeof x === "object") {
          stack.push([x, false]);
        }
      }
    }
  }
  return n;
}

/** A beat's warming, counted: what each moment cost, the most, and what the parts hold after. */
export interface WarmingCost {
  /** Each moment's numbers built and libm calls, the first (the figure's arrival) included. */
  readonly moments: readonly {
    readonly numbers: number;
    readonly calls: number;
    readonly ns: number;
  }[];
  /** The most a moment after the first cost, in nanoseconds of the M1 Max, and which one. */
  readonly worst: number;
  readonly worstAt: number;
  /** Numbers the parts kept apart hold once every moment is drawn. */
  readonly held: number;
}

/**
 * Draws a beat's warming moment by moment (warm.ts), counting what each
 * computes and builds anew: the renders a moment runs and the parts they keep apart,
 * or what a part's step adds to the parts held. The first moment, the
 * figure's arrival, is drawn as the beat's start is, warmed or not.
 */
export function warmingCost(
  beat: Beat,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions = {},
): WarmingCost {
  const folded = foldBeat(EMPTY_SCENE, beat, library);
  const seen = new Map<object, number>();
  const parts = new Set<object>();
  const moments: { numbers: number; calls: number; ns: number }[] = [];
  const g = warming(folded);
  let r = g.next();
  while (r.done !== true) {
    const m = r.value;
    const drawings: Rendered[] = [];
    const calls = libmCalls.n;
    const held = withCosts(
      (c) => drawings.push(c.drawing),
      () => partsOf(m, library, shaper, options),
    );
    for (const { drawing } of held.flatMap((h) => h.parts)) {
      if (typeof drawing === "object" && drawing !== null) {
        parts.add(drawing);
      }
    }
    const made = libmCalls.n - calls;
    const numbers = builtAnew(
      "step" in m ? [...parts] : [...drawings, ...parts],
      seen,
    );
    moments.push({
      numbers,
      calls: made,
      ns: numbers * NUMBER_NS + made * LIBM_NS,
    });
    r = g.next(held);
  }
  let worst = 0;
  let worstAt = -1;
  moments.forEach(({ ns }, i) => {
    if (i > 0 && ns > worst) {
      worst = ns;
      worstAt = i;
    }
  });
  return { moments, worst, worstAt, held: madeAnew([...parts]) };
}
