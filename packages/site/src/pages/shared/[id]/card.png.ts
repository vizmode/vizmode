/**
 * The story's share card as anyone but its owner sees it (story-page.ts):
 * oEmbed's thumbnail. Its plain poster where the card can't be drawn.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryCard } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryCard(siteEnv(), request, params.id ?? "", "anyone");
