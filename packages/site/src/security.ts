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

/** A script's hash as a CSP source: `'sha256-…'`. */
const SCRIPT_HASH = /'sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}'/g;

/** The script hashes a policy names, in order, each once. */
export function scriptHashes(policy: string | null): string[] {
  return [...new Set(policy?.match(SCRIPT_HASH) ?? [])];
}

/**
 * Every page of the site's own. Everything it loads is its own (the
 * `default-src 'self'` baseline), but for pictures, sound and fonts
 * made in the page (data: and blob:), and the analytics beacon from
 * Cloudflare on a page that may carry it (analytics.ts). Its scripts
 * are its own files, or inline ones named by their hashes, which
 * Astro computes for each page (astro.config.ts): never any inline
 * script, so markup slipped into a page can't run. Styles may be
 * inline, since islands set style attributes, which no hash allows.
 * Forms post to the site, or to sign-out on the issuer, which is the
 * site's own origin in production and another port in development.
 * Browsers are told to reach the site over HTTPS alone (HSTS), since
 * the apex is where people sign in; they ignore it on plain HTTP, as in
 * local development.
 */
export function pageHeaders(
  issuer?: string,
  analytics = false,
  hashes: readonly string[] = [],
): Readonly<Record<string, string>> {
  const forms = issuer === undefined ? "'self'" : `'self' ${issuer}`;
  const scripts = [
    "'self'",
    ...(analytics ? [BEACON_SOURCE] : []),
    ...hashes,
  ].join(" ");
  const connect = analytics ? `'self' ${BEACON_REPORTS}` : "'self'";
  const csp = [
    "frame-ancestors 'self'",
    "default-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${forms}`,
    `script-src ${scripts}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect}`,
  ].join("; ");
  return {
    "content-security-policy": csp,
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

/**
 * The embed page's: the site's own, but any site may frame it, and it
 * posts no form.
 */
export function embedCsp(hashes: readonly string[] = []): string {
  return (
    pageHeaders(undefined, false, hashes)["content-security-policy"] ?? ""
  )
    .replace("frame-ancestors 'self'", "frame-ancestors *")
    .replace("form-action 'self'", "form-action 'none'");
}

/**
 * The headers a page the Worker renders leaves with: the site's own,
 * with the hashes of the inline scripts Astro rendered on it, except
 * that the embed page (/embed/<shareId>) may be framed by any site. No
 * other path may be.
 */
export function headersFor(
  pathname: string,
  issuer?: string,
  hashes: readonly string[] = [],
): Readonly<Record<string, string>> {
  const headers = {
    ...pageHeaders(issuer, analyticsAllowed(pathname), hashes),
    ...(CAPABILITY_PAGE.test(pathname)
      ? { "referrer-policy": "strict-origin" }
      : {}),
  };
  return /^\/embed\/[^/]+\/?$/.test(pathname)
    ? { ...headers, "content-security-policy": embedCsp(hashes) }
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
 * Whether a response's CSP is the one Astro rendered for a page (its
 * script hashes, to fold into the site's policy), not one a story's
 * data or player carries (media.ts), which is kept as it is.
 */
export function astroPolicy(policy: string | null): boolean {
  return (
    policy !== null &&
    /(^|;)\s*script-src\b/.test(policy) &&
    !/\bsandbox\b/.test(policy) &&
    !/\bframe-ancestors\b/.test(policy)
  );
}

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
export function headersFile(hashes: readonly string[] = []): string {
  // The static pages are the public ones: home, /mcp, /privacy, /terms,
  // with the hashes of their inline scripts (scripts/static-csp.ts).
  const lines = Object.entries(pageHeaders(undefined, true, hashes)).map(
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
    // deploy. Without `no-transform`, which also keeps the edge from
    // compressing a file: a chunk is no page, so nothing is injected
    // into it, and MathJax goes out at a third of its size.
    `/viewer/lib/*\n  access-control-allow-origin: *\n  ! cache-control\n  cache-control: ${PLAYER_CACHE}`,
    `/viewer/lib/chunks.json\n  ! cache-control\n  cache-control: no-cache`,
  ]
    .join("\n\n")
    .concat("\n");
}

/**
 * What Cloudflare reads of a _headers file: at most 100 rules, and no
 * line past 2,000 characters. A rule past either is dropped without a
 * word, and a page it held is then served with no CSP at all.
 */
export const HEADERS_LIMITS = { rules: 100, line: 2000 } as const;

/** A static page's own inline scripts: its path as served, and their hashes. */
export interface PageHashes {
  readonly path: string;
  readonly hashes: readonly string[];
}

/**
 * The static files' headers (headersFile, as the build left them, with
 * whatever the adapter added) with the static pages' inline script
 * hashes (scripts/static-csp.ts). The hashes every page shares go in the
 * `/*` rule's CSP; a page with scripts of its own, such as a server
 * island's loader, which carries a token for that page, gets a rule of
 * its own that sets its CSP whole. One rule holding every page's hashes
 * grew with each page until Cloudflare dropped it (2026-12-13). Every
 * other rule is kept as it is. Throws if the file would pass
 * HEADERS_LIMITS, so the build fails rather than ship a page unguarded.
 * The home page's hashes stay in `/*` (see `before`).
 */
export function headersWithHashes(
  file: string,
  shared: readonly string[],
  pages: readonly PageHashes[] = [],
): string {
  const csp = (hashes: readonly string[]): string =>
    pageHeaders(undefined, true, hashes)["content-security-policy"] ?? "";
  const rule =
    /(^|\n)(\/\*\n(?: {2}[^\n]*\n)*?) {2}content-security-policy: [^\n]*\n/;
  if (!rule.test(file)) {
    throw new Error("the static headers have no /* rule with a CSP");
  }
  // Wrangler sorts a static assets' rules by their paths' bytes before
  // the asset server applies them in that order, whatever the file's
  // order: a page whose path sorts before `/*`, which only `/` does,
  // meets its own rule first, and `/*` then adds a second policy beside
  // it. Its hashes go in `/*` instead.
  const before = (path: string): boolean => {
    const a = new TextEncoder().encode(path);
    const b = new TextEncoder().encode("/*");
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) {
        return (a[i] ?? 0) < (b[i] ?? 0);
      }
    }
    return a.length < b.length;
  };
  const all = [
    ...new Set([
      ...shared,
      ...pages.filter((p) => before(p.path)).flatMap((p) => p.hashes),
    ]),
  ];
  const own = pages
    .filter((p) => !before(p.path))
    .filter((p) => p.hashes.some((h) => !all.includes(h)))
    .map(
      (p) =>
        `${p.path}\n  ! content-security-policy\n  content-security-policy: ${csp([...all, ...p.hashes.filter((h) => !all.includes(h))])}\n`,
    );
  const out = [
    file.replace(rule, `$1$2  content-security-policy: ${csp(all)}\n`),
    ...own,
  ].join("\n");
  const rules = out.split("\n").filter((l) => /^\S/.test(l)).length;
  if (rules > HEADERS_LIMITS.rules) {
    throw new Error(
      `the static headers have ${rules} rules; Cloudflare reads ${HEADERS_LIMITS.rules}`,
    );
  }
  const long = out.split("\n").find((l) => l.length > HEADERS_LIMITS.line);
  if (long !== undefined) {
    throw new Error(
      `a static header is ${long.length} characters; Cloudflare reads ${HEADERS_LIMITS.line}: ${long.slice(0, 80)}…`,
    );
  }
  return out;
}
