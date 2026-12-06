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

/** What a provider vouched for at sign-in. */
interface Profile {
  /** "google", "github", or "standin" in local development. */
  readonly provider: string;
  /** The provider's stable id for the account, never its email. */
  readonly subject: string;
  /** Verified by the provider: sign-in refuses an unverified one. */
  readonly email: string;
  readonly name: string | null;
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
