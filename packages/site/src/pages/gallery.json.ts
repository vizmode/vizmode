/**
 * One page of the gallery as JSON, for the search island: the same
 * query /gallery reads from its URL.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../env.ts";
import { askedOf, galleryPage } from "../gallery.ts";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const { page, unavailable } = await galleryPage(siteEnv(), askedOf(url));
  return Response.json(page, {
    status: unavailable ? 503 : 200,
    headers: {
      "cache-control": unavailable
        ? "no-store"
        : "public, max-age=60, stale-while-revalidate=600",
    },
  });
};
