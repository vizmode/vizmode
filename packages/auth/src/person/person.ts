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
