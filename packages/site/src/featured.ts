/**
 * The home page's "More stories": gallery stories chosen by hand, in
 * the order they show, or a series in the gallery, named by its page's
 * id, which shows as its card does there. The row is part of the prerendered page and
 * changes only with a deploy, never with the gallery's ranking.
 *
 * To change it, edit FEATURED, then run
 *
 *   pnpm --filter @vizmode/site featured
 *
 * which reads each story's card and posters from the live gallery
 * (scripts/featured.ts), refuses any id that is not published, and
 * writes them here to commit: the cards to featured.json, the posters
 * to featured/ beside src/, which the home page imports, so the build
 * serves each at an address named by its digest, kept for good. These
 * are the site's own copies, never a revision's address: an approved
 * change to a featured story retires its revision, and the home page
 * must never show a broken picture. The build itself never asks the
 * gallery; but a deploy first checks that every featured story is still in it
 * (scripts/featured-gallery.ts), and refuses if one isn't, so a story
 * its author unpublished or deleted comes off the home page at the
 * next deploy, as the privacy page says.
 */

import type { CompactSeries, CompactStory } from "./contract/contract.ts";
import cards from "./featured.json" with { type: "json" };

/**
 * Gallery ids (GalleryStory.id), or a series' page id (GallerySeries.id),
 * in the order the row shows them.
 */
export const FEATURED: readonly string[] = [
  "RXqzvWv0ydUm", // How a sewing machine works
  "vCWSUbjxoRQsAkeJH4Rv9Q", // How VizMode works (a series of 8)
  "C4SLxUeJcGmi", // Riemann hypothesis proof overview
  "aORUaN8z22wx", // Soft scrambled eggs
];

/** A featured story's or series' card, and its committed poster. */
export interface Featured {
  readonly story: CompactStory | CompactSeries;
  /**
   * The dark poster, as a path from the site's package; the light one
   * sits beside it (poster.ts).
   */
  readonly poster: string;
}

/** A featured story's dark poster, as a path from the site's package. */
export function featuredPoster(id: string): string {
  return `/featured/${id}.png`;
}

/**
 * The row, in FEATURED's order. A story without a committed card
 * stops the build, saying how to fetch it.
 */
export function featuredStories(): readonly Featured[] {
  const byId = new Map<string, CompactStory | CompactSeries>(
    (cards as readonly (CompactStory | CompactSeries)[]).map((c) => [c.id, c]),
  );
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
