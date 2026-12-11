/**
 * The index of the assets an explainer holds, in its own storage: the
 * content keys of R2 objects it may serve (#77). R2 is one space of
 * content keys across everyone's explainers, so the key alone says
 * nothing of whose an asset is; this does.
 */

import type { SessionRecord } from "@vizmode/core/hosted";
import { dataKeys } from "@vizmode/core/hosted";
import migration0001 from "../../migrations/media/0001-initial.sql";
import migration0002 from "../../migrations/media/0002-held.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";

const mediaMigrations: readonly Migration[] = [
  { aspect: "media", version: 1, name: "initial", sql: migration0001 },
  { aspect: "media", version: 2, name: "held", sql: migration0002 },
];

/**
 * The keys a record names: each line's narration audio, the pictures
 * in the story's table and in each beat's, and the data its library
 * versions import (core's data.ts). A key gets into a record only
 * through the session's own speech, pictures and data, keyed by
 * content it had, so a record names nothing its author did not have.
 */
function recordKeys(record: SessionRecord): Set<string> {
  const keys = new Set<string>();
  // The beats a change set displaced too: undo brings them back, audio
  // and pictures and all.
  const displaced = (record.changes ?? []).flatMap((c) => c.displaced);
  for (const beat of [...record.beats, ...displaced]) {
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
  for (const key of dataKeys(record.libraries)) {
    keys.add(key);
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

/** Every key the explainer's index holds. */
function selectAssets(sql: SqlStorage, ref: Story.Ref): string[] {
  return rows<{ key: string }>(
    sql,
    "SELECT key FROM Asset WHERE storyId = ? ORDER BY key",
    ref.storyId,
  ).map((r) => r.key);
}

/** Of these keys, those the explainer's index does not hold. */
function unheld(
  sql: SqlStorage,
  ref: Story.Ref,
  keys: Iterable<string>,
): string[] {
  return [...new Set(keys)].filter((k) => !holdsAsset(sql, ref, k));
}

/**
 * Takes keys out of the index: only those a fork held and then found
 * gone (media-ops.ts), which the story never named.
 */
function deleteAssets(
  sql: SqlStorage,
  ref: Story.Ref,
  keys: readonly string[],
): void {
  sql.exec(
    "DELETE FROM Asset WHERE storyId = ? AND key IN " +
      "(SELECT value FROM json_each(?))",
    ref.storyId,
    JSON.stringify(keys),
  );
}

/** Whether the asset registry knows every key of the index. */
function selectHeld(sql: SqlStorage, ref: Story.Ref): boolean {
  return (
    first(
      sql,
      "SELECT since FROM AssetsHeld WHERE storyId = ?",
      ref.storyId,
    ) !== undefined
  );
}

function insertHeld(sql: SqlStorage, ref: Story.Ref): void {
  sql.exec(
    "INSERT OR IGNORE INTO AssetsHeld (storyId, since) VALUES (?, ?)",
    ref.storyId,
    Date.now(),
  );
}

export {
  mediaMigrations as migrations,
  recordKeys,
  insertAssets,
  holdsAsset,
  holdsAny,
  selectAssets,
  unheld,
  deleteAssets,
  selectHeld,
  insertHeld,
};
