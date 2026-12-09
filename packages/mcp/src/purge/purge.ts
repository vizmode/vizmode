/**
 * Purging the edge's caches of the site's pages (mirror.ts's tags).
 *
 * The site keeps public pages in Cloudflare's cache for a short while
 * (and a published revision's bytes for long), through the Workers
 * Cache API, each tagged with what it shows (site's edge-cache.ts).
 * What a visitor may see changes only through the PublicDomain, which
 * purges those tags as each change reaches the read model.
 *
 * Why the zone's purge by tag, through Cloudflare's API:
 *
 * - The Cache API's own `cache.delete` purges one data center only,
 *   the one the call runs in; a story unshared would go on playing
 *   from every other until its copy expired. Purge through the API is
 *   global, and Cloudflare documents it as instant.
 * - Purge by URL can't reach every variant a list has (the gallery's
 *   searches, shelves, orders and cursors), and the Cache API's docs
 *   say not every purge endpoint reaches what it stored; purge by tag
 *   is the one they name for it, and one tag reaches every page that
 *   shows a story, whatever its address.
 * - Workers' own cache (`ctx.cache.purge`) needs no token, but purges
 *   only what the calling Worker and entrypoint stored, and the site's
 *   pages are stored by the site; it looks up before the Worker runs,
 *   so the site could not keep a signed-in person's request from it;
 *   and it is held to the Free plan's purge limits whatever the plan.
 *
 * The API's limits for tags are per account (5 requests a minute on
 * Free, with bursts of 25, more on paid plans; 100 tags a request), so
 * tags wait in the outbox (mirror-sql.ts) and go together, up to 100 a
 * request, and a refusal is tried again, backing off.
 *
 * Without a token (local development, the tests, and production until
 * its owner makes one) the site keeps nothing at the edge, since its
 * deploy turns its edge cache on only where vizmode-mcp has the token
 * (scripts/deploy.ts), and a purge is only logged, as "vizmode purge:
 * <tags>", which the tests read.
 */

/** What every purge logs where there is no API to purge through. */
export const PURGE_LOGGED = "vizmode purge:";

/** The most tags one request to the API may name. */
export const TAGS_PER_PURGE = 100;

export interface PurgeEnv {
  /**
   * A secret, optional: an API token with Cache Purge on the site's
   * zone. Unset, purges are logged, not made, and the site's deploy
   * leaves its edge cache off (VIZMODE_EDGE_CACHE).
   */
  readonly CLOUDFLARE_PURGE_TOKEN?: string;
  /** The site's zone, by name: vizmode.ai in production. */
  readonly VIZMODE_PURGE_ZONE?: string;
}

/** Why a purge failed, and when to try again if the API said. */
export class PurgeError extends Error {
  override readonly name = "PurgeError";
  readonly retryAfterMs: number | null;
  constructor(message: string, retryAfterMs: number | null) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

export type { Purger } from "./purge-ops.ts";
