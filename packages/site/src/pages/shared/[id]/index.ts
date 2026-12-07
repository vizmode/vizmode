/**
 * An older share link: a story's page id was always its link's, so it
 * leads to the story's one page (story-page.ts), which decides, as for
 * any id, whether the person may see it.
 */

import type { APIRoute } from "astro";
import { storyPath } from "../../../story-page.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  new Response(null, {
    status: 301,
    headers: { location: storyPath(params.id ?? "") },
  });
