/**
 * The index of feedback reports in the PublicDomain's storage. Every
 * write is made by feedback-ops.ts in one synchronous step of the
 * object, read and written with nothing between, so of two runs that
 * take one report up at once, exactly one does.
 */

import migration0001 from "../../migrations/feedback/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type * as Feedback from "./feedback.ts";

const feedbackMigrations: readonly Migration[] = [
  { aspect: "feedback", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS =
  "reportId, personId, filedAt, state, acknowledgedAt, escalatedAt, " +
  "escalatedReason, clearedAt, disposition, issue, reason";

function selectFeedback(
  sql: SqlStorage,
  ref: Feedback.Ref,
): Feedback.Indexed | undefined {
  return first<Feedback.Indexed>(
    sql,
    "SELECT " + COLUMNS + " FROM Feedback WHERE reportId = ?",
    ref.reportId,
  );
}

/** Indexes a report as new, unless it is indexed already: then undefined. */
function insertFeedback(
  sql: SqlStorage,
  val: Feedback.Indexed,
): Feedback.Indexed | undefined {
  return first<Feedback.Indexed>(
    sql,
    "INSERT INTO Feedback (" +
      COLUMNS +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (reportId) DO NOTHING RETURNING " +
      COLUMNS,
    val.reportId,
    val.personId,
    val.filedAt,
    val.state,
    val.acknowledgedAt,
    val.escalatedAt,
    val.escalatedReason,
    val.clearedAt,
    val.disposition,
    val.issue,
    val.reason,
  );
}

/** Writes where a report now stands, as a step of feedback.ts decided it. */
function updateFeedback(
  sql: SqlStorage,
  val: Feedback.Indexed,
): Feedback.Indexed {
  const updated = first<Feedback.Indexed>(
    sql,
    "UPDATE Feedback SET personId = ?, state = ?, acknowledgedAt = ?, " +
      "escalatedAt = ?, escalatedReason = ?, clearedAt = ?, " +
      "disposition = ?, issue = ?, reason = ? WHERE reportId = ? " +
      "RETURNING " +
      COLUMNS,
    val.personId,
    val.state,
    val.acknowledgedAt,
    val.escalatedAt,
    val.escalatedReason,
    val.clearedAt,
    val.disposition,
    val.issue,
    val.reason,
    val.reportId,
  );
  if (updated === undefined) {
    throw new Error(`no report ${val.reportId} in the index`);
  }
  return updated;
}

/** For the census: how many reports are in each state, cleared ones too. */
function countByState(
  sql: SqlStorage,
): Partial<Record<Feedback.State, number>> {
  return Object.fromEntries(
    rows<{ state: Feedback.State; n: number }>(
      sql,
      "SELECT state, count(*) AS n FROM Feedback GROUP BY state",
    ).map((r) => [r.state, r.n]),
  );
}

/**
 * A state's reports, oldest filed first, after the report `after`,
 * along FeedbackQueue.
 */
function listByState(
  sql: SqlStorage,
  state: Feedback.State,
  after: string | undefined,
  limit: number,
): Feedback.Indexed[] {
  return rows<Feedback.Indexed>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Feedback WHERE state = ?" +
      (after === undefined ? "" : " AND reportId > ?") +
      " ORDER BY reportId LIMIT ?",
    state,
    ...(after === undefined ? [] : [after]),
    limit,
  );
}

/**
 * The reports cleared or escalated, the newest filed first, before the
 * report `before`.
 */
function listDisposed(
  sql: SqlStorage,
  before: string | undefined,
  limit: number,
): Feedback.Indexed[] {
  return rows<Feedback.Indexed>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Feedback WHERE state IN ('escalated', 'cleared')" +
      (before === undefined ? "" : " AND reportId < ?") +
      " ORDER BY reportId DESC LIMIT ?",
    ...(before === undefined ? [] : [before]),
    limit,
  );
}

/** A person's reports not yet cleared, the only rows that name them. */
function selectKeptOf(sql: SqlStorage, personId: string): Feedback.Indexed[] {
  return rows<Feedback.Indexed>(
    sql,
    "SELECT " + COLUMNS + " FROM Feedback WHERE personId = ? ORDER BY reportId",
    personId,
  );
}

/** When the backfill finished, or null if it has not. */
function selectBackfilled(sql: SqlStorage): number | null {
  return (
    first<{ backfilledAt: number }>(
      sql,
      "SELECT backfilledAt FROM FeedbackBackfill LIMIT 1",
    )?.backfilledAt ?? null
  );
}

function insertBackfilled(sql: SqlStorage, at: number): void {
  if (selectBackfilled(sql) === null) {
    sql.exec("INSERT INTO FeedbackBackfill (backfilledAt) VALUES (?)", at);
  }
}

export {
  feedbackMigrations as migrations,
  countByState,
  insertBackfilled,
  insertFeedback as insert,
  listByState,
  listDisposed,
  selectBackfilled,
  selectFeedback as select,
  selectKeptOf,
  updateFeedback as update,
};
