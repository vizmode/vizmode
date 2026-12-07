/**
 * A story's one page on the site, /story/<page>, and who sees what
 * there. The page id is the story's for good and unguessable (the
 * contract's MyStory.page), so its address is also the link the story
 * is shared by, and sharing is a switch on it, as with a document
 * anyone with the link can open. The service decides what a visitor
 * may see (StoryService.story):
 *
 * | who is looking | private | shared by link | published |
 * |----------------|---------|----------------|-----------|
 * | its owner      | it, as it stands, with its controls ||
 * | anyone else    | not found | as it stands | as review approved |
 *
 * A private story is not found for anyone but its owner, exactly as a
 * page id that names nothing is, signed in or not.
 *
 * Beneath the page, its bytes for the same person: /story/<page>/play,
 * /poster.png and /export (the web page to download). Beneath /shared/<page>, the same as
 * anyone but the owner sees them, whoever asks: what the embed page
 * frames and a local VizMode copies a story from, which no cookie may
 * change (pages/shared/[id]/).
 *
 * The older addresses lead here: /shared/<id> was already the page's
 * id; /gallery/<id> and the owner's /mine/<id> and /s/<id> are looked
 * up (routes.ts says which).
 */

import type { MediaOf, MediaPart, StoryView } from "./contract/contract.ts";
import type { Env } from "./env.ts";
import { serveMedia } from "./media.ts";
import { visitorOf } from "./session.ts";
import { ServiceUnavailable, storiesOf } from "./stories.ts";
import { isPageId } from "./story-paths.ts";

export { isPageId, storyPath, storyUrl } from "./story-paths.ts";

/** Whose bytes a view shows: the owner's own, the approved, or the shared. */
export function mediaOf(
  view: StoryView,
  page: string,
  personId: string | null,
): MediaOf {
  switch (view.access) {
    case "owner":
      return { personId: personId ?? "", story: view.story.id };
    case "published":
      return { gallery: view.story.id };
    case "shared":
      return { share: page };
  }
}

/**
 * The story a page id names as this person may see it, or null, for a
 * private story as for one that does not exist. Throws
 * ServiceUnavailable when the service does not answer.
 */
export async function viewOf(
  env: Env,
  page: string,
  personId: string | null,
): Promise<StoryView | null> {
  return isPageId(page) ? storiesOf(env).story(page, personId) : null;
}

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

/**
 * One of a story page's parts, for whoever asks (`as: "visitor"`), or
 * as anyone but the owner sees it (`as: "anyone"`), which reads no
 * cookie. A story they may not see is not found, as one that does not
 * exist.
 */
export async function serveStoryPart(
  env: Env,
  request: Request,
  page: string,
  part: MediaPart,
  as: "visitor" | "anyone",
): Promise<Response> {
  const personId =
    as === "anyone"
      ? null
      : ((await visitorOf(env, request))?.personId ?? null);
  let view: StoryView | null;
  try {
    view = await viewOf(env, page, personId);
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return text(
        503,
        "VizMode's story service did not answer. Try again in a minute.",
      );
    }
    throw error;
  }
  if (view === null) {
    return text(404, "There is no such story here.");
  }
  const response = await serveMedia(env, mediaOf(view, page, personId), part, {
    title: view.story.title,
  });
  // The owner and everyone else get different bytes at one address.
  response.headers.append("vary", "cookie");
  return response;
}
