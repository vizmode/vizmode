/**
 * The gallery's ranking snapshots in the PublicDomain's storage: each
 * snapshot, each published story's places in it, and what changed
 * since the newest (rank-ops.ts).
 */

import migration0001 from "../../migrations/rank/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";

const rankMigrations: readonly Migration[] = [
  { aspect: "rank", version: 1, name: "initial", sql: migration0001 },
];

/** A story's places in a snapshot. */
export interface Entry {
  readonly storyId: string;
  readonly popular: number;
  readonly top: number;
}

/** What may have changed since the newest snapshot. */
export type Change = "scores" | "members";

/** The newest snapshot, if any was taken. */
function selectNewest(
  sql: SqlStorage,
): { readonly snapshot: number; readonly takenAt: number } | undefined {
  return first(
    sql,
    "SELECT snapshot, takenAt FROM RankSnapshot " +
      "ORDER BY snapshot DESC LIMIT 1",
  );
}

/** Whether a snapshot is still kept. */
function selectKept(sql: SqlStorage, snapshot: number): boolean {
  return (
    first(sql, "SELECT 1 FROM RankSnapshot WHERE snapshot = ?", snapshot) !==
    undefined
  );
}

/**
 * Takes a snapshot of these places, superseding the newest: answers
 * its number, one past the newest's.
 */
function insertSnapshot(
  sql: SqlStorage,
  entries: readonly Entry[],
  now: number,
): number {
  sql.exec(
    "UPDATE RankSnapshot SET supersededAt = ? WHERE supersededAt IS NULL",
    now,
  );
  const { snapshot } = one<{ snapshot: number }>(
    sql,
    "INSERT INTO RankSnapshot (snapshot, takenAt) " +
      "SELECT coalesce(max(snapshot), 0) + 1, ? FROM RankSnapshot " +
      "RETURNING snapshot",
    now,
  );
  if (entries.length > 0) {
    sql.exec(
      "INSERT INTO RankEntry (snapshot, storyId, popular, top) " +
        "SELECT ?, value ->> '$.storyId', value ->> '$.popular', " +
        "value ->> '$.top' FROM json_each(?)",
      snapshot,
      JSON.stringify(entries),
    );
  }
  return snapshot;
}

/**
 * Deletes the snapshots superseded before `before`, and their places;
 * answers when the next of those kept was superseded, if any was, for
 * the alarm to come back for it.
 */
function deleteSuperseded(sql: SqlStorage, before: number): number | null {
  sql.exec(
    "DELETE FROM RankEntry WHERE snapshot IN (SELECT snapshot FROM " +
      "RankSnapshot WHERE supersededAt IS NOT NULL AND supersededAt < ?)",
    before,
  );
  sql.exec(
    "DELETE FROM RankSnapshot WHERE supersededAt IS NOT NULL " +
      "AND supersededAt < ?",
    before,
  );
  return (
    first<{ at: number | null }>(
      sql,
      "SELECT min(supersededAt) AS at FROM RankSnapshot " +
        "WHERE supersededAt IS NOT NULL",
    )?.at ?? null
  );
}

/** Deletes a story's places in every snapshot, as the story is deleted. */
function deleteByStory(sql: SqlStorage, storyId: string): void {
  sql.exec("DELETE FROM RankEntry WHERE storyId = ?", storyId);
}

/** Notes that something changed since the newest snapshot. */
function markChanged(sql: SqlStorage, change: Change): void {
  sql.exec(
    "INSERT INTO RankState (name, value) VALUES (?, 1) " +
      "ON CONFLICT (name) DO UPDATE SET value = 1",
    change,
  );
}

/** What changed since the newest snapshot. */
function selectChanged(sql: SqlStorage): Set<Change> {
  return new Set(
    rows<{ name: Change }>(
      sql,
      "SELECT name FROM RankState WHERE value = 1",
    ).map((r) => r.name),
  );
}

/** Notes that the newest snapshot has everything. */
function clearChanged(sql: SqlStorage): void {
  sql.exec("UPDATE RankState SET value = 0");
}

export {
  rankMigrations as migrations,
  selectNewest,
  selectKept,
  insertSnapshot,
  deleteSuperseded,
  deleteByStory,
  markChanged,
  selectChanged,
  clearChanged,
};
