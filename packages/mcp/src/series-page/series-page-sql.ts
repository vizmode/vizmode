/**
 * Series' pages, listings and submissions, in the PublicDomain's
 * storage. Members are read joined with each story's own page and
 * submission, of the series' own studio only, so a row of anyone
 * else's never counts as a member.
 */

import migration0001 from "../../migrations/series-page/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import * as SeriesPage from "./series-page.ts";

const seriesPageMigrations: readonly Migration[] = [
  { aspect: "series-page", version: 1, name: "initial", sql: migration0001 },
];

const PAGE =
  "pageId, studioId, seriesId, shared, sharedAt, createdAt, title, " +
  "description, category, coverStoryId";

const SUBMISSION =
  "pageId, studioId, state, entry, revision, submittedAt, decidedAt, " +
  "publishedAt, reason, change, changeRevision, changeState, " +
  "changeSubmittedAt, changeDecidedAt, changeReason";

function selectPage(
  sql: SqlStorage,
  ref: SeriesPage.PageRef,
): SeriesPage.PageVal | undefined {
  const row = first<SeriesPage.PageRow>(
    sql,
    "SELECT " + PAGE + " FROM SeriesPage WHERE pageId = ?",
    ref.pageId,
  );
  return row === undefined ? undefined : SeriesPage.fromPageRow(row);
}

function selectPageOf(
  sql: SqlStorage,
  owner: { readonly studioId: string; readonly seriesId: string },
): SeriesPage.PageVal | undefined {
  const row = first<SeriesPage.PageRow>(
    sql,
    "SELECT " + PAGE + " FROM SeriesPage WHERE studioId = ? AND seriesId = ?",
    owner.studioId,
    owner.seriesId,
  );
  return row === undefined ? undefined : SeriesPage.fromPageRow(row);
}

function insertPage(
  sql: SqlStorage,
  def: SeriesPage.PageDef,
  now: number,
): SeriesPage.PageVal {
  return SeriesPage.fromPageRow(
    one<SeriesPage.PageRow>(
      sql,
      "INSERT INTO SeriesPage (pageId, studioId, seriesId, createdAt) " +
        "VALUES (?, ?, ?, ?) RETURNING " +
        PAGE,
      def.pageId,
      def.studioId,
      def.seriesId,
      now,
    ),
  );
}

/** Keeps the series' live words, or forgets them (null). */
function updateLive(
  sql: SqlStorage,
  ref: SeriesPage.PageRef,
  live: SeriesPage.Live | null,
): void {
  sql.exec(
    "UPDATE SeriesPage SET title = ?, description = ?, category = ?, " +
      "coverStoryId = ? WHERE pageId = ?",
    live?.title ?? null,
    live?.description ?? null,
    live?.category ?? null,
    live?.coverStoryId ?? null,
    ref.pageId,
  );
}

function updateShared(
  sql: SqlStorage,
  ref: SeriesPage.PageRef,
  shared: boolean,
  now: number,
): void {
  if (shared) {
    sql.exec(
      "UPDATE SeriesPage SET shared = 1, sharedAt = ? WHERE pageId = ?",
      now,
      ref.pageId,
    );
  } else {
    sql.exec("UPDATE SeriesPage SET shared = 0 WHERE pageId = ?", ref.pageId);
  }
}

/** The series' stories in order, from now on: none to empty it. */
function putListing(
  sql: SqlStorage,
  ref: SeriesPage.PageRef,
  stories: readonly string[],
): void {
  sql.exec("DELETE FROM SeriesListing WHERE pageId = ?", ref.pageId);
  if (stories.length > 0) {
    // A story is in one series: one moved here leaves the other's.
    sql.exec(
      "INSERT OR REPLACE INTO SeriesListing (storyId, pageId, position) " +
        "SELECT value, ?, key + 1 FROM json_each(?)",
      ref.pageId,
      JSON.stringify(stories),
    );
  }
}

/** Takes a story out of any series' listing, as it is deleted. */
function deleteListingOf(sql: SqlStorage, storyId: string): void {
  sql.exec("DELETE FROM SeriesListing WHERE storyId = ?", storyId);
}

/** The series' page a story is listed in, if any. */
function selectPageOfStory(
  sql: SqlStorage,
  storyId: string,
): SeriesPage.PageVal | undefined {
  const row = first<SeriesPage.PageRow>(
    sql,
    "SELECT " +
      PAGE.split(", ")
        .map((c) => `sp.${c}`)
        .join(", ") +
      " FROM SeriesListing AS l JOIN SeriesPage AS sp " +
      "ON sp.pageId = l.pageId WHERE l.storyId = ?",
    storyId,
  );
  return row === undefined ? undefined : SeriesPage.fromPageRow(row);
}

export interface MemberRow {
  readonly storyId: string;
  readonly position: number;
  readonly page: string | null;
  readonly shared: number | null;
  readonly galleryId: string | null;
  readonly state: string | null;
}

/**
 * Every story of the series' listing, in order, with its page, whether
 * it is shared, and its gallery id while published: each as its own
 * studio's rows say, the series' studio's alone.
 */
function selectMembers(
  sql: SqlStorage,
  ref: SeriesPage.PageRef,
): SeriesPage.Member[] {
  return rows<MemberRow>(sql, MEMBERS, ref.pageId).map(memberOf);
}

/**
 * The query selectMembers runs, bound with the page's id; the read
 * model runs it in D1 (reads/).
 */
const MEMBERS =
  "SELECT l.storyId AS storyId, l.position AS position, " +
  "s.shareId AS page, s.shared AS shared, " +
  "CASE WHEN p.state = 'published' AND p.publishedSeq IS NOT NULL " +
  "THEN p.galleryId END AS galleryId, p.state AS state " +
  "FROM SeriesListing AS l JOIN SeriesPage AS sp ON sp.pageId = l.pageId " +
  "LEFT JOIN Share AS s ON s.storyId = l.storyId AND s.studioId = sp.studioId " +
  "LEFT JOIN Publication AS p ON p.storyId = l.storyId " +
  "AND p.studioId = sp.studioId " +
  "WHERE l.pageId = ? ORDER BY l.position";

function memberOf(r: MemberRow): SeriesPage.Member {
  return {
    storyId: r.storyId,
    position: r.position,
    page: r.page,
    shared: r.shared === 1,
    galleryId: r.galleryId,
    state: r.state as SeriesPage.Member["state"],
  };
}

/** Deletes the page, its listing and its submission. */
function deletePage(sql: SqlStorage, ref: SeriesPage.PageRef): void {
  sql.exec("DELETE FROM SeriesListing WHERE pageId = ?", ref.pageId);
  sql.exec("DELETE FROM SeriesSubmission WHERE pageId = ?", ref.pageId);
  sql.exec("DELETE FROM SeriesPage WHERE pageId = ?", ref.pageId);
}

/** A studio's pages, at most `limit`: as its account is deleted. */
function selectPagesOf(
  sql: SqlStorage,
  studioId: string,
  limit: number,
): SeriesPage.PageVal[] {
  return rows<SeriesPage.PageRow>(
    sql,
    "SELECT " + PAGE + " FROM SeriesPage WHERE studioId = ? LIMIT ?",
    studioId,
    limit,
  ).map(SeriesPage.fromPageRow);
}

// ---- Submissions. ----

function selectSubmission(
  sql: SqlStorage,
  ref: SeriesPage.PageRef,
): SeriesPage.SubmissionVal | undefined {
  const row = first<SeriesPage.SubmissionRow>(
    sql,
    "SELECT " + SUBMISSION + " FROM SeriesSubmission WHERE pageId = ?",
    ref.pageId,
  );
  return row === undefined ? undefined : SeriesPage.fromSubmissionRow(row);
}

function putSubmission(sql: SqlStorage, val: SeriesPage.SubmissionVal): void {
  const c = val.change;
  sql.exec(
    "INSERT OR REPLACE INTO SeriesSubmission (" +
      SUBMISSION +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    val.pageId,
    val.studioId,
    val.state,
    JSON.stringify(val.entry),
    val.revision,
    val.submittedAt,
    val.decidedAt,
    val.publishedAt,
    val.reason,
    c === null ? null : JSON.stringify(c.entry),
    c?.revision ?? null,
    c?.state ?? null,
    c?.submittedAt ?? null,
    c?.decidedAt ?? null,
    c?.reason ?? null,
  );
}

function deleteSubmission(sql: SqlStorage, ref: SeriesPage.PageRef): void {
  sql.exec("DELETE FROM SeriesSubmission WHERE pageId = ?", ref.pageId);
}

/**
 * The submissions in a state, oldest first, for review: series' own,
 * and changes waiting on published ones (for in-review, held and
 * declined), at most `limit`.
 */
function selectByState(
  sql: SqlStorage,
  state: string,
  limit: number,
): SeriesPage.SubmissionVal[] {
  return rows<SeriesPage.SubmissionRow>(
    sql,
    "SELECT " +
      SUBMISSION +
      " FROM SeriesSubmission WHERE state = ? OR changeState = ? " +
      "ORDER BY coalesce(CASE WHEN changeState = ? THEN changeSubmittedAt END, " +
      "submittedAt) LIMIT ?",
    state,
    state,
    state,
    limit,
  ).map(SeriesPage.fromSubmissionRow);
}

/**
 * For the census: how many series anyone with the link may see, how
 * many series' own submissions are in each state, and how many changes
 * waiting on published series are.
 */
function countAll(sql: SqlStorage): {
  readonly shared: number;
  readonly series: Record<string, number>;
  readonly changes: Record<string, number>;
} {
  const tally = (column: string) =>
    Object.fromEntries(
      rows<{ state: string; n: number }>(
        sql,
        `SELECT ${column} AS state, count(*) AS n FROM SeriesSubmission ` +
          `WHERE ${column} IS NOT NULL GROUP BY ${column}`,
      ).map((r) => [r.state, r.n]),
    );
  return {
    shared:
      first<{ n: number }>(
        sql,
        "SELECT count(*) AS n FROM SeriesPage WHERE shared = 1",
      )?.n ?? 0,
    series: tally("state"),
    changes: tally("changeState"),
  };
}

export {
  seriesPageMigrations as migrations,
  selectPage,
  selectPageOf,
  insertPage,
  updateLive,
  updateShared,
  putListing,
  deleteListingOf,
  selectPageOfStory,
  selectMembers,
  MEMBERS,
  memberOf,
  PAGE,
  SUBMISSION,
  deletePage,
  selectPagesOf,
  selectSubmission,
  putSubmission,
  deleteSubmission,
  selectByState,
  countAll,
};
