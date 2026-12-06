/**
 * The links a story may open, read from what its sandboxed frame asks
 * for by postMessage (security.ts says why it opens none itself). The
 * page around the frame opens them, in a tab of their own with no way
 * back to this one: pages elsewhere, a source the story cites, and on
 * this site only the paths `own` allows, its downloads. Anything else,
 * this site's pages above all, is refused, so a story cannot send a
 * person to the consent page or sign them out.
 */

/** The URL to open, or null for anything the frame may not open. */
export function storyLink(
  href: unknown,
  site: string,
  own: (pathname: string) => boolean = () => false,
): URL | null {
  if (typeof href !== "string" || href.length > 2000) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }
  if (url.username !== "" || url.password !== "") {
    return null;
  }
  return url.origin === new URL(site).origin && !own(url.pathname) ? null : url;
}
