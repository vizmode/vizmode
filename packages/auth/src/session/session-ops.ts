/**
 * What a person's sessions do: issue one to a browser on an origin,
 * recognize its cookie, end it, and hand sign-in to a viewer's origin
 * with a code that only the browser that asked can redeem.
 *
 * Tokens are found by their digests. A presented token is digested
 * and looked up, so nothing compares a secret byte by byte, and what
 * is stored signs no one in.
 */

import {
  digest,
  pkceChallenge,
  randomToken,
  timingSafeEqual,
} from "../util/crypto.ts";
import type * as Person from "../person/person.ts";
import type * as Session from "./session.ts";
import { HANDOFF_TTL_MS, SESSION_TTL_MS } from "./session.ts";
import * as SessionSql from "./session-sql.ts";

interface SessionContextAccess {
  readonly context: Person.Context;
}

function tokenFor(personId: string): string {
  return `${personId}.${randomToken(32)}`;
}

export async function issue(
  access: SessionContextAccess,
  audience: string,
): Promise<Session.Issued> {
  const { sql, entity } = access.context;
  SessionSql.deleteExpired(sql);
  const token = tokenFor(entity.personId);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  SessionSql.insert(sql, {
    tokenHash: await digest(token),
    personId: entity.personId,
    audience,
    expiresAt,
  });
  return { token, personId: entity.personId, expiresAt };
}

/** The session a cookie holds, if it is live and for this origin. */
export async function recognize(
  access: SessionContextAccess,
  token: string,
  audience: string,
): Promise<Session.Val | undefined> {
  return SessionSql.selectLive(access.context.sql, {
    tokenHash: await digest(token),
    audience,
  });
}

export async function end(
  access: SessionContextAccess,
  token: string,
): Promise<void> {
  SessionSql.remove(access.context.sql, { tokenHash: await digest(token) });
}

/** A code that hands this person's sign-in to `audience`, once. */
export async function handoff(
  access: SessionContextAccess,
  audience: string,
  challenge: string,
): Promise<string> {
  const { sql, entity } = access.context;
  SessionSql.deleteExpired(sql);
  const code = tokenFor(entity.personId);
  SessionSql.insertHandoff(sql, {
    codeHash: await digest(code),
    personId: entity.personId,
    audience,
    challenge,
    expiresAt: Date.now() + HANDOFF_TTL_MS,
  });
  return code;
}

/**
 * A session on `audience` for the browser that holds the verifier of
 * the code's challenge, or undefined. The code is spent either way, so
 * a code intercepted on its way back is worth one wrong guess.
 */
export async function redeem(
  access: SessionContextAccess,
  code: string,
  verifier: string,
  audience: string,
): Promise<Session.Issued | undefined> {
  const taken = SessionSql.takeHandoff(access.context.sql, await digest(code));
  if (
    taken === undefined ||
    taken.expiresAt <= Date.now() ||
    taken.audience !== audience ||
    !(await timingSafeEqual(await pkceChallenge(verifier), taken.challenge))
  ) {
    return undefined;
  }
  return issue(access, audience);
}

export type { SessionContextAccess as ContextAccess };
