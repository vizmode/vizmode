/**
 * A narration or picture of the story as anyone but its owner sees it,
 * by its key, whoever asks (story-page.ts): only one that story names.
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
    "anyone",
  );
