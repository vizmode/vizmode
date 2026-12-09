/**
 * A series' stories waiting their turn for review, kept by the person's
 * StudioDomain beside their series (series/).
 *
 * Publishing a series sends each of its stories not yet published or in
 * review to review, as itself (site-series-publish.ts). The review agent
 * reviews only so many of one person's stories a day (reviewer.ts's
 * DAILY_REVIEWS_PER_PERSON); past that, a story submitted waits in
 * review, its review asleep until the person's next day
 * (review-workflow.ts). Those past it wait here instead, each with
 * what its owner chose for the whole series, and go to review on their
 * own as the day's reviews allow: the studio's alarm asks for room.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import type { LicenseId } from "@vizmode/core/licenses";
import { isLicenseId } from "@vizmode/core/licenses";

interface QueuedRef {
  readonly studioId: string;
  readonly storyId: string;
}

interface QueuedDef extends QueuedRef {
  /** The series it was published with; it waits only while in it. */
  readonly seriesId: string;
  /** The license it goes under: the one chosen, or the nearest it may take. */
  readonly license: LicenseId;
  readonly credit: string;
  /** Its owner's word that they may publish its outside pictures. */
  readonly pictures: boolean;
  /** The series' shelf, for a story with none. */
  readonly category: CategoryId | null;
}

interface QueuedVal extends QueuedDef {
  readonly queuedAt: number;
  /** Submissions of it that failed for want of an answer. */
  readonly attempts: number;
}

interface QueuedRow extends QueuedRef {
  readonly seriesId: string;
  readonly license: string;
  readonly credit: string;
  readonly pictures: number;
  readonly category: string | null;
  readonly queuedAt: number;
  readonly attempts: number;
}

function fromRow(row: QueuedRow): QueuedVal | undefined {
  if (!isLicenseId(row.license)) {
    return undefined;
  }
  return {
    ...row,
    license: row.license,
    pictures: row.pictures === 1,
    category: isCategoryId(row.category) ? row.category : null,
  };
}

export type {
  QueuedRef as Ref,
  QueuedDef as Def,
  QueuedVal as Val,
  QueuedRow as Row,
};
export { fromRow };
