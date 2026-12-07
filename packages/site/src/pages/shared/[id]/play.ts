/**
 * The story's player page as anyone but its owner sees it, whoever asks
 * (story-page.ts): what the embed page frames, and what a visitor's
 * video is made from. Sandboxed (media.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(siteEnv(), request, params.id ?? "", "play", "anyone");
