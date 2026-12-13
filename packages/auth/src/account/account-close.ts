/**
 * Deleting a person's account, as far as vizmode-auth keeps it: their
 * clients' grants, and then the person. Asked for by the site's Account
 * page with the session that proves who is asking (AuthRpc's
 * closeAccount); their stories are deleted before, by vizmode-mcp.
 *
 * In order, so that a run that stops part way leaves the person able to
 * sign in and ask again, and never leaves a grant whose person is gone:
 *
 * 1. The session is checked: live, on the issuer's own origin.
 * 2. Every grant their clients hold is revoked, with its tokens, as the
 *    authorization server keeps them (`grant:<personId>:…` and
 *    `token:<personId>:…` in its store), and any token a revocation
 *    left behind before.
 * 3. The person goes: who they are, as their provider described them,
 *    and every signed-in browser and handoff code of theirs, on every
 *    origin (PersonDomain's close).
 *
 * The store's lists lag its writes, so a grant made moments before can
 * escape step 2. Step 3 is what ends it: no token is taken or renewed
 * once its person is gone, and the grant is revoked at its next use
 * (oauth/oauth-grants.ts).
 */

import type { Env } from "../cloudflare.ts";
import { directory } from "../directory/directory-client.ts";
import { authorizationServer } from "../oauth/oauth.ts";
import { person } from "../person/person-client.ts";
import { personOf } from "../session/session.ts";

/** Revokes every grant of the person's, and deletes any token left of one. */
export async function revokeGrants(
  env: Env,
  personId: string,
): Promise<number> {
  const oauth = authorizationServer(env).getOAuthApi(env);
  // Listed once through, page by page, and revoked after: the store's
  // lists are eventually consistent, so a grant just revoked could be
  // listed again by a fresh list.
  const grants: string[] = [];
  let at: string | undefined;
  do {
    const page = await oauth.listUserGrants(
      personId,
      at === undefined ? {} : { cursor: at },
    );
    grants.push(...page.items.map((g) => g.id));
    at = page.cursor;
  } while (at !== undefined);
  for (const id of grants) {
    await oauth.revokeGrant(id, personId);
  }
  const revoked = grants.length;
  let cursor: string | undefined;
  do {
    const page = await env.OAUTH_KV.list({
      prefix: `token:${personId}:`,
      ...(cursor === undefined ? {} : { cursor }),
    });
    for (const key of page.keys) {
      await env.OAUTH_KV.delete(key.name);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor !== undefined);
  return revoked;
}

/**
 * Deletes an account an identity assertion made (auto-connect, ema/),
 * at the maintainer's hand, for a member who asked by email: they never
 * signed in to a browser, so they cannot reach the Account page. As
 * close does, in the same order, and then the directory's entry for
 * them; false, deleting nothing, for any account a person signed in to
 * with Google or GitHub, who can delete it themselves.
 */
export async function closeAsserted(
  env: Env,
  personId: string,
): Promise<boolean> {
  const stub = person(env, { personId });
  if (!(await stub.isAsserted(personId))) {
    return false;
  }
  await revokeGrants(env, personId);
  const closed = await stub.erase(personId);
  if (closed) {
    await directory(env).forgetMember(personId);
    console.log("vizmode-auth: a work account was deleted");
  }
  return closed;
}

/**
 * Deletes the account the session belongs to; false, deleting nothing,
 * for a token that is not a session live on the issuer's origin. A
 * work account, whose member deletes it from the Account page in a
 * session a sign-in link opened, leaves the directory too, as
 * closeAsserted's does.
 */
export async function close(env: Env, token: string): Promise<boolean> {
  const personId = personOf(token);
  if (personId === undefined) {
    return false;
  }
  const stub = person(env, { personId });
  if (!(await stub.live(token, env.VIZMODE_ISSUER))) {
    return false;
  }
  const work = await stub.isAsserted(personId);
  await revokeGrants(env, personId);
  const closed = await stub.close(token, env.VIZMODE_ISSUER);
  if (closed && work) {
    await directory(env).forgetMember(personId);
  }
  if (closed) {
    console.log(
      `vizmode-auth: ${work ? "a work account" : "an account"} was deleted`,
    );
  }
  return closed;
}

/**
 * Sets the retention alarm of every work account that has none, which
 * those made before retention existed lack, so each is deleted 180
 * days after its last use like the rest (person-domain.ts): how many
 * were set. Safe to run again.
 */
export async function keepAll(env: Env): Promise<number> {
  let set = 0;
  let after = "";
  while (true) {
    const page = await directory(env).allMembers(after);
    if (page.length === 0) {
      break;
    }
    for (const m of page) {
      if (await person(env, m).keep(m.personId)) {
        set++;
      }
    }
    after = page.at(-1)!.personId;
  }
  return set;
}
