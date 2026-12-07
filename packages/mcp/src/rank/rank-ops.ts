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

export type { RankContextAccess as ContextAccess };
