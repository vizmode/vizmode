/** An issuer's registration, in its own object. */

import migration0001 from "../../migrations/issuer/0001-initial.sql";
import migration0002 from "../../migrations/issuer/0002-standing.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one } from "../util/sql.ts";
import type * as Issuer from "./issuer.ts";

const issuerMigrations: readonly Migration[] = [
  { aspect: "issuer", version: 1, name: "initial", sql: migration0001 },
  { aspect: "issuer", version: 2, name: "standing", sql: migration0002 },
];

const STANDING =
  "issuer, blockedAt, proofCode, proofContact, proofIssuedAt, provenAt";

/** The issuer's standing, if the maintainer ever set any. */
function selectStanding(sql: SqlStorage): Issuer.Standing | undefined {
  try {
    return first<Issuer.Standing>(sql, `SELECT ${STANDING} FROM Standing`);
  } catch {
    // No table yet: nothing was ever set, nor anything exchanged.
    return undefined;
  }
}

/** Sets the issuer's standing whole, as `change` makes it from what was. */
function upsertStanding(
  sql: SqlStorage,
  issuer: string,
  change: (was: Issuer.Standing) => Issuer.Standing,
): Issuer.Standing {
  const was = selectStanding(sql) ?? {
    issuer,
    blockedAt: null,
    proofCode: null,
    proofContact: null,
    proofIssuedAt: null,
    provenAt: null,
  };
  const s = change(was);
  return one<Issuer.Standing>(
    sql,
    `INSERT INTO Standing (${STANDING}) VALUES (?, ?, ?, ?, ?, ?) ` +
      "ON CONFLICT (issuer) DO UPDATE SET blockedAt = excluded.blockedAt, " +
      "proofCode = excluded.proofCode, proofContact = excluded.proofContact, " +
      "proofIssuedAt = excluded.proofIssuedAt, provenAt = excluded.provenAt " +
      `RETURNING ${STANDING}`,
    issuer,
    s.blockedAt,
    s.proofCode,
    s.proofContact,
    s.proofIssuedAt,
    s.provenAt,
  );
}

const COLUMNS = "issuer, name, tenant, registeredAt";

function selectRegistration(sql: SqlStorage): Issuer.Val | undefined {
  try {
    return first<Issuer.Val>(sql, `SELECT ${COLUMNS} FROM Registration`);
  } catch {
    // No table yet: the issuer was never registered, nor used.
    return undefined;
  }
}

/** Registers the issuer, or changes its name or tenant. */
function upsertRegistration(
  sql: SqlStorage,
  def: Issuer.Def,
  now: number,
): Issuer.Val {
  return one<Issuer.Val>(
    sql,
    "INSERT INTO Registration (issuer, name, tenant, registeredAt) " +
      "VALUES (?, ?, ?, ?) ON CONFLICT (issuer) DO UPDATE SET " +
      `name = excluded.name, tenant = excluded.tenant RETURNING ${COLUMNS}`,
    def.issuer,
    def.name,
    def.tenant,
    now,
  );
}

function deleteRegistration(sql: SqlStorage): boolean {
  return sql.exec("DELETE FROM Registration").rowsWritten > 0;
}

/** Deletes the issuer's standing whole. */
function deleteStanding(sql: SqlStorage): boolean {
  return sql.exec("DELETE FROM Standing").rowsWritten > 0;
}

export {
  issuerMigrations as migrations,
  selectRegistration as select,
  upsertRegistration as upsert,
  deleteRegistration as remove,
  deleteStanding,
  selectStanding,
  upsertStanding,
};
