/**
 * vizmode-mcp's census (census.ts): what a studio counts of itself, and
 * the totals the PublicDomain answers the maintainer.
 *
 * A story counts from the moment its studio lists it to the moment it
 * goes, whether its person deleted it, the clean-up discarded it empty,
 * or its account was deleted; and counts as shown from its first beat.
 * A series counts while it exists, and a story placed in one while it
 * is there.
 */

import type { Count, Visited } from "@vizmode/auth/census";
import { ALL_TIME, windowStart } from "@vizmode/auth/census";
import type { Env } from "../cloudflare.ts";
import * as FeedbackSql from "../feedback/feedback-sql.ts";
import type * as Public from "../public/public.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import * as SeriesSql from "../series/series-sql.ts";
import * as SeriesPageSql from "../series-page/series-page-sql.ts";
import * as ShareSql from "../share/share-sql.ts";
import type * as Studio from "../studio/studio.ts";
import * as StudioSql from "../studio/studio-sql.ts";
import type { StoriesCensus } from "./census.ts";
import { PLACED, SERIES, SHOWN, STORY } from "./census.ts";
import * as CensusSql from "./census-sql.ts";

/**
 * What a studio holds, as the census counts it; nothing once `gone`,
 * as its account is deleted.
 */
export function studioCounts(
  sql: SqlStorage,
  ref: Studio.Ref,
  gone: boolean,
): Count[] {
  if (gone) {
    return [];
  }
  const counts: Count[] = [];
  for (const d of StudioSql.countByDay(sql, ref)) {
    counts.push({ name: STORY, period: d.day, count: d.explainers });
    if (d.listed > 0) {
      counts.push({ name: SHOWN, period: d.day, count: d.listed });
    }
  }
  const series = SeriesSql.countSeries(sql, ref.studioId);
  if (series > 0) {
    counts.push({ name: SERIES, period: ALL_TIME, count: series });
  }
  let placed = 0;
  for (const n of SeriesSql.countStories(sql, ref.studioId).values()) {
    placed += n;
  }
  if (placed > 0) {
    counts.push({ name: PLACED, period: ALL_TIME, count: placed });
  }
  return counts;
}

/** The most objects one backfill call visits. */
export const VISIT_BATCH = 100;

/** A Durable Object's id, as Cloudflare's API lists a namespace's objects. */
const OBJECT_ID = /^[0-9a-f]{64}$/;

/** Whether a call names at most VISIT_BATCH object ids. */
export function isObjects(objects: unknown): objects is string[] {
  return (
    Array.isArray(objects) &&
    objects.length <= VISIT_BATCH &&
    objects.every((o) => typeof o === "string" && OBJECT_ID.test(o))
  );
}

/**
 * The backfill's batch over studios: each tells the census what it
 * lacks (StudioDomain's census). Answers counts alone, and each
 * failure's reason without the object it was.
 */
export async function visitStudios(
  env: Pick<Env, "StudioDomain">,
  objects: readonly string[],
): Promise<Visited> {
  let changed = 0;
  const errors: string[] = [];
  for (const id of objects) {
    try {
      const told = await env.StudioDomain.get(
        env.StudioDomain.idFromString(id),
      ).census();
      if (told.changed > 0) {
        changed++;
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { asked: objects.length, changed, failed: errors.length, errors };
}

/** The totals, as the PublicDomain keeps them, at `now`. */
export function storiesCensus(
  context: Pick<Public.Context, "sql">,
  now: number,
): StoriesCensus {
  const { sql } = context;
  const totals = CensusSql.selectTotals(sql, "");
  const week = windowStart(now, 7);
  const month = windowStart(now, 30);
  const publications = PublicationSql.countByState(sql);
  const series = SeriesPageSql.countAll(sql);
  return {
    stories: totals[STORY] ?? 0,
    storiesNew7: CensusSql.sumFrom(sql, STORY, week),
    storiesNew30: CensusSql.sumFrom(sql, STORY, month),
    shown: totals[SHOWN] ?? 0,
    shownNew7: CensusSql.sumFrom(sql, SHOWN, week),
    shownNew30: CensusSql.sumFrom(sql, SHOWN, month),
    series: totals[SERIES] ?? 0,
    placed: totals[PLACED] ?? 0,
    shared: ShareSql.countShared(sql),
    seriesShared: series.shared,
    reviews: {
      stories: publications.stories,
      changes: publications.changes,
      series: series.series,
      seriesChanges: series.changes,
    },
    feedback: FeedbackSql.countByState(sql),
    backfilledAt: CensusSql.selectBackfilled(sql, "studios"),
  };
}
