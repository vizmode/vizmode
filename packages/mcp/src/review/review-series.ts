/**
 * Series, for the maintainer (scripts/review.ts's `review series`):
 * the series in review, one series and its stories, and the curated
 * studio's own series, made, ordered and deleted by hand, since no one
 * signs in as that studio (review-ops.ts's CURATED).
 *
 *   GET    /review/series?state=in-review
 *       the series in a state, oldest first: their own submissions and
 *       changes waiting on published ones: {"series": [...]}
 *   POST   /review/series      {"title", "description", "category"?, "stories", "cover"?}
 *       a new series of the curated studio's, of its stories by their
 *       gallery ids in order, submitted for review: its show (below)
 *   GET    /review/series/:page
 *       one series: its submission, its words as they stand, its stories
 *       in order with each one's state, and the decisions on it
 *   POST   /review/series/:page/order   {"stories"}
 *       a curated series' stories, by gallery id, in order, from now on:
 *       those left out leave it
 *   POST   /review/series/:page/words   {"title"?, "description"?}
 *       a curated series' title and description, sent to review as a
 *       person's are: the gallery keeps the approved words until review
 *       approves the new
 *   DELETE /review/series/:page
 *       deletes a curated series; its stories stay, in no series
 *
 * A decision on a series is made as on a story, by its page's id
 * (review-api.ts's submissions route). Every route answers 404 for a
 * series that is not the curated studio's, where it changes one.
 */

import { isCategoryId } from "@vizmode/core/categories";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import type { SeriesOwned } from "../public/public-domain.ts";
import type * as Publication from "../publication/publication.ts";
import type { Submission } from "../publication/publication-ops.ts";
import type * as Series from "../series/series.ts";
import type { Step } from "../series/series-ops.ts";
import type * as SeriesPage from "../series-page/series-page.ts";
import { isPublicId } from "../share/share.ts";
import * as StoryClient from "../story/story-client.ts";
import { studio } from "../studio/studio-client.ts";
import { HttpError, json } from "../util/http.ts";
import type * as Verdict from "../verdict/verdict.ts";
import { CURATED } from "./review-ops.ts";

export const SERIES_PATH = "/review/series";

const PATH = /^\/review\/series(?:\/([\w-]{1,64})(?:\/(order|words))?)?$/;

const STATES: readonly Publication.State[] = [
  "in-review",
  "held",
  "published",
  "declined",
];

/** The largest body a series route reads: a list of a hundred ids. */
const BODY = 16 * 1024;

/** A series as `review series show` and its list print it. */
export interface SeriesShown {
  readonly kind: "series";
  readonly page: string;
  /** The studio, as feedback names a person; never an address. */
  readonly author: string;
  readonly curated: boolean;
  readonly shared: boolean;
  /** Where its submission stands; null for one never submitted. */
  readonly state: Publication.State | null;
  /** Its words as review approved or will read them. */
  readonly entry: SeriesPage.Entry | null;
  /** New words waiting on a published series. */
  readonly change: {
    readonly state: Publication.ChangeState;
    readonly entry: SeriesPage.Entry;
    readonly reason: string | null;
  } | null;
  readonly reason: string | null;
  readonly submittedAt: string | null;
  /** Its words as they stand, as its studio last told them; null while private. */
  readonly live: SeriesPage.Live | null;
  /** Its stories in order, each by gallery id while published. */
  readonly stories: readonly {
    readonly galleryId: string | null;
    readonly title: string | null;
    readonly state: Publication.State | null;
  }[];
  readonly verdicts?: readonly Verdict.Val[];
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > BODY) {
    throw new HttpError(413, `a series route's body is at most ${BODY} bytes`);
  }
  const value: unknown = await request.json().catch(() => null);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "the body is a JSON object");
  }
  return value as Record<string, unknown>;
}

/**
 * The curated studio's stories by their gallery ids, in order: each
 * must be the curated studio's, as an import made it.
 */
async function curatedStories(env: Env, ids: unknown): Promise<string[]> {
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    !ids.every((id) => typeof id === "string" && isPublicId(id))
  ) {
    throw new HttpError(400, "stories: the gallery ids, in order");
  }
  const pd = publicDomain(env);
  const out: string[] = [];
  for (const id of ids as string[]) {
    const found = (await pd.submission(id, "story")) as Submission | null;
    if (found === null || found.author !== CURATED.studioId) {
      throw new HttpError(
        400,
        `${id} is not a story of the curated studio's (an import's gallery id)`,
      );
    }
    out.push(found.storyId);
  }
  return out;
}

/** A series as the maintainer sees it, from its page. */
async function shown(
  env: Env,
  owned: SeriesOwned,
  verdicts = false,
): Promise<SeriesShown> {
  const pd = publicDomain(env);
  const sub = owned.submission;
  // As the PublicDomain mirrors it: a series shared or submitted.
  const ids = (await pd.seriesListing(owned.page)) as string[];
  const stories = await Promise.all(
    ids.map(async (storyId) => {
      const standings = (await pd.statuses(owned.studioId, [storyId])) as {
        publication: { state: Publication.State; galleryId: string } | null;
      }[];
      const p = standings[0]?.publication ?? null;
      const about = await StoryClient.about(
        env,
        { storyId },
        { studioId: owned.studioId },
      ).catch(() => null);
      return {
        galleryId: p?.state === "published" ? p.galleryId : null,
        title: about?.title ?? null,
        state: p?.state ?? null,
      };
    }),
  );
  return {
    kind: "series",
    page: owned.page,
    author: owned.studioId,
    curated: owned.studioId === CURATED.studioId,
    shared: owned.shared,
    state: sub?.state ?? null,
    entry: sub?.entry ?? null,
    change:
      sub?.change == null
        ? null
        : {
            state: sub.change.state,
            entry: sub.change.entry,
            reason: sub.change.reason,
          },
    reason: sub?.reason ?? null,
    submittedAt: sub === null ? null : new Date(sub.submittedAt).toISOString(),
    live: owned.live,
    stories,
    ...(verdicts
      ? {
          verdicts: await pd.reviewVerdicts(owned.page),
        }
      : {}),
  };
}

/** A curated series by its page; 404 for any other. */
async function curated(env: Env, page: string): Promise<SeriesOwned> {
  const owned = (await publicDomain(env).seriesPage(
    page,
  )) as SeriesOwned | null;
  if (owned === null || owned.studioId !== CURATED.studioId) {
    throw new HttpError(404, "no such series of the curated studio's");
  }
  return owned;
}

/** A studio step's answer, or a 400 with its problems. */
function stepped<T>(step: Step<T>): T {
  if (!step.ok) {
    throw new HttpError(400, step.problems.join(" "));
  }
  return step.value;
}

export async function seriesRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  const m = PATH.exec(url.pathname);
  if (m === null) {
    throw new HttpError(404, "no such review path");
  }
  const [, page, action] = m;
  const pd = publicDomain(env);
  if (page === undefined) {
    if (request.method === "GET") {
      const state = url.searchParams.get("state") ?? "in-review";
      if (!STATES.includes(state as Publication.State)) {
        throw new HttpError(400, `state: one of ${STATES.join(", ")}`);
      }
      const subs = (await pd.seriesSubmissions(
        state as Publication.State,
      )) as SeriesPage.SubmissionVal[];
      const series = [];
      for (const sub of subs) {
        const owned = (await pd.seriesPage(sub.pageId)) as SeriesOwned | null;
        if (owned !== null) {
          series.push(await shown(env, owned));
        }
      }
      return json({ series });
    }
    if (request.method !== "POST") {
      throw new HttpError(405, "list series with GET, make one with POST");
    }
    const body = await bodyOf(request);
    const stories = await curatedStories(env, body["stories"]);
    const category = body["category"];
    if (category !== undefined && !isCategoryId(category)) {
      throw new HttpError(400, "category: one of the gallery's shelves");
    }
    const s = studio(env, CURATED);
    await s.ensure(CURATED);
    let shelf: unknown = category;
    if (shelf === undefined) {
      const first = (await s.explainer(stories[0]!)) as {
        category: string | null;
      } | null;
      shelf = first?.category ?? undefined;
    }
    const held = stepped(
      (await s.createSeries({
        title: typeof body["title"] === "string" ? body["title"] : "",
        description:
          typeof body["description"] === "string" ? body["description"] : null,
        category: isCategoryId(shelf) ? shelf : null,
        stories,
        by: "person",
      })) as Step<Series.Held>,
    );
    if (typeof body["cover"] === "string") {
      const [cover] = await curatedStories(env, [body["cover"]]);
      stepped(
        (await s.updateSeries(held.series.seriesId, {
          cover: cover!,
          by: "person",
        })) as Step<Series.Held>,
      );
    }
    const [owned] = (await pd.seriesPages(CURATED.studioId, [
      held.series.seriesId,
    ])) as SeriesOwned[];
    const mirror = (await s.seriesMirror(
      held.series.seriesId,
    )) as Series.Mirror;
    const submitted = (await pd.submitSeries(mirror)) as
      | { ok: true }
      | { ok: false; problems: readonly string[] };
    if (!submitted.ok) {
      throw new HttpError(
        400,
        `the series was made, as ${owned!.page}, and could not be submitted: ${submitted.problems.join(" ")}`,
      );
    }
    return json(await shown(env, await curated(env, owned!.page), true), 201);
  }
  if (!isPublicId(page)) {
    throw new HttpError(404, "no such series");
  }
  if (action === "words") {
    if (request.method !== "POST") {
      throw new HttpError(405, "change a series' words with POST");
    }
    const owned = await curated(env, page);
    const body = await bodyOf(request);
    const title = body["title"];
    const description = body["description"];
    if (
      (title !== undefined && typeof title !== "string") ||
      (description !== undefined && typeof description !== "string") ||
      (title === undefined && description === undefined)
    ) {
      throw new HttpError(400, 'words: {"title"?, "description"?}, either');
    }
    const s = studio(env, CURATED);
    stepped(
      (await s.updateSeries(owned.seriesId, {
        ...(title === undefined ? {} : { title }),
        ...(description === undefined ? {} : { description }),
        by: "person",
      })) as Step<Series.Held>,
    );
    // To review, as a person's new words go once they publish: the
    // gallery shows the approved words until these are approved.
    const mirror = (await s.seriesMirror(owned.seriesId)) as Series.Mirror;
    const submitted = (await pd.submitSeries(mirror)) as
      | { ok: true }
      | { ok: false; problems: readonly string[] };
    if (!submitted.ok) {
      throw new HttpError(
        400,
        `the words were changed, and could not be submitted: ${submitted.problems.join(" ")}`,
      );
    }
    return json(await shown(env, await curated(env, page), true));
  }
  if (action === "order") {
    if (request.method !== "POST") {
      throw new HttpError(405, "order a series with POST");
    }
    const owned = await curated(env, page);
    const body = await bodyOf(request);
    const stories = await curatedStories(env, body["stories"]);
    stepped(
      (await studio(env, CURATED).arrangeSeries(owned.seriesId, stories, {
        by: "person",
        exact: false,
      })) as Step<Series.Held>,
    );
    return json(await shown(env, await curated(env, page), true));
  }
  if (request.method === "DELETE") {
    const owned = await curated(env, page);
    stepped(
      (await studio(env, CURATED).deleteSeries(
        owned.seriesId,
      )) as Step<Series.Ref>,
    );
    return json({ ok: true, page });
  }
  if (request.method !== "GET") {
    throw new HttpError(405, "read a series with GET");
  }
  const owned = (await pd.seriesPage(page)) as SeriesOwned | null;
  if (owned === null) {
    throw new HttpError(404, "no such series");
  }
  return json(await shown(env, owned, true));
}

/**
 * A decision on a series by its page's id, as on a story by its
 * gallery id: on its change while one waits, else on the series;
 * `own` asks for the series itself, as to take it out of the gallery.
 * Null where no series has that page.
 */
export async function decideSeries(
  env: Env,
  page: string,
  decision: Publication.Decision,
  reason: string | null,
  own: boolean,
): Promise<Response | null> {
  const pd = publicDomain(env);
  const owned = (await pd.seriesPage(page)) as SeriesOwned | null;
  if (owned?.submission == null) {
    return null;
  }
  const decided = (await pd.decideSeries(page, decision, reason, own)) as
    | { ok: true; submission: SeriesPage.SubmissionVal }
    | { ok: false; status: 400 | 404; error: string };
  if (!decided.ok) {
    throw new HttpError(decided.status, decided.error);
  }
  const after = (await pd.seriesPage(page)) as SeriesOwned;
  return json(await shown(env, after));
}
