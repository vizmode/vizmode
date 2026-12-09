/**
 * Visit statistics, from Cloudflare Web Analytics: cookieless, storing
 * nothing on the device and fingerprinting no one, it counts page views,
 * visits, referrers, countries, devices and Web Vitals in aggregate. So
 * the site asks no consent and shows no banner (the privacy page says
 * so).
 *
 * The beacon goes on the site's public pages only. Never on a person's
 * own pages (/account, /mine, /s/…), a story's page (/story/…), which is its
 * owner's own page when they look at it, the embed page that other sites frame
 * (/embed/…), a story's sandboxed player, or anything vizmode-auth
 * serves, which is another Worker's and never renders this. And only
 * when VIZMODE_WEB_ANALYTICS_TOKEN is set (the site's token from the
 * Cloudflare dashboard, which is public), so a local or test build
 * sends nothing.
 */

/** The beacon's script. */
export const BEACON_SCRIPT =
  "https://static.cloudflareinsights.com/beacon.min.js";

/**
 * The beacon's host, as the public pages' CSP allows it. The host, not
 * the script's path: Cloudflare's edge can also inject the beacon
 * itself, at a versioned path under beacon.min.js/, and an exact path
 * would block it.
 */
export const BEACON_SOURCE = "https://static.cloudflareinsights.com";

/** Where the beacon reports, for a beacon embedded by hand. */
export const BEACON_REPORTS = "https://cloudflareinsights.com";

/** The paths the beacon never goes on. */
const PRIVATE =
  /^\/(?:account|mine|s|story|series|embed|auth|api|viewer|stories|oembed)(?:[/.?]|$)/;

/** Whether a page at this path may carry the beacon. */
export function analyticsAllowed(pathname: string): boolean {
  return !PRIVATE.test(pathname);
}

/** The beacon's tag for a page, or null for none. */
export function beacon(
  token: string | undefined,
  pathname: string,
): { readonly src: string; readonly config: string } | null {
  if (
    token === undefined ||
    !/^[\w-]{8,64}$/.test(token) ||
    !analyticsAllowed(pathname)
  ) {
    return null;
  }
  return { src: BEACON_SCRIPT, config: JSON.stringify({ token }) };
}
