/**
 * An earlier build's player (player.ts), asked for by a page made before
 * the site's last deploy, such as a gallery page a browser kept a
 * minute: sent to this build's, which keeps the fragment the page told
 * it. This build's own never gets here (player-serve.ts).
 */

import type { APIRoute } from "astro";
import { PLAYER_PATH } from "../../../player.ts";
import { STORY_CSP } from "../../../security.ts";

export const prerender = false;

/** Whether a path is a player's address: `/viewer/<digest>/frame`. */
const PLAYER = /^\/viewer\/[0-9a-f]{16}\/frame$/;

export const GET: APIRoute = ({ url }) =>
  PLAYER.test(url.pathname) && url.pathname !== PLAYER_PATH
    ? new Response(null, {
        status: 302,
        headers: {
          location: PLAYER_PATH,
          "content-security-policy": STORY_CSP,
          "cache-control": "no-store",
        },
      })
    : new Response("Not found", {
        status: 404,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      });
