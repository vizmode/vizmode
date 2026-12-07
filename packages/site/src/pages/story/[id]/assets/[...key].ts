/**
 * A narration or picture of the story, by its key, for whoever is
 * looking (story-page.ts): only one the story they may see names.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../../env.ts";
import { serveStoryAsset } from "../../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryAsset(
    siteEnv(),
    request,
    params.id ?? "",
    params.key ?? "",
    "visitor",
  );
