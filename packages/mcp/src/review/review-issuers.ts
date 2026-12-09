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
 *       removes the organization's record: its registration, and its
 *       proof with whom the code went to; a block stays
 *   GET  /review/issuers/standing?issuer=…    its registration, block and proof
 *   POST /review/issuers/block                {"issuer", "blocked": true|false}
 *       blocks it: its assertions refused, its members' sign-in links
 *       refused, and their sessions on the site ended; or trusts it again
 *   POST /review/issuers/prove                {"issuer", "contact"}
 *       a one-time code for whoever asks to administer the organization's
 *       connection, to enter as the Tenant ID in Claude's auto-connect
 *       setup; its next assertion carrying it proves them (standing)
 *   GET  /review/issuers/members?issuer=…     its accounts, for its proven
 *       admin: {"members": [{personId, email, createdAt, lastUsedAt,
 *       stories, shared}]}
 *   GET  /review/members?email=…              the accounts auto-connect made
 *       for an email: {"members": [{personId, issuer, createdAt}]}
 *   POST /review/members/:personId/delete     deletes one, as its member
 *       or their organization asked: their stories and everything
 *       vizmode-mcp keeps, then their sign-in, then a last sweep, as the
 *       site's Account page does for a person signed in; 409 for an
 *       account that is not auto-connect's, whose person can delete it
 *       themselves
 *   POST /review/members/retention            sets the 180-day retention
 *       alarm of each work account made before there was one: {"set"}
 */

import * as AccountOps from "../account/account-ops.ts";
import type { Env } from "../cloudflare.ts";
import { HttpError, json } from "../util/http.ts";

export const ISSUERS_PATH = "/review/issuers";
export const MEMBERS_PATH = "/review/members";
const RETENTION_PATH = "/review/members/retention";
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
  if (url.pathname === `${ISSUERS_PATH}/standing` && request.method === "GET") {
    return json(
      await asked(
        env.AUTH.issuerStanding(url.searchParams.get("issuer") ?? ""),
      ),
    );
  }
  if (url.pathname === `${ISSUERS_PATH}/block` && request.method === "POST") {
    const body = await bodyOf(request);
    return json(
      await asked(
        env.AUTH.blockIssuer(
          body["issuer"] as string,
          body["blocked"] === true,
        ),
      ),
    );
  }
  if (url.pathname === `${ISSUERS_PATH}/prove` && request.method === "POST") {
    const body = await bodyOf(request);
    return json(
      await asked(
        env.AUTH.proveIssuer(
          body["issuer"] as string,
          body["contact"] as string,
        ),
      ),
    );
  }
  if (url.pathname === `${ISSUERS_PATH}/members` && request.method === "GET") {
    const issuer = url.searchParams.get("issuer") ?? "";
    return json({ members: await asked(AccountOps.membersOf(env, issuer)) });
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
    const done = await AccountOps.deleteMember(env, m[1]!);
    if (!done.deleted) {
      throw new HttpError(done.status, done.problem);
    }
    return json({ deleted: true });
  }
  if (url.pathname === RETENTION_PATH && request.method === "POST") {
    return json({ set: await asked(env.AUTH.keepMembers()) });
  }
  throw new HttpError(404, "no such members path");
}
