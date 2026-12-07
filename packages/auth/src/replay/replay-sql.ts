/**
 * The assertions an issuer has had exchanged, each once: its jti is
 * spent in the issuer's object, which answers one request at a time, so
 * of two requests with one assertion exactly one is taken, wherever
 * they arrive. The library keeps a marker of its own in KV as well,
 * which is eventually consistent and so only a first line.
 */

import migration0001 from "../../migrations/replay/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";

const replayMigrations: readonly Migration[] = [
  { aspect: "replay", version: 1, name: "initial", sql: migration0001 },
];

/**
 * Spends a jti, by its digest, until `expiresAt` (ms); false if it was
 * spent already and has not yet expired. Expired ones are swept first,
 * so the table holds only what could still be presented.
 */
function spend(
  sql: SqlStorage,
  jtiHash: string,
  expiresAt: number,
  now: number,
): boolean {
  sql.exec("DELETE FROM Spent WHERE expiresAt <= ?", now);
  return (
    sql.exec(
      "INSERT INTO Spent (jtiHash, expiresAt) VALUES (?, ?) ON CONFLICT (jtiHash) DO NOTHING",
      jtiHash,
      expiresAt,
    ).rowsWritten > 0
  );
}

export { replayMigrations as migrations, spend };
