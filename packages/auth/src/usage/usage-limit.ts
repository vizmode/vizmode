/**
 * Token buckets on costly work, one per person and kind. A bucket
 * holds up to its limit and fills again at that limit per window, so a
 * person may do a burst of work at once and then go on at the window's
 * pace. It is checked once, before the work, in the person's object,
 * which runs one request at a time: what it says is exact, unlike the
 * edge's rate limiting, which counts per location and approximately.
 *
 * The limits are well above what making stories by hand needs. They
 * stop a runaway client or a script, not a person.
 */

import type { LimitedKind } from "./usage.ts";

export interface Limit {
  /** How much work a full bucket holds, in the kind's units. */
  readonly capacity: number;
  /** How long an empty bucket takes to fill, in ms. */
  readonly windowMs: number;
}

const HOUR = 60 * 60 * 1000;

/**
 * Per person: characters voiced (about 70 minutes of narration, or 25
 * typical stories), new stories, pages exported afresh, publications,
 * checkouts or billing portals opened, votes cast, changed or
 * withdrawn, promo codes tried, and pictures taken in from outside
 * VizMode (fetched by address, or given as data), each per hour. Two
 * votes a minute, all hour, is far past anyone watching the stories
 * they vote on; ten codes an hour is past anyone typing the one they
 * were given, a few times wrong. Six hundred pictures is many
 * picture-heavy stories, each beat fetching its pictures again whenever
 * it is checked or committed, failed addresses included: each fetch
 * reaches the web from VizMode's servers, and each picture may carry
 * 8 MB, so this bounds what one account can make them fetch to about
 * 4.8 GB an hour.
 */
export const LIMITS: Readonly<Record<LimitedKind, Limit>> = {
  voice: { capacity: 60_000, windowMs: HOUR },
  story: { capacity: 30, windowMs: HOUR },
  export: { capacity: 30, windowMs: HOUR },
  publish: { capacity: 30, windowMs: HOUR },
  checkout: { capacity: 10, windowMs: HOUR },
  vote: { capacity: 120, windowMs: HOUR },
  promo: { capacity: 10, windowMs: HOUR },
  picture: { capacity: 600, windowMs: HOUR },
};

/** A bucket as stored: what it held, as of when. */
export interface BucketState {
  readonly tokens: number;
  readonly updatedAt: number;
}

/** What a bucket holds at `now`; a bucket never used is full. */
export function level(
  state: BucketState | undefined,
  limit: Limit,
  now: number,
): number {
  if (state === undefined) {
    return limit.capacity;
  }
  const elapsed = Math.max(0, now - state.updatedAt);
  return Math.min(
    limit.capacity,
    state.tokens + (elapsed * limit.capacity) / limit.windowMs,
  );
}

/** How long until a bucket holding `tokens` holds `need`, in ms. */
export function waitFor(tokens: number, need: number, limit: Limit): number {
  const short = Math.min(need, limit.capacity) - tokens;
  return short <= 0 ? 0 : Math.ceil((short * limit.windowMs) / limit.capacity);
}
