/**
 * oEmbed (oembed.com) for stories shared by link or published: a site
 * that a link to /story/<id>, /shared/<id> or /embed/<id> is pasted
 * into asks here how to embed it, and gets the embed's iframe
 * (embed.ts). JSON only. A story anyone but its owner may not watch, a
 * private one above all, is not found.
 */

import type { APIRoute } from "astro";
import { embeddable, oembed, pageIdOf } from "../embed.ts";
import { PAGE_SECONDS, markEdge } from "../edge-cache.ts";
import { siteEnv } from "../env.ts";
import { ServiceUnavailable, storiesOf } from "../stories.ts";

export const prerender = false;

function plain(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function limit(value: string | null): number | undefined {
  const n = value === null ? Number.NaN : Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export const GET: APIRoute = async ({ url }) => {
  const env = siteEnv();
  const origin = new URL(env.VIZMODE_ORIGIN).origin;
  const format = url.searchParams.get("format") ?? "json";
  if (format !== "json") {
    return plain(501, "VizMode answers oEmbed in JSON only.");
  }
  const page = pageIdOf(url.searchParams.get("url"), origin);
  if (page === null) {
    return plain(404, "That is not a link to a story on VizMode.");
  }
  let story;
  try {
    story = await embeddable(storiesOf(env), page);
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return plain(
        503,
        "VizMode's story service did not answer. Try again in a minute.",
      );
    }
    throw error;
  }
  if (story === null) {
    return plain(404, "That link does not play a story.");
  }
  const answer = Response.json(
    oembed(origin, story, {
      maxwidth: limit(url.searchParams.get("maxwidth")),
      maxheight: limit(url.searchParams.get("maxheight")),
    }),
    {
      headers: {
        // Never kept by anyone else: unsharing a story must break its
        // embeds at once, and this answer says anyone may watch it.
        // The edge keeps it a minute, and unsharing purges it.
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
      },
    },
  );
  markEdge(answer.headers, { seconds: PAGE_SECONDS, tags: story.tags });
  return answer;
};
