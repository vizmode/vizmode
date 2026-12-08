/**
 * A gallery query from a URL, and its answer, shared by the gallery's
 * page and the JSON its search island asks for, so both read a URL the
 * same way.
 */

import { parseCategory } from "./contract/categories.ts";
import type { CategoryId } from "./contract/categories.ts";
import type { GalleryPage, GalleryQuery } from "./contract/contract.ts";
import type { GallerySort } from "./contract/ranking.ts";
import { DEFAULT_SORT, parseSort } from "./contract/ranking.ts";
import type { Env } from "./env.ts";
import { ServiceUnavailable, storiesOf } from "./stories.ts";

/** The longest query read; the rest of a pasted paragraph is ignored. */
const MAX_QUERY = 200;

export interface Asked {
  readonly q: string;
  readonly category: CategoryId | null;
  /** The order: Popular, unless the URL names Top or Newest. */
  readonly sort: GallerySort;
  readonly cursor: string | null;
}

export function askedOf(url: URL): Asked {
  const q = (url.searchParams.get("q") ?? "").slice(0, MAX_QUERY);
  const cursor = url.searchParams.get("cursor");
  return {
    q,
    category: parseCategory(url.searchParams.get("category")) ?? null,
    sort: parseSort(url.searchParams.get("sort")) ?? DEFAULT_SORT,
    cursor: cursor !== null && cursor.length <= 200 ? cursor : null,
  };
}

const EMPTY: GalleryPage = {
  stories: [],
  counts: {},
  total: 0,
  cards: 0,
  next: null,
};

/** The page asked for, or an empty one and `unavailable` if the service failed. */
export async function galleryPage(
  env: Env,
  asked: Asked,
): Promise<{ page: GalleryPage; unavailable: boolean }> {
  const query: GalleryQuery = {
    ...(asked.q.trim() === "" ? {} : { q: asked.q }),
    ...(asked.category === null ? {} : { category: asked.category }),
    ...(asked.sort === DEFAULT_SORT ? {} : { sort: asked.sort }),
    ...(asked.cursor === null ? {} : { cursor: asked.cursor }),
  };
  try {
    return {
      page: await storiesOf(env).listGallery(query),
      unavailable: false,
    };
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return { page: EMPTY, unavailable: true };
    }
    throw error;
  }
}
