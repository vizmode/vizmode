/**
 * Up next: the stories after one in its series that its player offers
 * at its end, the next first and up to UP_NEXT_MOST, as the person
 * looking may see them (series.ts's StoryInSeries). The story's page
 * and its embed offer the same; a press on one goes to that story's
 * page or embed, which starts it (`?play`). Nothing plays by itself.
 * What the browser sends the player is up-next-player.ts's.
 */

import { UP_NEXT_MOST } from "@vizmode/viewer/up-next";
import type { StoryInSeries } from "./contract/series.ts";
import { duration } from "./present.ts";
import { posterPath } from "./story-paths.ts";

/** A story Up next offers, as the page knows it. */
export interface UpNextStory {
  /** Its page id: /story/<page>, /embed/<page>. */
  readonly page: string;
  readonly title: string;
  /** Where it stands: "Up next · 4 of 8" for the next, "5 of 8" after. */
  readonly label: string;
  /** Its length as a player shows it, or null where unknown. */
  readonly length: string | null;
  /** Its dark poster; the light one sits beside it (poster.ts). */
  readonly poster: string;
}

/** The stories after this one in its series; none where none follows. */
export function upNextIn(
  series: StoryInSeries | null | undefined,
): UpNextStory[] {
  if (series == null) {
    return [];
  }
  return series.stories
    .slice(series.position, series.position + UP_NEXT_MOST)
    .map((s, i) => ({
      page: s.page,
      title: s.title,
      label: `${i === 0 ? "Up next · " : ""}${series.position + i + 1} of ${series.count}`,
      length: s.durationSeconds === null ? null : duration(s.durationSeconds),
      poster: posterPath(s.page, s.revision),
    }));
}
