/** A shared story's poster, drawn for a light page (poster.ts). */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveMedia } from "../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveMedia(siteEnv(), { share: params.id ?? "" }, "poster-light");
