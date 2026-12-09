/**
 * The headers that keep the apex safe to sign in on.
 *
 * vizmode.ai is where people sign in, approve clients, and see their
 * stories, and it also plays stories that carry code Claude wrote,
 * possibly for someone else. That code must never run as vizmode.ai,
 * where it could act with the visitor's session. So the site embeds a
 * story as Claude embeds an MCP App view, with the same strict policy:
 *
 * - The frame is `sandbox="allow-scripts"` and nothing else: an opaque
 *   origin of its own, never `allow-same-origin` (which with scripts
 *   could lift the sandbox), and no forms, popups, modals or top-level
 *   navigation. A link the story offers opens through the page around
 *   it, by postMessage (packages/viewer's relay.ts).
 * - The frame's document carries the same sandbox as a CSP, so its
 *   address opened in a tab of its own is sandboxed too, and a CSP that
 *   lets it reach nothing: no network at all (`connect-src 'none'`, and
 *   images, fonts and media only as data or blob), so code in a story
 *   can send nothing anywhere. Everything it shows arrives in the page
 *   or by postMessage from the trusted page around it.
 *
 * This mirrors the MCP App resource (core's APP_URI), which declares no
 * `_meta.ui.csp`, so hosts give it the specification's default: no
 * network connections and no network resources, its own inline code
 * only. Where the two differ: the site also states the sandbox in the
 * CSP, which a host applies only as the frame's attribute; it refuses
 * `eval` (the viewer runs components in its interpreter, as it does
 * where a host refuses it); and it lets any page frame a story, since
 * the story pages are what the embed page (/embed/…) nests inside
 * other sites, while the site's own pages may be framed only by itself.
 */
import {
  BEACON_REPORTS,
  BEACON_SOURCE,
  analyticsAllowed,
} from "./analytics.ts";

/** The only sandbox token a story's frame has. */
export const STORY_SANDBOX = "allow-scripts";

/**
 * The browser features a story's frame may use: sound before a click
 * where the browser allows it, and fullscreen. This grants features, not
 * sandbox tokens, so the sandbox stays as it is. Each feature is granted
 * to any origin (`*`) because the frame's origin is opaque. With the
 * default allowlist, Safari matches the grant against that opaque
 * origin instead of the address the frame loads, finds no match, and
 * denies the feature: in iPadOS and iOS Safari 26.5, a framed story had
 * `document.fullscreenEnabled` false, and the fullscreen button did
 * nothing.
 */
export const STORY_ALLOW = "autoplay *; fullscreen *";

/** A story's document's CSP: sandboxed, and reaching nothing. */
export const STORY_CSP = [
  `sandbox ${STORY_SANDBOX}`,
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data: blob:",
  "media-src data: blob:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors *",
].join("; ");

/**
 * Every page of the site's own. Its scripts are its own, and it talks
 * only to itself; a page that may carry the analytics beacon
 * (analytics.ts) may also load it from Cloudflare and report to it.
 * Forms post to the site, or to sign-out on the issuer, which is the
 * site's own origin in production and another port in development.
 * Browsers are told to reach the site over HTTPS alone (HSTS), since
 * the apex is where people sign in; they ignore it on plain HTTP, as in
 * local development.
 */
export function pageHeaders(
  issuer?: string,
  analytics = false,
): Readonly<Record<string, string>> {
  const forms = issuer === undefined ? "'self'" : `'self' ${issuer}`;
  const scripts = analytics
    ? `'self' 'unsafe-inline' ${BEACON_SOURCE}`
    : "'self' 'unsafe-inline'";
  const connect = analytics ? `'self' ${BEACON_REPORTS}` : "'self'";
  return {
    "content-security-policy": `frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action ${forms}; script-src ${scripts}; connect-src ${connect}`,
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "strict-transport-security": HSTS,
  };
}

/** A year, as HSTS is commonly kept; vizmode-auth sends the same. */
export const HSTS = "max-age=31536000";

/**
 * A request for an https site over plain HTTP, sent to the same path and
 * query over HTTPS: 308, so a form posted is posted again. Undefined
 * for anything else, and always for an http site, as in development.
 * Static files never reach the Worker; Cloudflare's "Always Use HTTPS"
 * is what sends those.
 */
export function toHttps(origin: string, url: URL): Response | undefined {
  const site = URL.parse(origin);
  if (
    site?.protocol !== "https:" ||
    url.protocol !== "http:" ||
    url.hostname !== site.hostname
  ) {
    return undefined;
  }
  return new Response(null, {
    status: 308,
    headers: {
      location: `${site.origin}${url.pathname}${url.search}`,
      "cache-control": "no-store",
    },
  });
}

/**
 * A response's Cache-Control with `no-transform` added, which is what
 * keeps Cloudflare's edge from injecting its analytics beacon into a
 * page (Web Analytics' automatic setup measures every page of the zone
 * otherwise). Every page the beacon may not go on carries it.
 */
export function withoutEdgeInjection(cacheControl: string | null): string {
  if (cacheControl === null || cacheControl.trim() === "") {
    return "no-transform";
  }
  return /(^|,)\s*no-transform\s*(,|$)/i.test(cacheControl)
    ? cacheControl
    : `${cacheControl}, no-transform`;
}

/** The embed page's: any site may frame it, and it posts no form. */
export const EMBED_CSP =
  "frame-ancestors *; object-src 'none'; base-uri 'self'; form-action 'none'";

/**
 * The headers a page the Worker renders leaves with: the site's own,
 * except that the embed page (/embed/<shareId>) may be framed by any
 * site. No other path may be.
 */
export function headersFor(
  pathname: string,
  issuer?: string,
): Readonly<Record<string, string>> {
  const headers = {
    ...pageHeaders(issuer, analyticsAllowed(pathname)),
    ...(CAPABILITY_PAGE.test(pathname)
      ? { "referrer-policy": "strict-origin" }
      : {}),
  };
  return /^\/embed\/[^/]+\/?$/.test(pathname)
    ? { ...headers, "content-security-policy": EMBED_CSP }
    : headers;
}

/**
 * Pages whose address is a capability or a person's own: a story's
 * page, whose id is its share link, a person's stories, and series and
 * embeds by id. A click from one sends only the site's origin as its
 * referrer, to the site's own pages too, so the address never reaches
 * another page's logs or its visit statistics.
 */
const CAPABILITY_PAGE = /^\/(?:story|mine|s|series|embed)(?:[/.?]|$)/;

/**
 * How long a browser keeps the site's player: for good, since its
 * address is its own digest (player.ts), so a new build is a new address
 * and nothing ever asks for an old one again.
 */
export const PLAYER_CACHE = "public, max-age=31536000, immutable";

/**
 * The same for the static files, which Workers static assets serve with
 * public/_headers: every page of the site's own, and the story files
 * among them, whose page-wide CSP is removed (`! content-security-
 * policy`) for the story's own: the site's player (/viewer/<digest>/
 * frame, player.ts) and its chunks (/viewer/lib/), kept for good, and
 * the home page's conversation (/stories/), its content, narration and
 * pictures.
 *
 * Each rule ends in a splat, because static assets answer a .html
 * address with a redirect to the address without it and serve the
 * document there: a rule naming only the .html address gave the
 * document itself the site's page CSP, without the sandbox and with
 * the network.
 */
export function headersFile(): string {
  // The static pages are the public ones: home, /mcp, /privacy, /terms.
  const lines = Object.entries(pageHeaders(undefined, true)).map(
    ([k, v]) => `  ${k}: ${v}`,
  );
  const story = `  ! content-security-policy\n  content-security-policy: ${STORY_CSP}`;
  return [
    `/*\n${lines.join("\n")}`,
    `/stories/*\n${story}\n  cache-control: no-transform`,
    `/viewer/*\n${story}\n  cache-control: ${PLAYER_CACHE}, no-transform`,
    // The player's chunks, which the page around a player fetches: kept
    // for good like the player, and readable from any origin, as public
    // files named by their digests are; their index changes with each
    // deploy.
    `/viewer/lib/*\n  access-control-allow-origin: *`,
    `/viewer/lib/chunks.json\n  ! cache-control\n  cache-control: no-cache`,
  ]
    .join("\n\n")
    .concat("\n");
}
