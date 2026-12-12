/**
 * The audit trail's storage (audit.ts): the directory's log, runs and
 * discrepancies; and, in each PersonDomain, what it told the log.
 */

import migration0001 from "../../migrations/audit/0001-initial.sql";
import toldMigration0001 from "../../migrations/audit-told/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type * as Audit from "./audit.ts";

/** The directory's. */
const auditMigrations: readonly Migration[] = [
  { aspect: "audit", version: 1, name: "initial", sql: migration0001 },
];

/** Each PersonDomain's. */
const toldMigrations: readonly Migration[] = [
  { aspect: "audit-told", version: 1, name: "initial", sql: toldMigration0001 },
];

const ROW_COLUMNS =
  "n, toldAt, event, ledger, seq, at, kind, pot, month, chars, cents, " +
  "paymentIntent, note, lot, expiresAt, prevHash, hash, logPrev, logHash";

/** The log's last row's place and hash; an empty log's EMPTY. */
function selectHead(sql: SqlStorage): Audit.Head | undefined {
  return first<Audit.Head>(
    sql,
    "SELECT n, logHash FROM AuditLog ORDER BY n DESC LIMIT 1",
  );
}

/** The last entry the log holds of a ledger. */
function selectLedgerHead(
  sql: SqlStorage,
  ledger: string,
): { readonly seq: number; readonly hash: string } | undefined {
  return first<{ seq: number; hash: string }>(
    sql,
    "SELECT seq, hash FROM AuditLog WHERE ledger = ? AND event = 'entry' " +
      "ORDER BY seq DESC LIMIT 1",
    ledger,
  );
}

/** The entry the log holds of a ledger at a number. */
function selectLogged(
  sql: SqlStorage,
  ledger: string,
  seq: number,
): Audit.Row | undefined {
  return first<Audit.Row>(
    sql,
    `SELECT ${ROW_COLUMNS} FROM AuditLog WHERE ledger = ? AND seq = ? ` +
      "AND event = 'entry'",
    ledger,
    seq,
  );
}

/** Whether a ledger was closed. */
function isClosed(sql: SqlStorage, ledger: string): boolean {
  return (
    first<{ found: number }>(
      sql,
      "SELECT 1 AS found FROM AuditLog WHERE ledger = ? AND event = 'close'",
      ledger,
    ) !== undefined
  );
}

function insertRow(sql: SqlStorage, r: Audit.Row): void {
  sql.exec(
    `INSERT INTO AuditLog (${ROW_COLUMNS}) VALUES ` +
      "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    r.n,
    r.toldAt,
    r.event,
    r.ledger,
    r.seq,
    r.at,
    r.kind,
    r.pot,
    r.month,
    r.chars,
    r.cents,
    r.paymentIntent,
    r.note,
    r.lot,
    r.expiresAt,
    r.prevHash,
    r.hash,
    r.logPrev,
    r.logHash,
  );
}

/** A page of the log after row `n`, in order. */
function selectRows(sql: SqlStorage, after: number, limit: number) {
  return rows<Audit.Row>(
    sql,
    `SELECT ${ROW_COLUMNS} FROM AuditLog WHERE n > ? ORDER BY n LIMIT ?`,
    after,
    limit,
  );
}

/** The log's row at a place. */
function selectRow(sql: SqlStorage, n: number): Audit.Row | undefined {
  return first<Audit.Row>(
    sql,
    `SELECT ${ROW_COLUMNS} FROM AuditLog WHERE n = ?`,
    n,
  );
}

/** How many ledgers and entries the log holds. */
function selectCounts(sql: SqlStorage): {
  readonly ledgers: number;
  readonly entries: number;
} {
  return (
    first<{ ledgers: number; entries: number }>(
      sql,
      "SELECT COUNT(DISTINCT ledger) AS ledgers, " +
        "SUM(event = 'entry') AS entries FROM AuditLog",
    ) ?? { ledgers: 0, entries: 0 }
  );
}

/** Ledgers the log holds that no close ended, in order. */
function selectOpen(sql: SqlStorage): string[] {
  return rows<{ ledger: string }>(
    sql,
    "SELECT DISTINCT ledger FROM AuditLog WHERE ledger NOT IN " +
      "(SELECT ledger FROM AuditLog WHERE event = 'close') ORDER BY ledger",
  ).map((r) => r.ledger);
}

/** Entries with money or minutes moved in a span of time, by when they were. */
function selectEntriesIn(
  sql: SqlStorage,
  from: number,
  to: number,
): Audit.Row[] {
  return rows<Audit.Row>(
    sql,
    `SELECT ${ROW_COLUMNS} FROM AuditLog WHERE event = 'entry' AND ` +
      "at >= ? AND at < ? ORDER BY n",
    from,
    to,
  );
}

function upsertRun(sql: SqlStorage, run: Audit.Run): void {
  sql.exec(
    "INSERT INTO AuditRun (day, part, at, state, detail) VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT (day, part) DO UPDATE SET at = excluded.at, " +
      "state = excluded.state, detail = excluded.detail",
    run.day,
    run.part,
    run.at,
    run.state,
    run.detail,
  );
}

/** The latest runs, the newest day first. */
function selectRuns(sql: SqlStorage, limit: number): Audit.Run[] {
  return rows<Audit.Run>(
    sql,
    "SELECT day, part, at, state, detail FROM AuditRun " +
      "ORDER BY day DESC, part LIMIT ?",
    limit,
  );
}

/** A finding, once: the same one found again is not recorded twice. */
function insertDiscrepancy(
  sql: SqlStorage,
  f: Audit.Finding,
  now: number,
): void {
  sql.exec(
    "INSERT OR IGNORE INTO AuditDiscrepancy (foundAt, source, day, subject, " +
      "detail) VALUES (?, ?, ?, ?, ?)",
    now,
    f.source,
    f.day,
    f.subject,
    f.detail,
  );
}

function selectDiscrepancies(
  sql: SqlStorage,
  limit: number,
): Audit.Discrepancy[] {
  return rows<Audit.Discrepancy>(
    sql,
    "SELECT id, foundAt, source, day, subject, detail FROM AuditDiscrepancy " +
      "ORDER BY id DESC LIMIT ?",
    limit,
  );
}

// ---- In each PersonDomain ----

function selectTold(
  sql: SqlStorage,
):
  | { readonly ledger: string; readonly seq: number; readonly hash: string }
  | undefined {
  return first<{ ledger: string; seq: number; hash: string }>(
    sql,
    "SELECT ledger, seq, hash FROM AuditTold LIMIT 1",
  );
}

function upsertTold(
  sql: SqlStorage,
  told: {
    readonly ledger: string;
    readonly seq: number;
    readonly hash: string;
  },
): void {
  sql.exec(
    "INSERT INTO AuditTold (ledger, seq, hash) VALUES (?, ?, ?) " +
      "ON CONFLICT (ledger) DO UPDATE SET seq = excluded.seq, hash = excluded.hash",
    told.ledger,
    told.seq,
    told.hash,
  );
}

export {
  auditMigrations as migrations,
  toldMigrations,
  selectHead,
  selectLedgerHead,
  selectLogged,
  isClosed,
  insertRow,
  selectRows,
  selectRow,
  selectCounts,
  selectOpen,
  selectEntriesIn,
  upsertRun,
  selectRuns,
  insertDiscrepancy,
  selectDiscrepancies,
  selectTold,
  upsertTold,
};
