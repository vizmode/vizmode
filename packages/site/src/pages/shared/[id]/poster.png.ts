/**
 * The story's poster as anyone but its owner sees it (story-page.ts):
 * the embed's, and oEmbed's thumbnail.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(siteEnv(), request, params.id ?? "", "poster", "anyone");
