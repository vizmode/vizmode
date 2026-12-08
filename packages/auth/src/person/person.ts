/**
 * A person, kept by a PersonDomain: who signed in, through which
 * provider, with which verified email. Their id is their studio's in
 * vizmode-mcp, and what every token issued to their clients carries.
 */

import type { Env } from "../cloudflare.ts";

interface PersonRef {
  /**
   * Derived from the provider and its subject (person-ops.ts), so the
   * same account always signs in as the same person, and the id says
   * nothing of the account.
   */
  readonly personId: string;
}

/**
 * The providers an identity assertion signs a person in as, with no
 * browser (ema/): "claude" for an issuer of Claude's, one per Claude
 * organization, and "organization" for an organization's own identity
 * provider, which the maintainer registered. Their subject is the
 * issuer and what identifies them there together: a Claude member's
 * email, lower-cased (`<iss>#<email>`), as Claude's docs ask, since
 * Claude's `sub` is opaque; an identity provider's member's `sub`
 * (`<iss>#<sub>`). So each issuer's members are its own people, apart
 * from every other issuer's and from anyone who signs in with Google or
 * GitHub, whatever their email.
 */
export const ASSERTED: ReadonlySet<string> = new Set([
  "claude",
  "organization",
]);

/**
 * Whether the person is a work account: one an assertion made, for a
 * member their organization's Claude connects (ASSERTED). Its sessions
 * are the site's alone, and short (session.ts), and it neither
 * publishes nor votes in the gallery.
 */
export function isWork(person: Pick<Profile, "provider">): boolean {
  return ASSERTED.has(person.provider);
}

/**
 * The issuer whose assertions made a work account: its subject is the
 * issuer, then "#", then what identifies the member there, and an
 * issuer URL has no "#" (issuer.ts). Null for anyone else.
 */
export function issuerOf(
  person: Pick<Profile, "provider" | "subject">,
): string | null {
  const at = person.subject.indexOf("#");
  return isWork(person) && at > 0 ? person.subject.slice(0, at) : null;
}

/**
 * How long a work account is kept after the last assertion vouched for
 * it: then it is deleted, with its stories and their links, since a
 * member who left their organization, or whose organization turned
 * auto-connect off, leaves no one to ask (person-domain.ts's alarm).
 */
export const WORK_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

/** What a provider vouched for at sign-in. */
interface Profile {
  /**
   * "google", "github", or "standin" in local development; "claude" or
   * "organization" for a member an assertion vouched for (ASSERTED).
   */
  readonly provider: string;
  /** The provider's stable id for the account, never its email. */
  readonly subject: string;
  /**
   * Verified by the provider: sign-in refuses an unverified one. An
   * assertion's, the address of the member's account with the issuer,
   * or "" when an identity provider's assertion carries none.
   */
  readonly email: string;
  readonly name: string | null;
  /**
   * For a Claude issuer's member, the subject its latest assertion
   * named, kept for diagnosis only: their account is keyed by the
   * issuer and their email (ema/ema-ops.ts). Absent or null otherwise.
   */
  readonly assertedSubject?: string | null;
}

interface PersonDef extends PersonRef, Profile {}

interface PersonVal extends PersonDef {
  readonly createdAt: number;
  readonly signedInAt: number;
}

interface PersonContext {
  readonly env: Env;
  readonly state: DurableObjectState;
  readonly storage: DurableObjectStorage;
  readonly sql: SqlStorage;
  entity: PersonVal;
}

export type {
  PersonRef as Ref,
  PersonDef as Def,
  PersonVal as Val,
  PersonContext as Context,
  Profile,
};
