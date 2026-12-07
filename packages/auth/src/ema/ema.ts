/**
 * Auto-connect: Claude's name for Enterprise Managed Auth (EMA), which
 * connects an organization's members to VizMode with no sign-in and no
 * consent screen. The client presents a signed identity assertion, an
 * ID-JAG (draft-ietf-oauth-identity-assertion-authz-grant), at the
 * token endpoint with the JWT bearer grant (RFC 7523), authenticating
 * itself with a signed client assertion (private_key_jwt), and gets the
 * same access token for vizmode-mcp an interactive sign-in gets, with
 * no refresh token: it presents a new assertion when the token ends.
 *
 * workers-oauth-provider runs the grant and checks the assertion: its
 * typ, alg, signature against the issuer's keys, aud, client_id, sub,
 * exp, iat, nbf, lifetime, resource and a first replay marker. This
 * aspect says which issuers it may trust and where their keys are
 * (ema-discovery.ts), who an assertion signs in (ema-ops.ts), spends
 * each jti exactly once (issuer/), and says what failed in words an
 * organization's admin can act on from Claude's connection test.
 * notebooks/hosting.md has the sources and the decisions.
 */

/** The grant type, in the token request and the server's metadata. */
export const JWT_BEARER = "urn:ietf:params:oauth:grant-type:jwt-bearer";

/**
 * The one client that may use the grant: Claude's confidential client,
 * a Client ID Metadata Document whose keys (its jwks_uri) sign its
 * client assertions. claude.com's Enterprise Managed Auth docs name it.
 */
export const CLAUDE_CLIENT =
  "https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client";

/** The signing algorithms accepted on an assertion, as Claude's docs ask. */
export const ALGORITHMS = ["ES256", "RS256"];

/** Clock skew allowed on an assertion's times, at most what Claude's docs allow. */
export const CLOCK_SKEW_SECONDS = 60;

/**
 * The longest an assertion may live from iat to exp. Claude's live 45
 * seconds; an identity provider's may be longer.
 */
export const MAX_ASSERTION_SECONDS = 300;

/** An OAuth error the token endpoint answers, with words for the admin. */
export interface Denial {
  readonly error:
    | "invalid_grant"
    | "invalid_client"
    | "invalid_scope"
    | "unauthorized_client"
    | "access_denied"
    | "temporarily_unavailable";
  readonly description: string;
  /** For temporarily_unavailable: 429, and when to try again. */
  readonly retryAfterSeconds?: number;
}

/**
 * What one token request learned on its way through the library's
 * grant, kept beside the request (ema-ops.ts): the denial our checks
 * made, which the library can only answer as a generic failure.
 */
export interface Trace {
  denial?: Denial;
}
