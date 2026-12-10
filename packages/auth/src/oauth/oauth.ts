/**
 * The authorization server, on workers-oauth-provider 1.x, as MCP's
 * 2026-07-28 authorization asks: Client ID Metadata Documents first,
 * dynamic registration as the fallback, PKCE with S256 for public
 * clients, every grant and token bound to one resource (RFC 8707) of
 * vizmode-mcp's two (oauth-resource.ts), refresh tokens that rotate,
 * and RFC 8414 metadata.
 *
 * The library serves discovery, the token endpoint (with revocation)
 * and registration; /authorize is ours (authorize/).
 */

import type { OAuthResourceTokenValidation } from "@cloudflare/workers-oauth-provider";
import { OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";
import type { GrantProps } from "../authorize/authorize-routes.ts";
import type { Env } from "../cloudflare.ts";
import { CLOCK_SKEW_SECONDS, MAX_ASSERTION_SECONDS } from "../ema/ema.ts";
import * as Ema from "../ema/ema-ops.ts";
import * as OAuthGrants from "./oauth-grants.ts";
import {
  canonicalResource,
  mcpResource,
  mcpResources,
} from "./oauth-resource.ts";

/**
 * Everything this server grants. One scope covers all of VizMode's
 * tools, since none is riskier than the rest: each acts only on the
 * person's own explainers. offline_access asks for a refresh token.
 */
export const SCOPE = "explainers";
export const SCOPES = [SCOPE, "offline_access"];

/** Where the library's cookies go: consent handles, remembered approvals. */
export const COOKIE_PREFIX = "__Host-vizmode-oauth-";

let made: { key: string; server: OAuthAuthorizationServer<Env> } | undefined;

/**
 * The server for this Worker's configuration, made once: its issuer
 * and resources are fixed at construction, and come from vars.
 */
export function authorizationServer(env: Env): OAuthAuthorizationServer<Env> {
  const key = `${env.VIZMODE_ISSUER} ${env.VIZMODE_MCP_ORIGIN}`;
  if (made?.key !== key) {
    made = {
      key,
      server: new OAuthAuthorizationServer<Env>({
        issuer: env.VIZMODE_ISSUER,
        // The root and the unvoiced endpoint. A client that names none,
        // and a grant from before there were two, is the root's.
        resources: [...mcpResources(env)],
        defaultResource: mcpResource(env),
        legacyGrantResource: mcpResource(env),
        scopesSupported: SCOPES,
        clientIdMetadataDocumentEnabled: true,
        // Deprecated by MCP for new clients, kept for those without CIMD.
        clientRegistrationEndpoint: "/oauth/register",
        // An hour's access, renewed by a refresh token that rotates on
        // every use; a grant lives while it is used, and ends after a
        // month unused or a year in all.
        accessTokenTTL: 60 * 60,
        refreshTokenTTL: OAuthGrants.GRANT_LIFETIME_SECONDS,
        refreshTokenIdleTTL: OAuthGrants.GRANT_IDLE_SECONDS,
        cookiePrefix: COOKIE_PREFIX,
        // A code or refresh token is exchanged only while the grant's
        // person is still here, and a refresh renews its grant only
        // within the grant's year (oauth-grants.ts).
        tokenExchangeCallback: OAuthGrants.exchanging,
        // Auto-connect: an organization's member, by an identity
        // assertion its issuer signed, exchanged by Claude's client
        // with the JWT bearer grant (ema/). An hour's token and no
        // refresh token: the client brings a new assertion.
        enterpriseManagedAuthorization: {
          trustedIssuers: Ema.trustedIssuers,
          mapClaims: Ema.mapClaims,
          clockSkewSeconds: CLOCK_SKEW_SECONDS,
          maxAssertionLifetimeSeconds: MAX_ASSERTION_SECONDS,
        },
        // Logged whole, and answered in words that say which check
        // failed (ema-ops.ts's describe), so an organization's admin
        // can act on what Claude's connection test shows them.
        onError: ({ code, description, status, headers, internal }) => {
          const said = Ema.describe(code, internal) ?? description;
          console.warn(
            `vizmode-auth: ${status} ${code}: ${said}${internal === undefined ? "" : ` (${JSON.stringify(internal)})`}`,
          );
          if (said === description) {
            return undefined;
          }
          return new Response(
            JSON.stringify({ error: code, error_description: said }),
            {
              status,
              headers: { ...headers, "Content-Type": "application/json" },
            },
          );
        },
      }),
    };
  }
  return made.server;
}

/**
 * A token presented to vizmode-mcp, checked for the resource it was
 * presented at, one of the two this server issues for: the library's
 * check of the token itself, its audience included, and then the
 * person's object's, that the grant still stands (oauth-grants.ts). A
 * token bound to any other resource, the other endpoint's or the
 * `/mcp` of before the endpoint moved, is no token here. A token whose grant outlived its
 * person is refused, and the grant revoked then, as the deletion that
 * missed it would have.
 */
export async function validateToken(
  env: Env,
  resource: string,
  token: string,
): Promise<OAuthResourceTokenValidation<GrantProps> | null> {
  const canonical = canonicalResource(env, resource);
  if (canonical === null) {
    return null;
  }
  const server = authorizationServer(env);
  const valid = await server.validateToken<GrantProps>(canonical, token, env);
  if (valid === null) {
    return null;
  }
  if (await OAuthGrants.stands(env, valid.userId, valid.props)) {
    return valid;
  }
  // Tokens are `userId:grantId:secret`, as the library issues them, and
  // this one is the library's, as it just checked.
  const [userId, grantId] = token.split(":");
  console.log("vizmode-auth: refused a token whose account is gone");
  try {
    await server.getOAuthApi(env).revokeGrant(grantId!, userId!);
  } catch (error) {
    // Refused all the same: the next use tries again.
    console.warn("vizmode-auth: could not revoke an orphaned grant", error);
  }
  return null;
}
