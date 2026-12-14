/**
 * The gallery's submissions in the PublicDomain's storage, and the
 * full-text index of the published ones (PublicationSearch, FTS5) that
 * the gallery's pages are read from.
 */

import { CATEGORIES, categoryOf } from "@vizmode/core/categories";
import type { CategoryId } from "@vizmode/core/categories";
import { FIELD_WEIGHTS } from "@vizmode/site/search";
import migration0001 from "../../migrations/publication/0001-initial.sql";
import migration0002 from "../../migrations/publication/0002-forked-from.sql";
import migration0003 from "../../migrations/publication/0003-search.sql";
import migration0004 from "../../migrations/publication/0004-queue.sql";
import migration0005 from "../../migrations/publication/0005-license.sql";
import migration0006 from "../../migrations/publication/0006-profile.sql";
import migration0007 from "../../migrations/publication/0007-change.sql";
import migration0008 from "../../migrations/publication/0008-prepared.sql";
import migration0009 from "../../migrations/publication/0009-search-labels.sql";
import { ftsColumnQuery, ftsMatch, prepareFtsContent } from "../util/fts.ts";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import * as Publication from "./publication.ts";

const publicationMigrations: readonly Migration[] = [
  { aspect: "publication", version: 1, name: "initial", sql: migration0001 },
  {
    aspect: "publication",
    version: 2,
    name: "forked-from",
    sql: migration0002,
  },
  { aspect: "publication", version: 3, name: "search", sql: migration0003 },
  { aspect: "publication", version: 4, name: "queue", sql: migration0004 },
  { aspect: "publication", version: 5, name: "license", sql: migration0005 },
  { aspect: "publication", version: 6, name: "profile", sql: migration0006 },
  { aspect: "publication", version: 7, name: "change", sql: migration0007 },
  { aspect: "publication", version: 8, name: "prepared", sql: migration0008 },
  {
    aspect: "publication",
    version: 9,
    name: "search-labels",
    sql: migration0009,
  },
];

const COLUMNS =
  "storyId, galleryId, studioId, state, category, submittedAt, " +
  "decidedAt, publishedAt, publishedSeq, reason, revision, content, entry, " +
  "forkedFrom, license, licenseVersion, credit, licensedAt, picturesAt, origin, " +
  "prepared";

function selectPublication(
  sql: SqlStorage,
  ref: Publication.Ref,
): Publication.Val | undefined {
  const row = first<Publication.Row>(
    sql,
    "SELECT " + COLUMNS + " FROM Publication WHERE storyId = ?",
    ref.storyId,
  );
  return row === undefined ? undefined : Publication.fromRow(row);
}

function selectByGalleryId(
  sql: SqlStorage,
  galleryId: string,
): Publication.Val | undefined {
  const row = first<Publication.Row>(
    sql,
    "SELECT " + COLUMNS + " FROM Publication WHERE galleryId = ?",
    galleryId,
  );
  return row === undefined ? undefined : Publication.fromRow(row);
}

/** The submissions of these stories, those that have one. */
function selectByStories(
  sql: SqlStorage,
  storyIds: readonly string[],
): Publication.Val[] {
  if (storyIds.length === 0) {
    return [];
  }
  return rows<Publication.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Publication WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  ).map(Publication.fromRow);
}

/** A submission's place in its state's queue (listByState). */
interface QueuePlace {
  readonly submittedAt: number;
  readonly storyId: string;
}

/** A story in a state's queue: its own submission, or its change. */
interface Queued extends QueuePlace {
  readonly target: Publication.Target;
}

/**
 * One page of what is in a state, oldest submitted first, at most
 * `limit`, after `after` (the last one a page showed): stories' own
 * submissions and changes waiting on published ones together, since
 * review decides on both. A story is in a state's queue once at most,
 * as a change is never published and waits only on a published story.
 * The story settles ties, so the order is total. Read along
 * PublicationQueue and PublicationChangeQueue.
 */
function listByState(
  sql: SqlStorage,
  state: Publication.State,
  after: QueuePlace | undefined,
  limit: number,
): Queued[] {
  const keyset =
    after === undefined ? "" : " AND (submittedAt, storyId) > (?, ?)";
  const params = after === undefined ? [] : [after.submittedAt, after.storyId];
  return rows<{ storyId: string; submittedAt: number; change: number }>(
    sql,
    "SELECT storyId, submittedAt, 0 AS change FROM Publication " +
      "WHERE state = ?" +
      keyset +
      " UNION ALL SELECT storyId, submittedAt, 1 AS change " +
      "FROM PublicationChange WHERE state = ?" +
      keyset +
      " ORDER BY submittedAt, storyId LIMIT ?",
    state,
    ...params,
    state,
    ...params,
    limit,
  ).map((r) => ({
    storyId: r.storyId,
    submittedAt: r.submittedAt,
    target: r.change === 1 ? "change" : "story",
  }));
}

// ---- Changes waiting on published stories. ----

const CHANGE_COLUMNS =
  "storyId, state, submittedAt, decidedAt, reason, revision, " +
  "entry, forkedFrom, license, licenseVersion, credit, licensedAt, " +
  "picturesAt, origin, prepared";

/** The change waiting on the story, if one is. */
function selectChange(
  sql: SqlStorage,
  ref: Publication.Ref,
): Publication.Change | undefined {
  const row = first<Publication.ChangeRow>(
    sql,
    "SELECT " + CHANGE_COLUMNS + " FROM PublicationChange WHERE storyId = ?",
    ref.storyId,
  );
  return row === undefined ? undefined : Publication.changeFromRow(row);
}

/** The changes waiting on these stories, those that have one. */
function selectChanges(
  sql: SqlStorage,
  storyIds: readonly string[],
): Publication.Change[] {
  if (storyIds.length === 0) {
    return [];
  }
  return rows<Publication.ChangeRow>(
    sql,
    "SELECT " +
      CHANGE_COLUMNS +
      " FROM PublicationChange " +
      "WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  ).map(Publication.changeFromRow);
}

/**
 * Writes the story's change as it now stands, or deletes it (null):
 * the one way a change is written, so a step's two rows, the story's
 * and its change's, are written together by the caller.
 */
function putChange(
  sql: SqlStorage,
  ref: Publication.Ref,
  change: Publication.Change | null,
): void {
  if (change === null) {
    sql.exec("DELETE FROM PublicationChange WHERE storyId = ?", ref.storyId);
    return;
  }
  const columns = Publication.licenseColumns(change);
  sql.exec(
    "INSERT OR REPLACE INTO PublicationChange (" +
      CHANGE_COLUMNS +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    change.storyId,
    change.state,
    change.submittedAt,
    change.decidedAt,
    change.reason,
    change.revision,
    JSON.stringify(change.entry),
    change.forkedFrom,
    columns.license,
    columns.licenseVersion,
    columns.credit,
    change.licensedAt,
    change.picturesAt,
    columns.origin,
    change.prepared ? 1 : 0,
  );
}

/** A submission or change waiting to be prepared, as its story is asked. */
interface Preparing {
  readonly storyId: string;
  readonly studioId: string;
  readonly revision: string;
  readonly submittedAt: number;
}

/**
 * What waits in review to be prepared, submitted at `before` or
 * earlier, oldest first, at most `limit`: stories' own submissions and
 * changes together. A held one its story could not prepare waits for
 * its author, not here.
 */
function selectPreparing(
  sql: SqlStorage,
  before: number,
  limit: number,
): Preparing[] {
  return rows<Preparing>(
    sql,
    "SELECT storyId, studioId, revision, submittedAt FROM Publication " +
      "WHERE prepared = 0 AND state = 'in-review' AND submittedAt <= ? " +
      "UNION ALL SELECT c.storyId, p.studioId, c.revision, c.submittedAt " +
      "FROM PublicationChange c JOIN Publication p ON p.storyId = c.storyId " +
      "WHERE c.prepared = 0 AND c.state = 'in-review' AND c.submittedAt <= ? " +
      "ORDER BY submittedAt LIMIT ?",
    before,
    before,
    limit,
  );
}

/**
 * How many of a studio's submissions and changes wait in review to be
 * prepared: each becomes a review once it is (verdict-ops.ts's room).
 */
function countPreparing(sql: SqlStorage, studioId: string): number {
  return one<{ n: number }>(
    sql,
    "SELECT (SELECT count(*) FROM Publication " +
      "WHERE studioId = ? AND prepared = 0 AND state = 'in-review') + " +
      "(SELECT count(*) FROM PublicationChange c " +
      "JOIN Publication p ON p.storyId = c.storyId " +
      "WHERE p.studioId = ? AND c.prepared = 0 AND c.state = 'in-review') AS n",
    studioId,
    studioId,
  ).n;
}

/**
 * Records the digest of a submission's content, as read from its
 * snapshot for a row from before there were digests; a row that has
 * one keeps it.
 */
function setContent(
  sql: SqlStorage,
  ref: Publication.Ref,
  revision: string,
  content: string,
): void {
  sql.exec(
    "UPDATE Publication SET content = ? " +
      "WHERE storyId = ? AND revision = ? AND content IS NULL",
    content,
    ref.storyId,
    revision,
  );
}

/**
 * Writes the submission as it now stands, and its row of the search
 * index with it: the index holds it while it is published, and only
 * then, so no caller can leave the two apart.
 */
function upsertPublication(sql: SqlStorage, val: Publication.Val): void {
  const columns = Publication.licenseColumns(val);
  sql.exec(
    "INSERT INTO Publication (" +
      COLUMNS +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (storyId) DO UPDATE SET galleryId = excluded.galleryId, " +
      "studioId = excluded.studioId, state = excluded.state, " +
      "category = excluded.category, submittedAt = excluded.submittedAt, " +
      "decidedAt = excluded.decidedAt, publishedAt = excluded.publishedAt, " +
      "publishedSeq = excluded.publishedSeq, " +
      "reason = excluded.reason, revision = excluded.revision, " +
      "content = excluded.content, " +
      "entry = excluded.entry, forkedFrom = excluded.forkedFrom, " +
      "license = excluded.license, licenseVersion = excluded.licenseVersion, " +
      "credit = excluded.credit, licensedAt = excluded.licensedAt, " +
      "picturesAt = excluded.picturesAt, origin = excluded.origin, " +
      "prepared = excluded.prepared",
    val.storyId,
    val.galleryId,
    val.studioId,
    val.state,
    val.category,
    val.submittedAt,
    val.decidedAt,
    val.publishedAt,
    val.publishedSeq,
    val.reason,
    val.revision,
    val.content,
    JSON.stringify(val.entry),
    val.forkedFrom,
    columns.license,
    columns.licenseVersion,
    columns.credit,
    val.licensedAt,
    val.picturesAt,
    columns.origin,
    val.prepared ? 1 : 0,
  );
  if (val.state === "published") {
    indexSearch(sql, val);
  } else {
    unindexSearch(sql, val);
  }
}

/**
 * Deletes the story's submission, for its own studio only: its row of
 * the search index first, found through the row it indexes.
 */
function deleteByStory(
  sql: SqlStorage,
  owner: { readonly storyId: string; readonly studioId: string },
): void {
  const mine = first(
    sql,
    "SELECT storyId FROM Publication WHERE storyId = ? AND studioId = ?",
    owner.storyId,
    owner.studioId,
  );
  if (mine === undefined) {
    return;
  }
  unindexSearch(sql, owner);
  putChange(sql, owner, null);
  sql.exec(
    "DELETE FROM Publication WHERE storyId = ? AND studioId = ?",
    owner.storyId,
    owner.studioId,
  );
}

/** A submission of a studio's by its title, as the maintainer's import asks. */
function selectByStudioTitle(
  sql: SqlStorage,
  studioId: string,
  title: string,
): Publication.Val | undefined {
  const row = first<Publication.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Publication WHERE studioId = ? AND json_extract(entry, '$.title') = ?",
    studioId,
    title,
  );
  return row === undefined ? undefined : Publication.fromRow(row);
}

/** The next place in the order of publishing: one past the last given. */
function nextPublishedSeq(sql: SqlStorage): number {
  return one<{ value: number }>(
    sql,
    "INSERT INTO PublicationSequence (name, value) VALUES ('published', 1) " +
      "ON CONFLICT (name) DO UPDATE SET value = value + 1 RETURNING value",
  ).value;
}

// ---- The search index: published stories, and only those. ----

/**
 * Writes the story's row of the index from its card as it now stands,
 * if it is published: its rowid is the submission's, found by a
 * subquery, and its words are prepared as every query's are
 * (prepareFtsContent).
 */
function indexSearch(sql: SqlStorage, val: Publication.Val): void {
  sql.exec(INDEX_SEARCH, ...searchText(val), val.storyId);
}

/**
 * Writes a published story's row of the index, by its Publication
 * rowid: bound with searchText's five columns, then the story's id.
 * The read model's mirror writes its own with it (mirror-d1.ts).
 */
const INDEX_SEARCH =
  "INSERT OR REPLACE INTO PublicationSearch " +
  "(rowid, title, description, category, sources, narration) " +
  "SELECT rowid, ?, ?, ?, ?, ? FROM Publication " +
  "WHERE storyId = ? AND state = 'published'";

/** A story's text as the index holds it, column by column, prepared. */
function searchText(
  val: Publication.Val,
): [string, string, string, string, string] {
  return [
    prepareFtsContent(val.entry.title),
    prepareFtsContent(val.entry.description),
    prepareFtsContent(categoryOf(val.category)?.label ?? ""),
    prepareFtsContent(
      val.entry.sources.map((s) => s.title + " " + (s.by ?? "")).join(" "),
    ),
    prepareFtsContent(val.entry.narration.join(" ")),
  ];
}

/**
 * The categories' labels as the index holds them (searchText), one
 * text: when it differs from what the index was written with, the
 * index is written again (relabel).
 */
const LABELS = CATEGORIES.map((c) => `${c.id} ${c.label}`).join("\n");

/**
 * Empties the index if it was written with other labels than today's,
 * and records today's, so that every published story is indexed again
 * (selectUnindexed).
 */
function relabel(sql: SqlStorage): void {
  const had = rows<{ labels: string }>(
    sql,
    "SELECT labels FROM PublicationSearchLabels WHERE only = 1",
  )[0]?.labels;
  if (had === LABELS) {
    return;
  }
  sql.exec("DELETE FROM PublicationSearch");
  sql.exec(
    "INSERT OR REPLACE INTO PublicationSearchLabels (only, labels) VALUES (1, ?)",
    LABELS,
  );
}

/** Deletes the story's row of the index, if it has one. */
function unindexSearch(sql: SqlStorage, ref: Publication.Ref): void {
  sql.exec(
    "DELETE FROM PublicationSearch WHERE rowid IN " +
      "(SELECT rowid FROM Publication WHERE storyId = ?)",
    ref.storyId,
  );
}

/**
 * Published stories the index has no row for: those published before
 * it was made, which the PublicDomain indexes as it wakes.
 */
function selectUnindexed(sql: SqlStorage): Publication.Val[] {
  return rows<Publication.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Publication WHERE state = 'published' " +
      "AND rowid NOT IN (SELECT rowid FROM PublicationSearch)",
  ).map(Publication.fromRow);
}

/** What a gallery card is read from, with its place in the order. */
interface CardRow {
  readonly galleryId: string;
  readonly category: string;
  readonly publishedAt: number;
  readonly publishedSeq: number;
  /** The entry, without its narration, as JSON. */
  readonly card: string;
  readonly forkedFrom: string | null;
  /** The original's title while it is published; otherwise null. */
  readonly forkedTitle: string | null;
  readonly license: string | null;
  readonly licenseVersion: string | null;
  readonly credit: string | null;
  /** For a fork, the original as it was submitted (Publication.Origin), JSON. */
  readonly origin: string | null;
  /** The revision review approved, whose posters the card shows. */
  readonly revision: string;
  /** How well it matched, lower first (scoreSql); null without terms. */
  readonly score: number | null;
  /**
   * Its place in the order a page was read in (orderSql): its rank in
   * a snapshot, or its place in the order of publishing. The profile
   * page reads none.
   */
  readonly at?: number;
}

/**
 * The order a page is read in, and the gallery as its first page saw
 * it: for Newest, the last place in the order of publishing it could
 * show; for Popular and Top, the snapshot it was ranked in (rank/).
 */
type Order =
  | { readonly sort: "newest"; readonly asOf: number }
  | { readonly sort: "popular" | "top"; readonly snapshot: number };

/** What a page of the gallery is asked for. */
interface GalleryAsk {
  /** The terms searched for (the site's queryTerms); none lists everything. */
  readonly terms: readonly string[];
  readonly category: CategoryId | undefined;
  readonly order: Order;
  /** The last card shown, to start after; undefined for the first page. */
  readonly after:
    | { readonly score: number | null; readonly at: number }
    | undefined;
  readonly limit: number;
}

const CARD =
  "p.galleryId AS galleryId, p.category AS category, " +
  "p.publishedAt AS publishedAt, p.publishedSeq AS publishedSeq, " +
  "json_remove(p.entry, '$.narration') AS card, p.forkedFrom AS forkedFrom, " +
  "json_extract(o.entry, '$.title') AS forkedTitle, " +
  "p.license AS license, p.licenseVersion AS licenseVersion, " +
  "p.credit AS credit, p.origin AS origin, p.revision AS revision";

/** The original a card credits, joined while it is still published. */
const CREDIT =
  " LEFT JOIN Publication AS o ON o.galleryId = p.forkedFrom " +
  "AND o.state = 'published'";

/** The index's columns a term is weighed in before the narration, best first. */
const WEIGHED = ["title", "description", "category", "sources"] as const;

/** The stories whose index row one column query finds. */
const IN_COLUMN =
  "p.rowid IN (SELECT rowid FROM PublicationSearch " +
  "WHERE PublicationSearch MATCH ?)";

/**
 * How well a story matches the terms, as the site's search.ts scores
 * it in memory: over the terms, the weight of the best column each is
 * found in, plus 1 where it is a whole word of the title; negated, so
 * lower is first, as cursors read scores. Every term is found in some
 * column (the MATCH asks for all of them), so one found in none of the
 * first four is in the narration. A score depends on the story and the
 * terms alone, never on the rest of the gallery (as bm25's does), so a
 * page's cursor marks the same place however the gallery changes. Each
 * column query is a parameter (scoreParams); the weights are constants.
 */
function scoreSql(terms: number): string {
  const per = [];
  for (let i = 0; i < terms; i++) {
    per.push(
      "(CASE" +
        WEIGHED.map(
          (column) => " WHEN " + IN_COLUMN + " THEN " + FIELD_WEIGHTS[column],
        ).join("") +
        " ELSE " +
        FIELD_WEIGHTS.narration +
        " END) + (CASE WHEN " +
        IN_COLUMN +
        " THEN 1 ELSE 0 END)",
    );
  }
  return "-(" + per.join(" + ") + ")";
}

/** The column queries scoreSql asks for, term by term, in its order. */
function scoreParams(terms: readonly string[]): string[] {
  return terms.flatMap((term) => [
    ...WEIGHED.map((column) => ftsColumnQuery(column, term, true)),
    ftsColumnQuery("title", term, false),
  ]);
}

/**
 * What an order adds to a page's query: Newest reads the order of
 * publishing, up to the last place its first page could show; Popular
 * and Top read a snapshot's places (rank/), joined from RankEntry,
 * whose columns are named here, never by a caller.
 */
function orderSql(order: Order): {
  readonly join: string;
  readonly joinParams: readonly unknown[];
  readonly where: readonly string[];
  readonly whereParams: readonly unknown[];
  /** The place in the order, as a column. */
  readonly at: string;
  /** Which way places run, and so which way a keyset goes after one. */
  readonly direction: "ASC" | "DESC";
  readonly after: ">" | "<";
} {
  if (order.sort === "newest") {
    return {
      join: "",
      joinParams: [],
      where: ["p.publishedSeq <= ?"],
      whereParams: [order.asOf],
      at: "p.publishedSeq",
      direction: "DESC",
      after: "<",
    };
  }
  return {
    join: " JOIN RankEntry AS r ON r.storyId = p.storyId AND r.snapshot = ?",
    joinParams: [order.snapshot],
    where: [],
    whereParams: [],
    at: order.sort === "popular" ? "r.popular" : "r.top",
    direction: "ASC",
    after: ">",
  };
}

/** A query and its parameters, for whichever SQLite runs it. */
interface Query {
  readonly sql: string;
  readonly params: readonly unknown[];
}

/**
 * One page of published stories, at most `limit`, after `after`: with
 * terms, those that hold every one, best first (scoreSql), then in the
 * order asked for; without, in that order alone. A story's place in
 * the order is unique, so it settles every tie, and the keyset (score,
 * place) is the site's `follows` in SQL. The read model runs the same
 * query in D1 (reads/).
 */
function galleryPageQuery(ask: GalleryAsk): Query {
  const o = orderSql(ask.order);
  const where = ["p.state = 'published'", ...o.where];
  const params: unknown[] = [...o.whereParams];
  if (ask.category !== undefined) {
    where.push("p.category = ?");
    params.push(ask.category);
  }
  const match = ftsMatch(ask.terms);
  if (match === undefined) {
    if (ask.after !== undefined) {
      where.push(o.at + " " + o.after + " ?");
      params.push(ask.after.at);
    }
    return {
      sql:
        "SELECT " +
        CARD +
        ", NULL AS score, " +
        o.at +
        " AS at FROM Publication AS p" +
        o.join +
        CREDIT +
        " WHERE " +
        where.join(" AND ") +
        " ORDER BY " +
        o.at +
        " " +
        o.direction +
        " LIMIT ?",
      params: [...o.joinParams, ...params, ask.limit],
    };
  }
  const keyset: unknown[] = [];
  let after = "";
  if (ask.after !== undefined) {
    const score = ask.after.score ?? 0;
    after = " WHERE score > ? OR (score = ? AND at " + o.after + " ?)";
    keyset.push(score, score, ask.after.at);
  }
  return {
    sql:
      "WITH hit AS (SELECT rowid FROM PublicationSearch " +
      "WHERE PublicationSearch MATCH ?), " +
      "scored AS (SELECT " +
      CARD +
      ", " +
      scoreSql(ask.terms.length) +
      " AS score, " +
      o.at +
      " AS at FROM hit JOIN Publication AS p ON p.rowid = hit.rowid" +
      o.join +
      CREDIT +
      " WHERE " +
      where.join(" AND ") +
      ") SELECT galleryId, category, publishedAt, publishedSeq, card, " +
      "forkedFrom, forkedTitle, license, licenseVersion, credit, origin, revision, " +
      "score, at FROM scored" +
      after +
      " ORDER BY score, at " +
      o.direction +
      " LIMIT ?",
    params: [
      match,
      ...scoreParams(ask.terms),
      ...o.joinParams,
      ...params,
      ...keyset,
      ask.limit,
    ],
  };
}

function selectGalleryPage(sql: SqlStorage, ask: GalleryAsk): CardRow[] {
  const q = galleryPageQuery(ask);
  return rows<CardRow>(sql, q.sql, ...q.params);
}

/**
 * How many published stories each category holds in the order's
 * gallery (up to `asOf` for Newest, in the snapshot for Popular and
 * Top), of those holding every term (all, without terms); categories
 * with none are left out.
 */
function countGalleryQuery(terms: readonly string[], order: Order): Query {
  const o = orderSql(order);
  const where = ["p.state = 'published'", ...o.where].join(" AND ");
  const match = ftsMatch(terms);
  if (match === undefined) {
    return {
      sql:
        "SELECT p.category AS category, count(*) AS stories " +
        "FROM Publication AS p" +
        o.join +
        " WHERE " +
        where +
        " GROUP BY p.category",
      params: [...o.joinParams, ...o.whereParams],
    };
  }
  return {
    sql:
      "SELECT p.category AS category, count(*) AS stories " +
      "FROM PublicationSearch JOIN Publication AS p " +
      "ON p.rowid = PublicationSearch.rowid" +
      o.join +
      " WHERE PublicationSearch MATCH ? AND " +
      where +
      " GROUP BY p.category",
    params: [...o.joinParams, match, ...o.whereParams],
  };
}

function countGallery(
  sql: SqlStorage,
  terms: readonly string[],
  order: Order,
): { readonly category: string; readonly stories: number }[] {
  const q = countGalleryQuery(terms, order);
  return rows(sql, q.sql, ...q.params);
}

/**
 * Every published story as a snapshot of the gallery ranks it (rank/):
 * when it was published and its place in the order of publishing.
 */
function selectRankable(sql: SqlStorage): {
  readonly storyId: string;
  readonly publishedAt: number;
  readonly publishedSeq: number;
}[] {
  return rows(
    sql,
    "SELECT storyId, coalesce(publishedAt, submittedAt) AS publishedAt, " +
      "publishedSeq FROM Publication " +
      "WHERE state = 'published' AND publishedSeq IS NOT NULL",
  );
}

// ---- A person's public page: their published stories. ----

/**
 * One page of a studio's published stories, newest published first, at
 * most `limit`, after the one at `before` in the order of publishing;
 * read along PublicationByStudio.
 */
function selectProfilePage(
  sql: SqlStorage,
  studioId: string,
  before: number | undefined,
  limit: number,
): CardRow[] {
  const keyset = before === undefined ? "" : " AND p.publishedSeq < ?";
  return rows<CardRow>(
    sql,
    "SELECT " +
      CARD +
      ", NULL AS score FROM Publication AS p" +
      CREDIT +
      " WHERE p.studioId = ? AND p.state = 'published'" +
      " AND p.publishedSeq IS NOT NULL" +
      keyset +
      " ORDER BY p.publishedSeq DESC LIMIT ?",
    studioId,
    ...(before === undefined ? [] : [before]),
    limit,
  );
}

/**
 * The cards of these published stories, by story, those that are
 * published: as a folded page of the gallery (rank/) and a series'
 * page (series-page/) list them.
 */
function cardsByStoriesQuery(storyIds: readonly string[]): Query {
  return {
    sql:
      "SELECT p.storyId AS storyId, " +
      CARD +
      ", NULL AS score FROM Publication AS p" +
      CREDIT +
      " WHERE p.state = 'published' AND p.publishedSeq IS NOT NULL" +
      " AND p.storyId IN (SELECT value FROM json_each(?))",
    params: [JSON.stringify(storyIds)],
  };
}

function selectCardsByStories(
  sql: SqlStorage,
  storyIds: readonly string[],
): (CardRow & { readonly storyId: string })[] {
  if (storyIds.length === 0) {
    return [];
  }
  const q = cardsByStoriesQuery(storyIds);
  return rows<CardRow & { readonly storyId: string }>(sql, q.sql, ...q.params);
}

/**
 * For the census: how many stories' own submissions are in each state,
 * and how many changes waiting on published stories are.
 */
function countByState(sql: SqlStorage): {
  readonly stories: Record<string, number>;
  readonly changes: Record<string, number>;
} {
  const tally = (table: string) =>
    Object.fromEntries(
      rows<{ state: string; n: number }>(
        sql,
        `SELECT state, count(*) AS n FROM ${table} GROUP BY state`,
      ).map((r) => [r.state, r.n]),
    );
  return {
    stories: tally("Publication"),
    changes: tally("PublicationChange"),
  };
}

/** How many of a studio's stories are in the gallery. */
function countPublished(sql: SqlStorage, studioId: string): number {
  return one<{ n: number }>(
    sql,
    "SELECT count(*) AS n FROM Publication " +
      "WHERE studioId = ? AND publishedSeq IS NOT NULL",
    studioId,
  ).n;
}

/**
 * Credits a studio's submissions, and the changes waiting on them, by a
 * new name where they credit it by `from` exactly: its person's old
 * handle, as they change it. A credit they wrote out themselves never
 * matches, and is left as it is. Unreviewed, as a handle is: the
 * handle is the person's byline wherever their stories are, and was
 * already shown with them.
 */
function renameCredit(
  sql: SqlStorage,
  studioId: string,
  from: string,
  to: string,
): void {
  sql.exec(
    "UPDATE Publication SET credit = ? WHERE studioId = ? AND credit = ?",
    to,
    studioId,
    from,
  );
  sql.exec(
    "UPDATE PublicationChange SET credit = ? WHERE credit = ? AND storyId IN " +
      "(SELECT storyId FROM Publication WHERE studioId = ?)",
    to,
    from,
    studioId,
  );
}

/** The ids of a studio's stories that have a submission, at most `limit`. */
function selectStoriesOf(
  sql: SqlStorage,
  studioId: string,
  limit: number,
): string[] {
  return rows<{ storyId: string }>(
    sql,
    "SELECT storyId FROM Publication WHERE studioId = ? LIMIT ?",
    studioId,
    limit,
  ).map((r) => r.storyId);
}

/** The last place in the order of publishing the gallery shows now; 0 if empty. */
function selectGalleryTop(sql: SqlStorage): number {
  return one<{ top: number }>(
    sql,
    "SELECT coalesce(max(publishedSeq), 0) AS top FROM Publication " +
      "WHERE state = 'published'",
  ).top;
}

export type {
  CardRow,
  GalleryAsk,
  Order,
  Preparing,
  Query,
  QueuePlace,
  Queued,
};
export {
  publicationMigrations as migrations,
  selectPublication as select,
  selectByGalleryId,
  selectByStories,
  selectByStudioTitle,
  listByState,
  selectChange,
  selectChanges,
  putChange,
  selectPreparing,
  countPreparing,
  setContent,
  upsertPublication as upsert,
  deleteByStory,
  nextPublishedSeq,
  indexSearch,
  searchText,
  INDEX_SEARCH,
  COLUMNS,
  CHANGE_COLUMNS,
  unindexSearch,
  selectUnindexed,
  relabel,
  selectGalleryPage,
  galleryPageQuery,
  countGallery,
  countGalleryQuery,
  cardsByStoriesQuery,
  CARD,
  CREDIT,
  selectGalleryTop,
  selectRankable,
  selectProfilePage,
  selectCardsByStories,
  orderSql,
  countPublished,
  countByState,
  renameCredit,
  selectStoriesOf,
};
