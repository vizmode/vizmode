/**
 * The viewer's API (viewer.ts), which vizmode-mcp's ViewerRpc answers.
 * The middleware serves it before any page renders, but only a request
 * that matches a route reaches the middleware in production: without
 * this route, every /api/ path got the prerendered 404 page, and the
 * owner's player at /s/<id> could load no story. A path that is not the
 * viewer API's is not found.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../env.ts";
import { isViewerApi } from "../../routes.ts";
import { serveViewerApi } from "../../viewer.ts";

export const prerender = false;

export const ALL: APIRoute = ({ request, url }) =>
  isViewerApi(url.pathname)
    ? serveViewerApi(siteEnv(), request)
    : new Response("Not found", {
        status: 404,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      });
