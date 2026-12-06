/**
 * The index of the assets an explainer holds, in its own storage: the
 * content keys of R2 objects it may serve (#77). R2 is one space of
 * content keys across everyone's explainers, so the key alone says
 * nothing of whose an asset is; this does.
 */

import type { SessionRecord } from "@vizmode/core/hosted";
import migration0001 from "../../migrations/media/0001-initial.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";

const mediaMigrations: readonly Migration[] = [
  { aspect: "media", version: 1, name: "initial", sql: migration0001 },
];

/**
 * The keys a record names: each line's narration audio, and the
 * pictures in the story's table and in each beat's. A key gets into a
 * record only through the session's own speech and pictures, keyed by
 * content it had, so a record names nothing its author did not have.
 */
function recordKeys(record: SessionRecord): Set<string> {
  const keys = new Set<string>();
  for (const beat of record.beats) {
    for (const line of beat.lines) {
      if (line.audio !== undefined) {
        keys.add(line.audio);
      }
    }
    for (const image of Object.values(beat.images ?? {})) {
      keys.add(image.key);
    }
  }
  for (const image of Object.values(record.images ?? {})) {
    keys.add(image.key);
  }
  return keys;
}

/** Adds keys to the explainer's index; those it has stay. */
function insertAssets(
  sql: SqlStorage,
  ref: Story.Ref,
  keys: Iterable<string>,
): void {
  for (const key of keys) {
    sql.exec(
      "INSERT OR IGNORE INTO Asset (storyId, key) VALUES (?, ?)",
      ref.storyId,
      key,
    );
  }
}

/** Whether the explainer holds the asset by this key. */
function holdsAsset(sql: SqlStorage, ref: Story.Ref, key: string): boolean {
  return (
    first<{ key: string }>(
      sql,
      "SELECT key FROM Asset WHERE storyId = ? AND key = ?",
      ref.storyId,
      key,
    ) !== undefined
  );
}

/** Whether the explainer holds any asset at all. */
function holdsAny(sql: SqlStorage, ref: Story.Ref): boolean {
  return (
    first<{ key: string }>(
      sql,
      "SELECT key FROM Asset WHERE storyId = ? LIMIT 1",
      ref.storyId,
    ) !== undefined
  );
}

export {
  mediaMigrations as migrations,
  recordKeys,
  insertAssets,
  holdsAsset,
  holdsAny,
};
