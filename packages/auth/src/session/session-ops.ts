/**
 * What a person's sessions do: issue one to a browser on an origin,
 * recognize its cookie, end it, hand sign-in to a viewer's origin with
 * a code that only the browser that asked can redeem, and, for a work
 * account, make and spend the sign-in links its in-chat view asks for.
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
import {
  HANDOFF_TTL_MS,
  SESSION_TTL_MS,
  SITE_LINKS_PER_HOUR,
  SITE_LINK_TTL_MS,
  VOUCHED_WITHIN_MS,
  WORK_SESSION_MS,
} from "./session.ts";
import * as SessionSql from "./session-sql.ts";

interface SessionContextAccess {
  readonly context: Pick<Person.Context, "sql" | "entity">;
}

function tokenFor(personId: string): string {
  return `${personId}.${randomToken(32)}`;
}

/**
 * A session for a browser on `audience`, until `until`: 30 days unless
 * said otherwise, which only a work account's is.
 */
export async function issue(
  access: SessionContextAccess,
  audience: string,
  until?: number,
): Promise<Session.Issued> {
  const { sql, entity } = access.context;
  const now = Date.now();
  SessionSql.deleteExpired(sql, now);
  const token = tokenFor(entity.personId);
  const expiresAt = until ?? now + SESSION_TTL_MS;
  SessionSql.insert(
    sql,
    {
      tokenHash: await digest(token),
      personId: entity.personId,
      audience,
      expiresAt,
    },
    now,
  );
  return { token, personId: entity.personId, expiresAt };
}

/** The session a cookie holds, if it is live and for this origin. */
export async function recognize(
  access: SessionContextAccess,
  token: string,
  audience: string,
  now = Date.now(),
): Promise<Session.Val | undefined> {
  return SessionSql.selectLive(
    access.context.sql,
    { tokenHash: await digest(token), audience },
    now,
  );
}

export async function end(
  access: SessionContextAccess,
  token: string,
): Promise<void> {
  SessionSql.remove(access.context.sql, { tokenHash: await digest(token) });
}

/** Ends every session of the person's, on every origin. */
export function endAll(access: SessionContextAccess): number {
  return SessionSql.removeAll(access.context.sql);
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

/** A sign-in link made, or why none was. */
export type Minted =
  | { readonly ok: true; readonly code: string; readonly expiresAt: number }
  | { readonly ok: false; readonly reason: "unvouched" | "busy" };

/**
 * A sign-in link for the person, a work account, to the site's
 * `destination`: a code that works once, for SITE_LINK_TTL_MS, and
 * opens a session ending WORK_SESSION_MS after `vouchedAt`, the latest
 * assertion for them. None for a person no assertion vouched for in an
 * access token's hour (VOUCHED_WITHIN_MS), and none past
 * SITE_LINKS_PER_HOUR in the last hour.
 */
export async function mintSiteLink(
  access: SessionContextAccess,
  destination: string,
  vouchedAt: number,
  now: number,
): Promise<Minted> {
  if (now - vouchedAt > VOUCHED_WITHIN_MS) {
    return { ok: false, reason: "unvouched" };
  }
  const { sql, entity } = access.context;
  const code = tokenFor(entity.personId);
  const codeHash = await digest(code);
  // After the await: what follows reads and writes with no pause between.
  SessionSql.deleteExpired(sql, now);
  if (
    SessionSql.countSiteLinksSince(sql, now - 60 * 60 * 1000) >=
    SITE_LINKS_PER_HOUR
  ) {
    return { ok: false, reason: "busy" };
  }
  const expiresAt = now + SITE_LINK_TTL_MS;
  SessionSql.insertSiteLink(sql, {
    codeHash,
    personId: entity.personId,
    destination,
    vouchedAt,
    createdAt: now,
    expiresAt,
  });
  return { ok: true, code, expiresAt };
}

/** Where a sign-in link stands, without spending it. */
export type SiteLinkState =
  | {
      readonly state: "ready";
      readonly destination: string;
      /** When the session it would open ends. */
      readonly sessionEndsAt: number;
    }
  | { readonly state: "used" | "expired" | "unknown" };

/**
 * Where the link stands, for the page that asks before it is spent:
 * reading it spends nothing, so a link a mail scanner or a chat's
 * preview fetches still works for the person.
 */
export async function siteLinkOf(
  access: SessionContextAccess,
  code: string,
  now: number,
): Promise<SiteLinkState> {
  const link = SessionSql.selectSiteLink(
    access.context.sql,
    await digest(code),
  );
  if (link === undefined) {
    return { state: "unknown" };
  }
  if (link.redeemedAt !== null) {
    return { state: "used" };
  }
  if (link.expiresAt <= now) {
    return { state: "expired" };
  }
  return {
    state: "ready",
    destination: link.destination,
    sessionEndsAt: link.vouchedAt + WORK_SESSION_MS,
  };
}

/** A sign-in link spent: the session it opened, or why it opened none. */
export type Redeemed =
  | {
      readonly ok: true;
      readonly issued: Session.Issued;
      readonly destination: string;
    }
  | { readonly ok: false; readonly reason: "used" | "expired" | "unknown" };

/**
 * Spends a sign-in link: a session on `audience` until WORK_SESSION_MS
 * after the assertion that vouched for the person when it was made.
 * A link spent before is refused, and the session its first spending
 * opened is ended, since one of the two who presented it was not the
 * person, as a reused authorization code revokes its grant.
 */
export async function redeemSiteLink(
  access: SessionContextAccess,
  code: string,
  audience: string,
  now: number,
): Promise<Redeemed> {
  const { sql, entity } = access.context;
  const codeHash = await digest(code);
  const token = tokenFor(entity.personId);
  const tokenHash = await digest(token);
  // Past the last await: the link is read, spent and its session made
  // with no pause another request could slip into.
  const link = SessionSql.selectSiteLink(sql, codeHash);
  if (link === undefined || link.personId !== entity.personId) {
    return { ok: false, reason: "unknown" };
  }
  if (link.redeemedAt !== null) {
    if (link.sessionHash !== null) {
      SessionSql.remove(sql, { tokenHash: link.sessionHash });
    }
    return { ok: false, reason: "used" };
  }
  const expiresAt = link.vouchedAt + WORK_SESSION_MS;
  if (link.expiresAt <= now || expiresAt <= now) {
    return { ok: false, reason: "expired" };
  }
  if (!SessionSql.redeemSiteLink(sql, codeHash, now, tokenHash)) {
    return { ok: false, reason: "used" };
  }
  SessionSql.insert(
    sql,
    { tokenHash, personId: entity.personId, audience, expiresAt },
    now,
  );
  return {
    ok: true,
    issued: { token, personId: entity.personId, expiresAt },
    destination: link.destination,
  };
}

export type { SessionContextAccess as ContextAccess };
