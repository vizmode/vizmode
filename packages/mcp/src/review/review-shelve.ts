/**
 * Moving a published story or series to another of the gallery's
 * shelves, as the maintainer curates them when the categories change
 * (core's categories.ts). A story moves as its owner would move it:
 * its category set as their choice and the story submitted again under
 * the license, credit and word on its pictures it was last submitted
 * with (site-ops.ts's submitStory). A story the same as the gallery
 * shows takes its new shelf at once, since a shelf is no part of what
 * review approves (publication.ts's submitted); one whose story changed
 * since takes it too, and its change waits in review as any change
 * does. A series takes its shelf at once (site-series.ts's
 * updateSeries) and moves each of its published stories so.
 *
 *   POST /review/shelve   {"id", "category", "dryRun"?}
 *       `id` a story's gallery id or a series' page id
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import type { Submission } from "../publication/publication-ops.ts";
import * as ReadsOps from "../reads/reads-ops.ts";
import * as SiteOps from "../site/site-ops.ts";
import * as SiteSeries from "../site/site-series.ts";
import type * as Series from "../series/series.ts";
import { studio } from "../studio/studio-client.ts";

/** One move, as the maintainer is answered. */
export interface Moved {
  readonly id: string;
  readonly kind: "story" | "series";
  readonly title: string | null;
  readonly from: string;
  readonly to: CategoryId;
  /** What happened, or would: "moved", "already there", and whether a change waits in review. */
  readonly outcome: string;
}

export type Shelved =
  | { readonly ok: true; readonly moved: readonly Moved[] }
  | { readonly ok: false; readonly status: number; readonly error: string };

/** Moves `id`, a story's gallery id or a series' page id, to `category`. */
export async function shelve(
  env: Env,
  id: unknown,
  category: unknown,
  dryRun: boolean,
): Promise<Shelved> {
  if (typeof id !== "string" || id.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "id: a gallery id or a series' page id",
    };
  }
  if (!isCategoryId(category)) {
    return {
      ok: false,
      status: 400,
      error: "category: one of the gallery's category ids",
    };
  }
  const page = await ReadsOps.seriesPage(ReadsOps.dbOf(env), id);
  if (page !== null) {
    return shelveSeries(env, page, category, dryRun);
  }
  const story = await shelveStory(env, id, category, dryRun);
  return "error" in story
    ? { ok: false, status: story.status, error: story.error }
    : { ok: true, moved: [story] };
}

async function shelveStory(
  env: Env,
  galleryId: string,
  category: CategoryId,
  dryRun: boolean,
): Promise<Moved | { status: number; error: string }> {
  const own = (await publicDomain(env).submission(
    galleryId,
    "story",
  )) as Submission | null;
  if (own === null) {
    return { status: 404, error: `no story or series has the id ${galleryId}` };
  }
  const moved = (outcome: string): Moved => ({
    id: galleryId,
    kind: "story",
    title: own.entry.title ?? null,
    from: own.category,
    to: category,
    outcome,
  });
  if (own.category === category) {
    return moved("already there");
  }
  if (own.license === null) {
    return {
      status: 400,
      error: `${galleryId} has no license on record, so it can't be submitted again for it`,
    };
  }
  if (dryRun) {
    return moved("would move");
  }
  const done = await SiteOps.submitStory(
    env,
    own.author,
    own.storyId,
    {
      category,
      license: own.license.id,
      credit: own.license.credit,
      pictures: own.vouched,
    },
    { counted: false },
  );
  if (!done.ok) {
    return {
      status: 400,
      error: `${galleryId}: ${done.problems.join(" ")}`,
    };
  }
  const now = (await publicDomain(env).submission(
    galleryId,
    "story",
  )) as Submission | null;
  return moved(
    now?.change?.state === "in-review"
      ? "moved; its story changed since it was published, and that change waits in review"
      : "moved",
  );
}

async function shelveSeries(
  env: Env,
  page: NonNullable<Awaited<ReturnType<typeof ReadsOps.seriesPage>>>,
  category: CategoryId,
  dryRun: boolean,
): Promise<Shelved> {
  const moved: Moved[] = [];
  const held = (await studio(env, { studioId: page.studioId }).series(
    page.seriesId,
  )) as Series.Held | null;
  if (held === null) {
    return { ok: false, status: 404, error: `the series ${page.page} is gone` };
  }
  const from = held.series.category;
  moved.push({
    id: page.page,
    kind: "series",
    title: held.series.title,
    from: from ?? "none",
    to: category,
    outcome:
      from === category ? "already there" : dryRun ? "would move" : "moved",
  });
  if (!dryRun && from !== category) {
    const done = await SiteSeries.updateSeries(env, page.studioId, page.page, {
      category,
    });
    if (!done.ok) {
      return { ok: false, status: 400, error: done.problems.join(" ") };
    }
  }
  const statuses = await SiteOps.statuses(
    env,
    { studioId: page.studioId },
    held.stories.map((s) => s.storyId),
  );
  for (const s of statuses.values()) {
    const galleryId = s.publication?.galleryId;
    if (galleryId === undefined) {
      continue;
    }
    const story = await shelveStory(env, galleryId, category, dryRun);
    if ("error" in story) {
      return { ok: false, status: story.status, error: story.error };
    }
    moved.push(story);
  }
  return { ok: true, moved };
}
