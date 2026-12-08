/**
 * A series on the site (contract/series.ts): its one page,
 * /series/<page>, its card's address, and how a series' particulars
 * are worded: plain functions an island can use as well as a page.
 */

import type { GalleryItem, GallerySeries } from "./contract/contract.ts";
import type { SeriesStory, StoryInSeries } from "./contract/series.ts";

/** The series' page, as a path on this site. */
export function seriesPath(page: string): string {
  return `/series/${encodeURIComponent(page)}`;
}

/** The series' page, as an address to share. */
export function seriesUrl(origin: string, page: string): string {
  return new URL(seriesPath(page), origin).toString();
}

/** The series' share card, the picture its link unfurls as. */
export function seriesCardPath(page: string): string {
  return `${seriesPath(page)}/card.png`;
}

/** What a series' card shows, said for a reader who can't see it. */
export function seriesCardAlt(title: string): string {
  return `${title}: a series of stories on VizMode.`;
}

/** "1 story", "8 stories". */
export function storiesCount(n: number): string {
  return `${n} ${n === 1 ? "story" : "stories"}`;
}

/**
 * A series' running time as its particulars say it: minutes, rounded,
 * never less than one ("30 min"); hours and minutes past an hour.
 */
export function seriesLength(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  if (m < 60) {
    return `${m} min`;
  }
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} hr` : `${h} hr ${rest} min`;
}

/** Whether a card is a series' (the gallery's GallerySeries). */
export function isSeries(item: GalleryItem): item is GallerySeries {
  return item.kind === "series";
}

/**
 * The stories a series' panel shows beside one of them: all of them up
 * to `wholeUpTo` (PANEL_WHOLE); past that a window of one before and
 * `after` after, as many as that makes near either end, with a link to
 * the rest. Each with its number, from 1.
 */
export function panelWindow(
  series: StoryInSeries,
  after: number,
  wholeUpTo: number = PANEL_WHOLE,
): {
  readonly shown: readonly {
    readonly n: number;
    readonly story: SeriesStory;
  }[];
  readonly whole: boolean;
} {
  const numbered = series.stories.map((story, i) => ({ n: i + 1, story }));
  if (numbered.length <= wholeUpTo) {
    return { shown: numbered, whole: true };
  }
  const at = series.position - 1;
  let from = Math.max(0, at - 1);
  let to = Math.min(numbered.length, at + after + 1);
  // Near an end, the window keeps its size by reaching the other way.
  const size = after + 2;
  if (to - from < size) {
    if (from === 0) {
      to = Math.min(numbered.length, size);
    } else {
      from = Math.max(0, to - size);
    }
  }
  return { shown: numbered.slice(from, to), whole: false };
}

/** How many stories a series' panel shows whole before it shows a window. */
export const PANEL_WHOLE = 8;
