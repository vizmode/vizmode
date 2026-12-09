/**
 * A story's one page on the site, /story/<page>, as paths and links:
 * plain functions an island can use as well as a page (story-page.ts
 * says who sees what there).
 */

/** A page id, as the service makes them and every route accepts them. */
export function isPageId(id: string): boolean {
  return /^[\w-]{1,64}$/.test(id);
}

/** The story's page, as a path on this site. */
export function storyPath(page: string): string {
  return `/story/${encodeURIComponent(page)}`;
}

/** The story's page, as an address to share. */
export function storyUrl(origin: string, page: string): string {
  return new URL(storyPath(page), origin).toString();
}

/**
 * A revision of the story, as a path on this site: its content, posters,
 * card and assets beneath, the same for anyone and kept for good.
 */
export function revisionPath(page: string, revision: string): string {
  return `${storyPath(page)}/r/${encodeURIComponent(revision)}`;
}
