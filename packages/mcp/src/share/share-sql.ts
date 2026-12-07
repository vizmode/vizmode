/** Share links in the PublicDomain's storage. */

import migration0001 from "../../migrations/share/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import type * as Share from "./share.ts";

const shareMigrations: readonly Migration[] = [
  { aspect: "share", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS = "shareId, storyId, studioId, sharedAt";

function selectShare(sql: SqlStorage, ref: Share.Ref): Share.Val | undefined {
  return first<Share.Val>(
    sql,
    "SELECT " + COLUMNS + " FROM Share WHERE shareId = ?",
    ref.shareId,
  );
}

function selectByStory(
  sql: SqlStorage,
  storyId: string,
): Share.Val | undefined {
  return first<Share.Val>(
    sql,
    "SELECT " + COLUMNS + " FROM Share WHERE storyId = ?",
    storyId,
  );
}

/** The shares of these stories, those that have one. */
function selectByStories(
  sql: SqlStorage,
  storyIds: readonly string[],
): Share.Val[] {
  if (storyIds.length === 0) {
    return [];
  }
  return rows<Share.Val>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Share WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  );
}

function insertShare(sql: SqlStorage, def: Share.Def): Share.Val {
  return one<Share.Val>(
    sql,
    "INSERT INTO Share (shareId, storyId, studioId, sharedAt) " +
      "VALUES (?, ?, ?, ?) RETURNING " +
      COLUMNS,
    def.shareId,
    def.storyId,
    def.studioId,
    Date.now(),
  );
}

/** Deletes the story's share, if it has one, for its own studio only. */
function deleteByStory(
  sql: SqlStorage,
  owner: { readonly storyId: string; readonly studioId: string },
): void {
  sql.exec(
    "DELETE FROM Share WHERE storyId = ? AND studioId = ?",
    owner.storyId,
    owner.studioId,
  );
}

export {
  shareMigrations as migrations,
  selectShare as select,
  selectByStory,
  selectByStories,
  insertShare as insert,
  deleteByStory,
};
