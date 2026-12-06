/** A shared story's player page, sandboxed (media.ts). */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveMedia } from "../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveMedia(siteEnv(), { share: params.id ?? "" }, "play");
