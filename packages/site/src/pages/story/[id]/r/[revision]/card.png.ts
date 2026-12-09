/**
 * The revision's share card, the picture its link unfurls as (social.ts): its poster where the card can't be drawn.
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
    "card",
  );
