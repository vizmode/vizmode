/**
 * The reads of the read model (reads.ts): what was the PublicDomain's
 * to answer, answered from D1 with the same queries (publication-sql,
 * rank-sql, series-page-sql build them for both) and the same rules
 * (series-page-ops.ts's seenFrom, publication-ops.ts's cardOf), in as
 * few round trips as each allows. Nothing here writes: what a read
 * needs made (a page, a handle, a ranking) its writer made as it
 * mirrored (mirror-ops.ts's ensureWritten).
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import type {
  GalleryItem,
  GalleryPage,
  GalleryQuery,
  GallerySeries,
  GalleryStory,
  ProfileView,
} from "@vizmode/site/contract";
import { SERIES_SHOWN_FROM } from "@vizmode/site/contract";
import { isHandleForm } from "@vizmode/site/handles";
import {
  decodeCursor,
  encodeCursor,
  pageLimit,
  queryTerms,
  searchKey,
  sortOf,
} from "@vizmode/site/search";
import * as Publication from "../publication/publication.ts";
import type { Card } from "../publication/publication-ops.ts";
import * as PublicationOps from "../publication/publication-ops.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import type * as RankSql from "../rank/rank-sql.ts";
import { countFoldedQuery, foldedPageQuery } from "../rank/rank-sql.ts";
import * as SeriesPage from "../series-page/series-page.ts";
import { seenFrom } from "../series-page/series-page-ops.ts";
import * as SeriesPageSql from "../series-page/series-page-sql.ts";
import { isPublicId } from "../share/share.ts";
import type * as Share from "../share/share.ts";
import * as ShareSql from "../share/share-sql.ts";
import * as Vote from "../vote/vote.ts";
import { decodeKeyset, encodeKeyset, listScope } from "../util/keyset.ts";
import type {
  Db,
  Handles,
  Page,
  ReadEnv,
  SeenMember,
  SeriesOwned,
  SeriesSeen,
  Snapshot,
  Status,
} from "./reads.ts";

/** A request's reads: one session, at the primary (reads.ts). */
export function dbOf(env: Pick<ReadEnv, "reads">): Db {
  return env.reads.withSession("first-primary");
}

interface Query {
  readonly sql: string;
  readonly params: readonly unknown[];
}

function q(sql: string, ...params: unknown[]): Query {
  return { sql, params };
}

function stmt(db: Db, query: Query): D1PreparedStatement {
  return db.prepare(query.sql).bind(...query.params);
}

async function all<T>(db: Db, query: Query): Promise<T[]> {
  return (await stmt(db, query).all<T>()).results;
}

/** Several queries in one round trip; each one's rows, in order. */
async function many(db: Db, queries: readonly Query[]): Promise<unknown[][]> {
  if (queries.length === 0) {
    return [];
  }
  const results = await db.batch(queries.map((query) => stmt(db, query)));
  return results.map((r) => r.results);
}

const json = (ids: readonly string[]) => JSON.stringify(ids);

// ---- A story's page: who may see what, by its id. ----

interface PageRow extends ShareSql.Row {
  readonly galleryId: string | null;
  readonly state: string | null;
  readonly published: string | null;
  readonly handle: string | null;
  readonly profile: number;
  readonly vote: number | null;
}

/**
 * Byline columns, for a row whose studio is `studio`: their handle,
 * and whether their public page exists (a story of theirs published).
 */
function bylineColumns(studio: string): string {
  return (
    `(SELECT h.handle FROM Handle AS h WHERE h.personId = ${studio} ` +
    "AND h.releasedAt IS NULL ORDER BY h.claimedAt DESC LIMIT 1) AS handle, " +
    "EXISTS (SELECT 1 FROM Publication AS q WHERE q.studioId = " +
    `${studio} AND q.publishedSeq IS NOT NULL) AS profile`
  );
}

/**
 * The story a page id names, shared or not, or null for none; with the
 * vote on it of `personId`, if they are named. One query.
 */
export async function pageOf(
  db: Db,
  pageId: string,
  personId: string | null = null,
): Promise<Page | null> {
  if (!isPublicId(pageId)) {
    return null;
  }
  const [row] = await all<PageRow>(
    db,
    q(
      "SELECT " +
        ShareSql.COLUMNS.split(", ")
          .map((c) => `s.${c}`)
          .join(", ") +
        ", p.galleryId AS galleryId, p.state AS state, " +
        "p.revision AS published, " +
        bylineColumns("s.studioId") +
        ", (SELECT v.vote FROM Vote AS v WHERE v.storyId = s.storyId " +
        "AND v.personId = ?) AS vote " +
        "FROM Share AS s LEFT JOIN Publication AS p ON p.storyId = s.storyId " +
        "WHERE s.shareId = ?",
      personId,
      pageId,
    ),
  );
  if (row === undefined) {
    return null;
  }
  const share = ShareSql.fromRow(row);
  const published = row.state === "published";
  return {
    page: share.shareId,
    storyId: share.storyId,
    studioId: share.studioId,
    shared: share.shared,
    galleryId: published ? row.galleryId : null,
    published: published ? row.published : null,
    snapshot:
      share.shared && share.revision !== null && share.about !== null
        ? { revision: share.revision, about: share.about }
        : null,
    by:
      row.handle === null
        ? null
        : { handle: row.handle, profile: row.profile === 1 },
    vote: row.vote === null ? null : Vote.named(row.vote),
  };
}

// ---- The gallery's cards. ----

type CardRow = PublicationSql.CardRow & { readonly storyId: string };

/** Each story's page and views, by story. */
async function pagesAndViews(
  db: Db,
  storyIds: readonly string[],
): Promise<Map<string, { page: string | null; views: number }>> {
  if (storyIds.length === 0) {
    return new Map();
  }
  const found = await all<{
    storyId: string;
    page: string | null;
    views: number | null;
  }>(
    db,
    q(
      "SELECT i.value AS storyId, s.shareId AS page, v.views AS views " +
        "FROM json_each(?) AS i LEFT JOIN Share AS s ON s.storyId = i.value " +
        "LEFT JOIN ViewCount AS v ON v.storyId = i.value",
      json(storyIds),
    ),
  );
  return new Map(
    found.map((r) => [r.storyId, { page: r.page, views: r.views ?? 0 }]),
  );
}

/**
 * The published stories' cards as the gallery shows them, by story:
 * each with its page and views; one with no page yet is left out.
 */
async function storyCards(
  db: Db,
  storyIds: readonly string[],
): Promise<Map<string, GalleryStory>> {
  if (storyIds.length === 0) {
    return new Map();
  }
  const [cards, extra] = await Promise.all([
    all<CardRow>(db, PublicationSql.cardsByStoriesQuery(storyIds)),
    pagesAndViews(db, storyIds),
  ]);
  const out = new Map<string, GalleryStory>();
  for (const row of cards) {
    const more = extra.get(row.storyId);
    if (more?.page === null || more === undefined) {
      continue;
    }
    out.set(row.storyId, withPage(PublicationOps.cardOf(row), more));
  }
  return out;
}

function withPage(
  card: Card,
  more: { readonly page: string | null; readonly views: number },
): GalleryStory {
  return { ...card, kind: "story", page: more.page!, views: more.views };
}

/** A published story's card by its gallery id; null for any other id. */
export async function galleryStory(
  db: Db,
  galleryId: string,
): Promise<GalleryStory | null> {
  if (!isPublicId(galleryId)) {
    return null;
  }
  const [row] = await all<
    CardRow & { page: string | null; views: number | null }
  >(
    db,
    q(
      "SELECT p.storyId AS storyId, " +
        PublicationSql.CARD +
        ", NULL AS score, s.shareId AS page, v.views AS views " +
        "FROM Publication AS p" +
        PublicationSql.CREDIT +
        " LEFT JOIN Share AS s ON s.storyId = p.storyId " +
        "LEFT JOIN ViewCount AS v ON v.storyId = p.storyId " +
        "WHERE p.galleryId = ? AND p.state = 'published'",
      galleryId,
    ),
  );
  if (row?.page == null) {
    return null;
  }
  return withPage(PublicationOps.cardOf(row), {
    page: row.page,
    views: row.views ?? 0,
  });
}

/**
 * Where an approved story's snapshot is, and its license, or null for
 * any other id: the version review approved.
 */
export async function snapshotOf(
  db: Db,
  galleryId: string,
): Promise<Snapshot | null> {
  if (!isPublicId(galleryId)) {
    return null;
  }
  const [row] = await all<Publication.Row>(
    db,
    q(
      "SELECT " +
        PublicationSql.COLUMNS +
        " FROM Publication WHERE galleryId = ? AND state = 'published'",
      galleryId,
    ),
  );
  if (row === undefined) {
    return null;
  }
  const val = Publication.fromRow(row);
  return {
    storyId: val.storyId,
    revision: val.revision,
    category: val.category,
    license: val.license,
  };
}

/** A fork's original by its gallery id, as publishing the fork weighs it. */
export async function originalOf(
  db: Db,
  galleryId: string,
): Promise<{
  readonly studioId: string;
  readonly storyId: string;
  readonly title: string;
  readonly published: boolean;
  readonly license: Publication.Val["license"];
} | null> {
  if (!isPublicId(galleryId)) {
    return null;
  }
  const [row] = await all<Publication.Row>(
    db,
    q(
      "SELECT " +
        PublicationSql.COLUMNS +
        " FROM Publication WHERE galleryId = ?",
      galleryId,
    ),
  );
  if (row === undefined) {
    return null;
  }
  const val = Publication.fromRow(row);
  const published = val.state === "published";
  return {
    studioId: val.studioId,
    storyId: val.storyId,
    title: val.entry.title,
    published,
    license: published ? val.license : null,
  };
}

// ---- The gallery: browsing and search. ----

/**
 * What a page's order is read against: the last place in the order of
 * publishing, the newest ranking snapshot, and whether the one a cursor
 * names is still kept.
 */
async function orderState(
  db: Db,
  asked: number | undefined,
): Promise<{
  readonly top: number;
  readonly newest: number | null;
  readonly kept: boolean;
}> {
  const [row] = await all<{
    top: number;
    newest: number | null;
    kept: number | null;
  }>(
    db,
    q(
      "SELECT (SELECT coalesce(max(publishedSeq), 0) FROM Publication " +
        "WHERE state = 'published') AS top, " +
        "(SELECT max(snapshot) FROM RankSnapshot) AS newest, " +
        "(SELECT snapshot FROM RankSnapshot WHERE snapshot = ?) AS kept",
      asked ?? -1,
    ),
  );
  return {
    top: row?.top ?? 0,
    newest: row?.newest ?? null,
    kept: row?.kept !== null && row?.kept !== undefined,
  };
}

/**
 * The order a page is read in: Newest up to the gallery's top (or its
 * first page's), Popular and Top in the snapshot the cursor names
 * while it is kept, else the newest. With no snapshot at all, as
 * before the gallery's first ranking reached the read model, Newest.
 */
function orderOf(
  sort: "newest" | "popular" | "top",
  asOf: number | undefined,
  state: Awaited<ReturnType<typeof orderState>>,
): PublicationSql.Order {
  if (sort !== "newest") {
    if (asOf !== undefined && state.kept) {
      return { sort, snapshot: asOf };
    }
    if (state.newest !== null) {
      return { sort, snapshot: state.newest };
    }
  }
  return {
    sort: "newest",
    asOf: sort === "newest" && asOf !== undefined ? asOf : state.top,
  };
}

function countsOf(
  rows: readonly { readonly category: string; readonly stories: number }[],
): Partial<Record<CategoryId, number>> {
  const counts: Partial<Record<CategoryId, number>> = {};
  for (const c of rows) {
    if (isCategoryId(c.category)) {
      counts[c.category] = c.stories;
    }
  }
  return counts;
}

/**
 * One page of the gallery, as the PublicDomain answered it: browsing,
 * each shown series standing in for its stories (rank/'s fold);
 * searching, stories alone, best match first.
 */
export async function gallery(
  db: Db,
  query: GalleryQuery,
): Promise<GalleryPage> {
  const terms = queryTerms(query.q);
  const sort = sortOf(query);
  const search = searchKey(terms, query.category, sort);
  const given = decodeCursor(query.cursor, search);
  const state = await orderState(db, given?.asOf);
  const order = orderOf(sort, given?.asOf, state);
  const asOf = order.sort === "newest" ? order.asOf : order.snapshot;
  const limit = pageLimit(query.limit);
  if (terms.length === 0) {
    const ask = { order, category: query.category, studioId: undefined };
    const [found, counted, folded] = (await many(db, [
      foldedPageQuery(ask, given?.at, limit + 1),
      PublicationSql.countGalleryQuery([], order),
      countFoldedQuery(ask),
    ])) as [
      RankSql.Folded[],
      { category: string; stories: number }[],
      { n: number }[],
    ];
    const counts = countsOf(counted);
    const total =
      query.category === undefined
        ? Object.values(counts).reduce((a, b) => a + b, 0)
        : (counts[query.category] ?? 0);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      stories: await drawn(db, page),
      counts,
      total,
      cards: folded[0]?.n ?? 0,
      next:
        found.length > limit && last !== undefined
          ? encodeCursor({
              search,
              asOf,
              score: null,
              at: last.at,
              id: last.id,
            })
          : null,
    };
  }
  const [found, counted] = (await many(db, [
    PublicationSql.galleryPageQuery({
      terms,
      category: query.category,
      order,
      after:
        given === undefined ? undefined : { score: given.score, at: given.at },
      limit: limit + 1,
    }),
    PublicationSql.countGalleryQuery(terms, order),
  ])) as [PublicationSql.CardRow[], { category: string; stories: number }[]];
  const counts = countsOf(counted);
  const total =
    query.category === undefined
      ? Object.values(counts).reduce((a, b) => a + b, 0)
      : (counts[query.category] ?? 0);
  const page = found.slice(0, limit);
  const last = page.at(-1);
  const extra = await pagesByGallery(
    db,
    page.map((r) => r.galleryId),
  );
  return {
    stories: page.flatMap((row) => {
      const more = extra.get(row.galleryId);
      return more?.page == null
        ? []
        : [withPage(PublicationOps.cardOf(row), more)];
    }),
    counts,
    total,
    cards: total,
    next:
      found.length > limit && last !== undefined
        ? encodeCursor({
            search,
            asOf,
            score: last.score,
            at: last.at ?? last.publishedSeq,
            id: last.galleryId,
          })
        : null,
  };
}

/** Each published story's page and views, by gallery id. */
async function pagesByGallery(
  db: Db,
  galleryIds: readonly string[],
): Promise<Map<string, { page: string | null; views: number }>> {
  if (galleryIds.length === 0) {
    return new Map();
  }
  const found = await all<{
    galleryId: string;
    page: string | null;
    views: number | null;
  }>(
    db,
    q(
      "SELECT p.galleryId AS galleryId, s.shareId AS page, v.views AS views " +
        "FROM Publication AS p LEFT JOIN Share AS s ON s.storyId = p.storyId " +
        "LEFT JOIN ViewCount AS v ON v.storyId = p.storyId " +
        "WHERE p.galleryId IN (SELECT value FROM json_each(?))",
      json(galleryIds),
    ),
  );
  return new Map(
    found.map((r) => [r.galleryId, { page: r.page, views: r.views ?? 0 }]),
  );
}

/**
 * A folded page's cards, drawn: each story's card with its page and
 * views, each series' card (gallerySeries). A card that left the
 * gallery between the reads is left out.
 */
async function drawn(
  db: Db,
  folded: readonly RankSql.Folded[],
): Promise<GalleryItem[]> {
  const [cards, series] = await Promise.all([
    storyCards(
      db,
      folded.filter((f) => f.kind === "story").map((f) => f.id),
    ),
    Promise.all(
      folded
        .filter((f) => f.kind === "series")
        .map(async (f) => [f.id, await gallerySeries(db, f.id)] as const),
    ),
  ]);
  const seriesCards = new Map(series);
  return folded.flatMap((f): GalleryItem[] => {
    const card = f.kind === "series" ? seriesCards.get(f.id) : cards.get(f.id);
    return card === undefined || card === null ? [] : [card];
  });
}

// ---- Profiles. ----

interface HandleRow {
  readonly handle: string;
  readonly personId: string | null;
  readonly claimedAt: number;
  readonly releasedAt: number | null;
  readonly heldUntil: number | null;
}

/** How many stories a page of a person's public page holds. */
export const PROFILE_PAGE = PublicationOps.PROFILE_PAGE;

/**
 * A handle's public page: the person's stories in the gallery, newest
 * first, a page at a time; their handle now, for one they gave up;
 * null for a handle of no one, or of someone with no story in it.
 */
export async function profile(
  db: Db,
  handle: string,
  cursor: string | undefined,
  now = Date.now(),
): Promise<ProfileView | null> {
  if (!isHandleForm(handle)) {
    return null;
  }
  const [had] = await all<HandleRow & { own: string | null }>(
    db,
    q(
      "SELECT h.handle AS handle, h.personId AS personId, " +
        "h.claimedAt AS claimedAt, h.releasedAt AS releasedAt, " +
        "h.heldUntil AS heldUntil, (SELECT o.handle FROM Handle AS o " +
        "WHERE o.personId = h.personId AND o.releasedAt IS NULL " +
        "ORDER BY o.claimedAt DESC LIMIT 1) AS own FROM Handle AS h " +
        "WHERE h.handle = ?",
      handle,
    ),
  );
  // As HandleOps.find: a row that stands, of someone.
  if (
    had === undefined ||
    (had.heldUntil !== null && had.heldUntil <= now) ||
    had.personId === null
  ) {
    return null;
  }
  const personId = had.personId;
  const found =
    had.releasedAt === null
      ? { kind: "own" as const, handle: had.handle }
      : had.own === null
        ? undefined
        : { kind: "moved" as const, handle: had.own };
  if (found === undefined) {
    return null;
  }
  const list = listScope("profile", personId);
  const at = decodeKeyset(cursor, list, ["int"] as const);
  const state = await orderState(db, undefined);
  const ask = {
    order: { sort: "newest" as const, asOf: state.top },
    category: undefined,
    studioId: personId,
  };
  const [total, cards] = (await many(db, [
    q(
      "SELECT count(*) AS n FROM Publication " +
        "WHERE studioId = ? AND publishedSeq IS NOT NULL",
      personId,
    ),
    foldedPageQuery(ask, at?.[0], PROFILE_PAGE + 1),
  ])) as [{ n: number }[], RankSql.Folded[]];
  const n = total[0]?.n ?? 0;
  if (n === 0) {
    return null;
  }
  if (found.kind === "moved") {
    return { kind: "moved", handle: found.handle };
  }
  const page = cards.slice(0, PROFILE_PAGE);
  const last = page.at(-1);
  return {
    kind: "profile",
    page: {
      handle: found.handle,
      stories: await drawn(db, page),
      total: n,
      next:
        cards.length > PROFILE_PAGE && last !== undefined
          ? encodeKeyset(list, [last.at])
          : null,
    },
  };
}

/** The person's own handle, or null where the read model has none yet. */
export async function handleOf(
  db: Db,
  personId: string,
): Promise<string | null> {
  const [row] = await all<{ handle: string }>(
    db,
    q(
      "SELECT handle FROM Handle WHERE personId = ? AND releasedAt IS NULL " +
        "ORDER BY claimedAt DESC LIMIT 1",
      personId,
    ),
  );
  return row?.handle ?? null;
}

/**
 * The person's handles and whether their public page exists, as the
 * account page shows them; null where the read model has no handle of
 * theirs yet, for the caller to ask the writer to give them one.
 */
export async function handles(
  db: Db,
  personId: string,
  now = Date.now(),
): Promise<Handles | null> {
  const [own, held, published] = (await many(db, [
    q(
      "SELECT handle, claimedAt FROM Handle WHERE personId = ? " +
        "AND releasedAt IS NULL ORDER BY claimedAt DESC LIMIT 1",
      personId,
    ),
    q(
      "SELECT handle, heldUntil FROM Handle WHERE personId = ? " +
        "AND releasedAt IS NOT NULL AND heldUntil > ? ORDER BY heldUntil, handle",
      personId,
      now,
    ),
    q(
      "SELECT count(*) AS n FROM Publication " +
        "WHERE studioId = ? AND publishedSeq IS NOT NULL",
      personId,
    ),
  ])) as [
    { handle: string; claimedAt: number }[],
    { handle: string; heldUntil: number }[],
    { n: number }[],
  ];
  const mine = own[0];
  if (mine === undefined) {
    return null;
  }
  return {
    handle: mine.handle,
    claimedAt: new Date(mine.claimedAt).toISOString(),
    previous: held.map((h) => ({
      handle: h.handle,
      until: new Date(h.heldUntil).toISOString(),
    })),
    profile: (published[0]?.n ?? 0) > 0,
  };
}

// ---- A person's own stories: their standing. ----

/**
 * Each of these stories' page, link, submission and totals, for its
 * owner's list: only rows of `studioId`. A story the read model has no
 * page of yet is `missing`, for the caller to ask the writer to make
 * one (its owner's list is where a story first gets its page).
 */
export async function statuses(
  db: Db,
  studioId: string,
  storyIds: readonly string[],
): Promise<{ readonly found: Status[]; readonly missing: string[] }> {
  if (storyIds.length === 0) {
    return { found: [], missing: [] };
  }
  const ids = json(storyIds);
  const [shares, publications, changes, tallies, views] = (await many(db, [
    q(
      "SELECT " +
        ShareSql.COLUMNS +
        " FROM Share WHERE studioId = ? AND storyId IN " +
        "(SELECT value FROM json_each(?))",
      studioId,
      ids,
    ),
    q(
      "SELECT " +
        PublicationSql.COLUMNS +
        " FROM Publication WHERE studioId = ? AND storyId IN " +
        "(SELECT value FROM json_each(?))",
      studioId,
      ids,
    ),
    q(
      "SELECT " +
        PublicationSql.CHANGE_COLUMNS +
        " FROM PublicationChange WHERE storyId IN " +
        "(SELECT storyId FROM Publication WHERE studioId = ? AND storyId IN " +
        "(SELECT value FROM json_each(?)))",
      studioId,
      ids,
    ),
    q(
      "SELECT t.storyId AS storyId, t.up AS up, t.down AS down " +
        "FROM VoteTally AS t JOIN Share AS s ON s.storyId = t.storyId " +
        "AND s.studioId = ? WHERE t.storyId IN (SELECT value FROM json_each(?))",
      studioId,
      ids,
    ),
    q(
      "SELECT c.storyId AS storyId, c.views AS views " +
        "FROM ViewCount AS c JOIN Share AS s ON s.storyId = c.storyId " +
        "AND s.studioId = ? WHERE c.storyId IN (SELECT value FROM json_each(?))",
      studioId,
      ids,
    ),
  ])) as [
    ShareSql.Row[],
    Publication.Row[],
    Publication.ChangeRow[],
    { storyId: string; up: number; down: number }[],
    { storyId: string; views: number }[],
  ];
  const pages = new Map(
    shares.map((r) => ShareSql.fromRow(r)).map((s) => [s.storyId, s]),
  );
  const subs = new Map(
    publications.map(Publication.fromRow).map((p) => [p.storyId, p]),
  );
  const waiting = new Map(
    changes.map(Publication.changeFromRow).map((c) => [c.storyId, c]),
  );
  const voted = new Map(tallies.map((t) => [t.storyId, t]));
  const viewed = new Map(views.map((v) => [v.storyId, v.views]));
  const found: Status[] = [];
  const missing: string[] = [];
  for (const storyId of storyIds) {
    const s = pages.get(storyId);
    if (s === undefined) {
      missing.push(storyId);
      continue;
    }
    const p = subs.get(storyId);
    const v = voted.get(storyId);
    found.push({
      storyId,
      page: s.shareId,
      share: s.shared
        ? { shareId: s.shareId, sharedAt: new Date(s.sharedAt).toISOString() }
        : null,
      publication:
        p === undefined
          ? null
          : PublicationOps.standingOf(p, waiting.get(storyId) ?? null),
      tally: {
        up: v?.up ?? 0,
        down: v?.down ?? 0,
        views: viewed.get(storyId) ?? 0,
      },
    });
  }
  return { found, missing };
}

/** How many of a studio's stories are shared by link now. */
export async function sharedCount(db: Db, studioId: string): Promise<number> {
  const [row] = await all<{ n: number }>(
    db,
    q(
      "SELECT count(*) AS n FROM Share WHERE studioId = ? AND shared = 1",
      studioId,
    ),
  );
  return row?.n ?? 0;
}

// ---- Series. ----

function ownedOf(
  page: SeriesPage.PageVal,
  submission: SeriesPage.SubmissionVal | undefined,
): SeriesOwned {
  return {
    page: page.pageId,
    studioId: page.studioId,
    seriesId: page.seriesId,
    shared: page.shared,
    createdAt: page.createdAt,
    live: page.live,
    submission: submission ?? null,
  };
}

/** A series' page and submission by its id, for the caller to decide who may see it. */
export async function seriesPage(
  db: Db,
  pageId: string,
): Promise<SeriesOwned | null> {
  if (!isPublicId(pageId)) {
    return null;
  }
  const [pages, subs] = (await many(db, [
    q(
      "SELECT " + SeriesPageSql.PAGE + " FROM SeriesPage WHERE pageId = ?",
      pageId,
    ),
    q(
      "SELECT " +
        SeriesPageSql.SUBMISSION +
        " FROM SeriesSubmission WHERE pageId = ?",
      pageId,
    ),
  ])) as [SeriesPage.PageRow[], SeriesPage.SubmissionRow[]];
  const page = pages[0];
  if (page === undefined) {
    return null;
  }
  const sub = subs[0];
  return ownedOf(
    SeriesPage.fromPageRow(page),
    sub === undefined ? undefined : SeriesPage.fromSubmissionRow(sub),
  );
}

/**
 * The pages of a studio's series, by series id, those that have one;
 * the caller asks the writer to make the others.
 */
export async function seriesPages(
  db: Db,
  studioId: string,
  seriesIds: readonly string[],
): Promise<Map<string, SeriesOwned>> {
  if (seriesIds.length === 0) {
    return new Map();
  }
  const ids = json(seriesIds);
  const [pages, subs] = (await many(db, [
    q(
      "SELECT " +
        SeriesPageSql.PAGE +
        " FROM SeriesPage WHERE studioId = ? AND seriesId IN " +
        "(SELECT value FROM json_each(?))",
      studioId,
      ids,
    ),
    q(
      "SELECT " +
        SeriesPageSql.SUBMISSION +
        " FROM SeriesSubmission WHERE pageId IN (SELECT pageId FROM " +
        "SeriesPage WHERE studioId = ? AND seriesId IN " +
        "(SELECT value FROM json_each(?)))",
      studioId,
      ids,
    ),
  ])) as [SeriesPage.PageRow[], SeriesPage.SubmissionRow[]];
  const bySub = new Map(
    subs.map(SeriesPage.fromSubmissionRow).map((s) => [s.pageId, s]),
  );
  return new Map(
    pages
      .map(SeriesPage.fromPageRow)
      .map((p) => [p.seriesId, ownedOf(p, bySub.get(p.pageId))]),
  );
}

/**
 * A series as anyone but its owner may see it (series-page-ops.ts's
 * seenFrom), from its page, submission and members, with the card of
 * each published story and the snapshot's words of each shared by link
 * alone; null, alike for a private series, one with nothing they may
 * see, and no series at all.
 */
async function seenAt(
  db: Db,
  where: { readonly pageId: string } | { readonly storyId: string },
): Promise<SeriesSeen | null> {
  const pageQuery =
    "pageId" in where
      ? q(
          "SELECT " + SeriesPageSql.PAGE + " FROM SeriesPage WHERE pageId = ?",
          where.pageId,
        )
      : q(
          "SELECT " +
            SeriesPageSql.PAGE.split(", ")
              .map((c) => `sp.${c}`)
              .join(", ") +
            " FROM SeriesListing AS l JOIN SeriesPage AS sp " +
            "ON sp.pageId = l.pageId WHERE l.storyId = ?",
          where.storyId,
        );
  const [pageRows] = (await many(db, [pageQuery])) as [SeriesPage.PageRow[]];
  const row = pageRows[0];
  if (row === undefined) {
    return null;
  }
  const page = SeriesPage.fromPageRow(row);
  if (page.live === null) {
    return null;
  }
  const [subs, members, bylines] = (await many(db, [
    q(
      "SELECT " +
        SeriesPageSql.SUBMISSION +
        " FROM SeriesSubmission WHERE pageId = ?",
      page.pageId,
    ),
    q(SeriesPageSql.MEMBERS, page.pageId),
    q("SELECT " + bylineColumns("?"), page.studioId, page.studioId),
  ])) as [
    SeriesPage.SubmissionRow[],
    SeriesPageSql.MemberRow[],
    { handle: string | null; profile: number }[],
  ];
  const sub = subs[0];
  const s = seenFrom(
    page,
    sub === undefined ? undefined : SeriesPage.fromSubmissionRow(sub),
    members.map(SeriesPageSql.memberOf),
  );
  if (s === undefined) {
    return null;
  }
  const shown = s.members.filter((m) => m.page !== null);
  const [cards, abouts] = await Promise.all([
    storyCards(
      db,
      shown.filter((m) => m.galleryId !== null).map((m) => m.storyId),
    ),
    aboutsOf(
      db,
      shown.filter((m) => m.galleryId === null).map((m) => m.storyId),
    ),
  ]);
  const by = bylines[0];
  return {
    seeing: s.seeing,
    page: s.page.pageId,
    studioId: s.page.studioId,
    title: s.title,
    description: s.description,
    category: s.category,
    coverStoryId: s.coverStoryId,
    by:
      by?.handle === null || by === undefined
        ? null
        : { handle: by.handle, profile: by.profile === 1 },
    members: shown.map((m): SeenMember => ({
      storyId: m.storyId,
      page: m.page!,
      card: cards.get(m.storyId) ?? null,
      about: abouts.get(m.storyId)?.about ?? null,
      revision: abouts.get(m.storyId)?.revision ?? null,
    })),
  };
}

/** The snapshot of each story shared by link, its words and revision, those with one. */
async function aboutsOf(
  db: Db,
  storyIds: readonly string[],
): Promise<
  Map<string, { readonly about: Share.About; readonly revision: string }>
> {
  if (storyIds.length === 0) {
    return new Map();
  }
  const found = await all<ShareSql.Row>(
    db,
    q(
      "SELECT " +
        ShareSql.COLUMNS +
        " FROM Share WHERE shared = 1 AND about IS NOT NULL AND storyId IN " +
        "(SELECT value FROM json_each(?))",
      json(storyIds),
    ),
  );
  return new Map(
    found
      .map((r) => ShareSql.fromRow(r))
      .flatMap((s) =>
        s.about === null || s.revision === null
          ? []
          : [[s.storyId, { about: s.about, revision: s.revision }] as const],
      ),
  );
}

export function seriesSeen(db: Db, pageId: string): Promise<SeriesSeen | null> {
  return isPublicId(pageId) ? seenAt(db, { pageId }) : Promise.resolve(null);
}

/**
 * The series a story is in, as anyone looking at the story's page
 * (`access`, as its page shows it to them) may see it; or null.
 */
export async function storySeriesSeen(
  db: Db,
  storyId: string,
  access: "published" | "shared",
): Promise<SeriesSeen | null> {
  const s = await seenAt(db, { storyId });
  if (
    s === null ||
    (access === "published" && s.seeing !== "published") ||
    !s.members.some((m) => m.storyId === storyId)
  ) {
    return null;
  }
  return s;
}

/** The page a story is listed in, for its owner's page; null if none. */
export async function storySeriesPage(
  db: Db,
  storyId: string,
): Promise<string | null> {
  const [row] = await all<{ pageId: string }>(
    db,
    q("SELECT pageId FROM SeriesListing WHERE storyId = ?", storyId),
  );
  return row?.pageId ?? null;
}

/**
 * A series' card as the gallery shows it: while it is published and
 * has SERIES_SHOWN_FROM published stories, its approved words and its
 * published stories alone; otherwise null.
 */
export async function gallerySeries(
  db: Db,
  pageId: string,
): Promise<GallerySeries | null> {
  const s = await seriesSeen(db, pageId);
  if (s?.seeing !== "published" || s.members.length < SERIES_SHOWN_FROM) {
    return null;
  }
  const shown = s.members.flatMap((m) =>
    m.card === null ? [] : [{ ...m, card: m.card }],
  );
  const cover = shown.find((m) => m.storyId === s.coverStoryId) ?? shown[0];
  if (cover === undefined) {
    return null;
  }
  return {
    kind: "series",
    id: pageId,
    title: s.title,
    description: s.description ?? "",
    category: s.category ?? cover.card.category,
    stories: shown.length,
    durationSeconds: shown.reduce((t, m) => t + m.card.durationSeconds, 0),
    cover: {
      id: cover.card.id,
      page: cover.page,
      revision: cover.card.revision,
    },
    updatedAt: shown
      .map((m) => m.card.publishedAt)
      .reduce((a, b) => (a > b ? a : b)),
  };
}
