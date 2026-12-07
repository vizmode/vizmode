/**
 * The site's player (player.ts), where a request for it reaches the
 * Worker rather than the static files: this build's, served from them
 * with the headers public/_headers gives it there (security.ts); and an
 * earlier build's, asked for by a page made before the site's last
 * deploy, such as a gallery page a browser kept a minute, sent to this
 * build's, which keeps the fragment the page told it.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { PLAYER_PATH } from "../../../player.ts";
import { PLAYER_CACHE, STORY_CSP } from "../../../security.ts";

export const prerender = false;

/** Whether a path is a player's address: `/viewer/<digest>/frame`. */
const PLAYER = /^\/viewer\/[0-9a-f]{16}\/frame$/;

export const GET: APIRoute = async ({ url }) => {
  if (url.pathname === PLAYER_PATH) {
    const asset = await siteEnv().ASSETS.fetch(
      new Request(new URL(PLAYER_PATH, url)),
    );
    if (!asset.ok) {
      await asset.body?.cancel();
      return notFound();
    }
    return new Response(asset.body, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": STORY_CSP,
        "cache-control": `${PLAYER_CACHE}, no-transform`,
        "x-content-type-options": "nosniff",
      },
    });
  }
  if (!PLAYER.test(url.pathname)) {
    return notFound();
  }
  return new Response(null, {
    status: 302,
    headers: {
      location: PLAYER_PATH,
      "content-security-policy": STORY_CSP,
      "cache-control": "no-store",
    },
  });
};

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
