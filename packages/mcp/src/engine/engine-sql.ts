/**
 * The story's engine memo (core's EngineMemo) in its SQLite storage,
 * read synchronously, as a fold that asks a component's hook must be
 * answered at once. What it holds is a pure function of the code a key
 * names, so it is never invalidated, only outgrown.
 */

import type { EngineMemo } from "@vizmode/core/hosted";
import migration0001 from "../../migrations/engine/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";

const engineMigrations: readonly Migration[] = [
  { aspect: "engine", version: 1, name: "initial", sql: migration0001 },
];

/** The memo over a Durable Object's SQL, with the values read cached. */
function sqlMemo(sql: SqlStorage): EngineMemo {
  const read = new Map<string, unknown>();
  return {
    get(key) {
      if (read.has(key)) {
        return read.get(key);
      }
      const row = first<{ value: string }>(
        sql,
        "SELECT value FROM EngineMemo WHERE memoKey = ?",
        key,
      );
      const value =
        row === undefined ? undefined : (JSON.parse(row.value) as unknown);
      if (value !== undefined) {
        read.set(key, value);
      }
      return value;
    },
    set(key, value) {
      read.set(key, value);
      sql.exec(
        "INSERT INTO EngineMemo (memoKey, value) VALUES (?, ?) " +
          "ON CONFLICT (memoKey) DO UPDATE SET value = excluded.value",
        key,
        JSON.stringify(value ?? null),
      );
    },
  };
}

export { engineMigrations as migrations, sqlMemo };
