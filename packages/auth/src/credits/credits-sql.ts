/** A person's billing, auto top-up and ledger of minutes (credits.ts). */

import migration0001 from "../../migrations/credits/0001-initial.sql";
import planMigration0001 from "../../migrations/plan/0001-initial.sql";
import planMigration0002 from "../../migrations/plan/0002-into-credits.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import type * as Credits from "./credits.ts";

/**
 * The plan aspect's two migrations around this one's first: the Plan
 * table made (empty, for anyone new), its rows carried into the ledger,
 * then the table dropped. Applied in this order, on every wake.
 */
const creditsMigrations: readonly Migration[] = [
  { aspect: "plan", version: 1, name: "initial", sql: planMigration0001 },
  { aspect: "credits", version: 1, name: "initial", sql: migration0001 },
  {
    aspect: "plan",
    version: 2,
    name: "into-credits",
    sql: planMigration0002,
  },
];

interface PersonRef {
  readonly personId: string;
}

const ACCOUNT_COLUMNS =
  "personId, customerId, paymentMethod, autoTopUp, autoPack, " +
  "autoCeilingCents, topUpAttempt, topUpStartedAt, notice, noticeAt, updatedAt";

function selectAccount(
  sql: SqlStorage,
  ref: PersonRef,
): Credits.Account | undefined {
  return first<Credits.Account>(
    sql,
    "SELECT " + ACCOUNT_COLUMNS + " FROM CreditAccount WHERE personId = ?",
    ref.personId,
  );
}

/**
 * Whose minutes the object keeps, if anyone's yet: one object holds
 * one person, and its ledger may begin before they ever sign in.
 */
function selectAnyPerson(sql: SqlStorage): string | undefined {
  return (
    first<{ personId: string }>(
      sql,
      "SELECT personId FROM CreditAccount LIMIT 1",
    )?.personId ??
    first<{ personId: string }>(sql, "SELECT personId FROM CreditEntry LIMIT 1")
      ?.personId
  );
}

/** The person's account row, made empty if they have none yet. */
function ensureAccount(
  sql: SqlStorage,
  ref: PersonRef,
  now: number,
): Credits.Account {
  sql.exec(
    "INSERT INTO CreditAccount (personId, updatedAt) VALUES (?, ?) " +
      "ON CONFLICT (personId) DO NOTHING",
    ref.personId,
    now,
  );
  return selectAccount(sql, ref)!;
}

/** What may change of an account; each field left out stays as it is. */
interface AccountChange extends PersonRef {
  readonly customerId?: string | null;
  readonly paymentMethod?: string | null;
  readonly autoTopUp?: number;
  readonly autoPack?: string | null;
  readonly autoCeilingCents?: number | null;
  readonly topUpAttempt?: number;
  readonly topUpStartedAt?: number | null;
  readonly notice?: Credits.Notice | null;
  readonly noticeAt?: number | null;
}

function updateAccount(
  sql: SqlStorage,
  change: AccountChange,
  now: number,
): Credits.Account {
  const columns: string[] = [];
  const values: unknown[] = [];
  for (const [column, value] of Object.entries(change)) {
    if (column !== "personId" && value !== undefined) {
      columns.push(column + " = ?");
      values.push(value);
    }
  }
  ensureAccount(sql, change, now);
  columns.push("updatedAt = ?");
  values.push(now);
  return one<Credits.Account>(
    sql,
    "UPDATE CreditAccount SET " +
      columns.join(", ") +
      " WHERE personId = ? RETURNING " +
      ACCOUNT_COLUMNS,
    ...values,
    change.personId,
  );
}

/**
 * Forgets everything Stripe holds of the person: their customer and
 * saved card, so auto top-up is off. Their ledger stays theirs.
 */
function clearBilling(sql: SqlStorage, ref: PersonRef, now: number): void {
  sql.exec(
    "UPDATE CreditAccount SET customerId = NULL, paymentMethod = NULL, " +
      "autoTopUp = 0, topUpStartedAt = NULL, updatedAt = ? WHERE personId = ?",
    now,
    ref.personId,
  );
}

/** An entry to append; its number and nothing else is the ledger's. */
type NewEntry = Omit<Credits.Entry, "seq">;

function insertEntry(sql: SqlStorage, ref: PersonRef, e: NewEntry): void {
  sql.exec(
    "INSERT INTO CreditEntry (personId, at, kind, pot, month, chars, cents, " +
      "paymentIntent, auto, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ref.personId,
    e.at,
    e.kind,
    e.pot,
    e.month,
    e.chars,
    e.cents,
    e.paymentIntent,
    e.auto,
    e.note,
  );
}

function sum(sql: SqlStorage, query: string, ...bindings: unknown[]): number {
  return first<{ total: number | null }>(sql, query, ...bindings)?.total ?? 0;
}

/** Whether the month's free minutes were granted yet. */
function hasFreeGrant(sql: SqlStorage, ref: PersonRef, month: string) {
  return (
    first<{ found: number }>(
      sql,
      "SELECT 1 AS found FROM CreditEntry WHERE personId = ? AND " +
        "kind = 'grant' AND pot = 'free' AND month = ?",
      ref.personId,
      month,
    ) !== undefined
  );
}

/** A month's free characters: granted, less what was spent of them. */
function freeIn(sql: SqlStorage, ref: PersonRef, month: string): number {
  return sum(
    sql,
    "SELECT SUM(chars) AS total FROM CreditEntry " +
      "WHERE personId = ? AND pot = 'free' AND month = ?",
    ref.personId,
    month,
  );
}

/** A month's free characters granted. */
function freeGrantedIn(sql: SqlStorage, ref: PersonRef, month: string): number {
  return sum(
    sql,
    "SELECT SUM(chars) AS total FROM CreditEntry WHERE personId = ? AND " +
      "pot = 'free' AND month = ? AND kind = 'grant'",
    ref.personId,
    month,
  );
}

/** Bought characters left: every bought entry, ever. */
function boughtBalance(sql: SqlStorage, ref: PersonRef): number {
  return sum(
    sql,
    "SELECT SUM(chars) AS total FROM CreditEntry " +
      "WHERE personId = ? AND pot = 'bought'",
    ref.personId,
  );
}

/** Characters spent in a month, from either pot. */
function spentIn(sql: SqlStorage, ref: PersonRef, month: string): number {
  return -sum(
    sql,
    "SELECT SUM(chars) AS total FROM CreditEntry " +
      "WHERE personId = ? AND kind = 'spend' AND month = ?",
    ref.personId,
    month,
  );
}

/** The purchase a payment made, if it was credited. */
function selectPurchase(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): Credits.Entry | undefined {
  return first<Credits.Entry>(
    sql,
    "SELECT seq, at, kind, pot, month, chars, cents, paymentIntent, auto, " +
      "note FROM CreditEntry WHERE personId = ? AND kind = 'purchase' " +
      "AND paymentIntent = ?",
    ref.personId,
    paymentIntent,
  );
}

/** What refunds of a payment took so far, as positive amounts. */
function refundedOf(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): { readonly cents: number; readonly chars: number } {
  const r = first<{ cents: number | null; chars: number | null }>(
    sql,
    "SELECT -SUM(cents) AS cents, -SUM(chars) AS chars FROM CreditEntry " +
      "WHERE personId = ? AND kind = 'refund' AND paymentIntent = ?",
    ref.personId,
    paymentIntent,
  );
  return { cents: r?.cents ?? 0, chars: r?.chars ?? 0 };
}

/** What auto top-up charged in a month, in cents; refunds don't make room. */
function autoSpentIn(sql: SqlStorage, ref: PersonRef, month: string): number {
  return sum(
    sql,
    "SELECT SUM(cents) AS total FROM CreditEntry WHERE personId = ? AND " +
      "kind = 'purchase' AND auto = 1 AND month = ?",
    ref.personId,
    month,
  );
}

/** Purchases, refunds and grants of bought minutes, the newest first. */
function selectHistory(
  sql: SqlStorage,
  ref: PersonRef,
  limit: number,
): Credits.Entry[] {
  return rows<Credits.Entry>(
    sql,
    "SELECT seq, at, kind, pot, month, chars, cents, paymentIntent, auto, " +
      "note FROM CreditEntry WHERE personId = ? AND pot = 'bought' AND " +
      "kind IN ('purchase', 'refund', 'grant') ORDER BY seq DESC LIMIT ?",
    ref.personId,
    limit,
  );
}

/** Every entry, oldest first: for the maintainer and the tests. */
function selectEntries(sql: SqlStorage, ref: PersonRef): Credits.Entry[] {
  return rows<Credits.Entry>(
    sql,
    "SELECT seq, at, kind, pot, month, chars, cents, paymentIntent, auto, " +
      "note FROM CreditEntry WHERE personId = ? ORDER BY seq",
    ref.personId,
  );
}

export type { AccountChange as Change, NewEntry, PersonRef };

export {
  creditsMigrations as migrations,
  selectAccount,
  selectAnyPerson,
  ensureAccount,
  updateAccount,
  clearBilling,
  insertEntry,
  hasFreeGrant,
  freeIn,
  freeGrantedIn,
  boughtBalance,
  spentIn,
  selectPurchase,
  refundedOf,
  autoSpentIn,
  selectHistory,
  selectEntries,
};
