/**
 * A published story's public form, as review approved it, which a
 * local VizMode copies into a new story of its own (media.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveMedia } from "../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveMedia(siteEnv(), { gallery: params.id ?? "" }, "fork");
