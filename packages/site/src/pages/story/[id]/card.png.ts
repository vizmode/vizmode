/**
 * The story's share card, the picture its link unfurls as (social.ts),
 * for whoever is looking (story-page.ts): its plain poster where the
 * card can't be drawn.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryCard } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryCard(siteEnv(), request, params.id ?? "", "visitor");
