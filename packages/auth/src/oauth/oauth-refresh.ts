/**
 * A refresh token replaced by a newer one, presented again too late to
 * be a retry: the grant ends, since one of the two holding it is not
 * the client.
 *
 * The library rotates a grant's refresh token on every use, and keeps
 * accepting the one it replaced, so a client whose answer was lost can
 * try again. But it keeps accepting it for as long as it goes on being
 * presented, since each use makes it the replaced one again, and it
 * refuses an older token without ending anything. So a stolen refresh
 * token could be used for as long as the thief kept using it, beside
 * the client or after it, and rotation would never tell: OAuth 2.1's
 * reason for rotating (§4.3.1) is to learn of exactly that.
 *
 * Here, a replaced token is accepted for RETRY_GRACE_MS after it was
 * first replaced, which covers a retry, and presenting it after that
 * revokes the grant, every token of it with it. When each token was
 * replaced is kept beside the grant in the store, by its digest; the
 * store is eventually consistent, so a mark not yet seen is taken as
 * no mark, and the token as a retry.
 */

import type { Env } from "../cloudflare.ts";
import { GRANT_IDLE_SECONDS } from "./oauth-grants.ts";

/** How long a replaced refresh token is still taken: a client's retry. */
export const RETRY_GRACE_MS = 5 * 60 * 1000;

/** A grant's refresh tokens, as the library keeps their digests. */
interface GrantTokens {
  readonly refreshTokenId?: unknown;
  readonly previousRefreshTokenId?: unknown;
}

/** The token a grant replaced last, by its digest, and when it was first replaced. */
interface Replaced {
  readonly token: string;
  readonly at: number;
}

/** A refresh request, as read before the library answers it. */
export type Refresh =
  /** A token the library will take; record() marks it replaced once it has. */
  | {
      readonly kind: "renewing";
      readonly userId: string;
      readonly grantId: string;
      readonly token: string;
      /** When it was first replaced, if it was replaced already. */
      readonly replacedAt: number | undefined;
    }
  /** A replaced token presented again past the grace: the grant must end. */
  | {
      readonly kind: "replayed";
      readonly userId: string;
      readonly grantId: string;
    };

function markKey(userId: string, grantId: string): string {
  return `vizmode-replaced:${userId}:${grantId}`;
}

async function digestHex(text: string): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The grace a replaced token has: RETRY_GRACE_MS, or, only where the
 * tests run (VIZMODE_NO_NETWORK), what VIZMODE_TEST_REFRESH_GRACE_MS
 * says, so a replay past it can be seen.
 */
export function graceOf(
  env: Pick<Env, "VIZMODE_NO_NETWORK" | "VIZMODE_TEST_REFRESH_GRACE_MS">,
): number {
  const test = Number(env.VIZMODE_TEST_REFRESH_GRACE_MS ?? "");
  return env.VIZMODE_NO_NETWORK !== undefined &&
    Number.isFinite(test) &&
    test > 0
    ? test
    : RETRY_GRACE_MS;
}

/**
 * Whether a replaced token is presented too late to be a retry: it is
 * the one the grant replaced last, as the library keeps it, first
 * replaced more than `grace` before `now`.
 */
export function isReplay(
  presented: string,
  grant: GrantTokens,
  mark: Replaced | null,
  now: number,
  grace: number,
): boolean {
  return (
    presented !== grant.refreshTokenId &&
    presented === grant.previousRefreshTokenId &&
    mark?.token === presented &&
    now - mark.at > grace
  );
}

/**
 * Reads a token request before the library does, from a copy of its
 * form: a refresh of a grant that exists, and whether its token was
 * replaced too long ago to be taken. Undefined for any other request,
 * which is left to the library as it is.
 */
export async function inspect(
  env: Env,
  request: Request,
  now = Date.now(),
): Promise<Refresh | undefined> {
  const type = request.headers.get("content-type") ?? "";
  if (
    request.method !== "POST" ||
    type.split(";")[0]!.trim().toLowerCase() !==
      "application/x-www-form-urlencoded"
  ) {
    return undefined;
  }
  let form: FormData;
  try {
    form = await request.clone().formData();
  } catch {
    return undefined;
  }
  const grantType = form.getAll("grant_type");
  const given = form.getAll("refresh_token");
  if (
    grantType.length !== 1 ||
    grantType[0] !== "refresh_token" ||
    given.length !== 1 ||
    typeof given[0] !== "string"
  ) {
    return undefined;
  }
  const parts = given[0].split(":");
  if (parts.length !== 3) {
    return undefined;
  }
  const [userId, grantId] = parts as [string, string, string];
  const grant = await env.OAUTH_KV.get<GrantTokens>(
    `grant:${userId}:${grantId}`,
    { type: "json" },
  );
  if (grant === null) {
    return undefined;
  }
  const token = await digestHex(given[0]);
  if (
    token !== grant.refreshTokenId &&
    token !== grant.previousRefreshTokenId
  ) {
    return undefined;
  }
  const mark = await env.OAUTH_KV.get<Replaced>(markKey(userId, grantId), {
    type: "json",
  });
  if (isReplay(token, grant, mark, now, graceOf(env))) {
    return { kind: "replayed", userId, grantId };
  }
  return {
    kind: "renewing",
    userId,
    grantId,
    token,
    replacedAt: mark?.token === token ? mark.at : undefined,
  };
}

/**
 * Marks the token a refresh just used as replaced, once the library has
 * answered with a new one: when it was first replaced, which a retry
 * within the grace does not move on.
 */
export async function record(
  env: Env,
  refresh: Refresh & { readonly kind: "renewing" },
  now = Date.now(),
): Promise<void> {
  const mark: Replaced = {
    token: refresh.token,
    at: refresh.replacedAt ?? now,
  };
  await env.OAUTH_KV.put(
    markKey(refresh.userId, refresh.grantId),
    JSON.stringify(mark),
    { expirationTtl: GRANT_IDLE_SECONDS },
  );
}

/**
 * Ends a grant whose replaced refresh token came back past its grace,
 * and answers the request as the token endpoint refuses a grant.
 */
export async function refuseReplay(
  env: Env,
  refresh: Refresh & { readonly kind: "replayed" },
  revoke: (grantId: string, userId: string) => Promise<void>,
): Promise<Response> {
  console.warn(
    "vizmode-auth: a replaced refresh token was presented again; its grant is revoked",
  );
  await revoke(refresh.grantId, refresh.userId);
  await env.OAUTH_KV.delete(markKey(refresh.userId, refresh.grantId));
  return new Response(
    JSON.stringify({
      error: "invalid_grant",
      error_description:
        "this refresh token was replaced by a newer one, and presenting it again ended the grant: sign in again to connect VizMode",
    }),
    {
      status: 400,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    },
  );
}
