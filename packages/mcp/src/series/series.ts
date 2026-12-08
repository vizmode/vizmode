/**
 * A person's series, kept by their StudioDomain (PLAN.md, "Series"):
 * their own stories in an order, with a title, a description, a shelf
 * and a cover. The studio is the authority for which stories a series
 * holds and their order; it tells the PublicDomain after every change
 * (Mirror), which shows a shared or published series without reaching
 * the studio (series-page/).
 *
 * A story is in one series at most. Its series never gives it access to
 * another story's code, and deleting a series never deletes a story.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";

/** Who set a field, or placed a story: the model, or the person. */
export type By = "model" | "person";

interface SeriesRef {
  readonly studioId: string;
  /** Random and per studio, never shown: the page id is the public name. */
  readonly seriesId: string;
}

interface SeriesDef extends SeriesRef {
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  /** The story whose poster is the cover; null for the first story's. */
  readonly coverStoryId: string | null;
  readonly titleBy: By;
  readonly descriptionBy: By | null;
}

interface SeriesVal extends SeriesDef {
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface SeriesRow extends SeriesRef {
  readonly title: string;
  readonly description: string | null;
  readonly category: string | null;
  readonly coverStoryId: string | null;
  readonly titleBy: string;
  readonly descriptionBy: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

function fromRow(row: SeriesRow): SeriesVal {
  return {
    ...row,
    category: isCategoryId(row.category) ? row.category : null,
    titleBy: row.titleBy === "model" ? "model" : "person",
    descriptionBy:
      row.descriptionBy === null
        ? null
        : row.descriptionBy === "model"
          ? "model"
          : "person",
  };
}

/** A story's place in its series. */
interface Placement {
  readonly studioId: string;
  readonly seriesId: string;
  readonly storyId: string;
  /** From 1. */
  readonly position: number;
  readonly placedBy: By;
}

/** A series and its stories, in order. */
interface Held {
  readonly series: SeriesVal;
  readonly stories: readonly Placement[];
}

/**
 * What the studio tells the PublicDomain of a series after it changes:
 * its words, shelf, cover and stories in order. The PublicDomain keeps
 * them only while the series is shared or submitted.
 */
interface Mirror extends SeriesRef {
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  readonly coverStoryId: string | null;
  readonly stories: readonly string[];
}

function mirrorOf(held: Held): Mirror {
  const { series } = held;
  return {
    studioId: series.studioId,
    seriesId: series.seriesId,
    title: series.title,
    description: series.description,
    category: series.category,
    coverStoryId: series.coverStoryId,
    stories: held.stories.map((s) => s.storyId),
  };
}

/** A new series' id: 64 random bits, hex; never shown. */
function newSeriesId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type {
  SeriesRef as Ref,
  SeriesDef as Def,
  SeriesVal as Val,
  SeriesRow as Row,
  Placement,
  Held,
  Mirror,
};
export { fromRow, mirrorOf, newSeriesId };
