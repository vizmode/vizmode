/**
 * Floods of cheap requests (pages, the viewer's API, the story service's
 * reads), limited at the edge by Cloudflare's rate limiting, per
 * address. Workers' rate limiting counts per location and roughly,
 * which is what this needs: a flood slowed, never a person metered.
 * Costly work has its exact limits in the person's object, in
 * vizmode-auth (its usage/).
 *
 * A story's narration and pictures, and posters, are not counted: one
 * play fetches dozens, a gallery page shows dozens of posters, and a
 * classroom shares one address.
 */

/** The binding, as the site calls it (cloudflare.config.ts's PAGE_LIMIT). */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** Paths whose requests are a story's assets, never counted. */
const ASSETS =
  /^\/(?:(?:story|shared)\/[\w-]+\/assets\/|api\/sessions\/[\w-]+\/assets\/)/;

/** A story's poster, in either theme, wherever it is served from. */
const POSTER = /\/poster(?:-light)?\.png$/;

/** Whether a request to this path counts against the address's limit. */
export function counted(pathname: string): boolean {
  return !ASSETS.test(pathname) && !POSTER.test(pathname);
}

/**
 * A 429 for an address past its limit, or undefined to go on. Without
 * the binding (a test's Worker), nothing is limited.
 */
export async function limited(
  limiter: RateLimiter | undefined,
  request: Request,
  pathname: string,
): Promise<Response | undefined> {
  if (limiter === undefined || !counted(pathname)) {
    return undefined;
  }
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = await limiter.limit({ key });
  if (success) {
    return undefined;
  }
  return new Response("Too many requests from this address. Wait a minute.", {
    status: 429,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "retry-after": "60",
      "cache-control": "no-store",
    },
  });
}
