/**
 * Sharing a story from the view it plays in, for a story with a page on
 * VizMode's site. The view's Share popover (ui/SharePopover.tsx) shows
 * the story's link, turns sharing by link on and off, and gives the
 * embed code, through the hosted service's own app-only tools
 * (packages/mcp's share-tools.ts), which the host forwards signed in as
 * the conversation's person; the service decides, never the view. For
 * the rest, downloads and publishing, the popover opens the story's own
 * page on the site with its share sheet open (`shareLink`).
 *
 * The view knows the site from the meta tag the hosted service writes
 * in its page (packages/mcp's mcp-ops.ts), read before any story's code
 * runs, and shows a link only if it is a page of that site. A local
 * server names no site, since a story made there has no page on one, so
 * its views offer no Share.
 */

/** The meta tag through which the hosted service names its site. */
export const SITE_META = "vizmode-site";

/** A session's name, as the server gives it. */
const SESSION = /^[\w-]{1,64}$/;

/** A story's page id, as the service makes them. */
const PAGE = /^[\w-]{1,64}$/;

/**
 * The site's origin from what the page names, or null if it names none
 * or names anything but an origin: https, or http on this machine for
 * local development.
 */
export function siteOf(named: string | null | undefined): string | null {
  if (typeof named !== "string" || named.length > 200) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(named);
  } catch {
    return null;
  }
  const local =
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  if (url.protocol !== "https:" && !local) {
    return null;
  }
  if (
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    return null;
  }
  return url.origin;
}

/**
 * The story's page on `site` by the story's own name, with its share
 * sheet open, or null when the session is not a name the server gives,
 * or the link would leave the site: where the popover's More goes. The
 * site signs its owner in if need be and sends them on to the page,
 * which a private story's own address, to anyone signed out, is not.
 */
export function shareLink(site: string, session: string): string | null {
  if (!SESSION.test(session)) {
    return null;
  }
  const url = new URL(`/mine/${session}`, site);
  url.search = "share";
  return url.origin === new URL(site).origin &&
    url.pathname === `/mine/${session}`
    ? url.href
    : null;
}

/** The site as the popover names it: its host, as "vizmode.ai". */
export function siteName(site: string): string {
  return new URL(site).host;
}

/** A story's sharing, as the service says it stands. */
export interface Sharing {
  /** The story's one page on the site, the link it is shared by. */
  readonly url: string;
  /** Whether anyone with the link may watch the story as it stands. */
  readonly shared: boolean;
  /** Whether it is in the gallery, where anyone may watch what review approved. */
  readonly published: boolean;
}

/**
 * The service's answer as a Sharing, or null for anything else: above
 * all a link that is not a story's page on `site`, which the view must
 * never offer to be copied.
 */
export function sharingOf(answer: unknown, site: string): Sharing | null {
  if (answer === null || typeof answer !== "object") {
    return null;
  }
  const { url, shared, published } = answer as Record<string, unknown>;
  if (
    typeof url !== "string" ||
    typeof shared !== "boolean" ||
    typeof published !== "boolean"
  ) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const page = /^\/story\/([^/]*)$/.exec(parsed.pathname)?.[1];
  if (
    parsed.origin !== new URL(site).origin ||
    page === undefined ||
    !PAGE.test(page) ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    return null;
  }
  return { url: parsed.href, shared, published };
}

/**
 * The embed code, as the service gives it, or null for anything that
 * is not one iframe of `site`'s embed page.
 */
export function embedOf(answer: unknown, site: string): string | null {
  const code = (answer as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || code.length > 2000) {
    return null;
  }
  const src = /^<iframe src="([^"]+)"[^<>]*><\/iframe>$/.exec(code)?.[1];
  if (src === undefined) {
    return null;
  }
  try {
    const url = new URL(src.replaceAll("&amp;", "&"));
    return url.origin === new URL(site).origin &&
      url.pathname.startsWith("/embed/")
      ? code
      : null;
  } catch {
    return null;
  }
}

/** The service's refusal, in its own words, which the view shows as they are. */
export class Refused extends Error {}

/**
 * What the view needs of the service to share a story: what stands,
 * the switch, and the embed code. Each rejects with a Refused in the
 * service's own words where it refuses, and with any other error where
 * the service could not be reached.
 */
export interface ShareService {
  sharing(): Promise<Sharing>;
  setShared(shared: boolean): Promise<Sharing>;
  embed(): Promise<string>;
}

/** The app-only tools the service shares a story by (packages/mcp's share-tools.ts). */
export const SHARE_TOOLS = {
  sharing: "scene_view_sharing",
  setSharing: "scene_view_set_sharing",
  embed: "scene_view_embed",
} as const;
