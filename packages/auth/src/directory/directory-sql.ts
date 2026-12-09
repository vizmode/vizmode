/** The directory's listings of registered issuers, and its member index. */

import migration0001 from "../../migrations/directory/0001-initial.sql";
import migration0002 from "../../migrations/directory/0002-member-issuer.sql";
import migration0003 from "../../migrations/directory/0003-promo.sql";
import type * as Issuer from "../issuer/issuer.ts";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type * as Directory from "./directory.ts";

const directoryMigrations: readonly Migration[] = [
  { aspect: "directory", version: 1, name: "initial", sql: migration0001 },
  {
    aspect: "directory",
    version: 2,
    name: "member-issuer",
    sql: migration0002,
  },
  { aspect: "directory", version: 3, name: "promo", sql: migration0003 },
];

/** An issuer's members, a page at a time, by person id after `after`. */
function selectMembersOfIssuer(
  sql: SqlStorage,
  issuer: string,
  after: string,
  limit: number,
): Directory.Member[] {
  return rows<Directory.Member>(
    sql,
    "SELECT personId, issuer, emailHash, createdAt FROM Member " +
      "WHERE issuer = ? AND personId > ? ORDER BY personId LIMIT ?",
    issuer,
    after,
    limit,
  );
}

/** Every member, a page at a time after `after`. */
function selectAllMembers(
  sql: SqlStorage,
  after: string,
  limit: number,
): Directory.Member[] {
  return rows<Directory.Member>(
    sql,
    "SELECT personId, issuer, emailHash, createdAt FROM Member " +
      "WHERE personId > ? ORDER BY personId LIMIT ?",
    after,
    limit,
  );
}

function selectListings(sql: SqlStorage): Issuer.Val[] {
  return rows<Issuer.Val>(
    sql,
    "SELECT issuer, name, tenant, registeredAt FROM Listing ORDER BY registeredAt, issuer",
  );
}

function upsertListing(sql: SqlStorage, val: Issuer.Val): void {
  sql.exec(
    "INSERT INTO Listing (issuer, name, tenant, registeredAt) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (issuer) DO UPDATE SET name = excluded.name, tenant = excluded.tenant",
    val.issuer,
    val.name,
    val.tenant,
    val.registeredAt,
  );
}

function deleteListing(sql: SqlStorage, ref: Issuer.Ref): boolean {
  return (
    sql.exec("DELETE FROM Listing WHERE issuer = ?", ref.issuer).rowsWritten > 0
  );
}

function insertMember(sql: SqlStorage, member: Directory.Member): void {
  sql.exec(
    "INSERT INTO Member (personId, issuer, emailHash, createdAt) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (personId) DO UPDATE SET emailHash = excluded.emailHash",
    member.personId,
    member.issuer,
    member.emailHash,
    member.createdAt,
  );
}

function selectMembers(sql: SqlStorage, emailHash: string): Directory.Member[] {
  return rows<Directory.Member>(
    sql,
    "SELECT personId, issuer, emailHash, createdAt FROM Member WHERE emailHash = ? ORDER BY createdAt",
    emailHash,
  );
}

function deleteMember(sql: SqlStorage, personId: string): boolean {
  return (
    sql.exec("DELETE FROM Member WHERE personId = ?", personId).rowsWritten > 0
  );
}

/** Every promo code made, oldest first. */
function selectPromoCodes(sql: SqlStorage): string[] {
  return rows<{ code: string }>(
    sql,
    "SELECT code FROM PromoListing ORDER BY createdAt, code",
  ).map((r) => r.code);
}

function insertPromoCode(sql: SqlStorage, code: string, at: number): void {
  sql.exec(
    "INSERT INTO PromoListing (code, createdAt) VALUES (?, ?) " +
      "ON CONFLICT (code) DO NOTHING",
    code,
    at,
  );
}

/**
 * For the census: the work accounts there are, those made from `since`
 * on, and the issuers that made them, as bare counts.
 */
function countMembers(
  sql: SqlStorage,
  since: number,
): { members: number; recent: number; issuers: number } {
  return first<{ members: number; recent: number; issuers: number }>(
    sql,
    "SELECT COUNT(*) AS members, COALESCE(SUM(createdAt >= ?), 0) AS recent, " +
      "COUNT(DISTINCT issuer) AS issuers FROM Member",
    since,
  )!;
}

/** How many issuers the maintainer registered, for the census. */
function countListings(sql: SqlStorage): number {
  return first<{ n: number }>(sql, "SELECT COUNT(*) AS n FROM Listing")!.n;
}

export {
  directoryMigrations as migrations,
  selectPromoCodes,
  insertPromoCode,
  selectListings,
  upsertListing,
  deleteListing,
  insertMember,
  selectMembers,
  selectMembersOfIssuer,
  selectAllMembers,
  deleteMember,
  countMembers,
  countListings,
};
