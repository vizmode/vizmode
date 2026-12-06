/**
 * The stand-in: a sign-in provider for local development and the
 * tests, where no real Google or GitHub client exists. It speaks the
 * OAuth 2.0 and OpenID Connect that Google does, so sign-in takes the
 * same path through it as through Google:
 *
 *   GET  /standin/authorize   a form: the email and name to sign in as
 *   POST /standin/authorize   redirects to the client with a code
 *   POST /standin/token       the code, its PKCE verifier and the
 *                             client's secret, for an access token
 *   GET  /standin/userinfo    sub, email, email_verified, name
 *
 * It signs in as anyone, so it must never be reachable where anyone
 * else could reach it. It is open only when all three hold: the
 * VIZMODE_STANDIN var is "1"; the issuer is http on a loopback host,
 * which no deployed issuer is (workers-oauth-provider accepts http
 * only there); and the request itself came to a loopback host, which
 * no request routed to a deployed Worker does. Otherwise its routes
 * answer 404, and sign-in does not offer it.
 *
 * Codes and tokens are sealed with VIZMODE_AUTH_KEY, so it keeps no
 * accounts; a code is single-use, by a marker in OAUTH_KV.
 */

import type { Env } from "../cloudflare.ts";
import { STANDIN_CLIENT_ID } from "../signin/signin-providers.ts";
import {
  digest,
  pkceChallenge,
  randomToken,
  seal,
  timingSafeEqual,
  unseal,
} from "../util/crypto.ts";
import { HttpError, escapeHtml, json, page, redirect } from "../util/http.ts";

function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "[::1]" ||
    /^127(\.\d{1,3}){3}$/.test(hostname)
  );
}

/** Whether the stand-in may answer this request; see above. */
export function standinOpen(env: Env, url: URL): boolean {
  let issuer: URL;
  try {
    issuer = new URL(env.VIZMODE_ISSUER);
  } catch {
    return false;
  }
  return (
    env.VIZMODE_STANDIN === "1" &&
    issuer.protocol === "http:" &&
    isLoopback(issuer.hostname) &&
    isLoopback(url.hostname)
  );
}

/** The secret the sign-in flow authenticates to the stand-in with. */
export async function standinSecret(env: Env): Promise<string> {
  return digest(`vizmode-standin-client\u0000${key(env)}`);
}

function key(env: Env): string {
  if (env.VIZMODE_AUTH_KEY === undefined || env.VIZMODE_AUTH_KEY === "") {
    throw new HttpError(500, "VIZMODE_AUTH_KEY is not set (.dev.vars)");
  }
  return env.VIZMODE_AUTH_KEY;
}

/** Where the sign-in flow asks the stand-in to send its codes. */
function registeredRedirect(env: Env): string {
  return `${env.VIZMODE_ISSUER}/signin/standin/callback`;
}

interface Account {
  readonly sub: string;
  readonly email: string;
  readonly verified: boolean;
  readonly name: string;
}

interface Code extends Account {
  readonly jti: string;
  readonly challenge: string;
  readonly redirectUri: string;
  readonly exp: number;
}

interface Token extends Account {
  readonly exp: number;
}

export async function handleStandin(
  request: Request,
  env: Env,
): Promise<Response> {
  const url = new URL(request.url);
  if (!standinOpen(env, url)) {
    return new Response("Not found", { status: 404 });
  }
  switch (`${request.method} ${url.pathname}`) {
    case "GET /standin/authorize":
      return authorizePage(env, url);
    case "POST /standin/authorize":
      return authorize(env, await request.formData());
    case "POST /standin/token":
      return token(env, await request.formData());
    case "GET /standin/userinfo":
      return userinfo(env, request);
    default:
      return new Response("Not found", { status: 404 });
  }
}

/** The client's request, checked as a provider checks it. */
function clientRequest(env: Env, params: URLSearchParams | FormData) {
  const get = (name: string) => {
    const v = params.get(name);
    return typeof v === "string" ? v : "";
  };
  if (get("client_id") !== STANDIN_CLIENT_ID) {
    throw new HttpError(400, "The stand-in knows no such client.");
  }
  if (get("redirect_uri") !== registeredRedirect(env)) {
    throw new HttpError(400, "That redirect URI is not registered.");
  }
  if (get("response_type") !== "code") {
    throw new HttpError(400, "The stand-in issues codes only.");
  }
  if (
    get("code_challenge_method") !== "S256" ||
    !/^[A-Za-z0-9_-]{43}$/.test(get("code_challenge"))
  ) {
    throw new HttpError(400, "The stand-in requires PKCE with S256.");
  }
  return {
    redirectUri: get("redirect_uri"),
    state: get("state"),
    challenge: get("code_challenge"),
  };
}

function authorizePage(env: Env, url: URL): Response {
  // Refused here as it would be on the post, before any form is shown.
  clientRequest(env, url.searchParams);
  const carried = [
    "client_id",
    "redirect_uri",
    "response_type",
    "state",
    "code_challenge",
    "code_challenge_method",
  ]
    .map(
      (name) =>
        `<input type="hidden" name="${name}" value="${escapeHtml(url.searchParams.get(name) ?? "")}">`,
    )
    .join("\n");
  return page(
    "Stand-in sign-in",
    `<p class="warn">This provider exists only on this computer, for testing VizMode without a Google or GitHub account. It signs in as whoever you type.</p>
<form method="post">
${carried}
<label for="email">Email</label>
<input id="email" type="email" name="email" required value="ada@example.com">
<label for="name">Name</label>
<input id="name" type="text" name="name" value="Ada">
<label><input type="checkbox" name="verified" value="1" checked> The email is verified</label>
<p class="row-buttons">
<button class="primary" name="decision" value="allow">Sign in</button>
<button name="decision" value="deny">Cancel</button>
</p>
</form>`,
  );
}

async function authorize(env: Env, form: FormData): Promise<Response> {
  const asked = clientRequest(env, form);
  const back = new URL(asked.redirectUri);
  if (asked.state !== "") {
    back.searchParams.set("state", asked.state);
  }
  if (form.get("decision") !== "allow") {
    back.searchParams.set("error", "access_denied");
    return redirect(back.toString());
  }
  const field = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const email = field("email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Give an email address to sign in as.");
  }
  const code: Code = {
    sub: await digest(`standin\u0000${email}`),
    email,
    verified: form.get("verified") === "1",
    name: field("name") === "" ? email : field("name"),
    jti: randomToken(16),
    challenge: asked.challenge,
    redirectUri: asked.redirectUri,
    exp: Date.now() + 60_000,
  };
  back.searchParams.set("code", await seal(key(env), "standin-code", code));
  return redirect(back.toString());
}

function tokenError(error: string, description: string): Response {
  return json({ error, error_description: description }, 400);
}

async function token(env: Env, form: FormData): Promise<Response> {
  const get = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v : "";
  };
  if (
    get("client_id") !== STANDIN_CLIENT_ID ||
    !(await timingSafeEqual(get("client_secret"), await standinSecret(env)))
  ) {
    return json({ error: "invalid_client" }, 401);
  }
  if (get("grant_type") !== "authorization_code") {
    return tokenError("unsupported_grant_type", "codes only");
  }
  const code = await unseal<Code>(key(env), "standin-code", get("code"));
  if (code === undefined || code.exp <= Date.now()) {
    return tokenError("invalid_grant", "no such code, or it expired");
  }
  if (code.redirectUri !== get("redirect_uri")) {
    return tokenError("invalid_grant", "the redirect URI differs");
  }
  if (
    !(await timingSafeEqual(
      await pkceChallenge(get("code_verifier")),
      code.challenge,
    ))
  ) {
    return tokenError("invalid_grant", "the PKCE verifier does not match");
  }
  // Once only. KV cannot read and write as one step, which a stand-in
  // on one computer can live with.
  const spent = `standin-code:${code.jti}`;
  if ((await env.OAUTH_KV.get(spent)) !== null) {
    return tokenError("invalid_grant", "the code was used already");
  }
  await env.OAUTH_KV.put(spent, "1", { expirationTtl: 120 });
  const access: Token = {
    sub: code.sub,
    email: code.email,
    verified: code.verified,
    name: code.name,
    exp: Date.now() + 3600_000,
  };
  return json({
    access_token: await seal(key(env), "standin-token", access),
    token_type: "Bearer",
    expires_in: 3600,
    scope: "openid email profile",
  });
}

async function userinfo(env: Env, request: Request): Promise<Response> {
  const header = request.headers.get("authorization") ?? "";
  const presented = /^Bearer (\S+)$/i.exec(header)?.[1] ?? "";
  const account = await unseal<Token>(key(env), "standin-token", presented);
  if (account === undefined || account.exp <= Date.now()) {
    return new Response(null, {
      status: 401,
      headers: { "www-authenticate": 'Bearer error="invalid_token"' },
    });
  }
  return json({
    sub: account.sub,
    email: account.email,
    email_verified: account.verified,
    name: account.name,
  });
}
