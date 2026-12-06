/**
 * The providers, each configured by its own secrets: Google and GitHub
 * once their OAuth clients exist (README.md says what to create), and
 * the stand-in in local development. A provider whose secrets are not
 * set is not offered.
 *
 * Each takes the fetch it reaches its provider with, so the tests can
 * answer as Google and GitHub do at the HTTP boundary.
 */

import type { Env } from "../cloudflare.ts";
import type { Profile } from "../person/person.ts";
import { HttpError } from "../util/http.ts";
import type { Provider, TokenResponse } from "./signin.ts";

type Fetch = (request: Request) => Promise<Response>;

/** A provider's answer, or an error that says which provider failed. */
async function answer<T>(
  provider: string,
  what: string,
  response: Response,
): Promise<T> {
  if (!response.ok) {
    // The body may describe the person's account, so the log keeps only
    // the status and the OAuth error code, which say what went wrong
    // without saying whose sign-in it was.
    console.error(
      `vizmode-auth: ${provider} ${what} answered ${response.status}${await errorCode(response)}`,
    );
    throw new HttpError(502, `${provider} did not answer sign-in. Try again.`);
  }
  return response.json<T>();
}

/**
 * The `error` field of an OAuth error answer, such as "invalid_grant",
 * read only when it is a short code of the shape the spec defines.
 */
async function errorCode(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const code =
      typeof body === "object" && body !== null
        ? (body as { error?: unknown }).error
        : undefined;
    return typeof code === "string" && /^[a-z_]{1,64}$/.test(code)
      ? ` (${code})`
      : "";
  } catch {
    return "";
  }
}

function bearer(url: string, token: string, headers: HeadersInit = {}) {
  const h = new Headers(headers);
  h.set("authorization", `Bearer ${token}`);
  h.set("accept", "application/json");
  return new Request(url, { headers: h, signal: AbortSignal.timeout(10_000) });
}

function unverified(provider: string): HttpError {
  return new HttpError(
    403,
    `Your ${provider} account has no verified email address. Verify one with ${provider}, then sign in again.`,
  );
}

/**
 * An OpenID Connect provider read through its userinfo endpoint, as
 * Google is and the stand-in imitates: `sub` is the person, and the
 * email counts only if `email_verified` is true.
 */
function oidcProfile(
  name: Provider["name"],
  provider: string,
  userinfo: string,
  fetch: Fetch,
): (tokens: TokenResponse) => Promise<Profile> {
  return async (tokens) => {
    const info = await answer<{
      sub?: unknown;
      email?: unknown;
      email_verified?: unknown;
      name?: unknown;
    }>(
      provider,
      "userinfo",
      await fetch(bearer(userinfo, tokens.access_token)),
    );
    if (typeof info.sub !== "string" || info.sub === "") {
      throw new HttpError(502, `${provider} named no account.`);
    }
    if (typeof info.email !== "string" || info.email_verified !== true) {
      throw unverified(provider);
    }
    return {
      provider: name,
      subject: info.sub,
      email: info.email,
      name: typeof info.name === "string" ? info.name : null,
    };
  };
}

/** A client's id and secret, if both are set. */
function client(
  id: string | undefined,
  secret: string | undefined,
): { readonly id: string; readonly secret: string } | undefined {
  return id === undefined || id === "" || secret === undefined || secret === ""
    ? undefined
    : { id, secret };
}

export function google(env: Env, fetch: Fetch): Provider | undefined {
  const c = client(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);
  if (c === undefined) {
    return undefined;
  }
  return {
    name: "google",
    label: "Google",
    authorizeEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    clientId: c.id,
    clientSecret: c.secret,
    scope: "openid email profile",
    // Lets a person with several Google accounts choose, every time.
    authorizeParams: { prompt: "select_account" },
    fetch,
    profile: oidcProfile(
      "google",
      "Google",
      "https://openidconnect.googleapis.com/v1/userinfo",
      fetch,
    ),
  };
}

/**
 * GitHub's OAuth app: the user's numeric id is the person (a login can
 * be renamed and taken by someone else), and the email is the primary
 * one, only if GitHub has verified it.
 */
export function github(env: Env, fetch: Fetch): Provider | undefined {
  const c = client(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET);
  if (c === undefined) {
    return undefined;
  }
  // GitHub's API refuses a request without a User-Agent.
  const headers = {
    "user-agent": "vizmode-auth",
    "x-github-api-version": "2022-11-28",
  };
  return {
    name: "github",
    label: "GitHub",
    authorizeEndpoint: "https://github.com/login/oauth/authorize",
    tokenEndpoint: "https://github.com/login/oauth/access_token",
    clientId: c.id,
    clientSecret: c.secret,
    scope: "read:user user:email",
    fetch,
    profile: async (tokens) => {
      const user = await answer<{ id?: unknown; name?: unknown }>(
        "GitHub",
        "user",
        await fetch(
          bearer("https://api.github.com/user", tokens.access_token, headers),
        ),
      );
      if (typeof user.id !== "number") {
        throw new HttpError(502, "GitHub named no account.");
      }
      const emails = await answer<unknown>(
        "GitHub",
        "emails",
        await fetch(
          bearer(
            "https://api.github.com/user/emails",
            tokens.access_token,
            headers,
          ),
        ),
      );
      const primary = Array.isArray(emails)
        ? (
            emails as {
              email?: unknown;
              primary?: unknown;
              verified?: unknown;
            }[]
          ).find((e) => e.primary === true)
        : undefined;
      if (typeof primary?.email !== "string" || primary.verified !== true) {
        throw unverified("GitHub");
      }
      return {
        provider: "github",
        subject: String(user.id),
        email: primary.email,
        name: typeof user.name === "string" ? user.name : null,
      };
    },
  };
}

/** The stand-in, as the flow reaches it; see standin/standin.ts. */
export function standin(
  issuer: string,
  fetch: Fetch,
  clientSecret: string,
): Provider {
  return {
    name: "standin",
    label: "the local test provider",
    authorizeEndpoint: `${issuer}/standin/authorize`,
    tokenEndpoint: `${issuer}/standin/token`,
    clientId: STANDIN_CLIENT_ID,
    clientSecret,
    scope: "openid email profile",
    fetch,
    profile: oidcProfile(
      "standin",
      "Stand-in",
      `${issuer}/standin/userinfo`,
      fetch,
    ),
  };
}

export const STANDIN_CLIENT_ID = "vizmode-auth";

/**
 * Exchanges the provider's code, with the PKCE verifier only this flow
 * holds, for its tokens. The client authenticates in the body, which
 * Google, GitHub and the stand-in all accept.
 */
export async function exchange(
  provider: Provider,
  code: string,
  redirectUri: string,
  verifier: string,
): Promise<TokenResponse> {
  const response = await provider.fetch(
    new Request(provider.tokenEndpoint, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: provider.clientId,
        client_secret: provider.clientSecret,
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    }),
  );
  // GitHub answers a refused exchange with 200 and an error in the body.
  const tokens = await answer<Partial<TokenResponse> & { error?: string }>(
    provider.label,
    "token",
    response,
  );
  if (typeof tokens.access_token !== "string" || tokens.error !== undefined) {
    console.error(
      `vizmode-auth: ${provider.name} refused the code: ${tokens.error ?? "no access_token"}`,
    );
    throw new HttpError(
      400,
      "The sign-in could not be completed. Start again from VizMode.",
    );
  }
  return {
    access_token: tokens.access_token,
    token_type: tokens.token_type ?? "bearer",
  };
}
