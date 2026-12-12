/** A person's link to Stripe, their settings, and their ledger of minutes (credits.ts). */

import migration0001 from "../../migrations/credits/0001-initial.sql";
import migration0002 from "../../migrations/credits/0002-promo.sql";
import migration0003 from "../../migrations/credits/0003-topup-processing.sql";
import migration0004 from "../../migrations/credits/0004-pending-refunds.sql";
import migration0005 from "../../migrations/credits/0005-narrate-new.sql";
import migration0006 from "../../migrations/credits/0006-managed-payments.sql";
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
  { aspect: "credits", version: 2, name: "promo", sql: migration0002 },
  {
    aspect: "credits",
    version: 3,
    name: "topup-processing",
    sql: migration0003,
  },
  {
    aspect: "credits",
    version: 4,
    name: "pending-refunds",
    sql: migration0004,
  },
  { aspect: "credits", version: 5, name: "narrate-new", sql: migration0005 },
  {
    aspect: "credits",
    version: 6,
    name: "managed-payments",
    sql: migration0006,
  },
];

interface PersonRef {
  readonly personId: string;
}

const ACCOUNT_COLUMNS =
  "personId, customerId, customerKey, customerKeyAt, narrateNew, updatedAt";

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
  readonly customerKey?: string | null;
  readonly customerKeyAt?: number | null;
  readonly narrateNew?: number;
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
 * Forgets the person's link to Stripe: their customer, the key it was
 * made under, and what early fraud warnings refunded. Their ledger
 * stays theirs.
 */
function clearBilling(sql: SqlStorage, ref: PersonRef, now: number): void {
  sql.exec(
    "UPDATE CreditAccount SET customerId = NULL, customerKey = NULL, " +
      "customerKeyAt = NULL, updatedAt = ? WHERE personId = ?",
    now,
    ref.personId,
  );
  sql.exec("DELETE FROM FraudRefund WHERE personId = ?", ref.personId);
}

const ENTRY_COLUMNS =
  "seq, at, kind, pot, month, chars, cents, paymentIntent, note, lot, " +
  "expiresAt";

/** An entry to append; its number and nothing else is the ledger's. */
type NewEntry = Omit<Credits.Entry, "seq">;

function insertEntry(sql: SqlStorage, ref: PersonRef, e: NewEntry): void {
  sql.exec(
    "INSERT INTO CreditEntry (personId, at, kind, pot, month, chars, cents, " +
      "paymentIntent, note, lot, expiresAt) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ref.personId,
    e.at,
    e.kind,
    e.pot,
    e.month,
    e.chars,
    e.cents,
    e.paymentIntent,
    e.note,
    e.lot,
    e.expiresAt,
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
    `SELECT ${ENTRY_COLUMNS} FROM CreditEntry WHERE personId = ? AND ` +
      "kind = 'purchase' AND paymentIntent = ?",
    ref.personId,
    paymentIntent,
  );
}

/**
 * What refunds and chargebacks of a payment took so far, less what a
 * dispute won gave back, as positive amounts.
 */
function refundedOf(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): { readonly cents: number; readonly chars: number } {
  const r = first<{ cents: number | null; chars: number | null }>(
    sql,
    "SELECT -SUM(cents) AS cents, -SUM(chars) AS chars FROM CreditEntry " +
      "WHERE personId = ? AND kind IN ('refund', 'restore') AND " +
      "paymentIntent = ?",
    ref.personId,
    paymentIntent,
  );
  return { cents: r?.cents ?? 0, chars: r?.chars ?? 0 };
}

/** A refund or chargeback told before its payment was credited. */
interface PendingRefund {
  readonly kind: "refund" | "dispute";
  readonly cents: number;
}

function insertPendingRefund(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
  pending: PendingRefund,
  now: number,
): void {
  sql.exec(
    "INSERT INTO PendingRefund (personId, paymentIntent, kind, cents, " +
      "receivedAt) VALUES (?, ?, ?, ?, ?)",
    ref.personId,
    paymentIntent,
    pending.kind,
    pending.cents,
    now,
  );
}

/** The payment's pending refunds and chargebacks, in the order told, taken. */
function takePendingRefunds(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): PendingRefund[] {
  const found = rows<PendingRefund>(
    sql,
    "SELECT kind, cents FROM PendingRefund WHERE personId = ? AND " +
      "paymentIntent = ? ORDER BY seq",
    ref.personId,
    paymentIntent,
  );
  sql.exec(
    "DELETE FROM PendingRefund WHERE personId = ? AND paymentIntent = ?",
    ref.personId,
    paymentIntent,
  );
  return found;
}

/** Whether a chargeback of the payment waits for it to be credited. */
function hasPendingDispute(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): boolean {
  return (
    first<{ found: number }>(
      sql,
      "SELECT 1 AS found FROM PendingRefund WHERE personId = ? AND " +
        "paymentIntent = ? AND kind = 'dispute'",
      ref.personId,
      paymentIntent,
    ) !== undefined
  );
}

/** The take-back a chargeback of the payment made, if one did. */
function selectDisputeTake(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): Credits.Entry | undefined {
  return first<Credits.Entry>(
    sql,
    `SELECT ${ENTRY_COLUMNS} FROM CreditEntry WHERE personId = ? AND ` +
      "kind = 'refund' AND paymentIntent = ? AND note LIKE 'disputed%' " +
      "ORDER BY seq LIMIT 1",
    ref.personId,
    paymentIntent,
  );
}

/** Whether what a dispute of the payment took was given back already. */
function hasRestore(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): boolean {
  return (
    first<{ found: number }>(
      sql,
      "SELECT 1 AS found FROM CreditEntry WHERE personId = ? AND " +
        "kind = 'restore' AND paymentIntent = ?",
      ref.personId,
      paymentIntent,
    ) !== undefined
  );
}

/** Drops a chargeback of the payment that waited for it, as one won. */
function deletePendingDisputes(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): void {
  sql.exec(
    "DELETE FROM PendingRefund WHERE personId = ? AND paymentIntent = ? " +
      "AND kind = 'dispute'",
    ref.personId,
    paymentIntent,
  );
}

/** What an early fraud warning refunds of a payment, or refunded. */
interface FraudRefund {
  readonly paymentIntent: string;
  readonly cents: number;
  readonly idempotencyKey: string;
  readonly createdAt: number;
  readonly refundId: string | null;
  readonly doneAt: number | null;
}

function selectFraudRefund(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
): FraudRefund | undefined {
  return first<FraudRefund>(
    sql,
    "SELECT paymentIntent, cents, idempotencyKey, createdAt, refundId, " +
      "doneAt FROM FraudRefund WHERE personId = ? AND paymentIntent = ?",
    ref.personId,
    paymentIntent,
  );
}

function insertFraudRefund(
  sql: SqlStorage,
  ref: PersonRef,
  r: Omit<FraudRefund, "refundId" | "doneAt">,
): void {
  sql.exec(
    "INSERT INTO FraudRefund (personId, paymentIntent, cents, " +
      "idempotencyKey, createdAt) VALUES (?, ?, ?, ?, ?)",
    ref.personId,
    r.paymentIntent,
    r.cents,
    r.idempotencyKey,
    r.createdAt,
  );
}

function finishFraudRefund(
  sql: SqlStorage,
  ref: PersonRef,
  paymentIntent: string,
  refundId: string | null,
  now: number,
): void {
  sql.exec(
    "UPDATE FraudRefund SET refundId = ?, doneAt = ? WHERE personId = ? " +
      "AND paymentIntent = ?",
    refundId,
    now,
    ref.personId,
    paymentIntent,
  );
}

/**
 * Purchases, refunds, restorals and grants of bought minutes, and
 * minutes codes gave, the newest first.
 */
function selectHistory(
  sql: SqlStorage,
  ref: PersonRef,
  limit: number,
): Credits.Entry[] {
  return rows<Credits.Entry>(
    sql,
    `SELECT ${ENTRY_COLUMNS} FROM CreditEntry WHERE personId = ? AND ` +
      "((pot = 'bought' AND " +
      "kind IN ('purchase', 'refund', 'restore', 'grant')) OR " +
      "kind = 'promo') ORDER BY seq DESC LIMIT ?",
    ref.personId,
    limit,
  );
}

/** Every entry, oldest first: for the maintainer and the tests. */
function selectEntries(sql: SqlStorage, ref: PersonRef): Credits.Entry[] {
  return rows<Credits.Entry>(
    sql,
    `SELECT ${ENTRY_COLUMNS} FROM CreditEntry WHERE personId = ? ORDER BY seq`,
    ref.personId,
  );
}

/**
 * Minutes codes gave that expire, as much as is left of each lot that
 * hasn't expired by `at`, the soonest to expire first.
 */
function selectLots(
  sql: SqlStorage,
  ref: PersonRef,
  at: number,
): Credits.Lot[] {
  return rows<Credits.Lot>(
    sql,
    "SELECT lot, SUM(chars) AS chars, MAX(expiresAt) AS expiresAt " +
      "FROM CreditEntry WHERE personId = ? AND pot = 'promo' GROUP BY lot " +
      "HAVING MAX(expiresAt) > ? AND SUM(chars) > 0 ORDER BY expiresAt, lot",
    ref.personId,
    at,
  );
}

/** Whether a use of a code already gave its minutes. */
function hasPromo(sql: SqlStorage, ref: PersonRef, lot: string): boolean {
  return (
    first<{ found: number }>(
      sql,
      "SELECT 1 AS found FROM CreditEntry WHERE personId = ? AND " +
        "kind = 'promo' AND lot = ?",
      ref.personId,
      lot,
    ) !== undefined
  );
}

export type { AccountChange as Change, FraudRefund, NewEntry, PersonRef };

export {
  creditsMigrations as migrations,
  insertPendingRefund,
  takePendingRefunds,
  hasPendingDispute,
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
  selectDisputeTake,
  hasRestore,
  deletePendingDisputes,
  selectFraudRefund,
  insertFraudRefund,
  finishFraudRefund,
  selectHistory,
  selectEntries,
  selectLots,
  hasPromo,
};
