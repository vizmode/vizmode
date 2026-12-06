/**
 * A signed-in browser, on one origin: the issuer's own, where sign-in
 * and consent happen, or a viewer's, which sign-in hands it to. Each is
 * a cookie holding `<personId>.<secret>`; the person's object keeps
 * only the digest of it, so its storage alone signs no one in.
 */

interface SessionRef {
  /** The digest of the whole token (crypto.ts). */
  readonly tokenHash: string;
}

interface SessionDef extends SessionRef {
  readonly personId: string;
  /** The origin whose cookie it is; a session is valid only there. */
  readonly audience: string;
  readonly expiresAt: number;
}

interface SessionVal extends SessionDef {
  readonly createdAt: number;
}

/** A session as made: the token goes in a cookie and is never kept. */
interface SessionIssued {
  readonly token: string;
  readonly personId: string;
  readonly expiresAt: number;
}

interface HandoffDef {
  readonly codeHash: string;
  readonly personId: string;
  /** The origin the code was issued for; only it can redeem it. */
  readonly audience: string;
  /** S256 of a verifier only the browser that asked holds. */
  readonly challenge: string;
  readonly expiresAt: number;
}

/** How long a signed-in browser stays signed in, on any origin. */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** How long a handoff code works: one redirect's worth. */
const HANDOFF_TTL_MS = 60 * 1000;

/** The person a token or code names, before their object is asked. */
function personOf(token: string): string | undefined {
  const m = /^([0-9a-f]{32})\.[A-Za-z0-9_-]{43}$/.exec(token);
  return m?.[1];
}

export { SESSION_TTL_MS, HANDOFF_TTL_MS, personOf };

export type {
  SessionRef as Ref,
  SessionDef as Def,
  SessionVal as Val,
  SessionIssued as Issued,
  HandoffDef,
};
