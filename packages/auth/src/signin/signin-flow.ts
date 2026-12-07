/**
 * The sign-in flow's parts: where it may return to, which providers it
 * offers, the state that goes through a provider and comes back bound
 * to the browser that sent it, and the session cookie it ends with.
 */

import type { Env } from "../cloudflare.ts";
import type * as Person from "../person/person.ts";
import { isWork } from "../person/person.ts";
import { person } from "../person/person-client.ts";
import { personIdOf } from "../person/person-ops.ts";
import { personOf, SESSION_TTL_MS } from "../session/session.ts";
import {
  handleStandin,
  standinOpen,
  standinSecret,
} from "../standin/standin.ts";
import { clearCookie, hostCookie, readCookie } from "../util/cookies.ts";
import {
  digest,
  pkceChallenge,
  randomToken,
  seal,
  timingSafeEqual,
  unseal,
} from "../util/crypto.ts";
import {
  badReturn,
  canceled,
  expired,
  noReturn,
  notConfigured,
  otherBrowser,
  providerDown,
  providerRefused,
  signedOutBeforeReturning,
  stateUnreadable,
} from "../page/problems.ts";
import { HttpError, redirect } from "../util/http.ts";
import type { FlowState, Provider, Return } from "./signin.ts";
import { exchange, github, google, standin } from "./signin-providers.ts";

/** The signed-in browser's cookie, on the issuer's origin. */
export const SESSION_COOKIE = "__Host-vizmode-session";

/** How long a sign-in may take, from the button to the callback. */
const FLOW_TTL_MS = 10 * 60 * 1000;

/** The binding cookie of one flow, named by it. */
function flowCookie(flow: string): string {
  return `__Host-vizmode-signin-${flow}`;
}

/**
 * Where sign-in may return to, and nowhere else: the authorization
 * endpoint on this origin, carrying the request that sent the browser
 * here; a page of the site's, other than sign-in's own; or
 * vizmode-mcp's /auth/callback, for a viewer, with the PKCE challenge
 * its browser holds the verifier of. Anything else is refused, so a
 * link to sign-in can never send a signed-in browser, or a code, to
 * someone else's page.
 *
 * The site needs no code: it is served on this origin's host (the
 * apex, in production), so it receives this origin's session cookie
 * and asks over RPC whose it is (service.ts).
 */
export function parseReturn(
  env: Env,
  returnTo: string | null,
  challenge: string | null,
): Return {
  let url: URL;
  try {
    url = new URL(returnTo ?? "");
  } catch {
    throw new HttpError(400, noReturn());
  }
  if (url.username !== "" || url.password !== "" || url.hash !== "") {
    throw new HttpError(400, badReturn());
  }
  if (url.origin === env.VIZMODE_ISSUER && url.pathname === "/authorize") {
    return { kind: "authorize", url: url.toString() };
  }
  if (url.origin === env.VIZMODE_SITE_ORIGIN && !authPath(url.pathname)) {
    return { kind: "site", url: url.toString() };
  }
  if (
    url.origin === env.VIZMODE_MCP_ORIGIN &&
    url.pathname === "/auth/callback" &&
    challenge !== null &&
    /^[A-Za-z0-9_-]{43}$/.test(challenge)
  ) {
    return { kind: "viewer", url: url.toString(), challenge };
  }
  throw new HttpError(400, badReturn());
}

/**
 * This Worker's own paths, which a site page's return may not name,
 * so sign-in never returns into sign-in, sign-out or the stand-in.
 */
function authPath(p: string): boolean {
  return /^\/(?:signin|signout|authorize|oauth|standin|\.well-known)(?:\/|$)/.test(
    p,
  );
}

/** The query that carries a Return through sign-in's own pages. */
export function returnQuery(back: Return): string {
  const q = new URLSearchParams({ return_to: back.url });
  if (back.kind === "viewer") {
    q.set("challenge", back.challenge);
  }
  return q.toString();
}

/** The providers configured here, in the order they are offered. */
export async function providers(env: Env, url: URL): Promise<Provider[]> {
  const offered: Provider[] = [];
  const net = (request: Request) => fetch(request);
  const g = google(env, net);
  const h = github(env, net);
  if (g !== undefined) {
    offered.push(g);
  }
  if (h !== undefined) {
    offered.push(h);
  }
  if (standinOpen(env, url)) {
    // Reached in this Worker, through its own handler, as Requests and
    // Responses: the stand-in is a provider on this origin.
    offered.push(
      standin(
        env.VIZMODE_ISSUER,
        (request) => handleStandin(request, env),
        await standinSecret(env),
      ),
    );
  }
  return offered;
}

function authKey(env: Env): string {
  if (env.VIZMODE_AUTH_KEY === undefined || env.VIZMODE_AUTH_KEY === "") {
    throw new HttpError(500, notConfigured("VIZMODE_AUTH_KEY"));
  }
  return env.VIZMODE_AUTH_KEY;
}

function callbackOf(env: Env, provider: Provider): string {
  return `${env.VIZMODE_ISSUER}/signin/${provider.name}/callback`;
}

/**
 * Sends the browser to the provider: PKCE for the provider's code, and
 * the state sealed with the binding cookie's digest, so the callback
 * accepts it only from this browser.
 */
export async function begin(
  env: Env,
  provider: Provider,
  back: Return,
): Promise<Response> {
  const verifier = randomToken(32);
  const binding = randomToken(32);
  const flow = randomToken(9);
  const state: FlowState = {
    provider: provider.name,
    verifier,
    back,
    flow,
    binding: await digest(binding),
    began: Date.now(),
  };
  const to = new URL(provider.authorizeEndpoint);
  const params: Record<string, string> = {
    response_type: "code",
    client_id: provider.clientId,
    redirect_uri: callbackOf(env, provider),
    scope: provider.scope,
    state: await seal(authKey(env), "signin-state", state),
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: "S256",
    ...provider.authorizeParams,
  };
  for (const [k, v] of Object.entries(params)) {
    to.searchParams.set(k, v);
  }
  const headers = new Headers();
  headers.append(
    "set-cookie",
    hostCookie(flowCookie(flow), binding, { maxAge: FLOW_TTL_MS / 1000 }),
  );
  return redirect(to.toString(), headers);
}

/**
 * The provider sent the browser back: the person it vouches for, and
 * where to go next. The state must open with our key, name this
 * provider, be fresh, and match the binding cookie of the browser
 * presenting it; the cookie is cleared whatever happens.
 */
export async function finish(
  env: Env,
  request: Request,
  provider: Provider,
): Promise<{ profile: Person.Profile; back: Return; headers: Headers }> {
  const url = new URL(request.url);
  const state = await unseal<FlowState>(
    authKey(env),
    "signin-state",
    url.searchParams.get("state") ?? "",
  );
  if (state === undefined || state.provider !== provider.name) {
    throw new HttpError(400, stateUnreadable());
  }
  const headers = new Headers();
  headers.append("set-cookie", clearCookie(flowCookie(state.flow)));
  const binding = readCookie(request, flowCookie(state.flow));
  if (
    binding === undefined ||
    !(await timingSafeEqual(await digest(binding), state.binding))
  ) {
    // No way to start again from here: the page that would offer it is
    // in a browser that did not begin this sign-in.
    throw new HttpError(400, otherBrowser());
  }
  // Checked again on the way out, though it was checked on the way in
  // and sealed since: the configuration may have changed between.
  const back = parseReturn(
    env,
    state.back.url,
    state.back.kind === "viewer" ? state.back.challenge : null,
  );
  if (Date.now() - state.began > FLOW_TTL_MS) {
    throw new HttpError(400, expired()).withAction({
      href: `/signin?${returnQuery(back)}`,
      label: "Start again",
    });
  }
  // From here on, every page that stops this sign-in offers to start it
  // again, for the same place: `back` has just been checked.
  const again = { href: `/signin?${returnQuery(back)}`, label: "Start again" };
  try {
    const error = url.searchParams.get("error");
    if (error !== null) {
      throw new HttpError(
        403,
        error === "access_denied"
          ? canceled(provider.label)
          : providerRefused(provider.label),
      );
    }
    const code = url.searchParams.get("code");
    if (code === null || code === "") {
      throw new HttpError(400, providerRefused(provider.label));
    }
    const tokens = await exchange(
      provider,
      code,
      callbackOf(env, provider),
      state.verifier,
    );
    return { profile: await provider.profile(tokens), back, headers };
  } catch (e) {
    if (e instanceof HttpError) {
      throw e.withAction(again);
    }
    // The provider was not reached, or timed out.
    console.error(`vizmode-auth: ${provider.name}: ${String(e)}`);
    throw new HttpError(502, providerDown(provider.label)).withAction(again);
  }
}

/**
 * Signs the person in here: their object, and this browser's cookie.
 * Whatever session the browser held before is ended, a work account's
 * included: one account per browser.
 */
export async function signIn(
  env: Env,
  request: Request,
  profile: Person.Profile,
  headers: Headers,
): Promise<string> {
  const personId = await personIdOf(profile.provider, profile.subject);
  await endPrevious(env, request);
  const issued = await person(env, { personId }).signIn(
    { personId, ...profile },
    env.VIZMODE_ISSUER,
  );
  headers.append(
    "set-cookie",
    hostCookie(SESSION_COOKIE, issued.token, {
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    }),
  );
  return issued.token;
}

/** Ends the session the browser's cookie holds here, if any. */
export async function endPrevious(env: Env, request: Request): Promise<void> {
  const token = readCookie(request, SESSION_COOKIE);
  const personId = token === undefined ? undefined : personOf(token);
  if (token !== undefined && personId !== undefined) {
    await person(env, { personId }).endSession(token);
  }
}

/** The session this browser holds here, whoever's, with its token. */
export async function sessionOf(
  env: Env,
  request: Request,
): Promise<
  { person: Person.Val; token: string; expiresAt: number } | undefined
> {
  const token = readCookie(request, SESSION_COOKIE);
  const personId = token === undefined ? undefined : personOf(token);
  if (token === undefined || personId === undefined) {
    return undefined;
  }
  const found = await person(env, { personId }).visit(
    token,
    env.VIZMODE_ISSUER,
  );
  return found === null
    ? undefined
    : { person: found.person, token, expiresAt: found.expiresAt };
}

/**
 * The person this browser is signed in as here, with its token, for
 * what a session may do beyond the site: approve an app at /authorize,
 * hand sign-in to a viewer, skip sign-in's chooser. A work account's
 * session counts as signed out for all of it, so a browser a sign-in
 * link opened can never connect another assistant as the member, whose
 * grant would outlive their membership.
 */
export async function signedIn(
  env: Env,
  request: Request,
): Promise<{ person: Person.Val; token: string } | undefined> {
  const found = await sessionOf(env, request);
  return found === undefined || isWork(found.person)
    ? undefined
    : { person: found.person, token: found.token };
}

/**
 * Goes where sign-in was asked to return: the authorization request,
 * or the viewer's callback with a code for its browser.
 */
export async function continueTo(
  env: Env,
  back: Return,
  token: string,
  headers = new Headers(),
): Promise<Response> {
  if (back.kind === "authorize" || back.kind === "site") {
    return redirect(back.url, headers);
  }
  const personId = personOf(token);
  const code =
    personId === undefined
      ? null
      : await person(env, { personId }).handoff(
          token,
          env.VIZMODE_MCP_ORIGIN,
          env.VIZMODE_ISSUER,
          back.challenge,
        );
  if (code === null) {
    throw new HttpError(400, signedOutBeforeReturning());
  }
  const to = new URL(back.url);
  to.searchParams.set("code", code);
  return redirect(to.toString(), headers);
}
