/**
 * An animal through the stages of its life, for a plan whose young look
 * nothing like the adult: one number runs from the first stage at 0 to
 * the adult, at rest on whole numbers, and between two of them the one
 * gives way to the next. Each stage is drawn at one size; none is to
 * scale.
 */

import { clamp, smoothstep } from "./kit.ts";

/**
 * How much of each of `count` stages shows at `stage`: all of one at
 * each whole number, and between two the one giving way to the next.
 */
export function sharesAt(stage: number, count: number): number[] {
  const from = Math.floor(clamp(stage, 0, count - 1));
  const t = stage - from;
  return Array.from({ length: count }, (_, i) =>
    i === from
      ? 1 - smoothstep((t - 0.45) / 0.35)
      : i === from + 1
        ? smoothstep((t - 0.35) / 0.35)
        : 0,
  );
}

/** A stage by its name or its number, as a number from 0. */
export function stageIndex(
  v: string | number,
  stages: readonly string[],
): number {
  return typeof v === "number" ? v : stages.indexOf(v);
}
