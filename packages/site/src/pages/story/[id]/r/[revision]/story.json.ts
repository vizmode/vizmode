/**
 * The story's content at this revision: what the site's player plays, and makes its video from.
 * The same for anyone, read by no cookie, and kept for good: what is
 * kept under a revision never changes (media.ts's serveRevision).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../../../env.ts";
import { serveRevision } from "../../../../../media.ts";

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  serveRevision(
    siteEnv(),
    params.id ?? "",
    params.revision ?? "",
    "story",
  );
