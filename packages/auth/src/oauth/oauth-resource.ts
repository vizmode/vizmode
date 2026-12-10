/**
 * vizmode-mcp's endpoints as OAuth protected resources (RFC 8707): the
 * values every grant and token is bound to, one each, and what may be
 * taken for them.
 */

import type { Env } from "../cloudflare.ts";

/**
 * The resource tokens are issued for by default: vizmode-mcp's endpoint,
 * which is its whole origin. Written as the origin, with no trailing slash,
 * as MCP's authorization asks of a canonical URI; the library treats
 * the empty path and "/" as one (RFC 3986 §6.2.3), so a client that
 * sends `https://mcp.vizmode.ai/`, as a URL parser writes it, names the
 * same resource and is bound to this form.
 */
export function mcpResource(env: Env): string {
  return env.VIZMODE_MCP_ORIGIN;
}

/**
 * The unvoiced endpoint's path on vizmode-mcp's origin, its
 * UNVOICED_PATH: MCP that asks for no speech, for the Connectors
 * Directory (notebooks/hosting.md, 2026-12-10).
 */
export const UNVOICED_PATH = "/unvoiced";

/**
 * The unvoiced endpoint as a resource of its own, so a token for it is
 * refused at the root, and a token for the root is refused there.
 */
export function unvoicedResource(env: Env): string {
  return `${env.VIZMODE_MCP_ORIGIN}${UNVOICED_PATH}`;
}

/** Every resource tokens are issued for: the root first, the default. */
export function mcpResources(env: Env): readonly string[] {
  return [mcpResource(env), unvoicedResource(env)];
}

/**
 * The resource a value names, if it names one of vizmode-mcp's: the
 * origin, with or without its trailing slash, or the origin and
 * UNVOICED_PATH exactly, its scheme and host in any case and its
 * default port written or not, as a URL parser reads them. Anything
 * else with a path, a query, credentials or a fragment, even an empty
 * one, is another resource: `/mcp` included, which tokens were bound to
 * before the endpoint moved to the root.
 */
export function canonicalResource(env: Env, value: string): string | null {
  const url = URL.parse(value);
  if (url === null || url.origin !== mcpResource(env)) {
    return null;
  }
  if (url.href === `${url.origin}/`) {
    return mcpResource(env);
  }
  return url.href === unvoicedResource(env) ? unvoicedResource(env) : null;
}
