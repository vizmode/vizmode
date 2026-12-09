/** The guard's buckets of promo code tries, per address (guard.ts). */

import migration0001 from "../../migrations/guard/0001-initial.sql";
import type { BucketState } from "../usage/usage-limit.ts";
import { level } from "../usage/usage-limit.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import { GUESSES } from "./guard.ts";

const guardMigrations: readonly Migration[] = [
  { aspect: "guard", version: 1, name: "initial", sql: migration0001 },
];

function selectBucket(
  sql: SqlStorage,
  addressHash: string,
): BucketState | undefined {
  return first<BucketState>(
    sql,
    "SELECT tokens, updatedAt FROM PromoAttempt WHERE addressHash = ?",
    addressHash,
  );
}

function saveBucket(
  sql: SqlStorage,
  addressHash: string,
  state: BucketState,
): void {
  sql.exec(
    "INSERT INTO PromoAttempt (addressHash, tokens, updatedAt) VALUES (?, ?, ?) " +
      "ON CONFLICT (addressHash) DO UPDATE SET tokens = excluded.tokens, " +
      "updatedAt = excluded.updatedAt",
    addressHash,
    state.tokens,
    state.updatedAt,
  );
}

/**
 * Takes a try from the address's bucket: false, taking nothing, if it
 * is empty. Buckets full again are forgotten as it goes, so nothing of
 * an address outlasts the hour its tries count for.
 */
function takeAttempt(
  sql: SqlStorage,
  addressHash: string,
  now: number,
): boolean {
  sql.exec(
    "DELETE FROM PromoAttempt WHERE updatedAt < ?",
    now - GUESSES.windowMs,
  );
  const tokens = level(selectBucket(sql, addressHash), GUESSES, now);
  if (tokens < 1) {
    return false;
  }
  saveBucket(sql, addressHash, { tokens: tokens - 1, updatedAt: now });
  return true;
}

/** Gives a try back: it named a real code, so it wasn't a guess. */
function giveAttempt(sql: SqlStorage, addressHash: string, now: number): void {
  const had = selectBucket(sql, addressHash);
  if (had === undefined) {
    return;
  }
  saveBucket(sql, addressHash, {
    tokens: Math.min(GUESSES.capacity, level(had, GUESSES, now) + 1),
    updatedAt: now,
  });
}

export { guardMigrations as migrations, takeAttempt, giveAttempt };
