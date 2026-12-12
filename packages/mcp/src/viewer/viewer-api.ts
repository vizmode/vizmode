/**
 * The viewer's API, for one signed-in person: their explainers, what a
 * viewer page loads first, its live socket, and the narration, pictures,
 * exported page and poster an explainer holds. Whoever serves the
 * viewer calls this once it knows who the person is: the web app at
 * vizmode.ai through ViewerRpc (viewer-rpc.ts), and this Worker itself
 * in local development (service.ts), each by its own sign-in.
 *
 * Another person's explainer is not found, as one that does not exist
 * is not, so a name says nothing of whose it is.
 */

import type { Env } from "../cloudflare.ts";
import { VIDEO_UNAVAILABLE } from "../export/export-ops.ts";
import * as ExportR2 from "../export/export-r2.ts";
import * as MediaR2 from "../media/media-r2.ts";
import * as PosterR2 from "../poster/poster-r2.ts";
import { CALLER_HEADER, story } from "../story/story-client.ts";
import * as StoryClient from "../story/story-client.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import type { ExplainerPage, PageAsk } from "../studio/studio-ops.ts";
import { HttpError, json } from "../util/http.ts";

/** One of the person's explainers, as their list shows it. */
export interface ExplainerSummary {
  readonly id: string;
  /** The story's title, once it has one. */
  readonly title: string | null;
  /**
   * What it says first, which stands in for a title it lacks (core's
   * openingOf); null where it has no narration, or has not said yet.
   */
  readonly opening: string | null;
  readonly beats: number;
  /** ISO 8601: when it first had a beat, from which on it is listed. */
  readonly created: string;
  readonly updated: string;
  /** Its viewer page, a path on the app's origin. */
  readonly page: string;
  /** Its poster, a path on the app's origin, once it has a beat to show. */
  readonly poster: string | null;
}

const API =
  /^\/api\/sessions\/([\w-]+)(?:\/(live|narrate|assets\/(.+)|export\.html|export\.mp4|poster\.png))?$/;

/** Whether a path is the viewer API's. */
export function isApiPath(path: string): boolean {
  return path === "/api/explainers" || API.test(path);
}

/** One page of the person's explainers. */
export interface ExplainerSummaryPage {
  readonly explainers: readonly ExplainerSummary[];
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

function summaryOf(e: Studio.ExplainerVal): ExplainerSummary {
  return {
    id: e.storyId,
    title: e.title,
    opening: e.opening === "" ? null : e.opening,
    beats: e.beats,
    created: new Date(e.listedAt ?? e.createdAt).toISOString(),
    updated: new Date(e.updatedAt).toISOString(),
    page: `/s/${e.storyId}`,
    poster: e.beats > 0 ? `/api/sessions/${e.storyId}/poster.png` : null,
  };
}

/**
 * One page of the person's explainers, newest first (the studio's
 * explainerPage), each with its poster's address once it has a beat to
 * show. An explainer nothing was ever shown in is not listed.
 */
export async function explainers(
  env: Env,
  person: Studio.Ref,
  ask: PageAsk = {},
): Promise<ExplainerSummaryPage> {
  const s = studio(env, person);
  await s.ensure(person);
  const page = (await s.explainerPage(ask)) as unknown as ExplainerPage;
  return { explainers: page.explainers.map(summaryOf), next: page.next };
}

/** One of the person's explainers as their list shows it, or null. */
export async function explainer(
  env: Env,
  person: Studio.Ref,
  storyId: string,
): Promise<ExplainerSummary | null> {
  const s = studio(env, person);
  await s.ensure(person);
  const found = (await s.explainer(storyId)) as Studio.ExplainerVal | null;
  return found === null ? null : summaryOf(found);
}

/** Whether the explainer by this name is the person's. */
export async function has(
  env: Env,
  person: Studio.Ref,
  storyId: string,
): Promise<boolean> {
  const s = studio(env, person);
  await s.ensure(person);
  return s.has(storyId);
}

/**
 * The person's latest explainer with something to show, if any: one a
 * conversation began may still be empty.
 */
export async function latest(
  env: Env,
  person: Studio.Ref,
): Promise<string | undefined> {
  const s = studio(env, person);
  await s.ensure(person);
  const found = (await s.latest()) as Studio.ExplainerVal | null;
  return found?.storyId;
}

/**
 * Answers a request to the viewer API for the person, who is signed in
 * already. `appOrigin` is the origin of the viewer's own pages, the one
 * a live socket may be opened from: a cross-site page may open a
 * WebSocket, and its browser would send the cookie.
 */
export async function serve(
  env: Env,
  person: Studio.Ref,
  request: Request,
  appOrigin: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/explainers") {
    const cursor = url.searchParams.get("cursor");
    const limit = Number(url.searchParams.get("limit") ?? Number.NaN);
    return json(
      await explainers(env, person, {
        ...(cursor === null ? {} : { cursor }),
        ...(Number.isFinite(limit) ? { limit } : {}),
      }),
    );
  }
  const api = API.exec(url.pathname);
  if (api === null) {
    throw new HttpError(404, "no such page");
  }
  const [, storyId, part, key] = api as unknown as [
    string,
    string,
    string | undefined,
    string | undefined,
  ];
  if (!(await has(env, person, storyId))) {
    throw new HttpError(404, "no such explainer");
  }
  const ref = { storyId };
  if (part === undefined) {
    return json(await StoryClient.viewerState(env, ref, person));
  }
  if (part === "narrate") {
    // The owner's request to narrate the story, which spends their
    // minutes: a POST from the viewer's own page, never another site's.
    if (request.method !== "POST") {
      throw new HttpError(405, "narration is asked for with POST");
    }
    if (request.headers.get("origin") !== appOrigin) {
      throw new HttpError(403, "narration is asked for from its own page");
    }
    return json({ voice: await StoryClient.narrate(env, ref, person) });
  }
  if (part === "live") {
    if (request.headers.get("origin") !== appOrigin) {
      throw new HttpError(403, "a viewer's socket opens from its own page");
    }
    const inner = new Request(new URL("/live", url), request);
    inner.headers.set(CALLER_HEADER, person.studioId);
    return story(env, ref).fetch(inner);
  }
  if (key !== undefined) {
    // The explainer is the person's; the key must be the explainer's
    // too, since R2 is keyed by content across everyone's (#77).
    if (!(await StoryClient.holdsAsset(env, ref, person, key))) {
      throw new HttpError(404, "no such asset");
    }
    return MediaR2.serveAsset(env.media, key);
  }
  if (part === "export.html") {
    if ((await StoryClient.exportPage(env, ref, person)) === null) {
      throw new HttpError(404, "nothing to export yet: commit a beat first");
    }
    return ExportR2.servePage(env.media, ref);
  }
  if (part === "poster.png") {
    if ((await StoryClient.poster(env, ref, person)) === null) {
      throw new HttpError(404, "no poster yet: commit a beat first");
    }
    return PosterR2.servePoster(
      env.media,
      ref,
      request.headers.get("if-none-match"),
    );
  }
  throw new HttpError(501, VIDEO_UNAVAILABLE);
}
