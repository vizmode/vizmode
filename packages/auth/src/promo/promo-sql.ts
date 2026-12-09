/** A promo code's definition and its uses, in its own object (promo.ts). */

import migration0001 from "../../migrations/promo/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import type * as Promo from "./promo.ts";

const promoMigrations: readonly Migration[] = [
  { aspect: "promo", version: 1, name: "initial", sql: migration0001 },
];

const CODE_COLUMNS =
  "code, kind, amount, maxUses, maxPerAccount, startsAt, endsAt, work, " +
  "note, minutesExpireDays, paused, createdAt, updatedAt";

interface CodeRow extends Omit<Promo.Val, "work" | "paused"> {
  readonly work: number;
  readonly paused: number;
}

function valOf(row: CodeRow): Promo.Val {
  return { ...row, work: row.work === 1, paused: row.paused === 1 };
}

/**
 * The code this object holds, if any. Only reads, and reads nothing
 * into being: asked of a code no one made, as any guess names one, it
 * leaves no storage behind.
 */
function selectCode(sql: SqlStorage): Promo.Val | undefined {
  let row: CodeRow | undefined;
  try {
    row = first<CodeRow>(sql, `SELECT ${CODE_COLUMNS} FROM PromoCode`);
  } catch {
    // No table yet: no code was ever made here.
    return undefined;
  }
  return row === undefined ? undefined : valOf(row);
}

function insertCode(sql: SqlStorage, def: Promo.Def, now: number): Promo.Val {
  return valOf(
    one<CodeRow>(
      sql,
      `INSERT INTO PromoCode (${CODE_COLUMNS}) ` +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?) " +
        `RETURNING ${CODE_COLUMNS}`,
      def.code,
      def.kind,
      def.amount,
      def.maxUses,
      def.maxPerAccount,
      def.startsAt,
      def.endsAt,
      def.work ? 1 : 0,
      def.note,
      def.minutesExpireDays,
      now,
      now,
    ),
  );
}

/** What may change of a code, each field left out staying as it is. */
interface CodeChange {
  readonly paused?: boolean;
  readonly endsAt?: number | null;
  readonly maxUses?: number;
}

function updateCode(
  sql: SqlStorage,
  change: CodeChange,
  now: number,
): Promo.Val {
  const columns: string[] = [];
  const values: unknown[] = [];
  if (change.paused !== undefined) {
    columns.push("paused = ?");
    values.push(change.paused ? 1 : 0);
  }
  if (change.endsAt !== undefined) {
    columns.push("endsAt = ?");
    values.push(change.endsAt);
  }
  if (change.maxUses !== undefined) {
    columns.push("maxUses = ?");
    values.push(change.maxUses);
  }
  columns.push("updatedAt = ?");
  values.push(now);
  return valOf(
    one<CodeRow>(
      sql,
      `UPDATE PromoCode SET ${columns.join(", ")} RETURNING ${CODE_COLUMNS}`,
      ...values,
    ),
  );
}

const USE_COLUMNS =
  "useId, personId, purpose, state, reservedAt, holdUntil, decidedAt";

function selectUse(sql: SqlStorage, useId: string): Promo.Use | undefined {
  return first<Promo.Use>(
    sql,
    `SELECT ${USE_COLUMNS} FROM PromoUse WHERE useId = ?`,
    useId,
  );
}

function insertUse(sql: SqlStorage, use: Promo.Use): void {
  sql.exec(
    `INSERT INTO PromoUse (${USE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    use.useId,
    use.personId,
    use.purpose,
    use.state,
    use.reservedAt,
    use.holdUntil,
    use.decidedAt,
  );
}

function decideUse(
  sql: SqlStorage,
  useId: string,
  state: Promo.UseState,
  now: number,
): void {
  sql.exec(
    "UPDATE PromoUse SET state = ?, decidedAt = ? WHERE useId = ?",
    state,
    now,
    useId,
  );
}

/** Asks again later whether an undecided use was given. */
function holdUse(sql: SqlStorage, useId: string, until: number): void {
  sql.exec("UPDATE PromoUse SET holdUntil = ? WHERE useId = ?", until, useId);
}

/** Uses that count against the limit: reserved or committed. */
function countActive(sql: SqlStorage): number {
  return (
    first<{ n: number }>(
      sql,
      "SELECT COUNT(*) AS n FROM PromoUse WHERE state != 'released'",
    )?.n ?? 0
  );
}

/** One person's uses that count against their limit. */
function countActiveOf(sql: SqlStorage, personId: string): number {
  return (
    first<{ n: number }>(
      sql,
      "SELECT COUNT(*) AS n FROM PromoUse WHERE personId = ? AND " +
        "state != 'released'",
      personId,
    )?.n ?? 0
  );
}

function counts(sql: SqlStorage): Promo.Counts {
  const c = { reserved: 0, committed: 0, released: 0 };
  for (const r of rows<{ state: Promo.UseState; n: number }>(
    sql,
    "SELECT state, COUNT(*) AS n FROM PromoUse GROUP BY state",
  )) {
    c[r.state] = r.n;
  }
  return c;
}

/** Every use, the newest first, up to `limit`. */
function selectUses(sql: SqlStorage, limit: number): Promo.Use[] {
  return rows<Promo.Use>(
    sql,
    `SELECT ${USE_COLUMNS} FROM PromoUse ORDER BY reservedAt DESC, useId ` +
      "LIMIT ?",
    limit,
  );
}

/** Reserved uses whose hold ran out by `now`: to ask the person's object. */
function selectDue(sql: SqlStorage, now: number): Promo.Use[] {
  return rows<Promo.Use>(
    sql,
    `SELECT ${USE_COLUMNS} FROM PromoUse WHERE state = 'reserved' AND ` +
      "holdUntil <= ? ORDER BY holdUntil LIMIT 50",
    now,
  );
}

/** When the next reserved use's hold runs out, if any is reserved. */
function nextHold(sql: SqlStorage): number | null {
  return (
    first<{ at: number | null }>(
      sql,
      "SELECT MIN(holdUntil) AS at FROM PromoUse WHERE state = 'reserved'",
    )?.at ?? null
  );
}

/**
 * A person's uses with their person taken off (personId ""), any still
 * held released first: answers how many were theirs.
 */
function forgetPerson(sql: SqlStorage, personId: string, now: number): number {
  sql.exec(
    "UPDATE PromoUse SET state = 'released', decidedAt = ? " +
      "WHERE personId = ? AND state = 'reserved'",
    now,
    personId,
  );
  return sql.exec(
    "UPDATE PromoUse SET personId = '' WHERE personId = ?",
    personId,
  ).rowsWritten;
}

export type { CodeChange };

export {
  promoMigrations as migrations,
  selectCode,
  insertCode,
  updateCode,
  selectUse,
  insertUse,
  decideUse,
  holdUse,
  countActive,
  countActiveOf,
  counts,
  selectUses,
  selectDue,
  nextHold,
  forgetPerson,
};
