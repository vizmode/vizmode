/**
 * Auto-connect's maintainer routes (vizmode-auth's ema/), under the
 * same token as the rest of /review/ (review-api.ts):
 *
 *   GET  /review/issuers                      every issuer registered
 *   POST /review/issuers                      {"issuer", "name", "tenant"?}
 *       registers an organization's identity provider's issuer, whose
 *       members' assertions are then trusted; or a Claude issuer, to
 *       name it or require the tenant ID its admin entered. Claude's
 *       issuers are trusted without one.
 *   POST /review/issuers/remove               {"issuer"}
 *   GET  /review/members?email=…              the accounts auto-connect made
 *       for an email: {"members": [{personId, issuer, createdAt}]}
 *   POST /review/members/:personId/delete     deletes one, as its member
 *       asked: their stories and everything vizmode-mcp keeps, then
 *       their sign-in, then a last sweep, as the site's Account page
 *       does for a person signed in; 409 for an account that is not
 *       auto-connect's, whose person can delete it themselves.
 */

import * as AccountOps from "../account/account-ops.ts";
import type { Env } from "../cloudflare.ts";
import { HttpError, json } from "../util/http.ts";

export const ISSUERS_PATH = "/review/issuers";
export const MEMBERS_PATH = "/review/members";
const DELETE_PATH = /^\/review\/members\/([0-9a-f]{32})\/delete$/;

/**
 * vizmode-auth's answer, or its refusal of what the maintainer sent,
 * as a 400 with its words: an RPC error keeps its message.
 */
async function asked<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    throw new HttpError(
      400,
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) {
    throw new HttpError(400, "a JSON object");
  }
  return body as Record<string, unknown>;
}

export async function issuersRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  if (url.pathname === ISSUERS_PATH && request.method === "GET") {
    return json({ issuers: await asked(env.AUTH.listIssuers()) });
  }
  if (url.pathname === ISSUERS_PATH && request.method === "POST") {
    const body = await bodyOf(request);
    return json(
      await asked(
        env.AUTH.registerIssuer({
          issuer: body["issuer"] as string,
          name: body["name"] as string,
          tenant: (body["tenant"] ?? null) as string | null,
        }),
      ),
    );
  }
  if (url.pathname === `${ISSUERS_PATH}/remove` && request.method === "POST") {
    const issuer = (await bodyOf(request))["issuer"];
    if (typeof issuer !== "string") {
      throw new HttpError(400, "issuer: the issuer URL, exactly as registered");
    }
    return json({ removed: await asked(env.AUTH.removeIssuer(issuer)) });
  }
  throw new HttpError(404, "no such issuers path");
}

export async function membersRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  if (url.pathname === MEMBERS_PATH && request.method === "GET") {
    const email = url.searchParams.get("email") ?? "";
    return json({ members: await asked(env.AUTH.membersByEmail(email)) });
  }
  const m = DELETE_PATH.exec(url.pathname);
  if (m !== null && request.method === "POST") {
    const personId = m[1]!;
    if (!(await env.AUTH.isMemberAccount(personId))) {
      throw new HttpError(
        409,
        "not an account auto-connect made; its person deletes it on their Account page",
      );
    }
    const first = await AccountOps.deleteAccount(env, personId);
    if (!first.ok) {
      return json(first, 503);
    }
    if (!(await env.AUTH.closeMemberAccount(personId))) {
      throw new HttpError(503, "the sign-in was not deleted; run it again");
    }
    const after = await AccountOps.deleteAccount(env, personId);
    return json(after.ok ? { deleted: true } : after, after.ok ? 200 : 503);
  }
  throw new HttpError(404, "no such members path");
}
