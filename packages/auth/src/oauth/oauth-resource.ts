/**
 * vizmode-mcp's endpoint as an OAuth protected resource (RFC 8707): the
 * one value every grant and token is bound to, and what may be taken
 * for it.
 */

import type { Env } from "../cloudflare.ts";

/**
 * The one resource tokens are issued for: vizmode-mcp's endpoint, which
 * is its whole origin. Written as the origin, with no trailing slash,
 * as MCP's authorization asks of a canonical URI; the library treats
 * the empty path and "/" as one (RFC 3986 §6.2.3), so a client that
 * sends `https://mcp.vizmode.ai/`, as a URL parser writes it, names the
 * same resource and is bound to this form.
 */
export function mcpResource(env: Env): string {
  return env.VIZMODE_MCP_ORIGIN;
}

/**
 * The resource a value names, if it names vizmode-mcp's: the origin,
 * with or without its trailing slash, its scheme and host in any case
 * and its default port written or not, as a URL parser reads them.
 * Anything with a path, a query, credentials or a fragment, even an
 * empty one, is another resource: `/mcp` included, which tokens were
 * bound to before the endpoint moved to the root.
 */
export function canonicalResource(env: Env, value: string): string | null {
  const url = URL.parse(value);
  return url?.href === `${url?.origin}/` && url.origin === mcpResource(env)
    ? mcpResource(env)
    : null;
}
