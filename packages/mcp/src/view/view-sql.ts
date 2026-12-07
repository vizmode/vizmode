/**
 * Views in the PublicDomain's storage: each day's secret, the day's
 * views by digest, and each story's count (view-ops.ts says how they
 * are made and why nothing kept names anyone).
 */

import migration0001 from "../../migrations/view/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";

const viewMigrations: readonly Migration[] = [
  { aspect: "view", version: 1, name: "initial", sql: migration0001 },
];

/** A view as the day keeps it: its digests and its story. */
export interface Seen {
  readonly visitor: string;
  readonly address: string;
  readonly storyId: string;
  readonly day: string;
}

/** The day's secret, if it has one yet. */
function selectSalt(sql: SqlStorage, day: string): string | undefined {
  return first<{ salt: string }>(
    sql,
    "SELECT salt FROM ViewSalt WHERE day = ?",
    day,
  )?.salt;
}

/** Keeps the day's secret; one made by another caller first wins. */
function insertSalt(sql: SqlStorage, day: string, salt: string): void {
  sql.exec(
    "INSERT OR IGNORE INTO ViewSalt (day, salt) VALUES (?, ?)",
    day,
    salt,
  );
}

/** How many browsers one address has counted for its story today. */
function countAddress(sql: SqlStorage, address: string): number {
  return one<{ n: number }>(
    sql,
    "SELECT count(*) AS n FROM ViewSeen WHERE address = ?",
    address,
  ).n;
}

/** Keeps a view; answers false if the browser's was kept already. */
function insertSeen(sql: SqlStorage, seen: Seen): boolean {
  return (
    rows(
      sql,
      "INSERT OR IGNORE INTO ViewSeen (visitor, address, storyId, day) " +
        "VALUES (?, ?, ?, ?) RETURNING storyId",
      seen.visitor,
      seen.address,
      seen.storyId,
      seen.day,
    ).length > 0
  );
}

/**
 * Adds every view not yet counted to its story's count, and marks them
 * counted, in one step; answers how many there were.
 */
function rollUp(sql: SqlStorage): number {
  const added = rows<{ storyId: string; n: number }>(
    sql,
    "SELECT storyId, count(*) AS n FROM ViewSeen WHERE counted = 0 " +
      "GROUP BY storyId",
  );
  for (const { storyId, n } of added) {
    sql.exec(
      "INSERT INTO ViewCount (storyId, views) VALUES (?, ?) " +
        "ON CONFLICT (storyId) DO UPDATE SET views = views + excluded.views",
      storyId,
      n,
    );
  }
  sql.exec("UPDATE ViewSeen SET counted = 1 WHERE counted = 0");
  return added.reduce((a, r) => a + r.n, 0);
}

/**
 * Deletes the views and the secrets of every day before `day`, once
 * they are counted: after this, nothing is left to match a browser by.
 */
function deleteBefore(sql: SqlStorage, day: string): void {
  sql.exec("DELETE FROM ViewSeen WHERE day < ? AND counted = 1", day);
  sql.exec("DELETE FROM ViewSalt WHERE day < ?", day);
}

/** Whether any day's views or secret are kept: the alarm must come back. */
function selectAnyKept(sql: SqlStorage): boolean {
  return (
    first(sql, "SELECT 1 FROM ViewSalt LIMIT 1") !== undefined ||
    first(sql, "SELECT 1 FROM ViewSeen LIMIT 1") !== undefined
  );
}

/** Whether any view waits to be counted. */
function selectAnyUncounted(sql: SqlStorage): boolean {
  return (
    first(sql, "SELECT 1 FROM ViewSeen WHERE counted = 0 LIMIT 1") !== undefined
  );
}

/** The counts of these stories, those that have any. */
function selectCounts(
  sql: SqlStorage,
  storyIds: readonly string[],
): { readonly storyId: string; readonly views: number }[] {
  if (storyIds.length === 0) {
    return [];
  }
  return rows(
    sql,
    "SELECT storyId, views FROM ViewCount " +
      "WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  );
}

/** Every story's count: what a snapshot of the gallery ranks by. */
function selectAllCounts(
  sql: SqlStorage,
): { readonly storyId: string; readonly views: number }[] {
  return rows(sql, "SELECT storyId, views FROM ViewCount");
}

/** Deletes a story's views, counted or not, as the story is deleted. */
function deleteByStory(sql: SqlStorage, storyId: string): void {
  sql.exec("DELETE FROM ViewSeen WHERE storyId = ?", storyId);
  sql.exec("DELETE FROM ViewCount WHERE storyId = ?", storyId);
}

export {
  viewMigrations as migrations,
  selectSalt,
  insertSalt,
  countAddress,
  insertSeen,
  rollUp,
  deleteBefore,
  selectAnyKept,
  selectAnyUncounted,
  selectCounts,
  selectAllCounts,
  deleteByStory,
};
