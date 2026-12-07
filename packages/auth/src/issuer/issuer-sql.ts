/** An issuer's registration, in its own object. */

import migration0001 from "../../migrations/issuer/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one } from "../util/sql.ts";
import type * as Issuer from "./issuer.ts";

const issuerMigrations: readonly Migration[] = [
  { aspect: "issuer", version: 1, name: "initial", sql: migration0001 },
];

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

export {
  issuerMigrations as migrations,
  selectRegistration as select,
  upsertRegistration as upsert,
  deleteRegistration as remove,
};
