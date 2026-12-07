/** A shard of the asset registry in its AssetDomain's storage. */

import migration0001 from "../../migrations/asset/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import * as Asset from "./asset.ts";

const assetMigrations: readonly Migration[] = [
  { aspect: "asset", version: 1, name: "initial", sql: migration0001 },
];

function selectKey(sql: SqlStorage, key: string): Asset.KeyVal | undefined {
  const row = first<Asset.KeyRow>(
    sql,
    "SELECT key, legacy, condemned FROM AssetKey WHERE key = ?",
    key,
  );
  return row === undefined ? undefined : Asset.fromKeyRow(row);
}

function insertKey(sql: SqlStorage, key: string, legacy: boolean): void {
  sql.exec(
    "INSERT INTO AssetKey (key, legacy, condemned, since) VALUES (?, ?, 0, ?)",
    key,
    legacy ? 1 : 0,
    Date.now(),
  );
}

function deleteKey(sql: SqlStorage, key: string): void {
  sql.exec("DELETE FROM AssetKey WHERE key = ?", key);
}

/** Marks the key as having its objects deleted, or no longer. */
function setCondemned(sql: SqlStorage, key: string, condemned: boolean): void {
  sql.exec(
    "UPDATE AssetKey SET condemned = ? WHERE key = ?",
    condemned ? 1 : 0,
    key,
  );
}

/** Keys whose deletion failed or was cut off. */
function listCondemned(sql: SqlStorage): string[] {
  return rows<{ key: string }>(
    sql,
    "SELECT key FROM AssetKey WHERE condemned = 1 ORDER BY key",
  ).map((r) => r.key);
}

/** Keys no story holds. */
function listUnheld(sql: SqlStorage): string[] {
  return rows<{ key: string }>(
    sql,
    "SELECT key FROM AssetKey WHERE NOT EXISTS " +
      "(SELECT 1 FROM AssetHold WHERE AssetHold.key = AssetKey.key) " +
      "ORDER BY key",
  ).map((r) => r.key);
}

function insertHold(sql: SqlStorage, key: string, storyId: string): void {
  sql.exec(
    "INSERT OR IGNORE INTO AssetHold (key, storyId, since) VALUES (?, ?, ?)",
    key,
    storyId,
    Date.now(),
  );
}

/** Whether any story holds the key. */
function isHeld(sql: SqlStorage, key: string): boolean {
  return (
    first(sql, "SELECT 1 AS held FROM AssetHold WHERE key = ? LIMIT 1", key) !==
    undefined
  );
}

/** The keys a story holds here: all, or those of `keys` it holds. */
function selectHeldBy(
  sql: SqlStorage,
  storyId: string,
  keys?: readonly string[],
): string[] {
  return (
    keys === undefined
      ? rows<{ key: string }>(
          sql,
          "SELECT key FROM AssetHold WHERE storyId = ? ORDER BY key",
          storyId,
        )
      : rows<{ key: string }>(
          sql,
          "SELECT key FROM AssetHold WHERE storyId = ? AND key IN " +
            "(SELECT value FROM json_each(?)) ORDER BY key",
          storyId,
          JSON.stringify(keys),
        )
  ).map((r) => r.key);
}

function deleteHolds(
  sql: SqlStorage,
  storyId: string,
  keys: readonly string[],
): void {
  sql.exec(
    "DELETE FROM AssetHold WHERE storyId = ? AND key IN " +
      "(SELECT value FROM json_each(?))",
    storyId,
    JSON.stringify(keys),
  );
}

function selectSealedAt(sql: SqlStorage): number | null {
  return (
    first<{ sealedAt: number }>(
      sql,
      "SELECT sealedAt FROM AssetSeal WHERE one = 1",
    )?.sealedAt ?? null
  );
}

/** Seals the shard, if it is not sealed, and clears every legacy mark. */
function seal(storage: DurableObjectStorage, now: number): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    sql.exec(
      "INSERT OR IGNORE INTO AssetSeal (one, sealedAt) VALUES (1, ?)",
      now,
    );
    sql.exec("UPDATE AssetKey SET legacy = 0 WHERE legacy = 1");
  });
}

function selectStatus(sql: SqlStorage): Asset.Status {
  const counts = one<{
    keys: number;
    legacy: number | null;
    condemned: number | null;
  }>(
    sql,
    "SELECT count(*) AS keys, sum(legacy) AS legacy, " +
      "sum(condemned) AS condemned FROM AssetKey",
  );
  const holds = one<{ holds: number }>(
    sql,
    "SELECT count(*) AS holds FROM AssetHold",
  ).holds;
  const sealedAt = selectSealedAt(sql);
  return {
    keys: counts.keys,
    legacy: counts.legacy ?? 0,
    condemned: counts.condemned ?? 0,
    holds,
    sealedAt: sealedAt === null ? null : new Date(sealedAt).toISOString(),
  };
}

export {
  assetMigrations as migrations,
  selectKey,
  insertKey,
  deleteKey,
  setCondemned,
  listCondemned,
  listUnheld,
  insertHold,
  isHeld,
  selectHeldBy,
  deleteHolds,
  selectSealedAt,
  seal,
  selectStatus,
};
