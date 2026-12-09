/**
 * Whether the signed-in person could take a handle now, as their
 * Account page asks while they type (islands/HandleSetting): its form,
 * then the one index of handles. Only for someone signed in, and never
 * kept by a cache. Saving asks the index again, which has the last
 * word; this only tells the person early.
 */

import type { APIRoute } from "astro";
import type { HandleCheck } from "../../contract/contract.ts";
import { handleProblem } from "../../contract/handles.ts";
import { withoutControls } from "../../contract/naming.ts";
import { siteEnv } from "../../env.ts";
import { visitorOf } from "../../session.ts";
import { ServiceUnavailable, storiesOf } from "../../stories.ts";

export const prerender = false;

const HEADERS = { "cache-control": "private, no-store" };

export const GET: APIRoute = async ({ request, url }) => {
  const env = siteEnv();
  const visitor = await visitorOf(env, request);
  if (visitor === undefined) {
    return Response.json(
      { ok: false, problems: ["Sign in again to change your handle."] },
      { status: 401, headers: HEADERS },
    );
  }
  const name = withoutControls(url.searchParams.get("name") ?? "");
  const form = handleProblem(name);
  if (form !== null) {
    const refused: HandleCheck = { ok: false, problems: [form] };
    return Response.json(refused, { headers: HEADERS });
  }
  try {
    const check = await storiesOf(env).checkHandle(visitor.personId, name);
    return Response.json(check, { headers: HEADERS });
  } catch (error) {
    if (!(error instanceof ServiceUnavailable)) {
      throw error;
    }
    return Response.json(
      {
        ok: false,
        problems: [
          "VizMode's account service did not answer. Try again in a minute.",
        ],
      },
      { status: 503, headers: HEADERS },
    );
  }
};
