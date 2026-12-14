/**
 * The catalog of assets, as the anatomy figures (packages/mcp's
 * catalog/): an asset version by its file, `/catalog/knee/<version>.json`,
 * which never changes, or the index of them all, `/catalog/index.json`,
 * which a computer's own VizMode searches. The same for anyone.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../env.ts";
import { ServiceUnavailable, storiesOf } from "../../stories.ts";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  try {
    const found = await storiesOf(siteEnv()).catalog(params.file ?? "");
    return (
      found ??
      new Response("not found", {
        status: 404,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "access-control-allow-origin": "*",
        },
      })
    );
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return new Response("the catalog is unavailable; try again", {
        status: 503,
        headers: { "retry-after": "5" },
      });
    }
    throw error;
  }
};
