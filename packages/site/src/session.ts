/**
 * Who is signed in. The site needs no sign-in of its own: it is served
 * on the apex, the issuer's host, so it receives the session cookie
 * vizmode-auth sets when a person signs in there, and asks vizmode-auth
 * over RPC whose it is (AuthRpc.siteVisitor). In development the two
 * are on different ports of localhost, and the cookie still arrives,
 * because cookies ignore the port.
 *
 * Signing in and out are vizmode-auth's pages: /signin with a
 * `return_to` naming a page here, and a form posted to /signout.
 */

import type { Env, Visitor } from "./env.ts";

/** vizmode-auth's session cookie on the issuer's host (its signin-flow.ts). */
export const SESSION_COOKIE = "__Host-vizmode-session";

/** The shape of a session token, checked before any call is made. */
const TOKEN = /^[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;

function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

/**
 * The signed-in person, or undefined. vizmode-auth being unreachable
 * reads as signed out, so a page still renders; the account link then
 * offers to sign in, which says what is wrong if it still is.
 */
export async function visitorOf(
  env: Env,
  request: Request,
): Promise<Visitor | undefined> {
  const token = cookie(request, SESSION_COOKIE);
  if (token === undefined || !TOKEN.test(token)) {
    return undefined;
  }
  try {
    return (await env.AUTH.siteVisitor(token)) ?? undefined;
  } catch (error) {
    console.error("vizmode: vizmode-auth did not answer", error);
    return undefined;
  }
}

/** Sign-in's page, to come back to `path` here once signed in. */
export function signInUrl(env: Env, path: string): string {
  const back = new URL(path, env.VIZMODE_ORIGIN);
  const to = new URL("/signin", env.VIZMODE_ISSUER);
  to.searchParams.set("return_to", back.toString());
  return to.toString();
}

/** Where the Sign out form posts, and the page it returns to. */
export function signOut(env: Env): { action: string; returnTo: string } {
  return {
    action: new URL("/signout", env.VIZMODE_ISSUER).toString(),
    returnTo: new URL("/", env.VIZMODE_ORIGIN).toString(),
  };
}
