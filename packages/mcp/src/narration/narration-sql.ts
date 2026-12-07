/** The narration a story is to voice again, in its own storage. */

import migration0001 from "../../migrations/narration/0001-initial.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import type * as Narration from "./narration.ts";

const narrationMigrations: readonly Migration[] = [
  { aspect: "narration", version: 1, name: "initial", sql: migration0001 },
];

function selectRetry(
  sql: SqlStorage,
  ref: Story.Ref,
): Narration.Val | undefined {
  return first<Narration.Val>(
    sql,
    "SELECT storyId, since, due FROM NarrationRetry WHERE storyId = ?",
    ref.storyId,
  );
}

/** Sets when the lines are next voiced, and since when they fail. */
function saveRetry(sql: SqlStorage, val: Narration.Val): void {
  sql.exec(
    "INSERT INTO NarrationRetry (storyId, since, due) VALUES (?, ?, ?) " +
      "ON CONFLICT (storyId) DO UPDATE SET since = excluded.since, due = excluded.due",
    val.storyId,
    val.since,
    val.due,
  );
}

function deleteRetry(sql: SqlStorage, ref: Story.Ref): void {
  sql.exec("DELETE FROM NarrationRetry WHERE storyId = ?", ref.storyId);
}

export {
  narrationMigrations as migrations,
  selectRetry,
  saveRetry,
  deleteRetry,
};
