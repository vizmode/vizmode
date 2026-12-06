/**
 * The authorization server, on workers-oauth-provider 1.x, as MCP's
 * 2026-07-28 authorization asks: Client ID Metadata Documents first,
 * dynamic registration as the fallback, PKCE with S256 for public
 * clients, every grant and token bound to one resource (RFC 8707),
 * refresh tokens that rotate, and RFC 8414 metadata.
 *
 * The library serves discovery, the token endpoint (with revocation)
 * and registration; /authorize is ours (authorize/).
 */

import { OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../cloudflare.ts";

/**
 * Everything this server grants. One scope covers all of VizMode's
 * tools, since none is riskier than the rest: each acts only on the
 * person's own explainers. offline_access asks for a refresh token.
 */
export const SCOPE = "explainers";
export const SCOPES = [SCOPE, "offline_access"];

/** The one resource tokens are issued for: vizmode-mcp's endpoint. */
export function mcpResource(env: Env): string {
  return `${env.VIZMODE_MCP_ORIGIN}/mcp`;
}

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
        resources: [mcpResource(env)],
        scopesSupported: SCOPES,
        clientIdMetadataDocumentEnabled: true,
        // Deprecated by MCP for new clients, kept for those without CIMD.
        clientRegistrationEndpoint: "/oauth/register",
        // An hour's access, renewed by a refresh token that rotates on
        // every use; a grant lives while it is used, and ends after a
        // month unused or a year in all.
        accessTokenTTL: 60 * 60,
        refreshTokenTTL: 365 * 24 * 60 * 60,
        refreshTokenIdleTTL: 30 * 24 * 60 * 60,
        cookiePrefix: COOKIE_PREFIX,
        onError: ({ code, description, status, internal }) => {
          console.warn(
            `vizmode-auth: ${status} ${code}: ${description}${internal === undefined ? "" : ` (${JSON.stringify(internal)})`}`,
          );
        },
      }),
    };
  }
  return made.server;
}
