/**
 * Series over fixtures: none. The fixture stories are each in no
 * series, so a series page is not found, a person has no series, and
 * the operations say series need the service. The real service's rules
 * are tested where they are kept (vizmode-mcp's series tests).
 */

import type { Deletion } from "../contract/contract.ts";
import type {
  MySeries,
  SeriesOutcome,
  SeriesPublishing,
  SeriesService,
  SeriesView,
} from "../contract/series.ts";

const NOT_HERE =
  "Series need VizMode's story service, which this site isn't running.";

export class FixtureSeries implements SeriesService {
  series(): Promise<SeriesView | null> {
    return Promise.resolve(null);
  }

  seriesCard(): Promise<Response | null> {
    return Promise.resolve(null);
  }

  mySeries(): Promise<readonly MySeries[]> {
    return Promise.resolve([]);
  }

  #refused(): Promise<SeriesOutcome> {
    return Promise.resolve({ ok: false, problems: [NOT_HERE] });
  }

  createSeries(): Promise<SeriesOutcome> {
    return this.#refused();
  }

  updateSeries(): Promise<SeriesOutcome> {
    return this.#refused();
  }

  placeStory(): Promise<SeriesOutcome> {
    return this.#refused();
  }

  orderSeries(): Promise<SeriesOutcome> {
    return this.#refused();
  }

  deleteSeries(): Promise<Deletion> {
    return Promise.resolve({ ok: false, problems: [NOT_HERE] });
  }

  shareSeries(): Promise<SeriesOutcome> {
    return this.#refused();
  }

  seriesPublishing(): Promise<SeriesPublishing | null> {
    return Promise.resolve(null);
  }

  publishSeries(): Promise<SeriesOutcome> {
    return this.#refused();
  }

  unpublishSeries(): Promise<SeriesOutcome> {
    return this.#refused();
  }
}
