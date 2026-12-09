/**
 * A narration or picture of the story at this revision, by its key:
 * only one the revision's content names. The same for anyone, read by
 * no cookie, and kept for good (media.ts's serveRevisionAsset).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../../../../env.ts";
import { serveRevisionAsset } from "../../../../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveRevisionAsset(
    siteEnv(),
    params.id ?? "",
    params.revision ?? "",
    params.key ?? "",
  );
