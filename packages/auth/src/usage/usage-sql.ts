/** A person's usage, holds, reporting stories and limit buckets (usage.ts). */

import migration0001 from "../../migrations/usage/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type { BucketState } from "./usage-limit.ts";
import type { LimitedKind, MeteredKind } from "./usage.ts";

const usageMigrations: readonly Migration[] = [
  { aspect: "usage", version: 1, name: "initial", sql: migration0001 },
];

interface PersonRef {
  readonly personId: string;
}

/** Each kind's amount used in a month; kinds never used are absent. */
function selectMonth(
  sql: SqlStorage,
  ref: PersonRef,
  month: string,
): Partial<Record<MeteredKind, number>> {
  const out: Partial<Record<MeteredKind, number>> = {};
  for (const r of rows<{ kind: MeteredKind; amount: number }>(
    sql,
    "SELECT kind, amount FROM UsageMonth WHERE personId = ? AND month = ?",
    ref.personId,
    month,
  )) {
    out[r.kind] = r.amount;
  }
  return out;
}

function addToMonth(
  sql: SqlStorage,
  ref: PersonRef,
  month: string,
  kind: MeteredKind,
  amount: number,
): void {
  sql.exec(
    "INSERT INTO UsageMonth (personId, month, kind, amount) " +
      "VALUES (?, ?, ?, ?) ON CONFLICT (personId, month, kind) " +
      "DO UPDATE SET amount = amount + excluded.amount",
    ref.personId,
    month,
    kind,
    amount,
  );
}

interface Hold {
  readonly holdId: string;
  readonly kind: MeteredKind;
  readonly month: string;
  readonly amount: number;
  readonly expiresAt: number;
}

/** Drops holds no report closed in time; they count no longer. */
function deleteExpiredHolds(sql: SqlStorage, ref: PersonRef, now: number) {
  sql.exec(
    "DELETE FROM UsageHold WHERE personId = ? AND expiresAt <= ?",
    ref.personId,
    now,
  );
}

/** What the live holds of a kind keep back in a month. */
function heldInMonth(
  sql: SqlStorage,
  ref: PersonRef,
  kind: MeteredKind,
  month: string,
): number {
  return (
    first<{ held: number | null }>(
      sql,
      "SELECT SUM(amount) AS held FROM UsageHold " +
        "WHERE personId = ? AND kind = ? AND month = ?",
      ref.personId,
      kind,
      month,
    )?.held ?? 0
  );
}

function insertHold(sql: SqlStorage, ref: PersonRef, hold: Hold): void {
  sql.exec(
    "INSERT INTO UsageHold (personId, holdId, kind, month, amount, expiresAt) " +
      "VALUES (?, ?, ?, ?, ?, ?)",
    ref.personId,
    hold.holdId,
    hold.kind,
    hold.month,
    hold.amount,
    hold.expiresAt,
  );
}

function selectHold(
  sql: SqlStorage,
  ref: PersonRef,
  holdId: string,
): Hold | undefined {
  return first<Hold>(
    sql,
    "SELECT holdId, kind, month, amount, expiresAt FROM UsageHold " +
      "WHERE personId = ? AND holdId = ?",
    ref.personId,
    holdId,
  );
}

/** Takes what was spent out of a hold, which never goes below nothing. */
function spendHold(
  sql: SqlStorage,
  ref: PersonRef,
  holdId: string,
  amount: number,
): void {
  sql.exec(
    "UPDATE UsageHold SET amount = MAX(0, amount - ?) " +
      "WHERE personId = ? AND holdId = ?",
    amount,
    ref.personId,
    holdId,
  );
}

function deleteHold(sql: SqlStorage, ref: PersonRef, holdId: string): void {
  sql.exec(
    "DELETE FROM UsageHold WHERE personId = ? AND holdId = ?",
    ref.personId,
    holdId,
  );
}

interface Source {
  readonly appliedSeq: number;
  readonly storyCounted: number;
}

function selectSource(
  sql: SqlStorage,
  ref: PersonRef,
  sourceId: string,
): Source | undefined {
  return first<Source>(
    sql,
    "SELECT appliedSeq, storyCounted FROM UsageSource " +
      "WHERE personId = ? AND sourceId = ?",
    ref.personId,
    sourceId,
  );
}

function saveSource(
  sql: SqlStorage,
  ref: PersonRef,
  sourceId: string,
  source: Source,
): void {
  sql.exec(
    "INSERT INTO UsageSource (personId, sourceId, appliedSeq, storyCounted) " +
      "VALUES (?, ?, ?, ?) ON CONFLICT (personId, sourceId) DO UPDATE SET " +
      "appliedSeq = excluded.appliedSeq, storyCounted = excluded.storyCounted",
    ref.personId,
    sourceId,
    source.appliedSeq,
    source.storyCounted,
  );
}

function selectBucket(
  sql: SqlStorage,
  ref: PersonRef,
  kind: LimitedKind,
): BucketState | undefined {
  return first<BucketState>(
    sql,
    "SELECT tokens, updatedAt FROM LimitBucket WHERE personId = ? AND kind = ?",
    ref.personId,
    kind,
  );
}

function saveBucket(
  sql: SqlStorage,
  ref: PersonRef,
  kind: LimitedKind,
  state: BucketState,
): void {
  sql.exec(
    "INSERT INTO LimitBucket (personId, kind, tokens, updatedAt) " +
      "VALUES (?, ?, ?, ?) ON CONFLICT (personId, kind) DO UPDATE SET " +
      "tokens = excluded.tokens, updatedAt = excluded.updatedAt",
    ref.personId,
    kind,
    state.tokens,
    state.updatedAt,
  );
}

export type { Hold, Source, PersonRef };

export {
  usageMigrations as migrations,
  selectMonth,
  addToMonth,
  deleteExpiredHolds,
  heldInMonth,
  insertHold,
  selectHold,
  spendHold,
  deleteHold,
  selectSource,
  saveSource,
  selectBucket,
  saveBucket,
};
