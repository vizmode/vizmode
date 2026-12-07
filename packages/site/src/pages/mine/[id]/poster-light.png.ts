/** One of the signed-in person's stories' posters, for a light page; theirs alone. */

import type { APIRoute } from "astro";
import { siteEnv } from "../../../env.ts";
import { serveMedia } from "../../../media.ts";
import { visitorOf } from "../../../session.ts";

export const prerender = false;

export const GET: APIRoute = async ({ params, request }) => {
  const env = siteEnv();
  const visitor = await visitorOf(env, request);
  if (visitor === undefined) {
    return new Response("Sign in to see your stories.", { status: 401 });
  }
  return serveMedia(
    env,
    { personId: visitor.personId, story: params.id ?? "" },
    "poster-light",
  );
};
