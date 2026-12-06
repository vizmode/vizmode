/**
 * Sign-in's pages:
 *
 *   GET  /signin?return_to=…                 the providers, or straight on
 *                                            for a browser signed in already
 *   GET  /signin/:provider?return_to=…       to the provider
 *   GET  /signin/:provider/callback?code=…   back from it: signed in
 *   POST /signout                            signed out
 *
 * `return_to` is the authorization request that needs a signed-in
 * person, or a viewer's callback with its `challenge` (signin-flow.ts).
 */

import type { Env } from "../cloudflare.ts";
import { person } from "../person/person-client.ts";
import { personOf } from "../session/session.ts";
import { clearCookie, readCookie } from "../util/cookies.ts";
import { HttpError, escapeHtml, page, redirect } from "../util/http.ts";
import { limited } from "../util/limits.ts";
import {
  SESSION_COOKIE,
  begin,
  continueTo,
  finish,
  parseReturn,
  providers,
  returnQuery,
  signIn,
  signedIn,
} from "./signin-flow.ts";

export async function handleSignin(
  request: Request,
  env: Env,
): Promise<Response> {
  const url = new URL(request.url);
  const p = url.pathname;
  if (p === "/signout" && request.method === "POST") {
    return signOut(request, env);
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
    return new Response("Not found", { status: 404 });
  }
  await limited(env.SIGNIN_LIMIT, request);
  const provider = (await providers(env, url)).find((x) => x.name === m[1]);
  if (provider === undefined) {
    throw new HttpError(404, "That way of signing in is not offered here.");
  }
  if (m[2] === undefined) {
    return begin(env, provider, back());
  }
  const done = await finish(env, request, provider);
  const token = await signIn(env, done.profile, done.headers);
  return continueTo(env, done.back, token, done.headers);
}

async function chooser(
  request: Request,
  env: Env,
  url: URL,
  back: ReturnType<typeof parseReturn>,
): Promise<Response> {
  const now = await signedIn(env, request);
  if (now !== undefined) {
    return continueTo(env, back, now.token);
  }
  const offered = await providers(env, url);
  if (offered.length === 0) {
    throw new HttpError(
      503,
      "No way of signing in is configured here yet (README.md says how).",
    );
  }
  const q = returnQuery(back);
  return page(
    "Sign in to VizMode",
    `<p>VizMode keeps your explainers under your account.</p>
<ul class="providers">
${offered
  .map(
    (o) =>
      `<li><a class="button" href="/signin/${o.name}?${escapeHtml(q)}">Continue with ${escapeHtml(o.label)}</a></li>`,
  )
  .join("\n")}
</ul>`,
  );
}

/**
 * Ends this browser's session here. A post, so another site cannot
 * sign a person out with a link; the session cookie is SameSite=Lax,
 * so another site's form arrives without it and ends nothing.
 */
async function signOut(request: Request, env: Env): Promise<Response> {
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
    // Back to sign-in, to choose another account for the same request.
    const back = parseReturn(env, returnTo, null);
    return redirect(`/signin?${returnQuery(back)}`, headers);
  }
  return page(
    "Signed out",
    "<p>You are signed out of VizMode.</p>",
    200,
    headers,
  );
}
