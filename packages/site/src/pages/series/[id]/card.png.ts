/**
 * A series' share card, the picture its link unfurls as (social.ts):
 * as anyone but its owner sees the series, since a link is for others.
 * Where it can't be drawn, and for a series no one else may see, the
 * site's own card, alike: a link's picture is never broken, and the
 * address says nothing of whether a series is there.
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { seriesOf } from "../../../series.ts";
import { SITE_CARD } from "../../../social.ts";
import { ServiceUnavailable } from "../../../stories.ts";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = params.id ?? "";
  if (!/^[\w-]{1,64}$/.test(id)) {
    return new Response("There is no such series here.", { status: 404 });
  }
  let card: Response | null;
  try {
    card = await seriesOf(siteEnv()).seriesCard(id);
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return new Response(
        "VizMode's story service did not answer. Try again in a minute.",
        { status: 503 },
      );
    }
    throw error;
  }
  if (card === null || !card.ok) {
    return new Response(null, {
      status: 302,
      headers: { location: SITE_CARD, "cache-control": "no-store" },
    });
  }
  return card;
};
