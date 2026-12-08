/** The directory's listings of registered issuers, and its member index. */

import migration0001 from "../../migrations/directory/0001-initial.sql";
import migration0002 from "../../migrations/directory/0002-member-issuer.sql";
import type * as Issuer from "../issuer/issuer.ts";
import type { Migration } from "../util/migrations.ts";
import { rows } from "../util/sql.ts";
import type * as Directory from "./directory.ts";

const directoryMigrations: readonly Migration[] = [
  { aspect: "directory", version: 1, name: "initial", sql: migration0001 },
  {
    aspect: "directory",
    version: 2,
    name: "member-issuer",
    sql: migration0002,
  },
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

export {
  directoryMigrations as migrations,
  selectListings,
  upsertListing,
  deleteListing,
  insertMember,
  selectMembers,
  selectMembersOfIssuer,
  selectAllMembers,
  deleteMember,
};
