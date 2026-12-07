/**
 * A shared story's public form, which a local VizMode copies into a new
 * story of its own when its link is pasted (media.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveMedia } from "../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveMedia(siteEnv(), { share: params.id ?? "" }, "fork");
