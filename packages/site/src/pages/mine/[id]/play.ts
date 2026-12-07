/**
 * One of the person's own stories as a page that plays it whole,
 * sandboxed (media.ts): what the share sheet frames, out of sight, to
 * make the story's video in the person's browser (video.ts).
 */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveMedia } from "../../../media.ts";
import { visitorOf } from "../../../session.ts";

export const prerender = false;

export const GET: APIRoute = async ({ params, request }) => {
  const env = siteEnv();
  const id = params.id ?? "";
  const visitor = await visitorOf(env, request);
  if (visitor === undefined || !/^[\w-]{1,64}$/.test(id)) {
    return new Response("There is no such story among yours.", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return serveMedia(env, { personId: visitor.personId, story: id }, "play");
};
