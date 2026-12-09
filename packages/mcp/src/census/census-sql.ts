/**
 * vizmode-mcp's census storage (@vizmode/auth/census has the rule): its
 * totals and backfills, kept by the PublicDomain, and what each studio
 * has told it, kept by that studio (CensusSent). The same tables as
 * vizmode-auth's, in this Worker's own objects.
 */

import type { Count, Family, Told } from "@vizmode/auth/census";
import migration0001 from "../../migrations/census/0001-initial.sql";
import sentMigration0001 from "../../migrations/census-sent/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";

/** The totals, for the one object that keeps them. */
const censusMigrations: readonly Migration[] = [
  { aspect: "census", version: 1, name: "initial", sql: migration0001 },
];

/** What an object told, for each object that tells. */
const sentMigrations: readonly Migration[] = [
  {
    aspect: "census-sent",
    version: 1,
    name: "initial",
    sql: sentMigration0001,
  },
];

/** Adds each change to its total, deleting totals that fall to nothing. */
function addCounts(sql: SqlStorage, changed: readonly Count[]): void {
  addTo(sql, "Census", changed);
}

function addTo(
  sql: SqlStorage,
  table: "Census" | "CensusSent",
  changed: readonly Count[],
): void {
  for (const c of changed) {
    sql.exec(
      `INSERT INTO ${table} (name, period, count) VALUES (?, ?, ?) ` +
        "ON CONFLICT (name, period) DO UPDATE SET count = count + excluded.count",
      c.name,
      c.period,
      c.count,
    );
  }
  sql.exec(`DELETE FROM ${table} WHERE count = 0`);
}

/** Each name's total over every period, of names that begin `prefix`. */
function selectTotals(sql: SqlStorage, prefix: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows<{ name: string; total: number }>(
    sql,
    "SELECT name, SUM(count) AS total FROM Census " +
      "WHERE substr(name, 1, ?) = ? GROUP BY name ORDER BY name",
    prefix.length,
    prefix,
  )) {
    out[r.name.slice(prefix.length)] = r.total;
  }
  return out;
}

/** The total of names that begin `prefix`, over periods from `from` on. */
function sumFrom(sql: SqlStorage, prefix: string, from: string): number {
  return (
    first<{ total: number | null }>(
      sql,
      "SELECT SUM(count) AS total FROM Census " +
        "WHERE substr(name, 1, ?) = ? AND period >= ?",
      prefix.length,
      prefix,
      from,
    )?.total ?? 0
  );
}

/** One period's totals of names that begin `prefix`, by the rest of the name. */
function selectPeriod(
  sql: SqlStorage,
  prefix: string,
  period: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows<{ name: string; count: number }>(
    sql,
    "SELECT name, count FROM Census WHERE substr(name, 1, ?) = ? AND period = ?",
    prefix.length,
    prefix,
    period,
  )) {
    out[r.name.slice(prefix.length)] = r.count;
  }
  return out;
}

function upsertBackfilled(sql: SqlStorage, family: Family, at: number): void {
  sql.exec(
    "INSERT INTO CensusBackfill (family, backfilledAt) VALUES (?, ?) " +
      "ON CONFLICT (family) DO UPDATE SET backfilledAt = excluded.backfilledAt",
    family,
    at,
  );
}

function selectBackfilled(sql: SqlStorage, family: Family): number | null {
  return (
    first<{ backfilledAt: number }>(
      sql,
      "SELECT backfilledAt FROM CensusBackfill WHERE family = ?",
      family,
    )?.backfilledAt ?? null
  );
}

/**
 * Whether the object's storage was never written, as a studio never
 * made, or one wiped as its account was deleted: read without writing.
 */
function isEmpty(sql: SqlStorage): boolean {
  return (
    first(
      sql,
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'AspectMigration'",
    ) === undefined
  );
}

/** An object's CensusSent, as census.ts's sync reads and adds to it. */
function toldOf(sql: SqlStorage): Told {
  return {
    told: () => rows<Count>(sql, "SELECT name, period, count FROM CensusSent"),
    add: (changed) => addTo(sql, "CensusSent", changed),
  };
}

export {
  censusMigrations as migrations,
  sentMigrations,
  addCounts,
  selectTotals,
  sumFrom,
  selectPeriod,
  upsertBackfilled,
  selectBackfilled,
  isEmpty,
  toldOf,
};
