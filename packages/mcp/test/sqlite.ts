/**
 * A Durable Object's SQL storage, as far as the unit tests need it,
 * over Node's own SQLite (which has FTS5, as workerd's does), so a
 * storage layer's queries run as written, without a Worker.
 *
 * Importing this also lets Node load a migration's `.sql` file as
 * the bundler does, as its text; import the code under test after it,
 * with a dynamic import, since static imports load before this runs.
 */

import fs from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import type { SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";

registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith("file:") && url.endsWith(".sql")) {
      const text = fs.readFileSync(fileURLToPath(url), "utf8");
      return {
        format: "module",
        source: `export default ${JSON.stringify(text)};`,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

/** Whether a query is more than one statement, as a migration is. */
function isScript(query: string): boolean {
  const statements = query
    .replace(/--[^\n]*/g, "")
    .split(";")
    .filter((s) => s.trim() !== "");
  return statements.length > 1;
}

/** A fresh, empty database, and its storage as a Durable Object has it. */
export function memorySql(): { sql: SqlStorage; db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  const sql: SqlStorage = {
    exec(query: string, ...bindings: unknown[]): SqlStorageCursor {
      let all: Record<string, unknown>[] = [];
      if (bindings.length === 0 && isScript(query)) {
        db.exec(query);
      } else {
        const statement = db.prepare(query);
        all =
          statement.columns().length === 0
            ? (statement.run(...(bindings as SQLInputValue[])), [])
            : statement.all(...(bindings as SQLInputValue[]));
      }
      let i = 0;
      return {
        next: () =>
          i < all.length
            ? { done: false, value: all[i++]! }
            : { done: true, value: undefined },
        toArray: () => all.slice(i),
        one: () => {
          if (all.length !== 1) {
            throw new Error(`expected one row, got ${all.length}`);
          }
          return all[0]!;
        },
      };
    },
  };
  return { sql, db };
}
