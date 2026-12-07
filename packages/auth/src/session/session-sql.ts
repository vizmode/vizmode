/** A person's sessions and handoffs, by the digests of their secrets. */

import migration0001 from "../../migrations/session/0001-initial.sql";
import migration0002 from "../../migrations/session/0002-site-link.sql";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import type * as Session from "./session.ts";
import { WORK_SESSION_MS } from "./session.ts";

const sessionMigrations: readonly Migration[] = [
  { aspect: "session", version: 1, name: "initial", sql: migration0001 },
  { aspect: "session", version: 2, name: "site-link", sql: migration0002 },
];

/** How long a sign-in link is kept: an hour, which its limit counts over. */
const LINK_KEPT_MS = 60 * 60 * 1000;

function insertSession(
  sql: SqlStorage,
  def: Session.Def,
  now = Date.now(),
): void {
  sql.exec(
    "INSERT INTO Session (tokenHash, personId, audience, createdAt, " +
      "expiresAt) VALUES (?, ?, ?, ?, ?)",
    def.tokenHash,
    def.personId,
    def.audience,
    now,
    def.expiresAt,
  );
}

/** A session that has not expired, on the origin asked about. */
function selectLiveSession(
  sql: SqlStorage,
  ref: Session.Ref & { readonly audience: string },
  now = Date.now(),
): Session.Val | undefined {
  return first<Session.Val>(
    sql,
    "SELECT tokenHash, personId, audience, createdAt, expiresAt " +
      "FROM Session WHERE tokenHash = ? AND audience = ? AND expiresAt > ?",
    ref.tokenHash,
    ref.audience,
    now,
  );
}

function deleteSession(sql: SqlStorage, ref: Session.Ref): void {
  sql.exec("DELETE FROM Session WHERE tokenHash = ?", ref.tokenHash);
}

/** Every session of the person's, on every origin; how many there were. */
function deleteAllSessions(sql: SqlStorage): number {
  return sql.exec("DELETE FROM Session").rowsWritten;
}

/**
 * Expired sessions, handoffs and sign-in links, swept as new ones are
 * made. A sign-in link outlives its 5 minutes: spent, it is kept while
 * the session it opened could last, so a second use can end that
 * session, and every link is kept an hour, which its limit counts.
 */
function deleteExpired(sql: SqlStorage, now = Date.now()): void {
  sql.exec("DELETE FROM Session WHERE expiresAt <= ?", now);
  sql.exec("DELETE FROM Handoff WHERE expiresAt <= ?", now);
  sql.exec(
    "DELETE FROM SiteLink WHERE createdAt <= ? AND vouchedAt <= ?",
    now - LINK_KEPT_MS,
    now - WORK_SESSION_MS,
  );
}

function insertSiteLink(sql: SqlStorage, def: Session.SiteLinkDef): void {
  sql.exec(
    "INSERT INTO SiteLink (codeHash, personId, destination, vouchedAt, " +
      "createdAt, expiresAt) VALUES (?, ?, ?, ?, ?, ?)",
    def.codeHash,
    def.personId,
    def.destination,
    def.vouchedAt,
    def.createdAt,
    def.expiresAt,
  );
}

/** How many sign-in links were made since `since`. */
function countSiteLinksSince(sql: SqlStorage, since: number): number {
  return (
    first<{ n: number }>(
      sql,
      "SELECT count(*) AS n FROM SiteLink WHERE createdAt > ?",
      since,
    )?.n ?? 0
  );
}

function selectSiteLink(
  sql: SqlStorage,
  codeHash: string,
): Session.SiteLinkVal | undefined {
  return first<Session.SiteLinkVal>(
    sql,
    "SELECT codeHash, personId, destination, vouchedAt, createdAt, " +
      "expiresAt, redeemedAt, sessionHash FROM SiteLink WHERE codeHash = ?",
    codeHash,
  );
}

/**
 * Spends a sign-in link for the session it opens: true only for the
 * first spending, so a link opens one session, however it is raced.
 */
function redeemSiteLink(
  sql: SqlStorage,
  codeHash: string,
  redeemedAt: number,
  sessionHash: string,
): boolean {
  return (
    sql.exec(
      "UPDATE SiteLink SET redeemedAt = ?, sessionHash = ? " +
        "WHERE codeHash = ? AND redeemedAt IS NULL",
      redeemedAt,
      sessionHash,
      codeHash,
    ).rowsWritten > 0
  );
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
  deleteAllSessions as removeAll,
  deleteExpired,
  insertHandoff,
  takeHandoff,
  insertSiteLink,
  countSiteLinksSince,
  selectSiteLink,
  redeemSiteLink,
};
