/**
 * The story's content as anyone but its owner sees it, whoever asks
 * (story-page.ts): what the embed page's player plays, and makes a
 * video from. Data no browser runs (media.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(siteEnv(), request, params.id ?? "", "story", "anyone");
