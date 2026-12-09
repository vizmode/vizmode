/**
 * The revision's poster, on the scene's dark ground.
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
    "poster",
  );
