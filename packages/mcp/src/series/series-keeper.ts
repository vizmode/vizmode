/**
 * A person's series as their stories' sessions read and change them
 * (core's SeriesKeeper): the model's `"story": {"series"}`, scene_series
 * and scene_series_change, on the studio's series (series-ops.ts),
 * every change by "model". A series is named to the model by its page's
 * id, the one /series/<page> shows, which the PublicDomain keeps
 * (series-page/); who may see it is read there too.
 *
 * Only the person's own series and stories are reached: the studio is
 * the person's, a page id is taken only for a series of that studio,
 * and the studio checks every story is its own. Refusals the studio
 * writes for the person are said for the model.
 */

import type {
  SeriesHeld,
  SeriesInfo,
  SeriesKeeper,
  SeriesPlace,
  SeriesReach,
  SeriesStep,
} from "@vizmode/core/hosted";
import { SERIES_ID } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import type { SeriesOwned } from "../public/public-domain.ts";
import { waitingOf } from "../series-page/series-page.ts";
import { studio } from "../studio/studio-client.ts";
import { isPerson } from "../usage/usage-ops.ts";
import { seriesWordsRefused } from "../usage/usage-text.ts";
import type * as Series from "./series.ts";
import type { Listed, Step } from "./series-ops.ts";

/** Where a series stands, from its page: published, shared, or private. */
function reachOf(owned: SeriesOwned): SeriesReach {
  return owned.submission?.state === "published"
    ? "published"
    : owned.shared
      ? "shared"
      : "private";
}

/**
 * A studio refusal, written for the person ("You have…", "yours"), as
 * the model reads it: of the user.
 */
function forModel(problems: readonly string[]): string {
  return problems
    .join(" ")
    .replace(/\bYou have\b/g, "the user has")
    .replace(/\bamong yours\b/g, "among the user's")
    .replace(/\bthe order you want\b/g, "the order wanted")
    .replace(/ Delete one to make another\./, "")
    .replace(/\.$/, "");
}

function stepOf<T, U>(step: Step<T>, value: (v: T) => U): SeriesStep<U> {
  return step.ok
    ? { ok: true, value: value(step.value) }
    : { ok: false, problem: forModel(step.problems) };
}

/**
 * Whether a change to a series' title or description goes to review
 * again: the series is published or its words wait in review, and the
 * change says something its words don't already.
 */
export function resubmits(
  owned: SeriesOwned,
  change: { readonly title?: string; readonly description?: string | null },
): boolean {
  const waiting =
    owned.submission === null ? null : waitingOf(owned.submission);
  if (
    waiting === null ||
    !(owned.submission!.state === "published" || waiting.state === "in-review")
  ) {
    return false;
  }
  const live = owned.live;
  const said = (d: string | null | undefined): string | null => {
    const t = d?.trim() ?? "";
    return t === "" ? null : t;
  };
  return (
    live === null ||
    (change.title !== undefined && change.title.trim() !== live.title) ||
    (change.description !== undefined &&
      said(change.description) !== said(live.description))
  );
}

/**
 * New words for a series that go to review count against publishing's
 * limit, as a published story's rename does, since each is a review:
 * why not, in the person's words, or null to go on.
 */
export async function admitWords(
  env: Pick<Env, "AUTH">,
  studioId: string,
): Promise<string | null> {
  if (!isPerson(studioId)) {
    return null;
  }
  const admitted = await env.AUTH.admitWork(studioId, {
    kind: "publish",
    amount: 1,
  });
  return admitted.refusal === null
    ? null
    : seriesWordsRefused({ ...admitted.refusal }, Date.now());
}

/** The keeper a story of `studioId`'s session runs with. */
export function seriesKeeper(
  env: Pick<Env, "StudioDomain" | "PublicDomain" | "AUTH">,
  studioId: string,
): SeriesKeeper {
  const s = () => studio(env, { studioId });
  const pd = () => publicDomain(env);

  /** Each series' page, made now if it had none, in the order asked. */
  const pages = async (seriesIds: readonly string[]): Promise<SeriesOwned[]> =>
    seriesIds.length === 0 ? [] : await pd().seriesPages(studioId, seriesIds);

  const infoOf = (
    series: Series.Val,
    count: number,
    owned: SeriesOwned,
  ): SeriesInfo => ({
    id: owned.page,
    title: series.title,
    description: series.description,
    titleBy: series.titleBy,
    descriptionBy: series.descriptionBy,
    reach: reachOf(owned),
    count,
  });

  /** A series of the person's by its page's id; null for any other. */
  const byPage = async (id: string): Promise<SeriesOwned | null> => {
    if (!SERIES_ID.test(id)) {
      return null;
    }
    const owned = (await pd().seriesPage(id)) as SeriesOwned | null;
    return owned?.studioId === studioId ? owned : null;
  };

  /** A series' own id from the id the model names it by. */
  const seriesIdOf = async (id: string): Promise<string | null> =>
    (await byPage(id))?.seriesId ?? null;

  const NO_SERIES: SeriesStep<never> = {
    ok: false,
    problem: "the user has no such series",
  };

  return {
    async list() {
      const listed = (await s().seriesList()) as Listed[];
      const owned = await pages(listed.map((l) => l.series.seriesId));
      return listed.map((l, i) => infoOf(l.series, l.stories, owned[i]!));
    },

    async find(name) {
      const page = await byPage(name.trim());
      const held = (
        page === null
          ? await s().seriesByTitle(name)
          : await s().series(page.seriesId)
      ) as Series.Held | null;
      if (held === null) {
        return null;
      }
      const owned = page ?? (await pages([held.series.seriesId]))[0];
      if (owned === undefined) {
        return null;
      }
      const ids = held.stories.map((p) => p.storyId);
      const titles = (await s().storyTitles(ids)) as (string | null)[];
      const found: SeriesHeld = {
        ...infoOf(held.series, held.stories.length, owned),
        stories: held.stories.map((p, i) => ({
          session: p.storyId,
          title: titles[i] ?? null,
          placedBy: p.placedBy,
        })),
      };
      return found;
    },

    async of(story) {
      const held = (await s().seriesOfStory(story)) as
        | (Series.Held & { readonly position: number })
        | null;
      if (held === null) {
        return null;
      }
      const [owned] = await pages([held.series.seriesId]);
      if (owned === undefined) {
        return null;
      }
      const place: SeriesPlace = {
        series: infoOf(held.series, held.stories.length, owned),
        position: held.position,
        placedBy: held.stories[held.position - 1]?.placedBy ?? "model",
      };
      return place;
    },

    async create(title, description) {
      const made = (await s().createSeries({
        title,
        description,
        by: "model",
      })) as Step<Series.Held>;
      if (!made.ok) {
        return stepOf(made, () => null as never);
      }
      const [owned] = await pages([made.value.series.seriesId]);
      return owned === undefined
        ? NO_SERIES
        : { ok: true, value: infoOf(made.value.series, 0, owned) };
    },

    async describe(id, change) {
      const owned = await byPage(id);
      if (owned === null) {
        return NO_SERIES;
      }
      if (resubmits(owned, change)) {
        const refusal = await admitWords(env, studioId);
        if (refusal !== null) {
          return { ok: false, problem: forModel([refusal]) };
        }
      }
      const step = (await s().updateSeries(owned.seriesId, {
        ...(change.title === undefined ? {} : { title: change.title }),
        ...(change.description === undefined
          ? {}
          : { description: change.description }),
        by: "model",
      })) as Step<Series.Held>;
      if (!step.ok) {
        return stepOf(step, () => null as never);
      }
      // New words for a series in review or in the gallery go to review
      // again, as the person's do (site-series.ts's updateSeries); the
      // gallery keeps the approved words meanwhile.
      const waiting =
        owned.submission === null ? null : waitingOf(owned.submission);
      if (
        waiting !== null &&
        (owned.submission!.state === "published" ||
          waiting.state === "in-review")
      ) {
        const m = (await s().seriesMirror(
          owned.seriesId,
        )) as Series.Mirror | null;
        if (m !== null) {
          await pd().submitSeries(m);
        }
      }
      return {
        ok: true,
        value: infoOf(step.value.series, step.value.stories.length, owned),
      };
    },

    async order(id, stories) {
      const seriesId = await seriesIdOf(id);
      if (seriesId === null) {
        return NO_SERIES;
      }
      const step = (await s().arrangeSeries(seriesId, stories, {
        by: "model",
        exact: true,
      })) as Step<Series.Held>;
      return stepOf(step, () => null);
    },

    async place(story, id) {
      const seriesId = id === null ? null : await seriesIdOf(id);
      if (id !== null && seriesId === null) {
        return NO_SERIES;
      }
      const step = (await s().placeStory(
        story,
        seriesId,
        "model",
      )) as Step<Series.Held | null>;
      return stepOf(step, () => null);
    },

    async remove(id) {
      const seriesId = await seriesIdOf(id);
      if (seriesId === null) {
        return NO_SERIES;
      }
      const step = (await s().deleteSeries(seriesId)) as Step<Series.Ref>;
      return stepOf(step, () => null);
    },
  };
}
