/**
 * The gallery's Popular and Top orders (the site's ranking.ts), kept in
 * snapshots so its pages hold still.
 *
 * Votes come one at a time and views in batches, and each moves a
 * story's score. A gallery ranked live would move under a visitor
 * between one page and the next, and a keyset cursor, which names the
 * place of the last story shown, would then skip stories and repeat
 * others. So the gallery is ranked in snapshots: every published
 * story's place in Popular and in Top, numbered from 1, as of one
 * moment. A visitor's first page is read from the newest snapshot, and
 * their cursor names it, so every later page is read from the same one.
 *
 * When a snapshot is taken:
 *
 * - while votes or views changed, by the PublicDomain's alarm, at most
 *   every SNAPSHOT_EVERY_MS, so a vote shows in the order within
 *   minutes and the snapshots stay few;
 * - when a story joins the gallery, before the next page of it is
 *   read, so an approved story is listed at once.
 *
 * A story that leaves the gallery leaves every snapshot's pages at
 * once, since a page reads only published stories; its places are
 * simply skipped. A snapshot superseded is kept KEEP_MS for the cursors
 * reading it, then deleted. A cursor whose snapshot is gone carries on
 * from its place in the newest: the pages after may repeat or skip a
 * story that moved, but never start over or fail.
 *
 * Ranking reads every published story's row, votes and views, which is
 * cheap at the gallery's size; a gallery of many thousands would rank
 * from a summary table kept in step instead.
 */

import type { Ranked } from "@vizmode/site/ranking";
import { NO_TALLY, rank } from "@vizmode/site/ranking";
import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import type { GalleryQuery } from "@vizmode/site/contract";
import {
  decodeCursor,
  encodeCursor,
  pageLimit,
  searchKey,
  sortOf,
} from "@vizmode/site/search";
import * as PublicationSql from "../publication/publication-sql.ts";
import type * as Public from "../public/public.ts";
import * as ViewSql from "../view/view-sql.ts";
import * as VoteSql from "../vote/vote-sql.ts";
import * as RankSql from "./rank-sql.ts";

interface RankContextAccess {
  readonly context: Public.Context;
}

/** How often, at most, the gallery is ranked again as votes and views change. */
export const SNAPSHOT_EVERY_MS = 5 * 60 * 1000;

/** How long a snapshot superseded is kept for the cursors reading it. */
export const KEEP_MS = 30 * 60 * 1000;

/**
 * How often the gallery is ranked again: SNAPSHOT_EVERY_MS, or what
 * the tests set (VIZMODE_RANK_EVERY_MS), so they wait seconds, not
 * minutes, for a vote or a view to show.
 */
export function snapshotEvery(env: {
  readonly VIZMODE_RANK_EVERY_MS?: string;
}): number {
  const set = Number(env.VIZMODE_RANK_EVERY_MS);
  return Number.isFinite(set) && set > 0 ? set : SNAPSHOT_EVERY_MS;
}

/**
 * Ranks every published story as it stands now, in a new snapshot
 * that supersedes the newest; answers its number.
 */
export function take(access: RankContextAccess, now: number): number {
  const { sql } = access.context;
  const votes = new Map(
    VoteSql.selectAllTallies(sql).map((t) => [t.storyId, t]),
  );
  const views = new Map(
    ViewSql.selectAllCounts(sql).map((c) => [c.storyId, c.views]),
  );
  const stories: Ranked[] = PublicationSql.selectRankable(sql).map((p) => {
    const v = votes.get(p.storyId);
    return {
      id: p.storyId,
      tally: {
        ...NO_TALLY,
        ...(v === undefined ? {} : { up: v.up, down: v.down }),
        views: views.get(p.storyId) ?? 0,
      },
      publishedAt: p.publishedAt,
      seq: p.publishedSeq,
    };
  });
  const popular = rank(stories, "popular");
  const top = rank(stories, "top");
  const snapshot = RankSql.insertSnapshot(
    sql,
    stories.map((s) => ({
      storyId: s.id,
      popular: popular.get(s.id)!,
      top: top.get(s.id)!,
    })),
    now,
  );
  RankSql.clearChanged(sql);
  return snapshot;
}

/**
 * The snapshot a page of the gallery is read from: the one its cursor
 * names while it is kept; otherwise the newest, ranked afresh first if
 * a story joined the gallery since, or if there is none yet.
 */
export function snapshotFor(
  access: RankContextAccess,
  asked: number | undefined,
  now: number,
): number {
  const { sql } = access.context;
  if (asked !== undefined && RankSql.selectKept(sql, asked)) {
    return asked;
  }
  const newest = RankSql.selectNewest(sql);
  if (newest === undefined || RankSql.selectChanged(sql).has("members")) {
    return take(access, now);
  }
  return newest.snapshot;
}

/**
 * Ranks the gallery again if votes or views changed since the newest
 * snapshot, or a story joined, and deletes the snapshots kept long
 * enough. Answers when it should run again: when the next snapshot
 * kept is due to go, or null if none is.
 */
export function refresh(access: RankContextAccess, now: number): number | null {
  const { sql } = access.context;
  if (RankSql.selectChanged(sql).size > 0) {
    take(access, now);
  }
  const next = RankSql.deleteSuperseded(sql, now - KEEP_MS);
  return next === null ? null : next + KEEP_MS;
}

// ---- Browsing: each shown series stands in for its stories. ----

/** A folded page of the gallery: its cards by key, to be drawn by the caller. */
export interface FoldedPage {
  readonly cards: readonly RankSql.Folded[];
  /** Stories per shelf in the order's gallery, as a search's counts. */
  readonly counts: Readonly<Partial<Record<CategoryId, number>>>;
  /** How many stories, in the shelf asked for. */
  readonly total: number;
  /** How many cards, in the shelf asked for: stories less those folded, plus series. */
  readonly cardsTotal: number;
  readonly next: string | null;
}

/**
 * One page of the gallery while browsing, no words searched for: the
 * cards in the order asked for (RankSql's foldedSql), from where a
 * cursor left a browse begun earlier, as the gallery stood then. The
 * counts still count stories; `cardsTotal` counts cards.
 */
export function browse(
  access: RankContextAccess,
  query: GalleryQuery,
  now: number,
): FoldedPage {
  const { sql } = access.context;
  const sort = sortOf(query);
  const search = searchKey([], query.category, sort);
  const given = decodeCursor(query.cursor, search);
  const order: PublicationSql.Order =
    sort === "newest"
      ? {
          sort,
          asOf: given?.asOf ?? PublicationSql.selectGalleryTop(sql),
        }
      : { sort, snapshot: snapshotFor(access, given?.asOf, now) };
  const asOf = order.sort === "newest" ? order.asOf : order.snapshot;
  const limit = pageLimit(query.limit);
  const ask = { order, category: query.category, studioId: undefined };
  const found = RankSql.selectFoldedPage(sql, ask, given?.at, limit + 1);
  const counts: Partial<Record<CategoryId, number>> = {};
  for (const c of PublicationSql.countGallery(sql, [], order)) {
    if (isCategoryId(c.category)) {
      counts[c.category] = c.stories;
    }
  }
  const total =
    query.category === undefined
      ? Object.values(counts).reduce((a, b) => a + b, 0)
      : (counts[query.category] ?? 0);
  const page = found.slice(0, limit);
  const last = page.at(-1);
  return {
    cards: page,
    counts,
    total,
    cardsTotal: RankSql.countFolded(sql, ask),
    next:
      found.length > limit && last !== undefined
        ? encodeCursor({ search, asOf, score: null, at: last.at, id: last.id })
        : null,
  };
}

/**
 * One page of a studio's cards on its public page, newest published
 * first, each shown series of theirs standing in for its stories: the
 * first, or the one after `before`, a place in the order of publishing.
 */
export function profileCards(
  access: RankContextAccess,
  studioId: string,
  before: number | undefined,
  limit: number,
): RankSql.Folded[] {
  const { sql } = access.context;
  return RankSql.selectFoldedPage(
    sql,
    {
      order: {
        sort: "newest",
        asOf: PublicationSql.selectGalleryTop(sql),
      },
      category: undefined,
      studioId,
    },
    before,
    limit,
  );
}

export type { RankContextAccess as ContextAccess };
