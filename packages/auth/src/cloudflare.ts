/**
 * The Worker's bindings, by hand rather than generated, and named
 * rather than global, so that vizmode-mcp, which binds this Worker, can
 * import the type without a collision.
 */

import type { DirectoryDomain } from "./directory/directory-domain.ts";
import type { IssuerDomain } from "./issuer/issuer-domain.ts";
import type { PersonDomain } from "./person/person-domain.ts";
import type { PromoDomain } from "./promo/promo-domain.ts";

export interface Env {
  /** workers-oauth-provider's store: clients, grants, tokens, by hash. */
  readonly OAUTH_KV: KVNamespace;
  /** One per person: who they are, and their signed-in browsers. */
  readonly PersonDomain: DurableObjectNamespace<PersonDomain>;
  /**
   * One per issuer of identity assertions (auto-connect, ema/): the
   * assertions it already spent, the accounts it made lately, and its
   * registration by the maintainer, if any.
   */
  readonly IssuerDomain: DurableObjectNamespace<IssuerDomain>;
  /**
   * One for the service: every issuer the maintainer registered, and
   * the accounts assertions made, by a digest of their email, so the
   * maintainer can find one a person asks about; and the census's
   * totals of accounts and usage, which name no one (census/).
   */
  readonly DirectoryDomain: DurableObjectNamespace<DirectoryDomain>;
  /**
   * One per promo code, named by the code (promo/): its definition and
   * every use of it, counted exactly.
   */
  readonly PromoDomain: DurableObjectNamespace<PromoDomain>;
  readonly SIGNIN_LIMIT: RateLimit;
  readonly TOKEN_LIMIT: RateLimit;
  readonly REGISTER_LIMIT: RateLimit;
  /** Auto-connect's exchanges, per issuer (ema/ema-ops.ts). */
  readonly EMA_LIMIT: RateLimit;

  /** The issuer, an origin, whose routes are all this Worker's. */
  readonly VIZMODE_ISSUER: string;
  /** vizmode-mcp's origin: the resource itself, whose viewer signs in here. */
  readonly VIZMODE_MCP_ORIGIN: string;
  /**
   * The site's origin (the `vizmode` Worker): sign-in may return to its
   * pages, and it reads the session cookie of this origin's host. In
   * production it is the issuer itself, the apex.
   */
  readonly VIZMODE_SITE_ORIGIN: string;
  /** "1" offers the stand-in provider, in local development only (standin/). */
  readonly VIZMODE_STANDIN?: string;

  /**
   * A secret: 32 bytes, base64, that seals sign-in state on its way
   * through a provider, and the stand-in's codes and tokens.
   */
  readonly VIZMODE_AUTH_KEY?: string;
  /** A secret of at least 32 characters that signs remembered consent. */
  readonly VIZMODE_CONSENT_SECRET?: string;
  /** The Google OAuth client's id and secret (README.md). */
  readonly GOOGLE_CLIENT_ID?: string;
  readonly GOOGLE_CLIENT_SECRET?: string;
  /** The GitHub OAuth app's id and secret (README.md). */
  readonly GITHUB_CLIENT_ID?: string;
  readonly GITHUB_CLIENT_SECRET?: string;

  /**
   * Voice minutes' pricing (credits/credits.ts): the minutes free each
   * month, and the packs, as `minutes:cents,…`.
   */
  readonly VIZMODE_FREE_MINUTES?: string;
  readonly VIZMODE_PACKS?: string;
  /**
   * Billing (billing/billing.ts), off until both exist: two secrets,
   * read here only and never sent anywhere but Stripe. In production
   * the key must be a restricted one (`rk_`).
   */
  readonly STRIPE_SECRET_KEY?: string;
  readonly STRIPE_WEBHOOK_SECRET?: string;
  /**
   * The billing audit's anchors (audit/): an R2 bucket under a bucket
   * lock, where each day's anchor can be neither overwritten nor
   * deleted. Unbound until the owner makes the bucket (README.md,
   * "Billing"); until then the audit writes no anchor and says so.
   */
  readonly AUDIT_ANCHORS?: R2Bucket;

  /**
   * vizmode-mcp's MemberRpc, which deletes a work account's stories and
   * then, through AuthRpc, its sign-in, as `review member delete` does:
   * what a work account's retention alarm asks for once it has gone
   * unused for 180 days (person/person-domain.ts). Absent where
   * vizmode-auth runs alone, as in its own tests.
   */
  readonly MEMBERS?: {
    expire(personId: string): Promise<boolean>;
  };

  /**
   * Set only by the tests: any fetch to the network fails, and says so
   * in the log, except the documents the tests serve as fixtures.
   */
  readonly VIZMODE_NO_NETWORK?: string;
  /** The tests' fixtures: JSON of URL to the body served for it. */
  readonly VIZMODE_TEST_FIXTURES?: string;
  /**
   * The tests' own retention for work accounts, in milliseconds, read
   * only with VIZMODE_NO_NETWORK set (person/person-ops.ts).
   */
  readonly VIZMODE_TEST_RETENTION_MS?: string;
  /**
   * The tests' own grace for a replaced refresh token, in milliseconds,
   * read only with VIZMODE_NO_NETWORK set (oauth/oauth-refresh.ts).
   */
  readonly VIZMODE_TEST_REFRESH_GRACE_MS?: string;
  /**
   * The tests' own life for an organization admin's proof code, in
   * milliseconds, read only with VIZMODE_NO_NETWORK set
   * (issuer/issuer-domain.ts).
   */
  readonly VIZMODE_TEST_PROOF_TTL_MS?: string;
  /**
   * Set only by the tests, read only with VIZMODE_NO_NETWORK: "later"
   * leaves the census untold as accounts and usage change, as before
   * it existed, for the backfill to count (census/census.ts).
   */
  readonly VIZMODE_TEST_CENSUS?: string;
}
