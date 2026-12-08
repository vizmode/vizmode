/**
 * The home page's "More stories": gallery stories chosen by hand, in
 * the order they show. The row is part of the prerendered page and
 * changes only with a deploy, never with the gallery's ranking.
 *
 * To change it, edit FEATURED, then run
 *
 *   pnpm --filter @vizmode/site featured
 *
 * which reads each story's card and posters from the live gallery
 * (scripts/featured.ts), refuses any id that is not published, and
 * writes them here to commit: the cards to featured.json, the posters
 * to featured/ beside src/, which scripts/assets.ts copies to
 * public/featured/. The build itself never asks the gallery.
 */

import type { CompactStory } from "./contract/contract.ts";
import cards from "./featured.json" with { type: "json" };

/** Gallery ids (GalleryStory.id), in the order the row shows them. */
export const FEATURED: readonly string[] = [
  "RXqzvWv0ydUm", // How a sewing machine works
  "h8wevpj54kHj", // How VizMode works, 1: From a question to a narrated scene
  "C4SLxUeJcGmi", // How the Riemann hypothesis proof works
  "aORUaN8z22wx", // Soft scrambled eggs
];

/** A featured story's card and where its poster is served. */
export interface Featured {
  readonly story: CompactStory;
  /** The dark poster; the light one sits beside it (poster.ts). */
  readonly poster: string;
}

/** Where a featured story's dark poster is served from. */
export function featuredPoster(id: string): string {
  return `/featured/${id}.png`;
}

/**
 * The row, in FEATURED's order. A story without a committed card
 * stops the build, saying how to fetch it.
 */
export function featuredStories(): readonly Featured[] {
  const byId = new Map<string, CompactStory>(cards.map((c) => [c.id, c]));
  return FEATURED.map((id) => {
    const story = byId.get(id);
    if (story === undefined) {
      throw new Error(
        `featured story ${id} has no committed card: run \`pnpm --filter @vizmode/site featured\``,
      );
    }
    return { story, poster: featuredPoster(id) };
  });
}
