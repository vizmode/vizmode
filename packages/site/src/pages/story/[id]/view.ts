/**
 * That a story started playing here, as the player around it says once
 * it is first played (islands/StoryPlayer, the embed page): a view, for
 * the story service to count once per browser a day (the contract's
 * view). What is passed on is the browser's address and user agent,
 * which the service turns into a digest it keeps only for the day,
 * with whoever is signed in, so an author's own plays don't count.
 *
 * Only from this site's own pages, as every post here is (account.ts's
 * fromThisSite): another site's page can't count views for a story.
 * The answer is the same whether it counted or not, and never cached.
 * A flood from one address is slowed at the edge (limits.ts) before it
 * reaches here.
 */

import type { APIRoute } from "astro";
import { fromThisSite } from "../../../account.ts";
import { siteEnv } from "../../../env.ts";
import { visitorOf } from "../../../session.ts";
import { ServiceUnavailable, storiesOf } from "../../../stories.ts";
import { isPageId } from "../../../story-paths.ts";

export const prerender = false;

const DONE = { status: 204, headers: { "cache-control": "no-store" } };

export const POST: APIRoute = async ({ request, params }) => {
  const env = siteEnv();
  if (!fromThisSite(request, env)) {
    return new Response("Cross-site posts are not accepted here.", {
      status: 403,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  const id = params.id ?? "";
  if (!isPageId(id)) {
    return new Response(null, DONE);
  }
  const visitor = await visitorOf(env, request);
  try {
    await storiesOf(env).view(
      id,
      {
        address: request.headers.get("cf-connecting-ip") ?? "",
        agent: request.headers.get("user-agent") ?? "",
      },
      visitor?.personId ?? null,
    );
  } catch (error) {
    // A view not counted is no reason to trouble anyone watching.
    if (!(error instanceof ServiceUnavailable)) {
      throw error;
    }
  }
  return new Response(null, DONE);
};
