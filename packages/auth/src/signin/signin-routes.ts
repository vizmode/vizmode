/**
 * Sign-in's pages:
 *
 *   GET  /signin?return_to=…                 the providers, or straight on
 *                                            for a browser signed in already
 *   GET  /signin/:provider?return_to=…       to the provider
 *   GET  /signin/:provider/callback?code=…   back from it: signed in
 *   GET  /signin/assets/…                    the pages' fonts and drawings
 *   GET  /signin/claude?code=…, POST         a work account's sign-in link
 *                                            from Claude (signin-work.ts)
 *   POST /signout                            signed out
 *
 * `return_to` is the authorization request that needs a signed-in
 * person, a page of the site's, or a viewer's callback with its
 * `challenge` (signin-flow.ts).
 */

import type { Env } from "../cloudflare.ts";
import { authorizationServer } from "../oauth/oauth.ts";
import { isAsset, serveAsset } from "../page/page-assets.ts";
import { problemPage } from "../page/problem-page.ts";
import {
  noProviders,
  notFound,
  notFromHere,
  unknownProvider,
} from "../page/problems.ts";
import { person } from "../person/person-client.ts";
import { personOf } from "../session/session.ts";
import { clearCookie, readCookie } from "../util/cookies.ts";
import { HttpError, redirect } from "../util/http.ts";
import { limited } from "../util/limits.ts";
import { postedFrom } from "../util/origin.ts";
import type { Return } from "./signin.ts";
import {
  SESSION_COOKIE,
  begin,
  continueTo,
  finish,
  parseReturn,
  providers,
  returnQuery,
  sessionOf,
  signIn,
} from "./signin-flow.ts";
import type { Purpose } from "./signin-pages.ts";
import { signedOutPage, signinPage } from "./signin-pages.ts";
import { WORK_PATH, handleWorkSignin } from "./signin-work.ts";
import { isWork } from "../person/person.ts";

export async function handleSignin(
  request: Request,
  env: Env,
): Promise<Response> {
  const url = new URL(request.url);
  const p = url.pathname;
  if (isAsset(p)) {
    return serveAsset(request, p);
  }
  if (p === "/signout" && request.method === "POST") {
    return signOut(request, env);
  }
  if (p === WORK_PATH) {
    return handleWorkSignin(request, env);
  }
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }
  const back = () =>
    parseReturn(
      env,
      url.searchParams.get("return_to"),
      url.searchParams.get("challenge"),
    );
  if (p === "/signin") {
    return chooser(request, env, url, back());
  }
  const m = /^\/signin\/([a-z]+)(\/callback)?$/.exec(p);
  if (m === null) {
    return problemPage(404, notFound());
  }
  await limited(env.SIGNIN_LIMIT, request);
  const provider = (await providers(env, url)).find((x) => x.name === m[1]);
  if (provider === undefined) {
    throw new HttpError(404, unknownProvider());
  }
  if (m[2] === undefined) {
    return begin(env, provider, back());
  }
  const done = await finish(env, request, provider);
  const token = await signIn(env, request, done.profile, done.headers);
  return continueTo(env, done.back, token, done.headers);
}

async function chooser(
  request: Request,
  env: Env,
  url: URL,
  back: Return,
): Promise<Response> {
  const now = await sessionOf(env, request);
  if (now !== undefined && !isWork(now.person)) {
    return continueTo(env, back, now.token);
  }
  // A work account's session is signed out here (signedIn), except on
  // the site's own pages, which never send it to sign-in.
  if (now !== undefined && back.kind === "site") {
    return continueTo(env, back, now.token);
  }
  const offered = await providers(env, url);
  if (offered.length === 0) {
    throw new HttpError(503, noProviders());
  }
  // Limited as /authorize is, since naming the app may fetch its
  // metadata document.
  await limited(env.SIGNIN_LIMIT, request);
  const q = returnQuery(back);
  return signinPage(
    offered.map((o) => ({
      name: o.name,
      label: o.label,
      href: `/signin/${o.name}?${q}`,
    })),
    await purposeOf(env, back),
    now?.person,
  );
}

/**
 * What sign-in is for: the app whose authorization request sent the
 * browser here, named as the consent page will name it, or a viewer's
 * stories. A request that no longer parses names nothing here; the
 * authorization endpoint says what is wrong with it once signed in.
 */
async function purposeOf(env: Env, back: Return): Promise<Purpose> {
  if (back.kind === "viewer") {
    return { kind: "stories" };
  }
  if (back.kind === "site") {
    return { kind: "site" };
  }
  try {
    const oauth = authorizationServer(env).getOAuthApi(env);
    const asked = await oauth.parseAuthRequest(new Request(back.url));
    const d = await oauth.describeConsent(asked);
    return {
      kind: "connect",
      client: d.clientName,
      ...(d.clientDomain === undefined ? {} : { domain: d.clientDomain }),
    };
  } catch {
    return { kind: "connect-unknown" };
  }
}

/**
 * Ends this browser's session here. A post, from a page of this
 * origin's or the site's (Sign out, and consent's Switch), so another
 * site cannot sign a person out with a link or a form: the session
 * cookie is SameSite=Lax, so another site's form would arrive without
 * it and end nothing on the server, but the answer's cleared cookie
 * would still sign the browser out.
 */
async function signOut(request: Request, env: Env): Promise<Response> {
  if (!postedFrom(request, [env.VIZMODE_ISSUER, env.VIZMODE_SITE_ORIGIN])) {
    throw new HttpError(403, notFromHere());
  }
  const token = readCookie(request, SESSION_COOKIE);
  const personId = token === undefined ? undefined : personOf(token);
  if (token !== undefined && personId !== undefined) {
    await person(env, { personId }).endSession(token);
  }
  const headers = new Headers();
  headers.append("set-cookie", clearCookie(SESSION_COOKIE));
  const form = await request.formData();
  const returnTo = form.get("return_to");
  if (typeof returnTo === "string" && returnTo !== "") {
    const back = parseReturn(env, returnTo, null);
    // The site's Sign out goes back to the site, signed out; consent's
    // "Use another account" goes back to sign-in, to choose another
    // account for the same request.
    return back.kind === "site"
      ? redirect(back.url, headers)
      : redirect(`/signin?${returnQuery(back)}`, headers);
  }
  return signedOutPage(headers);
}
