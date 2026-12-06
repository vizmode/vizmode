/**
 * The Worker's bindings, by hand rather than generated, and named
 * rather than global, so that vizmode-mcp, which binds this Worker, can
 * import the type without a collision.
 */

import type { PersonDomain } from "./person/person-domain.ts";

export interface Env {
  /** workers-oauth-provider's store: clients, grants, tokens, by hash. */
  readonly OAUTH_KV: KVNamespace;
  /** One per person: who they are, and their signed-in browsers. */
  readonly PersonDomain: DurableObjectNamespace<PersonDomain>;
  readonly SIGNIN_LIMIT: RateLimit;
  readonly TOKEN_LIMIT: RateLimit;
  readonly REGISTER_LIMIT: RateLimit;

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
   * Set only by the tests: any fetch to the network fails, and says so
   * in the log, except the documents the tests serve as fixtures.
   */
  readonly VIZMODE_NO_NETWORK?: string;
  /** The tests' fixtures: JSON of URL to the body served for it. */
  readonly VIZMODE_TEST_FIXTURES?: string;
}
