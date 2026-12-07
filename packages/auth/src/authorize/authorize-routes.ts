/**
 * The authorization endpoint, the one part of the authorization server
 * that is ours, since it is where a person signs in and consents:
 *
 *   GET  /authorize   the client's request, checked by the library;
 *                     sign-in first if this browser is not signed in;
 *                     then the consent page, unless this person
 *                     approved this client for this much before
 *   POST /authorize   Allow or Deny, from that page
 *
 * The consent page is the library's safe one in shape (consent.ts):
 * its handle works once, in the browser that opened it, and the
 * request it approves comes from storage, never from the form.
 */

import type {
  AuthRequest,
  OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import {
  AuthorizationError,
  CimdFetchError,
} from "@cloudflare/workers-oauth-provider";
import type { Env } from "../cloudflare.ts";
import { SCOPE, SCOPES, authorizationServer } from "../oauth/oauth.ts";
import type * as Person from "../person/person.ts";
import { returnQuery, signedIn } from "../signin/signin-flow.ts";
import {
  badClientRequest,
  clientUnverifiable,
  consentStale,
  signedOutBeforeChoosing,
} from "../page/problems.ts";
import { HttpError, redirect } from "../util/http.ts";
import { consentPage } from "./consent.ts";

/**
 * What a grant carries to vizmode-mcp, in every token's props: the
 * person, whose studio the token opens.
 */
export interface GrantProps {
  readonly personId: string;
  /**
   * When the person's account was made (Person.Val's createdAt), so a
   * grant stands only for the account it was made for, and not for one
   * made again by the same sign-in after the first was deleted
   * (oauth/oauth-grants.ts). Absent from grants made before it was kept.
   */
  readonly since?: number;
}

export async function handleAuthorize(
  request: Request,
  env: Env,
): Promise<Response> {
  const oauth = authorizationServer(env).getOAuthApi(env);
  try {
    if (request.method === "GET") {
      return await show(request, env, oauth);
    }
    if (request.method === "POST") {
      return await decide(request, env, oauth);
    }
    return new Response("Method not allowed", { status: 405 });
  } catch (error) {
    // Redirected to the client only once the library has checked the
    // client and its exact redirect URI; anything else is shown here.
    if (
      error instanceof AuthorizationError &&
      error.redirectTo !== undefined &&
      error.redirectTo !== ""
    ) {
      return redirect(error.redirectTo);
    }
    if (error instanceof AuthorizationError) {
      throw new HttpError(400, badClientRequest(error.description));
    }
    if (error instanceof CimdFetchError) {
      console.warn(
        `vizmode-auth: CIMD: ${error.reason}: ${error.detail ?? ""}`,
      );
      throw new HttpError(400, clientUnverifiable(clientHost(request)));
    }
    throw error;
  }
}

/**
 * What a person grants: VizMode's one scope always, since the resource
 * needs it and a client that asked for nothing means it, and a refresh
 * token if the client asked for one. Scopes this server does not know
 * are not granted.
 */
export function granted(requested: readonly string[]): string[] {
  return SCOPES.filter((s) => s === SCOPE || requested.includes(s));
}

function remember(env: Env, person: Person.Val) {
  const secret = env.VIZMODE_CONSENT_SECRET;
  return secret === undefined || secret.length < 32
    ? undefined
    : { secret, subject: person.personId };
}

async function show(
  request: Request,
  env: Env,
  oauth: OAuthHelpers,
): Promise<Response> {
  const asked = await oauth.parseAuthRequest(request);
  const me = await signedIn(env, request);
  if (me === undefined) {
    return redirect(
      `/signin?${returnQuery({ kind: "authorize", url: request.url })}`,
    );
  }
  const kept = remember(env, me.person);
  if (
    kept !== undefined &&
    (await oauth.isConsentRemembered(request, asked, kept))
  ) {
    return complete(oauth, asked, me.person, new Headers());
  }
  // Described first: a client that fails to resolve leaves nothing stored.
  const details = await oauth.describeConsent(asked);
  const consent = await oauth.beginConsent(asked);
  return consentPage({
    details,
    handle: consent.handle,
    headers: consent.headers,
    person: me.person,
    scopes: granted(asked.scope),
    returnTo: request.url,
  });
}

async function decide(
  request: Request,
  env: Env,
  oauth: OAuthHelpers,
): Promise<Response> {
  const form = await request.clone().formData();
  const given = form.get("handle");
  const handle = typeof given === "string" ? given : "";
  const me = await signedIn(env, request);
  if (me === undefined) {
    throw new HttpError(400, signedOutBeforeChoosing());
  }
  try {
    if (form.get("decision") !== "approve") {
      const denied = await oauth.denyConsent(request, handle);
      return redirect(denied.redirectTo, denied.headers);
    }
    const kept = remember(env, me.person);
    const approved = await oauth.approveConsent(
      request,
      handle,
      kept === undefined ? {} : { remember: kept },
    );
    return await complete(oauth, approved.request, me.person, approved.headers);
  } catch (error) {
    // A handle that was used, ran out, or is another browser's: the
    // page was stale, which is no fault of the client's.
    if (
      error instanceof AuthorizationError &&
      (error.redirectTo === undefined || error.redirectTo === "")
    ) {
      throw new HttpError(400, consentStale());
    }
    throw error;
  }
}

/**
 * The host of a metadata-document client's id, the URL whose document
 * did not load, to name it on the page; nothing for any other client.
 */
function clientHost(request: Request): string | undefined {
  const id = new URL(request.url).searchParams.get("client_id");
  try {
    const url = new URL(id ?? "");
    return url.protocol === "https:" ? url.hostname : undefined;
  } catch {
    return undefined;
  }
}

/** Issues the grant, its code sent back to the client's redirect URI. */
async function complete(
  oauth: OAuthHelpers,
  asked: AuthRequest,
  person: Person.Val,
  headers: Headers,
): Promise<Response> {
  const props: GrantProps = {
    personId: person.personId,
    since: person.createdAt,
  };
  const { redirectTo } = await oauth.completeAuthorization({
    request: asked,
    userId: person.personId,
    // Stored unencrypted beside the grant, so nothing personal.
    metadata: {},
    scope: granted(asked.scope),
    props,
  });
  return redirect(redirectTo, headers);
}
