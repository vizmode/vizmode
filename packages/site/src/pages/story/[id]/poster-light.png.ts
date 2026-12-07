/**
 * The story's poster for a light page (poster.ts), for whoever is
 * looking (story-page.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveStoryPart } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) =>
  serveStoryPart(
    siteEnv(),
    request,
    params.id ?? "",
    "poster-light",
    "visitor",
  );
