/** A person's uses of promo codes, in their own object (redemption.ts). */

import migration0001 from "../../migrations/redemption/0001-initial.sql";
import type * as Promo from "../promo/promo.ts";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type * as Redemption from "./redemption.ts";

const redemptionMigrations: readonly Migration[] = [
  { aspect: "redemption", version: 1, name: "initial", sql: migration0001 },
];

interface PersonRef {
  readonly personId: string;
}

const COLUMNS =
  "personId, useId, code, purpose, state, attempt, why, startedAt, " +
  "decidedAt, session, sessionEndsAt, pack, cents";

function select(
  sql: SqlStorage,
  ref: Redemption.Ref,
): Redemption.Val | undefined {
  return first<Redemption.Val>(
    sql,
    `SELECT ${COLUMNS} FROM PromoRedemption WHERE personId = ? AND useId = ?`,
    ref.personId,
    ref.useId,
  );
}

/** The use an attempt made, if any; the latest, should there be two. */
function selectByAttempt(
  sql: SqlStorage,
  ref: PersonRef,
  attempt: string,
): Redemption.Val | undefined {
  return first<Redemption.Val>(
    sql,
    `SELECT ${COLUMNS} FROM PromoRedemption WHERE personId = ? AND ` +
      "attempt = ? ORDER BY startedAt DESC LIMIT 1",
    ref.personId,
    attempt,
  );
}

/** A use begun, pending until it is decided. */
function insert(
  sql: SqlStorage,
  r: {
    readonly personId: string;
    readonly useId: string;
    readonly code: string;
    readonly purpose: Promo.Purpose;
    readonly attempt: string | null;
    readonly pack: string | null;
    readonly startedAt: number;
  },
): void {
  sql.exec(
    "INSERT INTO PromoRedemption (personId, useId, code, purpose, state, " +
      "attempt, startedAt, pack) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)",
    r.personId,
    r.useId,
    r.code,
    r.purpose,
    r.attempt,
    r.startedAt,
    r.pack,
  );
}

/**
 * Decides a pending use, committed or released: true if it was pending
 * and now is decided, false, changing nothing, if it was decided before.
 */
function decide(
  sql: SqlStorage,
  ref: Redemption.Ref,
  state: "committed" | "released",
  why: string | null,
  now: number,
): boolean {
  return (
    sql.exec(
      "UPDATE PromoRedemption SET state = ?, why = ?, decidedAt = ? " +
        "WHERE personId = ? AND useId = ? AND state = 'pending'",
      state,
      why,
      now,
      ref.personId,
      ref.useId,
    ).rowsWritten > 0
  );
}

/**
 * A checkout paid for after its use was released, which a payment so
 * late can be: committed after all, since the money was taken.
 */
function commitLate(sql: SqlStorage, ref: Redemption.Ref, now: number): void {
  sql.exec(
    "UPDATE PromoRedemption SET state = 'committed', decidedAt = ? " +
      "WHERE personId = ? AND useId = ? AND state = 'released'",
    now,
    ref.personId,
    ref.useId,
  );
}

/** A checkout's session, once Stripe made it, and its price. */
function setSession(
  sql: SqlStorage,
  ref: Redemption.Ref,
  s: {
    readonly session: string;
    readonly endsAt: number;
    readonly cents: number;
  },
): void {
  sql.exec(
    "UPDATE PromoRedemption SET session = ?, sessionEndsAt = ?, cents = ? " +
      "WHERE personId = ? AND useId = ?",
    s.session,
    s.endsAt,
    s.cents,
    ref.personId,
    ref.useId,
  );
}

/** The person's uses of a code that count: pending or committed. */
function countActive(sql: SqlStorage, ref: PersonRef, code: string): number {
  return (
    first<{ n: number }>(
      sql,
      "SELECT COUNT(*) AS n FROM PromoRedemption WHERE personId = ? AND " +
        "code = ? AND state != 'released'",
      ref.personId,
      code,
    )?.n ?? 0
  );
}

/** Their pending uses of a code, for a purpose, oldest first. */
function selectPending(
  sql: SqlStorage,
  ref: PersonRef,
  code: string,
  purpose: Promo.Purpose,
): Redemption.Val[] {
  return rows<Redemption.Val>(
    sql,
    `SELECT ${COLUMNS} FROM PromoRedemption WHERE personId = ? AND ` +
      "code = ? AND purpose = ? AND state = 'pending' ORDER BY startedAt",
    ref.personId,
    code,
    purpose,
  );
}

/** Every code the person ever tried that a code's object answered. */
function selectCodes(sql: SqlStorage, ref: PersonRef): string[] {
  return rows<{ code: string }>(
    sql,
    "SELECT DISTINCT code FROM PromoRedemption WHERE personId = ? ORDER BY code",
    ref.personId,
  ).map((r) => r.code);
}

/** Every use, the newest first: for the tests. */
function selectAll(sql: SqlStorage, ref: PersonRef): Redemption.Val[] {
  return rows<Redemption.Val>(
    sql,
    `SELECT ${COLUMNS} FROM PromoRedemption WHERE personId = ? ` +
      "ORDER BY startedAt DESC",
    ref.personId,
  );
}

export {
  redemptionMigrations as migrations,
  select,
  selectByAttempt,
  insert,
  decide,
  commitLate,
  setSession,
  countActive,
  selectPending,
  selectAll,
  selectCodes,
};
