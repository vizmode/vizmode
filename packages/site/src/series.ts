/**
 * The series service the pages use (contract/series.ts), as stories.ts
 * chooses the story service: vizmode-mcp's SiteRpc in production, and
 * none in development (fixtures/series.ts). Who sees what is the
 * service's to decide (SeriesService.series): the pages only read it.
 */

import type { SeriesService } from "./contract/series.ts";
import type { Env } from "./env.ts";
import { FixtureSeries } from "./fixtures/series.ts";
import { guarded } from "./stories.ts";

export * from "./series-paths.ts";

const METHODS = [
  "series",
  "seriesCard",
  "mySeries",
  "createSeries",
  "updateSeries",
  "placeStory",
  "orderSeries",
  "deleteSeries",
  "shareSeries",
  "seriesPublishing",
  "publishSeries",
  "unpublishSeries",
] as const satisfies readonly (keyof SeriesService)[];

let fixtures: FixtureSeries | undefined;

/**
 * Whether a person can make and change series here: only with
 * vizmode-mcp's service behind, whose studio keeps them.
 */
export function canSeries(env: Env): boolean {
  return env.VIZMODE_STORIES === "service";
}

export function seriesOf(env: Env): SeriesService {
  switch (env.VIZMODE_STORIES) {
    case "fixtures":
    case "viewer":
      fixtures ??= new FixtureSeries();
      return fixtures;
    case "service":
      if (env.STORIES === undefined) {
        throw new Error(
          "VIZMODE_STORIES is service, but the STORIES binding is missing",
        );
      }
      return guarded<SeriesService>(env.STORIES, METHODS);
  }
}
