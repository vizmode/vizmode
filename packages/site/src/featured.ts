/**
 * The home page's "More stories": gallery stories chosen by hand, in
 * the order they show, or a series in the gallery, named by its page's
 * id, which shows as its card does there. Which stories, their cards
 * and their posters change only with a deploy, never with the
 * gallery's ranking. But the row is a server island (FeaturedRow), and
 * shows only those still in the gallery as it is asked
 * (FeaturedCheck): a story its author takes out of the gallery, or
 * deletes with their account, leaves the home page at once, as it
 * leaves the gallery, without waiting for a deploy.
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

import type {
  CompactSeries,
  CompactStory,
  StoryService,
} from "./contract/contract.ts";
import type { SeriesService } from "./contract/series.ts";
import cards from "./featured.json" with { type: "json" };

/**
 * Gallery ids (GalleryStory.id), or a series' page id (GallerySeries.id),
 * in the order the row shows them.
 */
export const FEATURED: readonly string[] = [
  "RXqzvWv0ydUm", // How a sewing machine works
  "uhn8neMCyoew", // How VizMode turns a question into a narrated scene
  "C4SLxUeJcGmi", // How the Riemann hypothesis proof works
  "aORUaN8z22wx", // Soft scrambled eggs
];

/** A featured story's or series' card, and where its poster is served. */
export interface Featured {
  readonly story: CompactStory | CompactSeries;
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

/** What the check asks of the story service. */
export type GalleryLookup = Pick<StoryService, "galleryStory"> &
  Pick<SeriesService, "series">;

/**
 * Which featured stories are still in the gallery, asked of the story
 * service at most once a minute in each Worker instance, so the home
 * page costs it next to nothing. A story or series no longer there is
 * left out; and if the service can't say, none is shown, rather than
 * one that may be gone.
 */
export class FeaturedCheck {
  readonly #every: number;
  #kept: { readonly at: number; readonly row: readonly Featured[] } | null =
    null;

  constructor(every = 60_000) {
    this.#every = every;
  }

  async row(
    service: GalleryLookup,
    now: number = Date.now(),
  ): Promise<readonly Featured[]> {
    if (this.#kept !== null && now - this.#kept.at < this.#every) {
      return this.#kept.row;
    }
    const all = featuredStories();
    let row: readonly Featured[];
    try {
      const still = await Promise.all(
        all.map(async ({ story }) =>
          "kind" in story && story.kind === "series"
            ? (await service.series(story.id, null))?.access === "published"
            : (await service.galleryStory(story.id)) !== null,
        ),
      );
      row = all.filter((_, i) => still[i] === true);
    } catch {
      row = [];
    }
    this.#kept = { at: now, row };
    return row;
  }
}

/** The Worker instance's check, which the home page's row asks. */
export const featuredCheck = new FeaturedCheck();
