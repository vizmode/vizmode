/** A person's sessions and handoffs, by the digests of their secrets. */

import migration0001 from "../../migrations/session/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import type * as Session from "./session.ts";

const sessionMigrations: readonly Migration[] = [
  { aspect: "session", version: 1, name: "initial", sql: migration0001 },
];

function insertSession(sql: SqlStorage, def: Session.Def): void {
  sql.exec(
    "INSERT INTO Session (tokenHash, personId, audience, createdAt, " +
      "expiresAt) VALUES (?, ?, ?, ?, ?)",
    def.tokenHash,
    def.personId,
    def.audience,
    Date.now(),
    def.expiresAt,
  );
}

/** A session that has not expired, on the origin asked about. */
function selectLiveSession(
  sql: SqlStorage,
  ref: Session.Ref & { readonly audience: string },
): Session.Val | undefined {
  return first<Session.Val>(
    sql,
    "SELECT tokenHash, personId, audience, createdAt, expiresAt " +
      "FROM Session WHERE tokenHash = ? AND audience = ? AND expiresAt > ?",
    ref.tokenHash,
    ref.audience,
    Date.now(),
  );
}

function deleteSession(sql: SqlStorage, ref: Session.Ref): void {
  sql.exec("DELETE FROM Session WHERE tokenHash = ?", ref.tokenHash);
}

/** Expired sessions and handoffs, swept as new ones are made. */
function deleteExpired(sql: SqlStorage): void {
  const now = Date.now();
  sql.exec("DELETE FROM Session WHERE expiresAt <= ?", now);
  sql.exec("DELETE FROM Handoff WHERE expiresAt <= ?", now);
}

function insertHandoff(sql: SqlStorage, def: Session.HandoffDef): void {
  sql.exec(
    "INSERT INTO Handoff (codeHash, personId, audience, challenge, " +
      "expiresAt) VALUES (?, ?, ?, ?, ?)",
    def.codeHash,
    def.personId,
    def.audience,
    def.challenge,
    def.expiresAt,
  );
}

/**
 * Takes a handoff: it is deleted as it is read, so it works once,
 * whatever the caller then makes of it.
 */
function takeHandoff(
  sql: SqlStorage,
  codeHash: string,
): Session.HandoffDef | undefined {
  return first<Session.HandoffDef>(
    sql,
    "DELETE FROM Handoff WHERE codeHash = ? RETURNING codeHash, personId, " +
      "audience, challenge, expiresAt",
    codeHash,
  );
}

export {
  sessionMigrations as migrations,
  insertSession as insert,
  selectLiveSession as selectLive,
  deleteSession as remove,
  deleteExpired,
  insertHandoff,
  takeHandoff,
};
