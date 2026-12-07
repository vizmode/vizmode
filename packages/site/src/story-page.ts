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
 * Beneath the page, its bytes for the same person: its content
 * (/story/<page>/story.json) and its narration and pictures (/assets/),
 * which the site's player plays (player.ts), /poster.png, and /export
 * (the web page to download). The owner's player follows the story
 * live instead, from its session. Beneath /shared/<page>, the same as
 * anyone but the owner sees them, whoever asks: what the embed page's
 * player plays and a local VizMode copies a story from, which no
 * cookie may change (pages/shared/[id]/).
 *
 * The older addresses lead here: /shared/<id> was already the page's
 * id; /gallery/<id> and the owner's /mine/<id> and /s/<id> are looked
 * up (routes.ts says which).
 */

import type { MediaOf, MediaPart, StoryView } from "./contract/contract.ts";
import type { Env } from "./env.ts";
import type { PageLicense } from "./license.ts";
import { serveAsset, serveMedia } from "./media.ts";
import { visitorOf } from "./session.ts";
import { ServiceUnavailable, storiesOf } from "./stories.ts";
import { SITE_CARD } from "./social.ts";
import { isPageId, storyUrl } from "./story-paths.ts";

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
  return served(env, request, page, as, (view, of) =>
    serveMedia(env, of, part, {
      title: view.story.title,
      ...(part === "page" ? licenseOfView(env, view, page) : {}),
    }),
  );
}

/**
 * The story's share card (the contract's `card`), the picture its link
 * unfurls as, for whoever asks or as anyone but the owner sees it, as
 * serveStoryPart. A card the service can't draw falls back to the
 * story's plain poster, and a story with neither to the site's own
 * card, so a link's picture is never broken. A story they may not see
 * is not found, as for every part.
 */
export async function serveStoryCard(
  env: Env,
  request: Request,
  page: string,
  as: "visitor" | "anyone",
): Promise<Response> {
  return served(env, request, page, as, async (view, of) => {
    const about = { title: view.story.title };
    try {
      const card = await serveMedia(env, of, "card", about);
      if (card.ok) {
        return card;
      }
    } catch (error) {
      // Logged, and the poster stands in.
      console.error("serving a share card", error);
    }
    const poster = await serveMedia(env, of, "poster", about);
    if (poster.ok || poster.status === 302) {
      return poster;
    }
    return new Response(null, {
      status: 302,
      headers: { location: SITE_CARD, "cache-control": "no-store" },
    });
  });
}

/**
 * What a published story's page to download carries of its license, as
 * anyone but its owner downloads it: the license review approved it
 * under, and the original it was made from.
 */
function licenseOfView(
  env: Env,
  view: StoryView,
  page: string,
): { readonly license?: PageLicense } {
  if (view.access !== "published" || view.story.license === null) {
    return {};
  }
  const origin = new URL(env.VIZMODE_ORIGIN).origin;
  return {
    license: {
      title: view.story.title,
      url: storyUrl(origin, page),
      license: view.story.license,
      publishedAt: view.story.publishedAt,
      madeFrom: view.story.forkedFrom,
      origin,
    },
  };
}

/**
 * A narration or picture of a story page's story, by its key, for
 * whoever asks or as anyone but the owner sees it, as serveStoryPart:
 * only a key the story they may see names (media.ts).
 */
export async function serveStoryAsset(
  env: Env,
  request: Request,
  page: string,
  key: string,
  as: "visitor" | "anyone",
): Promise<Response> {
  return served(env, request, page, as, (_view, of) =>
    serveAsset(env, of, key),
  );
}

/** What `serve` answers of the story as the asker may see it, or why not. */
async function served(
  env: Env,
  request: Request,
  page: string,
  as: "visitor" | "anyone",
  serve: (view: StoryView, of: MediaOf) => Promise<Response>,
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
  const response = await serve(view, mediaOf(view, page, personId));
  // The owner and everyone else get different bytes at one address.
  response.headers.append("vary", "cookie");
  return response;
}
