/**
 * The signed-in person's vote on a story (islands/StoryVote): a form
 * post of `vote` (up, down, or none, which takes theirs back),
 * answered as JSON (the contract's VoteOutcome) with the vote as it
 * now stands, or why not.
 *
 * Only from this site's own pages (account.ts's fromThisSite), and the
 * session cookie is SameSite=Lax, so another site can't vote as anyone.
 * Signed out, it is refused with 401 and where to sign in. The story
 * service decides the rest: one vote per person per story, only on a
 * story they may see that is not theirs, at a limited rate.
 */

import type { APIRoute } from "astro";
import { fromThisSite } from "../../../account.ts";
import type { VoteOutcome } from "../../../contract/contract.ts";
import { isVote } from "../../../contract/contract.ts";
import { siteEnv } from "../../../env.ts";
import { signInUrl, visitorOf } from "../../../session.ts";
import { ServiceUnavailable, storiesOf } from "../../../stories.ts";
import { isPageId, storyPath } from "../../../story-paths.ts";

export const prerender = false;

const HEADERS = { "cache-control": "no-store" };

/** A refusal, with the sign-in page to go to where that is the cure. */
type Answer = VoteOutcome | (VoteOutcome & { readonly signIn: string });

function answer(body: Answer, status = 200): Response {
  return Response.json(body, { status, headers: HEADERS });
}

export const POST: APIRoute = async ({ request, params }) => {
  const env = siteEnv();
  if (!fromThisSite(request, env)) {
    return new Response("Cross-site posts are not accepted here.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", ...HEADERS },
    });
  }
  const id = params.id ?? "";
  if (!isPageId(id)) {
    return answer(
      { ok: false, problems: ["There is no such story to vote on."] },
      404,
    );
  }
  const visitor = await visitorOf(env, request);
  if (visitor === undefined) {
    return answer(
      {
        ok: false,
        problems: ["Sign in to vote."],
        signIn: signInUrl(env, storyPath(id)),
      },
      401,
    );
  }
  let given: FormDataEntryValue | null = null;
  try {
    given = (await request.formData()).get("vote");
  } catch {
    // An unreadable body asks for nothing: refused below.
  }
  const vote = given === "none" ? null : isVote(given) ? given : undefined;
  if (vote === undefined) {
    return answer(
      { ok: false, problems: ["Vote up, or down, or take your vote back."] },
      400,
    );
  }
  try {
    return answer(await storiesOf(env).vote(visitor.personId, id, vote));
  } catch (error) {
    if (!(error instanceof ServiceUnavailable)) {
      throw error;
    }
    return answer(
      {
        ok: false,
        problems: [
          "VizMode's story service did not answer. Try again in a minute.",
        ],
      },
      503,
    );
  }
};
