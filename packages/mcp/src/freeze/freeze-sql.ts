/** The snapshots a story has yet to keep, in its own storage. */

import migration0001 from "../../migrations/freeze/0001-initial.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import * as Freeze from "./freeze.ts";

const freezeMigrations: readonly Migration[] = [
  { aspect: "freeze", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS =
  "storyId, revision, requestedAt, due, attempts, outcome, reason";

/**
 * Asks for the revision's snapshot, due `now`. One asked for already
 * stays as it is: kept once, whoever asks.
 */
function insertFreeze(sql: SqlStorage, ref: Freeze.Ref, now: number): void {
  sql.exec(
    "INSERT INTO Freeze (storyId, revision, requestedAt, due) " +
      "VALUES (?, ?, ?, ?) ON CONFLICT (storyId, revision) DO NOTHING",
    ref.storyId,
    ref.revision,
    now,
    now,
  );
}

function selectFreeze(
  sql: SqlStorage,
  ref: Freeze.Ref,
): Freeze.Val | undefined {
  const row = first<Freeze.Row>(
    sql,
    "SELECT " + COLUMNS + " FROM Freeze WHERE storyId = ? AND revision = ?",
    ref.storyId,
    ref.revision,
  );
  return row === undefined ? undefined : Freeze.fromRow(row);
}

/** The one due soonest, if it is due by `now`. */
function selectDue(
  sql: SqlStorage,
  ref: Story.Ref,
  now: number,
): Freeze.Val | undefined {
  const row = first<Freeze.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Freeze WHERE storyId = ? AND due <= ? ORDER BY due LIMIT 1",
    ref.storyId,
    now,
  );
  return row === undefined ? undefined : Freeze.fromRow(row);
}

/** When the next one is due; null for none. */
function selectNextDue(sql: SqlStorage, ref: Story.Ref): number | null {
  return (
    first<{ due: number | null }>(
      sql,
      "SELECT min(due) AS due FROM Freeze WHERE storyId = ?",
      ref.storyId,
    )?.due ?? null
  );
}

/** Records how it ended, to tell PublicDomain, due `now`. */
function setOutcome(
  sql: SqlStorage,
  ref: Freeze.Ref,
  outcome: Freeze.Outcome,
  now: number,
): void {
  sql.exec(
    "UPDATE Freeze SET outcome = ?, reason = ?, due = ? " +
      "WHERE storyId = ? AND revision = ?",
    outcome.kind,
    outcome.kind === "failed" ? outcome.reason : null,
    now,
    ref.storyId,
    ref.revision,
  );
}

/** Tries it again at `due`, counting a failed try when `failed`. */
function reschedule(
  sql: SqlStorage,
  ref: Freeze.Ref,
  due: number,
  failed: boolean,
): void {
  sql.exec(
    "UPDATE Freeze SET due = ?, attempts = attempts + ? " +
      "WHERE storyId = ? AND revision = ?",
    due,
    failed ? 1 : 0,
    ref.storyId,
    ref.revision,
  );
}

function deleteFreeze(sql: SqlStorage, ref: Freeze.Ref): void {
  sql.exec(
    "DELETE FROM Freeze WHERE storyId = ? AND revision = ?",
    ref.storyId,
    ref.revision,
  );
}

export {
  freezeMigrations as migrations,
  insertFreeze as insert,
  selectFreeze as select,
  selectDue,
  selectNextDue,
  setOutcome,
  reschedule,
  deleteFreeze as delete,
};
