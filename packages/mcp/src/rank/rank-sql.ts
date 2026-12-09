/**
 * The gallery's ranking snapshots in the PublicDomain's storage: each
 * snapshot, each published story's places in it, and what changed
 * since the newest (rank-ops.ts).
 */

import { SERIES_SHOWN_FROM } from "@vizmode/site/contract";
import migration0001 from "../../migrations/rank/0001-initial.sql";
import type { Order, Query } from "../publication/publication-sql.ts";
import { orderSql } from "../publication/publication-sql.ts";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";

const rankMigrations: readonly Migration[] = [
  { aspect: "rank", version: 1, name: "initial", sql: migration0001 },
];

/** A story's places in a snapshot. */
export interface Entry {
  readonly storyId: string;
  readonly popular: number;
  readonly top: number;
}

/** What may have changed since the newest snapshot. */
export type Change = "scores" | "members";

/** The newest snapshot, if any was taken. */
function selectNewest(
  sql: SqlStorage,
): { readonly snapshot: number; readonly takenAt: number } | undefined {
  return first(
    sql,
    "SELECT snapshot, takenAt FROM RankSnapshot " +
      "ORDER BY snapshot DESC LIMIT 1",
  );
}

/** Whether a snapshot is still kept. */
function selectKept(sql: SqlStorage, snapshot: number): boolean {
  return (
    first(sql, "SELECT 1 FROM RankSnapshot WHERE snapshot = ?", snapshot) !==
    undefined
  );
}

/**
 * Takes a snapshot of these places, superseding the newest: answers
 * its number, one past the newest's.
 */
function insertSnapshot(
  sql: SqlStorage,
  entries: readonly Entry[],
  now: number,
): number {
  sql.exec(
    "UPDATE RankSnapshot SET supersededAt = ? WHERE supersededAt IS NULL",
    now,
  );
  const { snapshot } = one<{ snapshot: number }>(
    sql,
    "INSERT INTO RankSnapshot (snapshot, takenAt) " +
      "SELECT coalesce(max(snapshot), 0) + 1, ? FROM RankSnapshot " +
      "RETURNING snapshot",
    now,
  );
  if (entries.length > 0) {
    sql.exec(
      "INSERT INTO RankEntry (snapshot, storyId, popular, top) " +
        "SELECT ?, value ->> '$.storyId', value ->> '$.popular', " +
        "value ->> '$.top' FROM json_each(?)",
      snapshot,
      JSON.stringify(entries),
    );
  }
  return snapshot;
}

/**
 * Deletes the snapshots superseded before `before`, and their places;
 * answers when the next of those kept was superseded, if any was, for
 * the alarm to come back for it.
 */
function deleteSuperseded(sql: SqlStorage, before: number): number | null {
  sql.exec(
    "DELETE FROM RankEntry WHERE snapshot IN (SELECT snapshot FROM " +
      "RankSnapshot WHERE supersededAt IS NOT NULL AND supersededAt < ?)",
    before,
  );
  sql.exec(
    "DELETE FROM RankSnapshot WHERE supersededAt IS NOT NULL " +
      "AND supersededAt < ?",
    before,
  );
  return (
    first<{ at: number | null }>(
      sql,
      "SELECT min(supersededAt) AS at FROM RankSnapshot " +
        "WHERE supersededAt IS NOT NULL",
    )?.at ?? null
  );
}

/** Deletes a story's places in every snapshot, as the story is deleted. */
function deleteByStory(sql: SqlStorage, storyId: string): void {
  sql.exec("DELETE FROM RankEntry WHERE storyId = ?", storyId);
}

/** Notes that something changed since the newest snapshot. */
function markChanged(sql: SqlStorage, change: Change): void {
  sql.exec(
    "INSERT INTO RankState (name, value) VALUES (?, 1) " +
      "ON CONFLICT (name) DO UPDATE SET value = 1",
    change,
  );
}

/** What changed since the newest snapshot. */
function selectChanged(sql: SqlStorage): Set<Change> {
  return new Set(
    rows<{ name: Change }>(
      sql,
      "SELECT name FROM RankState WHERE value = 1",
    ).map((r) => r.name),
  );
}

/** Notes that the newest snapshot has everything. */
function clearChanged(sql: SqlStorage): void {
  sql.exec("UPDATE RankState SET value = 0");
}

// ---- Folding: a series stands in for its stories while browsing. ----

/** A card of a folded page: a story, or a series by its page's id. */
export interface Folded {
  readonly kind: "story" | "series";
  /** The story's id, or the series' page's id. */
  readonly id: string;
  /** Its place in the order (orderSql's `at`). */
  readonly at: number;
}

/** What a folded page is asked for. */
export interface FoldAsk {
  readonly order: Order;
  /** Only this shelf; undefined for every one. */
  readonly category: string | undefined;
  /** Only this studio's stories and series, as its profile lists them. */
  readonly studioId: string | undefined;
}

/**
 * The cards a browse of the gallery shows, as one query: every
 * published story in the order's gallery, but those a shown series
 * stands in for, and those series.
 *
 * - A series is shown while it is published and has SERIES_SHOWN_FROM
 *   published stories or more, each counted from its own row, of the
 *   series' own studio.
 * - It takes its best story's place: the least of their places in a
 *   snapshot for Popular and Top; for Newest, its newest story's place
 *   in the order of publishing, so a new story lifts it. A place is
 *   unique among stories, and the stories it stands in for are left
 *   out, so every card's place is unique, and a keyset on it holds.
 * - On a shelf, a series stands in only on its own shelf, for its
 *   stories there; its stories on other shelves show there alone.
 */
function foldedSql(ask: FoldAsk): {
  readonly sql: string;
  readonly params: readonly unknown[];
  readonly direction: "ASC" | "DESC";
  readonly after: ">" | "<";
} {
  const o = orderSql(ask.order);
  const where = [
    "p.state = 'published'",
    "p.publishedSeq IS NOT NULL",
    ...o.where,
  ];
  const whereParams: unknown[] = [...o.whereParams];
  if (ask.studioId !== undefined) {
    where.push("p.studioId = ?");
    whereParams.push(ask.studioId);
  }
  const best = o.direction === "ASC" ? "min" : "max";
  const shelf = ask.category === undefined ? "" : " AND s.category = ?";
  const shelfParams = ask.category === undefined ? [] : [ask.category];
  const storyShelf = ask.category === undefined ? "" : "st.category = ? AND ";
  const sql =
    "WITH story AS (SELECT p.storyId AS storyId, p.studioId AS studioId, " +
    "p.category AS category, " +
    o.at +
    " AS at FROM Publication AS p" +
    o.join +
    " WHERE " +
    where.join(" AND ") +
    "), member AS (SELECT l.pageId AS pageId, st.storyId AS storyId, " +
    "st.at AS at FROM story AS st " +
    "JOIN SeriesListing AS l ON l.storyId = st.storyId " +
    "JOIN SeriesPage AS sp ON sp.pageId = l.pageId " +
    "AND sp.studioId = st.studioId " +
    "JOIN SeriesSubmission AS ss ON ss.pageId = l.pageId " +
    "AND ss.state = 'published'), " +
    "shown AS (SELECT m.pageId AS pageId, sp.category AS category, " +
    best +
    "(m.at) AS at FROM member AS m JOIN SeriesPage AS sp " +
    "ON sp.pageId = m.pageId GROUP BY m.pageId HAVING count(*) >= " +
    String(SERIES_SHOWN_FROM) +
    "), item AS (SELECT 'story' AS kind, st.storyId AS id, st.at AS at " +
    "FROM story AS st WHERE " +
    storyShelf +
    "st.storyId NOT IN (SELECT m.storyId FROM member AS m " +
    "JOIN shown AS s ON s.pageId = m.pageId WHERE 1 = 1" +
    shelf +
    ") UNION ALL SELECT 'series', s.pageId, s.at FROM shown AS s " +
    "WHERE 1 = 1" +
    shelf +
    ")";
  return {
    sql,
    params: [
      ...o.joinParams,
      ...whereParams,
      ...shelfParams,
      ...shelfParams,
      ...shelfParams,
    ],
    direction: o.direction,
    after: o.after,
  };
}

/**
 * One folded page: at most `limit` cards after the place `after`. The
 * read model runs the same query in D1 (reads/).
 */
function foldedPageQuery(
  ask: FoldAsk,
  after: number | undefined,
  limit: number,
): Query {
  const f = foldedSql(ask);
  return {
    sql:
      f.sql +
      " SELECT kind, id, at FROM item" +
      (after === undefined ? "" : " WHERE at " + f.after + " ?") +
      " ORDER BY at " +
      f.direction +
      " LIMIT ?",
    params: [...f.params, ...(after === undefined ? [] : [after]), limit],
  };
}

function selectFoldedPage(
  sql: SqlStorage,
  ask: FoldAsk,
  after: number | undefined,
  limit: number,
): Folded[] {
  const q = foldedPageQuery(ask, after, limit);
  return rows<Folded>(sql, q.sql, ...q.params);
}

/** How many cards a folded listing holds in all. */
function countFoldedQuery(ask: FoldAsk): Query {
  const f = foldedSql(ask);
  return { sql: f.sql + " SELECT count(*) AS n FROM item", params: f.params };
}

function countFolded(sql: SqlStorage, ask: FoldAsk): number {
  const q = countFoldedQuery(ask);
  return one<{ n: number }>(sql, q.sql, ...q.params).n;
}

export {
  selectFoldedPage,
  foldedPageQuery,
  countFolded,
  countFoldedQuery,
  rankMigrations as migrations,
  selectNewest,
  selectKept,
  insertSnapshot,
  deleteSuperseded,
  deleteByStory,
  markChanged,
  selectChanged,
  clearChanged,
};
