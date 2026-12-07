/**
 * Where a view's Share button goes: the story's own page on VizMode's
 * site, with its share sheet already open (`?share`, packages/site's
 * pages/mine/[id]). Sharing lives there, behind sign-in, because only
 * the site knows the person; the view only opens the page.
 *
 * The view builds the link from two things it already knows and no
 * story can write: its session, from the tool result the server sent,
 * and the site, which the hosted service names in the view's own page
 * (packages/mcp's mcp-ops.ts). A local server names no site, since a
 * story made there has no page on one, so its views offer no Share.
 */

/** The meta tag through which the hosted service names its site. */
export const SITE_META = "vizmode-site";

/** A session's name, as the server gives it. */
const SESSION = /^[\w-]{1,64}$/;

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
 * The story's own page on `site` with its share sheet open, or null when
 * the session is not a name the server gives, or the link would leave
 * the site.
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

/** What the button says: where the person goes to share. */
export function shareLabel(site: string): string {
  return `Share on ${new URL(site).host}`;
}
