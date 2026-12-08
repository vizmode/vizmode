/**
 * A work account's way onto the site: the sign-in link its in-chat
 * view opens, made by vizmode-mcp's scene_view_site_link through
 * AuthRpc's siteLink (PLAN.md, "Work accounts on the website").
 *
 *   GET  /signin/claude?code=…   the card that asks before signing in
 *   POST /signin/claude          Continue: the code spent, the session set
 *
 * Reading the link spends nothing, so a chat's or a mail scanner's
 * preview of it leaves it working, and only Continue, a post from the
 * card itself, signs the browser in, so no other site can sign it in
 * to an account that isn't the person's (login CSRF). The card is also
 * where a forwarded link is warned of, and where a browser signed in
 * as someone else is told it will leave that account. A browser signed
 * in to the same work account already goes straight on, spending
 * nothing. Where the link leads was fixed when it was made.
 *
 * The session is the issuer's ordinary cookie, ending 8 hours after
 * the assertion that vouched for the member when the link was made
 * (session-ops.ts). It is the site's alone: /authorize and the
 * viewer's handoff treat it as signed out (signin-flow.ts's signedIn).
 */

import type { Env } from "../cloudflare.ts";
import { issuer as issuerStub } from "../issuer/issuer-client.ts";
import {
  notFromCard,
  organizationBlocked,
  siteLinkExpired,
  siteLinkUnknown,
  siteLinkUsed,
  workAccountGone,
} from "../page/problems.ts";
import type * as Person from "../person/person.ts";
import { issuerOf } from "../person/person.ts";
import { person } from "../person/person-client.ts";
import { personOf } from "../session/session.ts";
import { hostCookie } from "../util/cookies.ts";
import { HttpError, redirect } from "../util/http.ts";
import { limited } from "../util/limits.ts";
import { SESSION_COOKIE, endPrevious, sessionOf } from "./signin-flow.ts";
import { workCardPage } from "./signin-pages.ts";

export const WORK_PATH = "/signin/claude";

export async function handleWorkSignin(
  request: Request,
  env: Env,
): Promise<Response> {
  await limited(env.SIGNIN_LIMIT, request);
  if (request.method === "GET") {
    return card(request, env);
  }
  if (request.method === "POST") {
    return proceed(request, env);
  }
  return new Response("Method not allowed", { status: 405 });
}

/** The code a request carries, if it has a code's form. */
function codeOf(given: unknown): string | undefined {
  return typeof given === "string" && personOf(given) !== undefined
    ? given
    : undefined;
}

/** Whether VizMode blocked the issuer whose assertions made the person. */
async function blocked(env: Env, who: Person.Val): Promise<boolean> {
  const iss = issuerOf(who);
  return (
    iss !== null && (await issuerStub(env, { issuer: iss }).isBlocked(iss))
  );
}

/** The organization's name, where the maintainer registered its issuer. */
async function organizationOf(
  env: Env,
  who: Person.Val,
): Promise<string | null> {
  const iss = issuerOf(who);
  return iss === null
    ? null
    : ((await issuerStub(env, { issuer: iss }).registration(iss))?.name ??
        null);
}

/** Where a link leads, on the site. */
function onSite(env: Env, destination: string): string {
  return new URL(destination, env.VIZMODE_SITE_ORIGIN).toString();
}

async function card(request: Request, env: Env): Promise<Response> {
  const code = codeOf(new URL(request.url).searchParams.get("code"));
  if (code === undefined) {
    throw new HttpError(400, siteLinkUnknown());
  }
  const stub = person(env, { personId: personOf(code)! });
  const link = await stub.siteLinkView(code);
  if (link.state !== "ready") {
    throw await refusal(stub, link.state);
  }
  if (await blocked(env, link.person)) {
    throw new HttpError(403, organizationBlocked());
  }
  const now = await sessionOf(env, request);
  if (now?.person.personId === link.person.personId) {
    // Signed in to this account here already: straight on, and the
    // link stays unspent, so a preview that ran with this browser's
    // cookies can never spend it twice.
    return redirect(onSite(env, link.destination));
  }
  return workCardPage({
    person: link.person,
    organization: await organizationOf(env, link.person),
    other: now?.person ?? null,
    code,
    site: env.VIZMODE_SITE_ORIGIN,
  });
}

/**
 * A post that came from a page of this origin: its Origin is the
 * issuer's, or, where a browser sends none, Sec-Fetch-Site says so.
 */
function fromCard(request: Request, env: Env): boolean {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin !== null && origin !== "null") {
    return (
      origin === new URL(env.VIZMODE_ISSUER).origin &&
      (site === null || site === "same-origin")
    );
  }
  return site === "same-origin";
}

async function proceed(request: Request, env: Env): Promise<Response> {
  if (!fromCard(request, env)) {
    throw new HttpError(403, notFromCard());
  }
  const code = codeOf((await request.formData()).get("code"));
  if (code === undefined) {
    throw new HttpError(400, siteLinkUnknown());
  }
  const stub = person(env, { personId: personOf(code)! });
  const link = await stub.siteLinkView(code);
  if (link.state === "ready" && (await blocked(env, link.person))) {
    throw new HttpError(403, organizationBlocked());
  }
  const spent = await stub.redeemSiteLink(code, env.VIZMODE_ISSUER);
  if (!spent.ok) {
    throw await refusal(stub, spent.reason);
  }
  // One account per browser: whoever this browser was signed in as
  // here is signed out, on the server as well as in the cookie.
  await endPrevious(env, request);
  const headers = new Headers();
  headers.append(
    "set-cookie",
    hostCookie(SESSION_COOKIE, spent.issued.token, {
      maxAge: Math.max(
        1,
        Math.floor((spent.issued.expiresAt - Date.now()) / 1000),
      ),
    }),
  );
  console.log("vizmode-auth: a work account opened the site from Claude");
  const to = redirect(onSite(env, spent.destination), headers);
  // A form's answer: the browser goes on with a GET.
  return new Response(null, { status: 303, headers: to.headers });
}

/**
 * Why a link opens nothing, as its page says: used, expired, or not
 * found, which for a link whose account is gone says so.
 */
async function refusal(
  stub: ReturnType<typeof person>,
  reason: "used" | "expired" | "unknown",
): Promise<HttpError> {
  switch (reason) {
    case "used":
      return new HttpError(400, siteLinkUsed());
    case "expired":
      return new HttpError(400, siteLinkExpired());
    case "unknown":
      return (await stub.exists())
        ? new HttpError(400, siteLinkUnknown())
        : new HttpError(410, workAccountGone());
  }
}
