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
import { HttpError, json } from "../util/http.ts";

/** One of the person's explainers, as their list shows it. */
export interface ExplainerSummary {
  readonly id: string;
  /** The story's title, once it has one. */
  readonly title: string | null;
  readonly beats: number;
  /** ISO 8601. */
  readonly created: string;
  readonly updated: string;
  /** Its viewer page, a path on the app's origin. */
  readonly page: string;
  /** Its poster, a path on the app's origin, once it has a beat to show. */
  readonly poster: string | null;
}

const API =
  /^\/api\/sessions\/([\w-]+)(?:\/(live|assets\/(.+)|export\.html|export\.mp4|poster\.png))?$/;

/** Whether a path is the viewer API's. */
export function isApiPath(path: string): boolean {
  return path === "/api/explainers" || API.test(path);
}

/**
 * The person's explainers, newest first, each with its poster's address
 * once it has a beat to show. An explainer still empty is listed too,
 * since a conversation may be about to fill it.
 */
export async function explainers(
  env: Env,
  person: Studio.Ref,
): Promise<ExplainerSummary[]> {
  const s = studio(env, person);
  await s.ensure(person);
  const all: unknown = await s.explainers();
  return (all as Studio.ExplainerVal[]).map((e) => ({
    id: e.storyId,
    title: e.title,
    beats: e.beats,
    created: new Date(e.createdAt).toISOString(),
    updated: new Date(e.updatedAt).toISOString(),
    page: `/s/${e.storyId}`,
    poster: e.beats > 0 ? `/api/sessions/${e.storyId}/poster.png` : null,
  }));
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
 * The person's latest explainer with something to show, if any: a
 * conversation that has only connected has one that is still empty.
 */
export async function latest(
  env: Env,
  person: Studio.Ref,
): Promise<string | undefined> {
  return (await explainers(env, person)).find((e) => e.beats > 0)?.id;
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
    return json(await explainers(env, person));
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
