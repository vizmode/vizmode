/**
 * Schema migrations for a Durable Object's SQLite storage, by aspect:
 * each aspect numbers its own, and a tracking table records which have
 * run, so that applying them on every wake costs one read when nothing
 * is new.
 */

import { rows } from "./sql.ts";

export interface Migration {
  readonly aspect: string;
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export function applyAspectMigrations(
  sql: SqlStorage,
  migrations: readonly Migration[],
): void {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS AspectMigration (" +
      "aspect TEXT NOT NULL, version INTEGER NOT NULL, name TEXT NOT NULL, " +
      "appliedAt INTEGER NOT NULL, PRIMARY KEY (aspect, version))",
  );
  const done = new Set(
    rows<{ aspect: string; version: number }>(
      sql,
      "SELECT aspect, version FROM AspectMigration",
    ).map((r) => `${r.aspect}\u0000${r.version}`),
  );
  for (const m of migrations) {
    if (done.has(`${m.aspect}\u0000${m.version}`)) {
      continue;
    }
    sql.exec(m.sql);
    sql.exec(
      "INSERT INTO AspectMigration (aspect, version, name, appliedAt) " +
        "VALUES (?, ?, ?, ?)",
      m.aspect,
      m.version,
      m.name,
      Date.now(),
    );
  }
}
