/**
 * What a picture waits for, apart from the shaper that typesets it: the
 * error a part throws while a font or an asset is on its way, and the
 * hooks that try failed loads again. Here rather than in shape.ts so
 * that what loads assets (catalog-load.ts) loads without the shaper,
 * fontkit and the evaluator behind them, as a host that keeps sessions
 * but draws nothing does (`@vizmode/scene/fold`).
 */

/**
 * What loads parts outside the shaper, an anatomy figure (atlas.ts),
 * says here how to try its failed ones again, so a shaper's retryFailed
 * tries them with its own.
 */
const retriers = new Set<() => boolean>();

export function onRetryFailed(retry: () => boolean): void {
  retriers.add(retry);
}

/**
 * Tries again every failed load registered with onRetryFailed, each of
 * them; whether any had failed.
 */
export function retryOthers(): boolean {
  let any = false;
  for (const retry of retriers) {
    if (retry()) {
      any = true;
    }
  }
  return any;
}

/**
 * What a node says when the code of the drawing it uses did not load
 * (lazy.ts): it is left out, and the rest of the picture drawn, until a
 * real need tries it again. A viewer finds it by this, as by the
 * shaper's LOAD_FAILED.
 */
export const DRAWING_LOAD_FAILED =
  "did not load, so its drawing is left out for now";

/**
 * Thrown when typesetting needs a font file that is still loading. The
 * evaluator reports the node as pending and the host evaluates again
 * once `ready` settles.
 */
export class PendingError extends Error {
  readonly ready: Promise<unknown>;

  /** `what` names what the picture waits for: "a font", "the heart". */
  constructor(ready: Promise<unknown>, what = "a font") {
    super(`waiting for ${what} to load`);
    this.name = "PendingError";
    this.ready = ready;
  }
}
