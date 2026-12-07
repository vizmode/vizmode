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

import type { TokenExchangeCallbackOptions } from "@cloudflare/workers-oauth-provider";
import { OAuthError } from "@cloudflare/workers-oauth-provider";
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
 * The token endpoint's check, before it issues for a code or a refresh
 * token: a grant whose person is gone is refused as invalid_grant,
 * which the library answers by revoking it.
 */
export async function exchanging(
  options: TokenExchangeCallbackOptions<Env>,
): Promise<void> {
  if (!(await stands(options.env, options.userId, options.props))) {
    console.log("vizmode-auth: refused to renew a grant whose account is gone");
    throw new OAuthError("invalid_grant", {
      description: "the account this grant was for no longer exists",
    });
  }
}
