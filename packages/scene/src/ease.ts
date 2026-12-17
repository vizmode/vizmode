/**
 * Easing, alone: what the timeline needs of tweening to say where a
 * param stands mid-change, without the marks, morphs and halos that
 * tween.ts draws with, which would bring the evaluator's text shaping
 * and MathJax into `@vizmode/scene/fold`.
 */

import type { Ease } from "./beat.ts";
import * as libm from "./libm.ts";

/** Maps linear progress to eased progress. */
export function ease(kind: Ease, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  switch (kind) {
    case "linear":
      return x;
    case "in":
      return x * x * x;
    case "out":
      return 1 - libm.pow(1 - x, 3);
    case "snap":
      // At once, on the word the change starts at, not when its span ends.
      return x > 0 ? 1 : 0;
    case "smooth":
      // Smootherstep: zero velocity and acceleration at both ends.
      return x * x * x * (x * (x * 6 - 15) + 10);
  }
}
