/**
 * A part of the player that failed to load stays failed, as state, and
 * is tried again only at a real need for it (#208, #211): a press of
 * Play, the connection's return, a new turn, a reload. No clock decides
 * when, and nothing guesses that a moment later it might work.
 */

/** The next real need, for whatever waits on one. */
export class Needs {
  readonly #waiting: (() => void)[] = [];

  /** Settles at the next real need. */
  next(): Promise<void> {
    return new Promise((need) => this.#waiting.push(need));
  }

  /** A real need, now: everything waiting on one goes on. */
  now(): void {
    for (const need of this.#waiting.splice(0)) {
      need();
    }
  }
}

/**
 * What `load` gives, tried once, then again at each real need while it
 * fails: each failure is told to `failed` as it happens, and the next
 * try waits on `needs`, never on a clock. `retrying` is told when a
 * need starts a try after a failure.
 */
export async function untilLoaded<T>(
  load: () => Promise<T>,
  needs: Needs,
  o: {
    readonly failed: (error: unknown) => void;
    readonly retrying?: () => void;
  },
): Promise<T> {
  while (true) {
    try {
      return await load();
    } catch (error) {
      o.failed(error);
      await needs.next();
      o.retrying?.();
    }
  }
}
