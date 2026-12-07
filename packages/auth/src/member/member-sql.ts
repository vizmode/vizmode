/**
 * The bucket on accounts one issuer's assertions make: a burst at
 * once, then at the bucket's pace, so a single organization cannot make
 * accounts without end, whether by a fault or on purpose. Checked in
 * the issuer's object, one request at a time, so it is exact.
 */

import migration0001 from "../../migrations/member/0001-initial.sql";
import type { Limit } from "../usage/usage-limit.ts";
import { level, waitFor } from "../usage/usage-limit.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import type * as Issuer from "../issuer/issuer.ts";

const memberMigrations: readonly Migration[] = [
  { aspect: "member", version: 1, name: "initial", sql: migration0001 },
];

/**
 * New accounts per issuer: 100 at once, as when an organization turns
 * auto-connect on and its members start using VizMode the same morning,
 * then 100 an hour, which is 2,400 a day.
 */
export const NEW_ACCOUNTS: Limit = { capacity: 100, windowMs: 60 * 60 * 1000 };

/** Takes one new account from the bucket, or says how long until one fits. */
function admitAccount(
  sql: SqlStorage,
  now: number,
  limit = NEW_ACCOUNTS,
): Issuer.AccountAdmission {
  const state = first<{ tokens: number; updatedAt: number }>(
    sql,
    "SELECT tokens, updatedAt FROM AccountBucket WHERE id = 1",
  );
  const tokens = level(state, limit, now);
  if (tokens < 1) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil(waitFor(tokens, 1, limit) / 1000),
      ),
    };
  }
  sql.exec(
    "INSERT INTO AccountBucket (id, tokens, updatedAt) VALUES (1, ?, ?) " +
      "ON CONFLICT (id) DO UPDATE SET tokens = excluded.tokens, updatedAt = excluded.updatedAt",
    tokens - 1,
    now,
  );
  return { ok: true };
}

export { memberMigrations as migrations, admitAccount };
