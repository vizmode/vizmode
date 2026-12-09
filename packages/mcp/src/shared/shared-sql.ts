/** Whether a story is shared, and its snapshot, in its own storage. */

import migration0001 from "../../migrations/shared/0001-initial.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";

const sharedMigrations: readonly Migration[] = [
  { aspect: "shared", version: 1, name: "initial", sql: migration0001 },
];

/** The story's row, as shared-ops.ts reads it. */
export interface SharedVal {
  readonly shared: boolean;
  readonly revision: string | null;
  readonly told: boolean;
  readonly due: number | null;
  readonly attempts: number;
}

function selectShared(sql: SqlStorage, ref: Story.Ref): SharedVal | undefined {
  const row = first<{
    shared: number;
    revision: string | null;
    told: number;
    due: number | null;
    attempts: number;
  }>(
    sql,
    "SELECT shared, revision, told, due, attempts FROM Shared WHERE storyId = ?",
    ref.storyId,
  );
  return row === undefined
    ? undefined
    : { ...row, shared: row.shared === 1, told: row.told === 1 };
}

/**
 * Shared, a snapshot is due at once; unshared, none is, and the one it
 * had names nothing.
 */
function upsertShared(
  sql: SqlStorage,
  ref: Story.Ref,
  shared: boolean,
  now: number,
): void {
  sql.exec(
    "INSERT INTO Shared (storyId, shared, revision, told, due, attempts) " +
      "VALUES (?, ?, NULL, 0, ?, 0) ON CONFLICT (storyId) DO UPDATE SET " +
      "shared = excluded.shared, due = excluded.due, attempts = 0, " +
      "revision = CASE WHEN excluded.shared = 1 THEN revision END, " +
      "told = CASE WHEN excluded.shared = 1 THEN told ELSE 0 END",
    ref.storyId,
    shared ? 1 : 0,
    shared ? now : null,
  );
}

/** Notes the snapshot kept and told, and that nothing is due. */
function updateKept(sql: SqlStorage, ref: Story.Ref, revision: string): void {
  sql.exec(
    "UPDATE Shared SET revision = ?, told = 1, due = NULL, attempts = 0 " +
      "WHERE storyId = ?",
    revision,
    ref.storyId,
  );
}

/** Puts the next look off, after a try that failed. */
function updateDue(
  sql: SqlStorage,
  ref: Story.Ref,
  due: number,
  failed: boolean,
): void {
  sql.exec(
    "UPDATE Shared SET due = ?, attempts = attempts + ? WHERE storyId = ?",
    due,
    failed ? 1 : 0,
    ref.storyId,
  );
}

export {
  sharedMigrations as migrations,
  selectShared as select,
  upsertShared as upsert,
  updateKept,
  updateDue,
};
