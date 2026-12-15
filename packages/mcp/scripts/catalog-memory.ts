/**
 * A publish target in memory (catalog-publish.ts): a SQLite database
 * with the catalog's tables, and a map for a bucket, for a dry run of
 * the publish script, which reaches nothing.
 */

import { DatabaseSync } from "node:sqlite";
import type { PublishTarget } from "../src/catalog/catalog-publish.ts";

export function memoryTarget(): PublishTarget & {
  readonly objects: Map<string, string>;
} {
  const db = new DatabaseSync(":memory:");
  const objects = new Map<string, string>();
  return {
    objects,
    run: (statements) => {
      db.exec("BEGIN");
      try {
        for (const s of statements) {
          // Read as BigInts: after a contentless full-text row is deleted,
          // the last rowid SQLite reports can pass 2^53, and run() would
          // throw reading it as a number.
          const statement = db.prepare(s.sql);
          statement.setReadBigInts(true);
          statement.run(...s.params);
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return Promise.resolve();
    },
    all: (sql, params) =>
      Promise.resolve(
        db.prepare(sql).all(...params) as Record<string, unknown>[],
      ),
    hasObject: (key) => Promise.resolve(objects.has(key)),
    putObject: (key, text) => {
      objects.set(key, text);
      return Promise.resolve();
    },
  };
}
