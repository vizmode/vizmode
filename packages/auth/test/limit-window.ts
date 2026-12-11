/**
 * The local rate limiter's windows, for tests of a limit.
 *
 * Miniflare's limiter counts in fixed windows aligned to the wall clock
 * (its ratelimit-object.worker.js: the window is `Date.now()` divided by
 * the period). Requests that straddle a window's turn are counted in
 * two, so a burst past the limit can stay under it in each, and a test
 * that a limit refuses fails on a busy machine, whose bursts take long
 * enough to straddle one often. A test that a limit leaves something
 * alone proves nothing from such a burst either. So a test runs its
 * burst inside one window, and asserts on that.
 */

import assert from "node:assert/strict";

/**
 * Runs `burst`, again if it straddled a turn of the limiter's
 * `period`-second window, and answers what the run inside one window
 * answered. A burst run again starts just past a turn, with most of a
 * window ahead of it. Every request of the burst reached the limiter
 * between the clock's two readings here, and workerd reads the same
 * clock.
 */
export async function inOneWindow<T>(
  burst: () => Promise<T>,
  period = 60,
): Promise<T> {
  const window = () => Math.floor(Date.now() / (period * 1000));
  for (let tries = 1; ; tries++) {
    const from = window();
    const result = await burst();
    if (window() === from) {
      return result;
    }
    assert.ok(
      tries < 3,
      `each of ${tries} bursts straddled a turn of the limiter's ${period} s window`,
    );
  }
}
