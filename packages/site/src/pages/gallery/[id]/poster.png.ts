/**
 * A published story's poster by its gallery id, an older address: a
 * redirect to its revision's, kept for good (media.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveGalleryPoster } from "../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveGalleryPoster(siteEnv(), params.id ?? "", "poster");
