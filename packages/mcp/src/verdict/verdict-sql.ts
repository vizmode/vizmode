/**
 * The review agent's tables in the PublicDomain's storage
 * (migrations/verdict). Every write comes from verdict-ops.ts inside one
 * synchronous step of the object.
 */

import migration0001 from "../../migrations/verdict/0001-initial.sql";
import migration0002 from "../../migrations/verdict/0002-withdrawn.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import type * as Verdict from "./verdict.ts";
import { fromRow } from "./verdict.ts";

const migrations: readonly Migration[] = [
  { aspect: "verdict", version: 1, name: "initial", sql: migration0001 },
  { aspect: "verdict", version: 2, name: "withdrawn", sql: migration0002 },
];

const COLUMNS =
  "verdictId, galleryId, storyId, studioId, target, revision, digest, " +
  "source, mode, model, standardsVersion, promptVersion, recommendation, " +
  "confidence, decision, applied, reason, verdict, holds, injection, " +
  "urgent, failure, error, inputTokens, outputTokens, cacheReadTokens, " +
  "cacheWriteTokens, costMicros, pictures, decidedAt, withdrawn";

function insert(
  sql: SqlStorage,
  def: Verdict.Def,
  decidedAt: number,
): Verdict.Val {
  const v = def.verdict;
  return fromRow(
    one<Verdict.Row>(
      sql,
      "INSERT INTO Verdict (galleryId, storyId, studioId, target, revision, " +
        "digest, source, mode, model, standardsVersion, promptVersion, " +
        "recommendation, confidence, decision, applied, reason, verdict, " +
        "holds, injection, urgent, failure, error, inputTokens, " +
        "outputTokens, cacheReadTokens, cacheWriteTokens, costMicros, " +
        "pictures, decidedAt, withdrawn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, " +
        "?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
        "RETURNING " +
        COLUMNS,
      def.galleryId,
      def.storyId,
      def.studioId,
      def.target,
      def.revision,
      def.digest,
      def.source,
      def.mode,
      def.model,
      def.standardsVersion,
      def.promptVersion,
      v?.recommendation ?? null,
      v?.confidence ?? null,
      def.decision,
      def.applied ? 1 : 0,
      def.reason,
      v === null ? null : JSON.stringify(v),
      def.holds.length === 0 ? null : JSON.stringify(def.holds),
      v?.injection_suspected === true ? 1 : 0,
      v?.urgent === true ? 1 : 0,
      def.failure,
      def.error,
      def.usage.inputTokens,
      def.usage.outputTokens,
      def.usage.cacheReadTokens,
      def.usage.cacheWriteTokens,
      def.costMicros,
      def.pictures,
      decidedAt,
      def.withdrawn === true ? 1 : 0,
    ),
  );
}

/** A submission's verdicts, newest first. */
function selectByGallery(
  sql: SqlStorage,
  galleryId: string,
  limit: number,
): Verdict.Val[] {
  return rows<Verdict.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Verdict WHERE galleryId = ? ORDER BY verdictId DESC LIMIT ?",
    galleryId,
    limit,
  ).map(fromRow);
}

/** The latest agent verdict for each of these gallery ids. */
function selectLatestAgent(
  sql: SqlStorage,
  galleryIds: readonly string[],
): Verdict.Val[] {
  if (galleryIds.length === 0) {
    return [];
  }
  return rows<Verdict.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Verdict WHERE verdictId IN (SELECT MAX(verdictId) FROM " +
      "Verdict WHERE source = 'agent' AND galleryId IN (" +
      galleryIds.map(() => "?").join(", ") +
      ") GROUP BY galleryId)",
    ...galleryIds,
  ).map(fromRow);
}

/**
 * The newest verdict the model gave for exactly this input, which an
 * unchanged story submitted again reuses rather than pays for again.
 */
function selectByDigest(
  sql: SqlStorage,
  digest: string,
): Verdict.Val | undefined {
  const row = first<Verdict.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Verdict WHERE digest = ? AND source = 'agent' AND " +
      "verdict IS NOT NULL ORDER BY verdictId DESC LIMIT 1",
    digest,
  );
  return row === undefined ? undefined : fromRow(row);
}

/** Urgent agent verdicts, newest first, for `review list`. */
function selectUrgent(sql: SqlStorage, limit: number): Verdict.Val[] {
  return rows<Verdict.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Verdict WHERE urgent = 1 ORDER BY verdictId DESC LIMIT ?",
    limit,
  ).map(fromRow);
}

/** Every verdict since `since`, oldest first: for the agreement figures. */
function selectSince(sql: SqlStorage, since: number): Verdict.Val[] {
  return rows<Verdict.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Verdict WHERE decidedAt >= ? ORDER BY verdictId",
    since,
  ).map(fromRow);
}

/**
 * Marks the maintainer's declines of these submissions as withdrawn,
 * judging nothing of their content; answers how many were marked.
 */
function markWithdrawn(sql: SqlStorage, galleryIds: readonly string[]): number {
  if (galleryIds.length === 0) {
    return 0;
  }
  return rows<{ verdictId: number }>(
    sql,
    "UPDATE Verdict SET withdrawn = 1 WHERE source = 'maintainer' AND " +
      "decision = 'decline' AND withdrawn = 0 AND galleryId IN (" +
      galleryIds.map(() => "?").join(", ") +
      ") RETURNING verdictId",
    ...galleryIds,
  ).length;
}

function deleteByStory(sql: SqlStorage, storyId: string): void {
  sql.exec("DELETE FROM Verdict WHERE storyId = ?", storyId);
  sql.exec("DELETE FROM ReviewTask WHERE storyId = ?", storyId);
}

/** Everything review kept of a person, as their account is deleted. */
function deleteByStudio(sql: SqlStorage, studioId: string): void {
  sql.exec("DELETE FROM Verdict WHERE studioId = ?", studioId);
  sql.exec("DELETE FROM ReviewTask WHERE studioId = ?", studioId);
  sql.exec("DELETE FROM ReviewDaily WHERE studioId = ?", studioId);
}

// ---- Tasks: submissions waiting for the agent. ----

const TASK_COLUMNS =
  "storyId, galleryId, studioId, target, revision, instanceId, rerun, " +
  "requestedAt, startedAt";

interface TaskRow extends Omit<Verdict.Task, "rerun"> {
  readonly rerun: number;
}

function taskOf(row: TaskRow): Verdict.Task {
  return { ...row, rerun: row.rerun === 1 };
}

/** The story's task, replaced by this one: one review waits per story. */
function putTask(sql: SqlStorage, task: Verdict.Task): void {
  sql.exec(
    "INSERT INTO ReviewTask (" +
      TASK_COLUMNS +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (storyId) DO UPDATE " +
      "SET galleryId = excluded.galleryId, studioId = excluded.studioId, " +
      "target = excluded.target, revision = excluded.revision, " +
      "instanceId = excluded.instanceId, rerun = excluded.rerun, " +
      "requestedAt = excluded.requestedAt, startedAt = excluded.startedAt",
    task.storyId,
    task.galleryId,
    task.studioId,
    task.target,
    task.revision,
    task.instanceId,
    task.rerun ? 1 : 0,
    task.requestedAt,
    task.startedAt,
  );
}

function selectTask(
  sql: SqlStorage,
  storyId: string,
): Verdict.Task | undefined {
  const row = first<TaskRow>(
    sql,
    "SELECT " + TASK_COLUMNS + " FROM ReviewTask WHERE storyId = ?",
    storyId,
  );
  return row === undefined ? undefined : taskOf(row);
}

/** Tasks no Workflow was made for yet, oldest first. */
function selectWaiting(sql: SqlStorage, limit: number): Verdict.Task[] {
  return rows<TaskRow>(
    sql,
    "SELECT " +
      TASK_COLUMNS +
      " FROM ReviewTask WHERE startedAt IS NULL ORDER BY requestedAt LIMIT ?",
    limit,
  ).map(taskOf);
}

function markStarted(sql: SqlStorage, instanceId: string, at: number): void {
  sql.exec(
    "UPDATE ReviewTask SET startedAt = ? WHERE instanceId = ?",
    at,
    instanceId,
  );
}

/** Ends a task, if it is still the one named. */
function deleteTask(
  sql: SqlStorage,
  storyId: string,
  instanceId: string,
): void {
  sql.exec(
    "DELETE FROM ReviewTask WHERE storyId = ? AND instanceId = ?",
    storyId,
    instanceId,
  );
}

// ---- The ledger and the settings. ----

function selectSpend(sql: SqlStorage, month: string): Verdict.Spend {
  return (
    first<Verdict.Spend>(
      sql,
      "SELECT month, reservedMicros, spentMicros, reviews FROM ReviewSpend " +
        "WHERE month = ?",
      month,
    ) ?? { month, reservedMicros: 0, spentMicros: 0, reviews: 0 }
  );
}

function putSpend(sql: SqlStorage, spend: Verdict.Spend): void {
  sql.exec(
    "INSERT INTO ReviewSpend (month, reservedMicros, spentMicros, reviews) " +
      "VALUES (?, ?, ?, ?) ON CONFLICT (month) DO UPDATE SET " +
      "reservedMicros = excluded.reservedMicros, " +
      "spentMicros = excluded.spentMicros, reviews = excluded.reviews",
    spend.month,
    spend.reservedMicros,
    spend.spentMicros,
    spend.reviews,
  );
}

function selectDaily(sql: SqlStorage, studioId: string, day: string): number {
  return (
    first<{ reviews: number }>(
      sql,
      "SELECT reviews FROM ReviewDaily WHERE studioId = ? AND day = ?",
      studioId,
      day,
    )?.reviews ?? 0
  );
}

/**
 * How many reviews of a studio's are waiting or under way, a
 * maintainer's reruns aside, which the daily cap never counts.
 */
function countTasksOf(sql: SqlStorage, studioId: string): number {
  return one<{ n: number }>(
    sql,
    "SELECT count(*) AS n FROM ReviewTask WHERE studioId = ? AND rerun = 0",
    studioId,
  ).n;
}

function countDaily(sql: SqlStorage, studioId: string, day: string): void {
  sql.exec(
    "INSERT INTO ReviewDaily (studioId, day, reviews) VALUES (?, ?, 1) " +
      "ON CONFLICT (studioId, day) DO UPDATE SET reviews = reviews + 1",
    studioId,
    day,
  );
  // Only today's count is ever read.
  sql.exec("DELETE FROM ReviewDaily WHERE day < ?", day);
}

function selectSettings(sql: SqlStorage): Partial<Verdict.Settings> {
  return (
    first<Verdict.Settings>(
      sql,
      "SELECT mode, ceilingMicros FROM ReviewSettings WHERE id = 1",
    ) ?? {}
  );
}

function putSettings(
  sql: SqlStorage,
  settings: Verdict.Settings,
  at: number,
): void {
  sql.exec(
    "INSERT INTO ReviewSettings (id, mode, ceilingMicros, updatedAt) " +
      "VALUES (1, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET mode = " +
      "excluded.mode, ceilingMicros = excluded.ceilingMicros, " +
      "updatedAt = excluded.updatedAt",
    settings.mode,
    settings.ceilingMicros,
    at,
  );
}

export {
  migrations,
  insert,
  selectByGallery,
  selectLatestAgent,
  selectByDigest,
  selectUrgent,
  selectSince,
  markWithdrawn,
  deleteByStory,
  deleteByStudio,
  putTask,
  selectTask,
  selectWaiting,
  markStarted,
  deleteTask,
  selectSpend,
  putSpend,
  selectDaily,
  countTasksOf,
  countDaily,
  selectSettings,
  putSettings,
};
