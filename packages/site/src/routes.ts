/**
 * Which paths are whose, read from a URL: the viewer's API (viewer.ts)
 * and where a returning sign-in may go. Kept apart from the modules
 * that serve them so the tests can read them without a Worker.
 */

const API =
  /^\/api\/(?:explainers|sessions\/[\w-]+(?:\/(?:live|assets\/.+|export\.html|export\.mp4|poster\.png))?)$/;

/** Whether a path is the viewer API's, which vizmode-mcp's ViewerRpc answers. */
export function isViewerApi(pathname: string): boolean {
  return API.test(pathname);
}

/**
 * A path on this site to go on to, or `fallback`: one slash and a path,
 * never `//host` or `/\host`, which browsers read as another site.
 */
export function localPath(to: string | null, fallback: string): string {
  return to !== null && /^\/(?![/\\])[^\s\\]*$/.test(to) ? to : fallback;
}

/**
 * A page's address as people see it. A prerendered page is built as a
 * file (`build.format: "file"`), so while it renders Astro gives its
 * path as /privacy.html or /index.html, while static assets serve it at
 * /privacy and /.
 */
export function pagePath(pathname: string): string {
  const bare = pathname.replace(/\.html$/, "").replace(/(^|\/)index$/, "$1");
  return bare === "" ? "/" : bare;
}
