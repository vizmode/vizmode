/**
 * Whether a grant still stands, asked of the person's own object every
 * time one of its tokens is used or renewed.
 *
 * Deleting an account revokes the grants and tokens it can list in the
 * grant store (account/account-close.ts), but the store is KV, whose
 * lists lag writes by up to about a minute and whose reads can serve a
 * deleted key for as long: a grant made moments before the deletion
 * can be missed, and its tokens would go on opening a studio for no
 * one, re-made under the deleted person's id (#146). An index of grants
 * would not close that, since a grant's access tokens are read on their
 * own, without the grant, and are found for revoking only by the same
 * lagging list. The person's object is strongly consistent: once
 * deletion has emptied it, no token of theirs is taken, whatever the
 * store still holds, and the grant is revoked as it is refused.
 */

import type {
  TokenExchangeCallbackOptions,
  TokenExchangeCallbackResult,
} from "@cloudflare/workers-oauth-provider";
import { GrantType, OAuthError } from "@cloudflare/workers-oauth-provider";
import type { GrantProps } from "../authorize/authorize-routes.ts";
import type { Env } from "../cloudflare.ts";
import { person } from "../person/person-client.ts";
import { isPersonId } from "../usage/usage.ts";

/**
 * Whether the grant a token came from stands: made for `userId`, who
 * is still here, as the account it was made for (GrantProps's since).
 */
export async function stands(
  env: Env,
  userId: string | undefined,
  props: unknown,
): Promise<boolean> {
  if (typeof props !== "object" || props === null) {
    return false;
  }
  const { personId, since } = props as Partial<GrantProps>;
  if (
    typeof personId !== "string" ||
    !isPersonId(personId) ||
    personId !== userId ||
    (since !== undefined && typeof since !== "number")
  ) {
    return false;
  }
  return person(env, { personId }).grantStands(personId, since);
}

/**
 * How long a grant lives: a month after its last use, and a year after
 * it was made, however often it is used, as the consent page promises.
 */
export const GRANT_IDLE_SECONDS = 30 * 24 * 60 * 60;
export const GRANT_LIFETIME_SECONDS = 365 * 24 * 60 * 60;

/** The least a grant may be renewed for: KV's shortest expiry. */
const MIN_SECONDS = 60;

/**
 * How long a refresh may renew a grant made at `createdAt` for, both
 * in seconds: a month, or what is left of its year if that is less.
 * Null once less than a minute is left: the grant has lived its year.
 *
 * The library moves a grant's expiry to a month after each refresh
 * (refreshTokenIdleTTL), and its refreshTokenTTL sets only a new
 * grant's, so a grant refreshed at least monthly would otherwise live
 * for ever.
 */
export function renewalFor(createdAt: number, now: number): number | null {
  const left = createdAt + GRANT_LIFETIME_SECONDS - now;
  return left < MIN_SECONDS ? null : Math.min(GRANT_IDLE_SECONDS, left);
}

/** When a grant was made, in seconds, as the library keeps it. */
async function createdAtOf(
  env: Env,
  userId: string,
  grantId: string,
): Promise<number | undefined> {
  const grant: unknown = await env.OAUTH_KV.get(`grant:${userId}:${grantId}`, {
    type: "json",
  });
  const at =
    typeof grant === "object" && grant !== null
      ? (grant as { createdAt?: unknown }).createdAt
      : undefined;
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
}

/**
 * The token endpoint's check, before it issues for a code or a refresh
 * token: a grant whose person is gone is refused as invalid_grant,
 * which the library answers by revoking it; and a refresh renews its
 * grant only within the grant's year.
 */
export async function exchanging(
  options: TokenExchangeCallbackOptions<Env>,
): Promise<TokenExchangeCallbackResult | undefined> {
  if (!(await stands(options.env, options.userId, options.props))) {
    console.log("vizmode-auth: refused to renew a grant whose account is gone");
    throw new OAuthError("invalid_grant", {
      description: "the account this grant was for no longer exists",
    });
  }
  if (options.grantType !== GrantType.REFRESH_TOKEN) {
    return undefined;
  }
  const createdAt = await createdAtOf(
    options.env,
    options.userId,
    options.grantId,
  );
  if (createdAt === undefined) {
    return undefined;
  }
  const renewal = renewalFor(createdAt, Math.floor(Date.now() / 1000));
  if (renewal === null) {
    console.log("vizmode-auth: refused to renew a grant past its year");
    throw new OAuthError("invalid_grant", {
      description:
        "this grant has lived its year; sign in again to connect VizMode",
    });
  }
  return { refreshTokenIdleTTL: renewal };
}
