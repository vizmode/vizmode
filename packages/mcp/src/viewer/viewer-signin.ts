/**
 * A viewer's sign-in. The viewer's pages are this origin's, and sign-in
 * is vizmode-auth's, on another, so a browser signs in there and is
 * handed back here with a code, which only it can redeem:
 *
 *   1. A page asked for without a viewer cookie sends the browser to
 *      the issuer's /signin, returning to /auth/callback here, with the
 *      S256 challenge of a verifier it keeps in a cookie of this flow's.
 *   2. vizmode-auth signs the person in (or finds them signed in) and
 *      sends the browser back with a code, good once, for a minute.
 *   3. /auth/callback redeems the code with the verifier, over RPC, for
 *      a session of this origin's, and sets its cookie.
 *
 * So a code intercepted on its way back is useless without the cookie,
 * and another site cannot sign a browser in here as someone else.
 */

import type { Env } from "../cloudflare.ts";
import { clearCookie, hostCookie, readCookie } from "../util/cookies.ts";
import { HttpError } from "../util/http.ts";
import { localPath } from "../util/paths.ts";

/** The signed-in viewer's cookie on this origin. */
export const VIEWER_COOKIE = "__Host-vizmode-viewer";

function flowCookie(flow: string): string {
  return `__Host-vizmode-viewer-signin-${flow}`;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) {
    s += String.fromCharCode(b);
  }
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function random(size: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(size)));
}

async function challengeOf(verifier: string): Promise<string> {
  return base64url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
}

/** Who is viewing, if this browser is signed in here. */
export async function viewerOf(
  env: Env,
  request: Request,
): Promise<{ readonly studioId: string } | undefined> {
  const token = readCookie(request, VIEWER_COOKIE);
  if (token === undefined) {
    return undefined;
  }
  const viewer = await env.AUTH.viewer(token);
  return viewer === null ? undefined : { studioId: viewer.personId };
}

/** Sends the browser to sign in, to come back to `to` on this origin. */
export async function signIn(env: Env, to: string): Promise<Response> {
  const verifier = random(32);
  const flow = random(9);
  const back = new URL("/auth/callback", env.VIZMODE_ORIGIN);
  const here = new URL(localPath(env.VIZMODE_ORIGIN, to));
  back.searchParams.set("to", `${here.pathname}${here.search}`);
  back.searchParams.set("flow", flow);
  const there = new URL("/signin", env.VIZMODE_ISSUER);
  there.searchParams.set("return_to", back.toString());
  there.searchParams.set("challenge", await challengeOf(verifier));
  const headers = new Headers({
    location: there.toString(),
    "cache-control": "no-store",
  });
  headers.append(
    "set-cookie",
    hostCookie(flowCookie(flow), verifier, { maxAge: 600 }),
  );
  return new Response(null, { status: 302, headers });
}

/** /auth/callback: the code redeemed, the cookie set, and on to `to`. */
export async function callback(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const flow = url.searchParams.get("flow") ?? "";
  const code = url.searchParams.get("code") ?? "";
  if (!/^[A-Za-z0-9_-]{12}$/.test(flow) || code === "") {
    throw new HttpError(400, "this sign-in link is not complete");
  }
  const verifier = readCookie(request, flowCookie(flow));
  if (verifier === undefined) {
    throw new HttpError(
      400,
      "this sign-in was started in another browser; open the page again",
    );
  }
  const session = await env.AUTH.redeem(code, verifier);
  if (session === null) {
    throw new HttpError(400, "this sign-in expired; open the page again");
  }
  const headers = new Headers({
    location: localPath(env.VIZMODE_ORIGIN, url.searchParams.get("to")),
    "cache-control": "no-store",
  });
  headers.append("set-cookie", clearCookie(flowCookie(flow)));
  headers.append(
    "set-cookie",
    hostCookie(VIEWER_COOKIE, session.token, {
      maxAge: Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000)),
    }),
  );
  return new Response(null, { status: 302, headers });
}

/** POST /auth/signout: this browser's viewer session ends. */
export async function signOut(env: Env, request: Request): Promise<Response> {
  const token = readCookie(request, VIEWER_COOKIE);
  if (token !== undefined) {
    await env.AUTH.endViewer(token);
  }
  const headers = new Headers({ "cache-control": "no-store" });
  headers.append("set-cookie", clearCookie(VIEWER_COOKIE));
  return new Response(null, { status: 204, headers });
}
