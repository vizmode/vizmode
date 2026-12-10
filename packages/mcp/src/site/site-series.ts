/**
 * The site's series service (@vizmode/site/series's SeriesService):
 * a series' page as the person looking may see it, a story's place in
 * its series, the share card, and the owner's operations.
 *
 * Who may see what:
 *
 * - What anyone but the owner sees is decided from the read model's
 *   rows alone (reads/, as series-page/ decides it), from D1 and never
 *   a Durable Object: this never widens it. A story shared by link
 *   alone shows its snapshot's words (share/), once the read model
 *   lists it as one the viewer may see.
 * - The owner is the studio named on the series' page, and the series
 *   is read from their own studio, every story of it.
 * - Every operation names a series by its page: one whose studio is
 *   not the person's is answered as one that does not exist, and the
 *   studio checks every story is its own.
 */

import { isCategoryId } from "@vizmode/core/categories";
import type { Deletion, Source, StoryView } from "@vizmode/site/contract";
import type {
  MySeries,
  Narrower,
  NewSeries,
  SeriesChange,
  SeriesOutcome,
  SeriesPublication,
  SeriesStory,
  SeriesView,
  StoryInSeries,
  StoryPlace,
} from "@vizmode/site/series";
import * as CardOps from "../card/card-ops.ts";
import { runningTime } from "../card/card-draw.ts";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import type { ReadEnv, SeriesOwned, SeriesSeen } from "../reads/reads.ts";
import * as ReadsOps from "../reads/reads-ops.ts";
import * as ShareR2 from "../share/share-r2.ts";
import type { Status } from "../reads/reads.ts";
import * as SiteOps from "./site-ops.ts";
import type * as Series from "../series/series.ts";
import type { Listed, Place, Step } from "../series/series-ops.ts";
import { NOT_YOUR_SERIES } from "../series/series-ops.ts";
import { admitWords, resubmits } from "../series/series-keeper.ts";
import type * as SeriesPage from "../series-page/series-page.ts";
import { waitingOf } from "../series-page/series-page.ts";
import { isPublicId } from "../share/share.ts";
import * as StoryClient from "../story/story-client.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import { agentConfigured, dailyCapOf } from "../reviewer/reviewer-env.ts";

/** What publishing a series answers a work account. */
export const WORK_NO_PUBLISH_SERIES =
  "Work accounts don't publish to the gallery. You can still share this series by its link.";

/** An explainer's name, as studios make them: never a path or a pattern. */
const STORY_ID = /^[\w-]{1,64}$/;

/** A story's answer, or null if the story is gone (site-ops.ts's gone). */
async function gone<T>(asked: Promise<T>): Promise<T | null> {
  try {
    return await asked;
  } catch (err) {
    if (StoryClient.isGone(err)) {
      return null;
    }
    throw err;
  }
}

/** Sources, each once (by title and address), in the order first cited. */
function merged(lists: readonly (readonly Source[])[]): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const list of lists) {
    for (const s of list) {
      const key = `${s.title.trim().toLowerCase()}\u0000${s.url ?? ""}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(s);
      }
    }
  }
  return out;
}

function total(stories: readonly SeriesStory[]): number {
  return stories.reduce((t, s) => t + (s.durationSeconds ?? 0), 0);
}

// ---- What anyone but the owner sees. ----

/**
 * A series as anyone but its owner may see it (the PublicDomain's
 * SeriesSeen): each published story from its gallery card, as review
 * approved it, and each shared by link from its story as it stands. A
 * story gone meanwhile is left out; with none left, nothing is seen.
 */
function visitorView(seen: SeriesSeen): SeriesView | null {
  const read = seen.members.map(
    (
      m,
    ): {
      story: SeriesStory;
      sources: Source[];
      storyId: string;
      publishedAt: string | null;
    } | null => {
      if (m.card !== null) {
        return {
          storyId: m.storyId,
          story: {
            page: m.page,
            title: m.card.title,
            description: m.card.description,
            durationSeconds: m.card.durationSeconds,
            galleryId: m.card.id,
            revision: m.card.revision,
          },
          sources: [...m.card.sources],
          publishedAt: m.card.publishedAt,
        };
      }
      const about = m.about;
      if (about === null) {
        // Shared a moment ago, its first snapshot still being kept.
        return null;
      }
      return {
        storyId: m.storyId,
        story: {
          page: m.page,
          title: about.title ?? "A VizMode story",
          description: about.description,
          durationSeconds: about.durationSeconds,
          galleryId: null,
          ...(m.revision === null ? {} : { revision: m.revision }),
        },
        sources: [...about.sources],
        publishedAt: null,
      };
    },
  );
  const shown = read.filter((r) => r !== null);
  if (shown.length === 0) {
    return null;
  }
  const stories = shown.map((r) => r.story);
  const published = shown.flatMap((r) =>
    r.publishedAt === null ? [] : [r.publishedAt],
  );
  return {
    access: seen.seeing,
    page: seen.page,
    title: seen.title,
    description: seen.description,
    category: seen.category,
    by: seen.by,
    stories,
    durationSeconds: total(stories),
    cover:
      shown.find((r) => r.storyId === seen.coverStoryId)?.story ?? stories[0]!,
    updatedAt:
      published.length === 0
        ? null
        : published.reduce((a, b) => (a > b ? a : b)),
    sources: merged(shown.map((r) => r.sources)),
  };
}

// ---- What the owner sees. ----

/** Where a series stands for its owner: private, shared, or published. */
function reachOf(owned: SeriesOwned): "private" | "shared" | "published" {
  return owned.submission?.state === "published"
    ? "published"
    : owned.shared
      ? "shared"
      : "private";
}

/**
 * Whether a series is headed for the gallery: submitted, and in review,
 * held or published. Its stories go there with it, so its owner's rows
 * say where each stands in review.
 */
function headedOf(owned: SeriesOwned): boolean {
  const state = owned.submission?.state;
  return state !== undefined && state !== "declined";
}

/**
 * Where a story is narrower than its series, for the owner's badge. In
 * a series headed for the gallery, a story not yet in it says where it
 * stands in review: waiting its turn, in review, held, declined (each
 * with the reason its own page gives), or, never submitted, private or
 * shared by link alone.
 */
function narrowerOf(
  reach: "private" | "shared" | "published",
  headed: boolean,
  status: Status,
  waiting: boolean,
): Narrower | null {
  const state = status.publication?.state;
  const shared = status.share !== null;
  if (state === "published") {
    return null;
  }
  if (headed || reach === "published") {
    // Submitted on its own meanwhile, it stands where that put it.
    if (state === "in-review" || state === "held" || state === "declined") {
      return state;
    }
    if (waiting) {
      return "waiting";
    }
    return shared ? "link-only" : "private";
  }
  if (reach === "private") {
    return null;
  }
  return shared ? null : "private";
}

function publicationOf(
  submission: SeriesPage.SubmissionVal | null,
): SeriesPublication | null {
  if (submission === null) {
    return null;
  }
  const c = submission.change;
  return {
    state: submission.state,
    submittedAt: new Date(submission.submittedAt).toISOString(),
    reason: submission.reason,
    change:
      c === null
        ? null
        : {
            state: c.state,
            submittedAt: new Date(c.submittedAt).toISOString(),
            reason: c.reason,
          },
  };
}

/**
 * The owner's own series, as it stands: every story of it, each with
 * its page, and a badge where it is narrower than the series; its
 * words as they stand, whatever review has approved.
 */
async function ownerView(
  env: Env,
  owned: SeriesOwned,
): Promise<SeriesView | null> {
  const person: Studio.Ref = { studioId: owned.studioId };
  const s = studio(env, person);
  const held = (await s.series(owned.seriesId)) as Series.Held | null;
  if (held === null) {
    return null;
  }
  const ids = held.stories.map((p) => p.storyId);
  const [found, queued] = await Promise.all([
    SiteOps.statuses(env, person, ids),
    s.seriesWaiting(owned.seriesId) as Promise<string[]>,
  ]);
  const statuses = found;
  const waiting = new Set(queued);
  const reach = reachOf(owned);
  const headed = headedOf(owned);
  const read = await Promise.all(
    ids.map(async (storyId) => {
      const ref = { storyId };
      const [listed, about, card] = await Promise.all([
        s.explainer(storyId) as Promise<Studio.ExplainerVal | null>,
        gone(StoryClient.about(env, ref, person)),
        gone(StoryClient.cardSource(env, ref, person)),
      ]);
      const status = statuses.get(storyId);
      if (listed === null || status === undefined) {
        return null;
      }
      const narrower = narrowerOf(reach, headed, status, waiting.has(storyId));
      const story: SeriesStory = {
        page: status.page,
        id: storyId,
        title: listed.title ?? listed.opening ?? "Untitled story",
        description: listed.description,
        durationSeconds: card?.facts.seconds ?? null,
        galleryId:
          status.publication?.state === "published"
            ? status.publication.galleryId
            : null,
        narrower,
        reason:
          narrower === "held" || narrower === "declined"
            ? (status.publication?.reason ?? null)
            : null,
      };
      return { storyId, story, sources: [...(about?.sources ?? [])] };
    }),
  );
  const shown = read.filter((r) => r !== null);
  const stories = shown.map((r) => r.story);
  const cover = held.series.coverStoryId;
  return {
    access: "owner",
    page: owned.page,
    title: held.series.title,
    description: held.series.description,
    category: held.series.category,
    by: null,
    stories,
    durationSeconds: total(stories),
    cover: shown.find((r) => r.storyId === cover)?.story ?? stories[0] ?? null,
    updatedAt: null,
    sources: merged(shown.map((r) => r.sources)),
    own: {
      createdAt: new Date(held.series.createdAt).toISOString(),
      shared: owned.shared,
      publication: publicationOf(owned.submission),
      reviewsPerDay: agentConfigured(env) ? dailyCapOf(env) : null,
    },
  };
}

/**
 * A series' page as the person looking may see it (the contract's
 * SeriesView): its owner, always; anyone else, as the PublicDomain
 * decides; otherwise null, as for an id that names no series at all.
 */
export async function series(
  env: Env,
  pageId: string,
  personId: string | null,
): Promise<SeriesView | null> {
  if (typeof pageId !== "string" || !isPublicId(pageId)) {
    return null;
  }
  const db = ReadsOps.dbOf(env);
  const owned = await ReadsOps.seriesPage(db, pageId);
  if (owned === null) {
    return null;
  }
  if (personId !== null && personId === owned.studioId) {
    return ownerView(env, owned);
  }
  return visitorSeries(env, pageId);
}

/** A series as anyone but its owner sees it: D1 alone. */
export async function visitorSeries(
  env: ReadEnv,
  pageId: string,
): Promise<SeriesView | null> {
  const seen = await ReadsOps.seriesSeen(ReadsOps.dbOf(env), pageId);
  return seen === null ? null : visitorView(seen);
}

/** A view's stories as a story's page shows them, placing `page`. */
function placed(view: SeriesView, page: string): StoryInSeries | null {
  const at = view.stories.findIndex((s) => s.page === page);
  if (at < 0) {
    return null;
  }
  return {
    page: view.page,
    title: view.title,
    position: at + 1,
    count: view.stories.length,
    durationSeconds: view.durationSeconds,
    stories: view.stories,
  };
}

/**
 * Where a story stands in its series, as the person looking at the
 * story's page may see it (StoryView's `series`), or null: its owner,
 * every story; anyone else, the series only where the PublicDomain lets
 * them see it from this story's page (SeriesPageOps.seenFromStory).
 */
export async function storyInSeries(
  env: Env | ReadEnv,
  view: StoryView,
  owner: { readonly storyId: string; readonly studioId: string },
  page: string,
): Promise<StoryInSeries | null> {
  if (view.access === "owner") {
    return ownStoryInSeries(env as Env, owner.studioId, owner.storyId, page);
  }
  const seen = await ReadsOps.storySeriesSeen(
    ReadsOps.dbOf(env),
    owner.storyId,
    view.access,
  );
  if (seen === null) {
    return null;
  }
  const shown = visitorView(seen);
  return shown === null ? null : placed(shown, page);
}

/**
 * Where an owner's own story stands in its series: from their studio,
 * every story of the series, its page made now if it had none.
 */
export async function ownStoryInSeries(
  env: Env,
  personId: string,
  storyId: string,
  page: string,
): Promise<StoryInSeries | null> {
  const held = (await studio(env, { studioId: personId }).seriesOfStory(
    storyId,
  )) as (Series.Held & { position: number }) | null;
  if (held === null) {
    return null;
  }
  const owned = (
    await seriesPagesOf(env, personId, [held.series.seriesId])
  ).get(held.series.seriesId);
  if (owned === undefined) {
    return null;
  }
  const view = await ownerView(env, owned);
  return view === null ? null : placed(view, page);
}

/**
 * Where each of these stories of the person's stands among their
 * series (the contract's StoryPlace), by story id: those in one alone,
 * each series' page made now if it had none.
 */
export async function storyPlaces(
  env: Env,
  personId: string,
  storyIds: readonly string[],
): Promise<Map<string, StoryPlace>> {
  if (storyIds.length === 0) {
    return new Map();
  }
  const places = (await studio(env, { studioId: personId }).seriesPlaces(
    storyIds,
  )) as Place[];
  if (places.length === 0) {
    return new Map();
  }
  const seriesIds = [...new Set(places.map((p) => p.seriesId))];
  const owned = await seriesPagesOf(env, personId, seriesIds);
  const pages = new Map(seriesIds.map((id) => [id, owned.get(id)?.page]));
  return new Map(
    places.flatMap((p) => {
      const page = pages.get(p.seriesId);
      return page === undefined
        ? []
        : [
            [
              p.storyId,
              {
                page,
                title: p.title,
                position: p.position,
                count: p.count,
              },
            ] as const,
          ];
    }),
  );
}

/**
 * The pages of a person's series, by series id, read from the read
 * model; a series with none yet is given one by the PublicDomain, its
 * writer, which only then is asked.
 */
export async function seriesPagesOf(
  env: Env,
  personId: string,
  seriesIds: readonly string[],
): Promise<Map<string, SeriesOwned>> {
  const found = await ReadsOps.seriesPages(
    ReadsOps.dbOf(env),
    personId,
    seriesIds,
  );
  const missing = seriesIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    const made = (await publicDomain(env).seriesPages(
      personId,
      missing,
    )) as SeriesOwned[];
    for (const owned of made) {
      found.set(owned.seriesId, owned);
    }
  }
  return found;
}

// ---- The share card. ----

/** The line a series' card says where a story's says its shelf. */
export function seriesCardLine(stories: number, seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `Series · ${stories} ${stories === 1 ? "story" : "stories"} · ${seconds < 3600 ? `${minutes} min` : runningTime(seconds)}`;
}

/**
 * A series' share card, as anyone but its owner sees it: its cover's
 * poster framed with the plates behind it, its title, and the line
 * "Series · 8 stories · 30 min". Drawn when what it shows changes, as
 * a story's is (card-ops.ts); null where it can't be, or the series is
 * not one they may see.
 */
export async function seriesCard(
  env: ReadEnv,
  pageId: string,
  ifNoneMatch: string | null = null,
): Promise<Response | null> {
  if (typeof pageId !== "string" || !isPublicId(pageId)) {
    return null;
  }
  const db = ReadsOps.dbOf(env);
  const seen = await ReadsOps.seriesSeen(db, pageId);
  if (seen === null) {
    return null;
  }
  const view = visitorView(seen);
  const cover = view?.cover ?? null;
  if (view === null || cover === null) {
    return null;
  }
  const coverMember = seen.members.find((m) => m.page === cover.page);
  if (coverMember === undefined) {
    return null;
  }
  const facts = {
    title: view.title,
    category: seriesCardLine(view.stories.length, view.durationSeconds),
    seconds: null,
    plates: true,
  };
  const ref = { storyId: pageId };
  const coverRef = { storyId: coverMember.storyId };
  if (coverMember.card !== null) {
    const kept = await ReadsOps.snapshotOf(db, coverMember.card.id);
    if (kept === null) {
      return null;
    }
    return CardOps.serve(
      env,
      ref,
      "series",
      { facts, poster: `gallery:${kept.revision}` },
      () => PublicationR2.getPoster(env.media, coverRef, kept.revision),
      ifNoneMatch,
    );
  }
  // A cover shared by link alone: its snapshot's poster.
  const found = await ReadsOps.pageOf(db, coverMember.page);
  const snapshot = found?.snapshot ?? null;
  if (snapshot?.about.poster == null) {
    return null;
  }
  return CardOps.serve(
    env,
    ref,
    "series",
    { facts, poster: `live:${snapshot.about.poster}` },
    () => ShareR2.getPoster(env.media, coverRef, snapshot.revision),
    ifNoneMatch,
  );
}

// ---- The owner's operations. ----

export function refused(...problems: string[]): SeriesOutcome {
  return { ok: false, problems };
}

/** The person's own series by its page; null for anyone else's, or none. */
export async function ownSeries(
  env: Env,
  personId: string,
  pageId: unknown,
): Promise<SeriesOwned | null> {
  if (typeof pageId !== "string" || !isPublicId(pageId)) {
    return null;
  }
  const owned = await ReadsOps.seriesPage(ReadsOps.dbOf(env), pageId);
  return owned?.studioId === personId ? owned : null;
}

/** The series as its owner now sees it, as an operation's answer. */
export async function done(
  env: Env,
  owned: SeriesOwned,
): Promise<SeriesOutcome> {
  // Mirrored before the change answered (mirror/); the writer's own
  // answer stands in should the mirror have failed.
  const fresh =
    (await ReadsOps.seriesPage(ReadsOps.dbOf(env), owned.page)) ??
    (await publicDomain(env).seriesPage(owned.page));
  const view = fresh === null ? null : await ownerView(env, fresh);
  return view === null ? refused(NOT_YOUR_SERIES) : { ok: true, series: view };
}

/** A studio step's answer, as the person reads it. */
async function stepDone(
  env: Env,
  personId: string,
  step: Step<Series.Held | null>,
): Promise<SeriesOutcome> {
  if (!step.ok) {
    return refused(...step.problems);
  }
  if (step.value === null) {
    return refused(NOT_YOUR_SERIES);
  }
  const owned = (
    await seriesPagesOf(env, personId, [step.value.series.seriesId])
  ).get(step.value.series.seriesId);
  return owned === undefined ? refused(NOT_YOUR_SERIES) : done(env, owned);
}

/** The person's series, newest first, each with its page made now if none. */
export async function mySeries(
  env: Env,
  personId: string,
): Promise<MySeries[]> {
  const person: Studio.Ref = { studioId: personId };
  const s = studio(env, person);
  await s.ensure(person);
  const listed = (await s.seriesList()) as Listed[];
  if (listed.length === 0) {
    return [];
  }
  const byId = await seriesPagesOf(
    env,
    personId,
    listed.map((l) => l.series.seriesId),
  );
  const owned = listed.map((l) => byId.get(l.series.seriesId));
  const covers = listed.flatMap((l) => (l.cover === null ? [] : [l.cover]));
  const pages = new Map(
    [...(await SiteOps.statuses(env, person, covers)).values()].map((st) => [
      st.storyId,
      st.page,
    ]),
  );
  return listed.map((l, i) => ({
    page: owned[i]!.page,
    title: l.series.title,
    description: l.series.description,
    category: l.series.category,
    stories: l.stories,
    cover: l.cover === null ? null : (pages.get(l.cover) ?? null),
    createdAt: new Date(l.series.createdAt).toISOString(),
    updatedAt: new Date(l.series.updatedAt).toISOString(),
    shared: owned[i]!.shared,
    publication: publicationOf(owned[i]!.submission),
  }));
}

export async function createSeries(
  env: Env,
  personId: string,
  asked: NewSeries,
): Promise<SeriesOutcome> {
  const given = (asked ?? {}) as Partial<NewSeries>;
  if (given.category !== undefined && !isCategoryId(given.category)) {
    return refused("That is not one of the gallery's shelves.");
  }
  const stories = Array.isArray(given.stories) ? given.stories : [];
  if (!stories.every((id) => typeof id === "string" && STORY_ID.test(id))) {
    return refused("There is no such story among yours.");
  }
  const person: Studio.Ref = { studioId: personId };
  const s = studio(env, person);
  await s.ensure(person);
  const step = (await s.createSeries({
    title: typeof given.title === "string" ? given.title : "",
    description:
      typeof given.description === "string" ? given.description : null,
    category: given.category ?? null,
    stories,
    by: "person",
  })) as Step<Series.Held>;
  return stepDone(env, personId, step);
}

/**
 * Changes a series' words, shelf or cover. New words for a series in
 * review or in the gallery go to review again; the gallery keeps the
 * approved words until review approves the new.
 */
export async function updateSeries(
  env: Env,
  personId: string,
  pageId: string,
  change: SeriesChange,
): Promise<SeriesOutcome> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return refused(NOT_YOUR_SERIES);
  }
  const given = (change ?? {}) as Partial<SeriesChange>;
  if (
    resubmits(owned, {
      ...(typeof given.title === "string" ? { title: given.title } : {}),
      ...(given.description === null || typeof given.description === "string"
        ? { description: given.description }
        : {}),
    })
  ) {
    const refusal = await admitWords(env, personId);
    if (refusal !== null) {
      return refused(refusal);
    }
  }
  const step = (await studio(env, { studioId: personId }).updateSeries(
    owned.seriesId,
    {
      ...(typeof given.title === "string" ? { title: given.title } : {}),
      ...(given.description === null || typeof given.description === "string"
        ? { description: given.description }
        : {}),
      ...(isCategoryId(given.category) ? { category: given.category } : {}),
      ...(typeof given.cover === "string" ? { cover: given.cover } : {}),
      by: "person",
    },
  )) as Step<Series.Held>;
  if (!step.ok) {
    return refused(...step.problems);
  }
  const waiting =
    owned.submission === null ? null : waitingOf(owned.submission);
  if (
    waiting !== null &&
    (owned.submission!.state === "published" || waiting.state === "in-review")
  ) {
    const m = (await studio(env, { studioId: personId }).seriesMirror(
      owned.seriesId,
    )) as Series.Mirror | null;
    if (m !== null) {
      await publicDomain(env).submitSeries(m);
    }
  }
  return done(env, owned);
}

export async function placeStory(
  env: Env,
  personId: string,
  storyId: string,
  pageId: string | null,
): Promise<SeriesOutcome> {
  if (typeof storyId !== "string" || !STORY_ID.test(storyId)) {
    return refused("There is no such story among yours.");
  }
  let seriesId: string | null = null;
  if (pageId !== null) {
    const owned = await ownSeries(env, personId, pageId);
    if (owned === null) {
      return refused(NOT_YOUR_SERIES);
    }
    seriesId = owned.seriesId;
  }
  const step = (await studio(env, { studioId: personId }).placeStory(
    storyId,
    seriesId,
    "person",
  )) as Step<Series.Held | null>;
  return stepDone(env, personId, step);
}

export async function orderSeries(
  env: Env,
  personId: string,
  pageId: string,
  stories: readonly string[],
): Promise<SeriesOutcome> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return refused(NOT_YOUR_SERIES);
  }
  if (
    !Array.isArray(stories) ||
    !stories.every((id) => typeof id === "string" && STORY_ID.test(id))
  ) {
    return refused("There is no such story among yours.");
  }
  const step = (await studio(env, { studioId: personId }).arrangeSeries(
    owned.seriesId,
    stories,
    { by: "person", exact: true },
  )) as Step<Series.Held>;
  return stepDone(env, personId, step);
}

export async function deleteSeries(
  env: Env,
  personId: string,
  pageId: string,
): Promise<Deletion> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return { ok: false, problems: [NOT_YOUR_SERIES] };
  }
  const step = (await studio(env, { studioId: personId }).deleteSeries(
    owned.seriesId,
  )) as Step<Series.Ref>;
  if (!step.ok && step.problems.includes(NOT_YOUR_SERIES)) {
    // The studio deleted it already, and telling the PublicDomain then
    // failed (SeriesOps.run), so its public page still stands: the
    // page is this person's, so finish the deletion now, or no retry
    // ever could.
    await publicDomain(env).forgetSeries({
      studioId: personId,
      seriesId: owned.seriesId,
    });
    return { ok: true };
  }
  return step.ok ? { ok: true } : { ok: false, problems: step.problems };
}

export async function shareSeries(
  env: Env,
  personId: string,
  pageId: string,
  shared: boolean,
): Promise<SeriesOutcome> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return refused(NOT_YOUR_SERIES);
  }
  const m = (await studio(env, { studioId: personId }).seriesMirror(
    owned.seriesId,
  )) as Series.Mirror | null;
  if (m === null) {
    return refused(NOT_YOUR_SERIES);
  }
  await publicDomain(env).shareSeries(m, shared);
  return done(env, owned);
}
