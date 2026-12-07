/**
 * The index of handles in the PublicDomain's storage. Every write here
 * is made by handle-ops.ts inside one synchronous step of the object,
 * so nothing else runs between reading a handle and claiming it.
 */

import migration0001 from "../../migrations/handle/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type * as Handle from "./handle.ts";

const handleMigrations: readonly Migration[] = [
  { aspect: "handle", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS = "handle, personId, claimedAt, releasedAt, heldUntil";

/** A handle's row, whoever's it is or was, held or not. */
function selectHandle(
  sql: SqlStorage,
  ref: Handle.Ref,
): Handle.Val | undefined {
  return first<Handle.Val>(
    sql,
    "SELECT " + COLUMNS + " FROM Handle WHERE handle = ?",
    ref.handle,
  );
}

/** The person's own handle, if they have one. */
function selectOwn(sql: SqlStorage, personId: string): Handle.Val | undefined {
  return first<Handle.Val>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Handle WHERE personId = ? AND releasedAt IS NULL",
    personId,
  );
}

/** The handles the person gave up that are still held, soonest to lapse first. */
function selectHeld(
  sql: SqlStorage,
  personId: string,
  now: number,
): Handle.Val[] {
  return rows<Handle.Val>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Handle WHERE personId = ? AND releasedAt IS NOT NULL " +
      "AND heldUntil > ? ORDER BY heldUntil, handle",
    personId,
    now,
  );
}

/**
 * Makes a handle the person's own. The handle is the table's key and a
 * person has one own handle at most, so a second claim on either fails
 * here, whatever the caller checked.
 */
function insertOwn(
  sql: SqlStorage,
  def: { readonly handle: string; readonly personId: string },
  now: number,
): Handle.Val {
  return sql
    .exec(
      "INSERT INTO Handle (handle, personId, claimedAt, releasedAt, heldUntil) " +
        "VALUES (?, ?, ?, NULL, NULL) RETURNING " +
        COLUMNS,
      def.handle,
      def.personId,
      now,
    )
    .one() as unknown as Handle.Val;
}

/** Gives up the person's own handle: held for them until `heldUntil`. */
function releaseOwn(
  sql: SqlStorage,
  personId: string,
  now: number,
  heldUntil: number,
): void {
  sql.exec(
    "UPDATE Handle SET releasedAt = ?, heldUntil = ? " +
      "WHERE personId = ? AND releasedAt IS NULL",
    now,
    heldUntil,
    personId,
  );
}

/** Deletes one row: a handle whose hold has lapsed, or one taken back. */
function deleteHandle(sql: SqlStorage, ref: Handle.Ref): void {
  sql.exec("DELETE FROM Handle WHERE handle = ?", ref.handle);
}

/** Deletes every hold that has lapsed. */
function deleteLapsed(sql: SqlStorage, now: number): void {
  sql.exec(
    "DELETE FROM Handle WHERE heldUntil IS NOT NULL AND heldUntil <= ?",
    now,
  );
}

/**
 * Lets go of everything that tied handles to the person, as their
 * account is deleted: their own handle is held until `heldUntil`, and
 * every handle of theirs, that one and those held already, keeps no
 * trace of whose it was. Held, they lead nowhere and no one else may
 * claim them until their holds lapse.
 */
function forgetPerson(
  sql: SqlStorage,
  personId: string,
  now: number,
  heldUntil: number,
): void {
  sql.exec(
    "UPDATE Handle SET releasedAt = ?, heldUntil = ? " +
      "WHERE personId = ? AND releasedAt IS NULL",
    now,
    heldUntil,
    personId,
  );
  sql.exec("UPDATE Handle SET personId = NULL WHERE personId = ?", personId);
}

// ---- Who is still owed a handle (HandleBackfill). ----

/** Up to `limit` people the backfill has yet to give a handle. */
function selectBackfill(sql: SqlStorage, limit: number): string[] {
  return rows<{ personId: string }>(
    sql,
    "SELECT personId FROM HandleBackfill LIMIT ?",
    limit,
  ).map((r) => r.personId);
}

function deleteBackfill(sql: SqlStorage, personId: string): void {
  sql.exec("DELETE FROM HandleBackfill WHERE personId = ?", personId);
}

export {
  handleMigrations as migrations,
  selectHandle as select,
  selectOwn,
  selectHeld,
  insertOwn,
  releaseOwn,
  deleteHandle as delete,
  deleteLapsed,
  forgetPerson,
  selectBackfill,
  deleteBackfill,
};
