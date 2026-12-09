/**
 * Publishing a series, the person's one action for the whole of it
 * (notebooks/hosting.md, "Publishing a series publishes its stories"):
 *
 * - Its words go to review, as before (series-page/), and so does every
 *   story of it not yet published, in review, held or declined, each as
 *   itself, by the same review a story published alone has.
 * - One set of choices: the license and credit the person chose apply
 *   to every story it submits. A story that may not take that license
 *   (a copy, whose original's carries: weighOriginal) takes the nearest
 *   one it may (closestLicense), which the sheet says first. Each keeps
 *   its own title, description and shelf; one with no shelf takes the
 *   series'. One lacking a title or a description is left out, and the
 *   sheet offers to add it; one that can't be published at all says
 *   why. Stories already published are left as they are.
 * - It counts once against the publishing limit, not once a story.
 * - Reviews still count against the person's daily reviews. Those past
 *   the day's wait their turn in the studio's line (series-queue/) and
 *   go on their own as there is room, never held for it.
 * - Unpublishing a series takes its stories out too, if asked; either
 *   way, those waiting their turn never go.
 *
 * A work account never publishes; the model never does either: no tool
 * reaches this, only the person's Share sheet on the site.
 */

import type { LicenseId } from "@vizmode/core/licenses";
import { closestLicense, creditOf, isLicenseId } from "@vizmode/core/licenses";
import type {
  PublishingStory,
  SeriesOutcome,
  SeriesPublishRequest,
  SeriesPublishing,
} from "@vizmode/site/series";
import { SERIES_SHOWN_FROM } from "@vizmode/site/contract";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import type { Status } from "../public/public-domain.ts";
import type * as Series from "../series/series.ts";
import { NOT_YOUR_SERIES } from "../series/series-ops.ts";
import type * as Queued from "../series-queue/series-queue.ts";
import type { Sent } from "../series-queue/series-queue-ops.ts";
import * as StoryClient from "../story/story-client.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import { publishRefused } from "../usage/usage-text.ts";
import * as SiteOps from "./site-ops.ts";
import {
  WORK_NO_PUBLISH_SERIES,
  done,
  ownSeries,
  refused,
} from "./site-series.ts";

/** What a story says it lacks, for its row in the sheet. */
const NOTHING_YET =
  "There's nothing in it yet. Once your AI shows you something in it, it can be published.";
const NO_LICENSE =
  "It's a copy of a story that was shared by link and never published, so it has no license to publish it under.";

/** The words the story service uses for a line still being voiced. */
const VOICING = /being made now/;

/** One story of the series, with all publishing weighs of it. */
interface Weighed {
  readonly story: PublishingStory;
  readonly listed: Studio.ExplainerVal;
}

/**
 * Every story of the series as publishing it would treat it, in order:
 * its own state, what it lacks, and, for one to submit, the licenses it
 * may take and the pictures it shows.
 */
async function weigh(
  env: Env,
  personId: string,
  held: Series.Held,
): Promise<Weighed[]> {
  const s = studio(env, { studioId: personId });
  const ids = held.stories.map((p) => p.storyId);
  const [statuses, queued] = await Promise.all([
    publicDomain(env).statuses(personId, ids) as Promise<Status[]>,
    s.seriesWaiting(held.series.seriesId) as Promise<string[]>,
  ]);
  const byId = new Map(statuses.map((st) => [st.storyId, st]));
  const waiting = new Set(queued);
  const read = await Promise.all(
    ids.map(async (storyId): Promise<Weighed | null> => {
      const listed = (await s.explainer(storyId)) as Studio.ExplainerVal | null;
      const status = byId.get(storyId);
      if (listed === null || status === undefined) {
        return null;
      }
      const p = status.publication;
      // Held because it could not be kept for review: submitted again.
      const unsent = p?.state === "held" && !p.prepared;
      const base = {
        id: storyId,
        page: status.page,
        title: listed.title,
        opening:
          listed.title !== null || listed.opening === ""
            ? null
            : listed.opening,
        description: listed.description,
        category: listed.category,
        publication: SiteOps.publicationOf(status),
        licenses: [] as readonly LicenseId[],
        madeFrom: null,
        pictures: [],
        needs: [] as ("title" | "description")[],
      };
      // Submitted on its own meanwhile, it stands where that put it.
      if (p !== null && !unsent) {
        return {
          listed,
          story: {
            ...base,
            standing: p.state,
            reason:
              p.state === "held" || p.state === "declined" ? p.reason : null,
          },
        };
      }
      if (waiting.has(storyId)) {
        return {
          listed,
          story: { ...base, standing: "waiting", reason: null },
        };
      }
      if (listed.beats === 0) {
        return {
          listed,
          story: { ...base, standing: "blocked", reason: NOTHING_YET },
        };
      }
      const publishing = await SiteOps.publishingFor(env, personId, storyId);
      if (publishing === null) {
        return null;
      }
      if (publishing.licenses.length === 0) {
        return {
          listed,
          story: {
            ...base,
            madeFrom: publishing.madeFrom,
            standing: "blocked",
            reason: NO_LICENSE,
          },
        };
      }
      const needs: ("title" | "description")[] = [
        ...((listed.title ?? "").trim() === "" ? ["title" as const] : []),
        ...((listed.description ?? "").trim() === ""
          ? ["description" as const]
          : []),
      ];
      return {
        listed,
        story: {
          ...base,
          licenses: publishing.licenses,
          madeFrom: publishing.madeFrom,
          pictures: publishing.pictures,
          needs,
          standing: needs.length > 0 ? "needs" : "submit",
          reason: null,
        },
      };
    }),
  );
  return read.filter((w) => w !== null);
}

/** The name publishing offers to credit the person by: theirs, or their handle. */
async function creditOfPerson(
  env: Env,
  personId: string,
): Promise<string | null> {
  const own = await studio(env, { studioId: personId }).credit();
  return own ?? (await publicDomain(env).handleOf(personId));
}

/**
 * What publishing the series would do to each of its stories, for the
 * publish sheet (the contract's SeriesPublishing); null for a series
 * not the person's.
 */
export async function seriesPublishing(
  env: Env,
  personId: string,
  pageId: string,
): Promise<SeriesPublishing | null> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return null;
  }
  const held = (await studio(env, { studioId: personId }).series(
    owned.seriesId,
  )) as Series.Held | null;
  if (held === null) {
    return null;
  }
  const [weighed, credit] = await Promise.all([
    weigh(env, personId, held),
    creditOfPerson(env, personId),
  ]);
  return { stories: weighed.map((w) => w.story), credit };
}

/**
 * What stops the series' own submission, said before the publishing
 * limit is asked: the service checks it again (SeriesPageOps.submit).
 */
function seriesProblems(m: Series.Mirror): string[] {
  return [
    ...(m.description === null || m.description.trim() === ""
      ? ["Give the series a description."]
      : []),
    ...(m.category === null ? ["Choose the series' shelf."] : []),
    ...(m.stories.length < SERIES_SHOWN_FROM
      ? [
          `A series in the gallery has at least ${SERIES_SHOWN_FROM} stories; this one has ${m.stories.length}. Add another first: a series of one is a story.`,
        ]
      : []),
  ];
}

/**
 * Publishes the series and its stories (the contract's publishSeries):
 * its words to review, and each story to `submit` after them, as there
 * is room in the day's reviews; one action against the publishing
 * limit.
 */
export async function publishSeries(
  env: Env,
  personId: string,
  pageId: string,
  request: SeriesPublishRequest,
): Promise<SeriesOutcome> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return refused(NOT_YOUR_SERIES);
  }
  if (await env.AUTH.isMemberAccount(personId)) {
    return refused(WORK_NO_PUBLISH_SERIES);
  }
  const given = (request ?? {}) as {
    license?: unknown;
    credit?: unknown;
    pictures?: unknown;
  };
  if (!isLicenseId(given.license)) {
    return refused(
      "Choose the Creative Commons license to publish its stories under: CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA or CC0.",
    );
  }
  const license = given.license;
  const credit =
    typeof given.credit === "string" ? creditOf(given.credit) : null;
  if (credit === null) {
    return refused(
      "Say the name to credit you by: your own, or any you like, up to 80 characters.",
    );
  }
  const s = studio(env, { studioId: personId });
  const [m, held] = (await Promise.all([
    s.seriesMirror(owned.seriesId),
    s.series(owned.seriesId),
  ])) as [Series.Mirror | null, Series.Held | null];
  if (m === null || held === null) {
    return refused(NOT_YOUR_SERIES);
  }
  const problems = seriesProblems(m);
  if (problems.length > 0) {
    return refused(...problems);
  }
  const toSubmit = (await weigh(env, personId, held)).filter(
    (w) => w.story.standing === "submit",
  );
  if (
    toSubmit.some((w) => w.story.pictures.length > 0) &&
    given.pictures !== true
  ) {
    return refused(
      "Say that you have the right to publish the pictures its stories show from outside VizMode.",
    );
  }
  // One action against the publishing limit, for the series and every
  // story it submits.
  const admitted = await env.AUTH.admitWork(personId, {
    kind: "publish",
    amount: 1,
  });
  if (admitted.refusal !== null) {
    return refused(publishRefused({ ...admitted.refusal }, Date.now()));
  }
  const submitted = (await publicDomain(env).submitSeries(m)) as
    | { readonly ok: true }
    | { readonly ok: false; readonly problems: readonly string[] };
  if (!submitted.ok) {
    return refused(...submitted.problems);
  }
  if (toSubmit.length > 0) {
    // In line after the series' words, and as many sent now as the
    // day's reviews have room for; the rest go on the studio's alarm.
    await s.queueSeries(
      toSubmit.map((w): Omit<Queued.Def, "studioId"> => ({
        storyId: w.story.id,
        seriesId: owned.seriesId,
        license: closestLicense(license, w.story.licenses)!,
        credit,
        pictures: given.pictures === true,
        category: w.listed.category === null ? m.category : null,
      })),
    );
  }
  return done(env, owned);
}

/**
 * Submits one story waiting its turn, as its series' publishing would
 * have (studio-domain.ts's drain), not counted against the publishing
 * limit again. One published, in review or decided meanwhile is left as
 * it is; one refused (a title gone, a license no longer allowed) stays
 * out, and its row says it isn't published; one whose lines are still
 * being voiced, or that found no answer, goes again a minute later.
 */
export async function submitQueued(
  env: Env,
  studioId: string,
  q: Queued.Val,
): Promise<Sent> {
  const [status] = (await publicDomain(env).statuses(studioId, [
    q.storyId,
  ])) as Status[];
  const p = status?.publication ?? null;
  if (
    status === undefined ||
    (p !== null && (p.state !== "held" || p.prepared))
  ) {
    return "done";
  }
  let sent;
  try {
    sent = await SiteOps.submitStory(
      env,
      studioId,
      q.storyId,
      { license: q.license, credit: q.credit, pictures: q.pictures },
      {
        counted: false,
        ...(q.category !== null ? { orCategory: q.category } : {}),
      },
    );
  } catch (err) {
    if (StoryClient.isGone(err)) {
      return "done";
    }
    throw err;
  }
  if (!sent.ok) {
    if (sent.problems.some((x) => VOICING.test(x))) {
      return "retry";
    }
    console.log(
      `series queue: ${q.storyId} was not submitted: ${sent.problems.join(" ")}`,
    );
  }
  return "done";
}

/**
 * Takes the series out of the gallery, or out of review (the
 * contract's unpublishSeries); with `stories`, each of its stories
 * published, in review or held too. Either way, its stories waiting
 * their turn never go.
 */
export async function unpublishSeries(
  env: Env,
  personId: string,
  pageId: string,
  stories: boolean,
): Promise<SeriesOutcome> {
  const owned = await ownSeries(env, personId, pageId);
  if (owned === null) {
    return refused(NOT_YOUR_SERIES);
  }
  const s = studio(env, { studioId: personId });
  const [m, held] = (await Promise.all([
    s.seriesMirror(owned.seriesId),
    s.series(owned.seriesId),
  ])) as [Series.Mirror | null, Series.Held | null];
  await s.cancelSeriesQueue(owned.seriesId);
  if (m !== null) {
    await publicDomain(env).withdrawSeries(m);
  }
  if (stories && held !== null) {
    const ids = held.stories.map((p) => p.storyId);
    const statuses = (await publicDomain(env).statuses(
      personId,
      ids,
    )) as Status[];
    for (const st of statuses) {
      const state = st.publication?.state;
      if (state === "published" || state === "in-review" || state === "held") {
        await SiteOps.unpublish(env, personId, st.storyId);
      }
    }
  }
  return done(env, owned);
}
