/**
 * The story's poster for a light page (poster.ts), as anyone but its
 * owner sees it (story-page.ts): the embed's in a light theme.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(siteEnv(), request, params.id ?? "", "poster-light", "anyone");
