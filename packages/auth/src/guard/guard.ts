/**
 * The guard on guessing promo codes, per address, kept by the
 * directory's one object (directory/): a token bucket for each address
 * that tries codes, by a digest of the address, never the address.
 * Each try takes a token before the code is asked; a try that named a
 * real code gives it back, so only guesses that miss are counted. A
 * classroom on one address all redeeming its teacher's code is never
 * stopped, while a script trying words is held to GUESSES an hour from
 * any one address, beside each person's own limit (usage/usage-limit.ts).
 *
 * Exact, unlike the edge's rate limiting, since the one object counts
 * every try, and a promo code is tried rarely enough that one object
 * answers them all.
 */

import type { Limit } from "../usage/usage-limit.ts";

/** Guesses that miss, per address, an hour. */
export const GUESSES: Limit = { capacity: 20, windowMs: 60 * 60 * 1000 };

/** The digest an address is kept by. */
export async function addressHash(address: string): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`vizmode-promo-address\u0000${address}`),
    ),
  );
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
