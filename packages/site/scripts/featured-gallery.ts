/**
 * The home page's featured stories (src/featured.ts) as the live
 * gallery has them: what `pnpm --filter @vizmode/site featured` copies
 * into the build, and what a deploy checks first, so that a featured
 * story its author has taken out of the gallery, or deleted, comes off
 * the home page at the next deploy rather than going out again
 * (packages/mcp/scripts/deploy.ts).
 */

import type {
  CompactSeries,
  CompactStory,
  GalleryPage,
} from "../src/contract/contract.ts";

/** A featured id's card, and the gallery id its posters are served by. */
export interface Found {
  readonly card: CompactStory | CompactSeries;
  /** A story's own id; a series' cover's. */
  readonly posterId: string;
}

/**
 * Walks the public gallery's pages (/gallery.json, what the search
 * island reads) until each id is found, or the gallery ends. Only a
 * published story, or a series shown in the gallery, is there.
 */
export async function inGallery(
  site: string,
  ids: readonly string[],
  get: (url: URL) => Promise<Response> = (url) => fetch(url),
): Promise<Map<string, Found>> {
  const found = new Map<string, Found>();
  let cursor: string | null = null;
  do {
    const url = new URL("/gallery.json", site);
    if (cursor !== null) {
      url.searchParams.set("cursor", cursor);
    }
    const res = await get(url);
    if (!res.ok) {
      throw new Error(`${url.href} answered ${res.status}; try again later`);
    }
    const page = (await res.json()) as GalleryPage;
    for (const s of page.stories) {
      if (!ids.includes(s.id)) {
        continue;
      }
      found.set(
        s.id,
        s.kind === "series"
          ? {
              card: {
                kind: "series",
                id: s.id,
                title: s.title,
                stories: s.stories,
                cover: s.cover,
              },
              posterId: s.cover.id,
            }
          : {
              card: {
                id: s.id,
                page: s.page,
                title: s.title,
                durationSeconds: s.durationSeconds,
              },
              posterId: s.id,
            },
      );
    }
    cursor = page.next;
  } while (cursor !== null && found.size < ids.length);
  return found;
}

/**
 * Why the build may not go out with these featured stories: those no
 * longer in the gallery, by id and the title committed for them, and
 * what to do. Null when every one is still there.
 */
export async function featuredGone(
  site: string,
  featured: readonly { readonly id: string; readonly title: string }[],
  get?: (url: URL) => Promise<Response>,
): Promise<string[] | null> {
  const found = await inGallery(
    site,
    featured.map((f) => f.id),
    get,
  );
  const gone = featured.filter((f) => !found.has(f.id));
  return gone.length === 0
    ? null
    : [
        `the home page features ${gone.length === 1 ? "a story" : "stories"} no longer in the gallery at ${site}:`,
        ...gone.map((f) => `  ${f.id}  ${f.title}`),
        "remove each from FEATURED in packages/site/src/featured.ts, run `pnpm --filter @vizmode/site featured`, commit, and deploy again",
      ];
}
