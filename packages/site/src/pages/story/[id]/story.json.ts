/**
 * The story's content, for whoever is looking (story-page.ts): what the
 * site's player plays. Data no browser runs (media.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(siteEnv(), request, params.id ?? "", "story", "visitor");
