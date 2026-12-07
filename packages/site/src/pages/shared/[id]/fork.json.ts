/**
 * The story's public form as anyone but its owner sees it, which a local
 * VizMode copies into a new story of its own when its link is pasted
 * (media.ts): what review approved while it is published, or the story
 * as it stands while it is shared. Served here, never redirected: a
 * local VizMode follows no redirect.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(siteEnv(), request, params.id ?? "", "fork", "anyone");
