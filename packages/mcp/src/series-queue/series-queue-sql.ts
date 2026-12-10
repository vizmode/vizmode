/** A studio's series stories waiting their turn for review, in its storage. */

import migration0001 from "../../migrations/series-queue/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { one, rows } from "../util/sql.ts";
import * as Queued from "./series-queue.ts";

const queueMigrations: readonly Migration[] = [
  { aspect: "series-queue", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS =
  "q.studioId AS studioId, q.storyId AS storyId, q.seriesId AS seriesId, " +
  "q.license AS license, q.credit AS credit, q.pictures AS pictures, " +
  "q.category AS category, q.queuedAt AS queuedAt, q.attempts AS attempts";

/** Puts a story in the queue, or puts it back, keeping its place. */
function putQueued(sql: SqlStorage, q: Queued.Def, queuedAt: number): void {
  sql.exec(
    "INSERT INTO SeriesQueue (studioId, storyId, seriesId, license, credit, " +
      "pictures, category, queuedAt, attempts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0) " +
      "ON CONFLICT (studioId, storyId) DO UPDATE SET seriesId = excluded.seriesId, " +
      "license = excluded.license, credit = excluded.credit, " +
      "pictures = excluded.pictures, category = excluded.category, " +
      "attempts = 0",
    q.studioId,
    q.storyId,
    q.seriesId,
    q.license,
    q.credit,
    q.pictures ? 1 : 0,
    q.category,
    queuedAt,
  );
}

/** Puts back one whose submission failed for want of an answer, counted. */
function putBack(sql: SqlStorage, q: Queued.Val): void {
  sql.exec(
    "INSERT INTO SeriesQueue (studioId, storyId, seriesId, license, credit, " +
      "pictures, category, queuedAt, attempts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (studioId, storyId) DO NOTHING",
    q.studioId,
    q.storyId,
    q.seriesId,
    q.license,
    q.credit,
    q.pictures ? 1 : 0,
    q.category,
    q.queuedAt,
    q.attempts + 1,
  );
}

/**
 * Forgets each that no longer waits for the series it was published
 * with: taken out of it, moved to another, deleted, or the series gone.
 */
function deleteOrphans(sql: SqlStorage, studioId: string): void {
  sql.exec(
    "DELETE FROM SeriesQueue WHERE studioId = ? AND NOT EXISTS (" +
      "SELECT 1 FROM SeriesStory s WHERE s.studioId = SeriesQueue.studioId " +
      "AND s.storyId = SeriesQueue.storyId AND s.seriesId = SeriesQueue.seriesId)",
    studioId,
  );
}

/**
 * Those waiting, first queued first, and in each series in its order;
 * at most `limit`. Only those still in the series they wait for.
 */
function selectNext(
  sql: SqlStorage,
  studioId: string,
  limit: number,
): Queued.Val[] {
  return rows<Queued.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM SeriesQueue q JOIN SeriesStory s ON s.studioId = q.studioId " +
      "AND s.storyId = q.storyId AND s.seriesId = q.seriesId " +
      "WHERE q.studioId = ? ORDER BY q.queuedAt, s.position LIMIT ?",
    studioId,
    limit,
  ).flatMap((r) => Queued.fromRow(r) ?? []);
}

/** The stories of a series waiting their turn, by story id. */
function selectOfSeries(
  sql: SqlStorage,
  ref: { readonly studioId: string; readonly seriesId: string },
): string[] {
  return rows<{ storyId: string }>(
    sql,
    "SELECT q.storyId AS storyId FROM SeriesQueue q JOIN SeriesStory s " +
      "ON s.studioId = q.studioId AND s.storyId = q.storyId " +
      "AND s.seriesId = q.seriesId WHERE q.studioId = ? AND q.seriesId = ? " +
      "ORDER BY s.position",
    ref.studioId,
    ref.seriesId,
  ).map((r) => r.storyId);
}

/** How many of the studio's wait, orphans among them until forgotten. */
function countQueued(sql: SqlStorage, studioId: string): number {
  return one<{ n: number }>(
    sql,
    "SELECT count(*) AS n FROM SeriesQueue WHERE studioId = ?",
    studioId,
  ).n;
}

function deleteQueued(sql: SqlStorage, ref: Queued.Ref): void {
  sql.exec(
    "DELETE FROM SeriesQueue WHERE studioId = ? AND storyId = ?",
    ref.studioId,
    ref.storyId,
  );
}

/** Forgets every story waiting for a series. */
function deleteOfSeries(
  sql: SqlStorage,
  ref: { readonly studioId: string; readonly seriesId: string },
): void {
  sql.exec(
    "DELETE FROM SeriesQueue WHERE studioId = ? AND seriesId = ?",
    ref.studioId,
    ref.seriesId,
  );
}

/**
 * Credits the studio's waiting stories by a new name where they credit
 * it by `from` exactly: its person's old handle, as they change it, as
 * the PublicDomain's renameCredit does for those submitted already.
 */
function renameCredit(
  sql: SqlStorage,
  studioId: string,
  from: string,
  to: string,
): void {
  sql.exec(
    "UPDATE SeriesQueue SET credit = ? WHERE studioId = ? AND credit = ?",
    to,
    studioId,
    from,
  );
}

export {
  queueMigrations as migrations,
  putQueued,
  putBack,
  deleteOrphans,
  selectNext,
  selectOfSeries,
  countQueued,
  deleteQueued,
  deleteOfSeries,
  renameCredit,
};
