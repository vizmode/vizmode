/** A studio's series and their stories, in the StudioDomain's storage. */

import migration0001 from "../../migrations/series/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import * as Series from "./series.ts";

const seriesMigrations: readonly Migration[] = [
  { aspect: "series", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS =
  "studioId, seriesId, title, description, category, coverStoryId, " +
  "titleBy, descriptionBy, createdAt, updatedAt";

const PLACEMENT = "studioId, seriesId, storyId, position, placedBy";

interface PlacementRow {
  readonly studioId: string;
  readonly seriesId: string;
  readonly storyId: string;
  readonly position: number;
  readonly placedBy: string;
}

function placementOf(row: PlacementRow): Series.Placement {
  return { ...row, placedBy: row.placedBy === "model" ? "model" : "person" };
}

function selectSeries(
  sql: SqlStorage,
  ref: Series.Ref,
): Series.Val | undefined {
  const row = first<Series.Row>(
    sql,
    "SELECT " + COLUMNS + " FROM Series WHERE studioId = ? AND seriesId = ?",
    ref.studioId,
    ref.seriesId,
  );
  return row === undefined ? undefined : Series.fromRow(row);
}

/** The studio's series by its title, as the model names one; any case. */
function selectByTitle(
  sql: SqlStorage,
  studioId: string,
  title: string,
): Series.Val | undefined {
  const row = first<Series.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Series WHERE studioId = ? AND title = ? COLLATE NOCASE",
    studioId,
    title,
  );
  return row === undefined ? undefined : Series.fromRow(row);
}

/** Every series of the studio, newest first: SERIES_LIMIT at most. */
function selectAll(sql: SqlStorage, studioId: string): Series.Val[] {
  return rows<Series.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Series WHERE studioId = ? ORDER BY createdAt DESC, seriesId DESC",
    studioId,
  ).map(Series.fromRow);
}

function countSeries(sql: SqlStorage, studioId: string): number {
  return one<{ n: number }>(
    sql,
    "SELECT count(*) AS n FROM Series WHERE studioId = ?",
    studioId,
  ).n;
}

function insertSeries(
  sql: SqlStorage,
  def: Series.Def,
  now: number,
): Series.Val {
  return Series.fromRow(
    one<Series.Row>(
      sql,
      "INSERT INTO Series (" +
        COLUMNS +
        ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING " +
        COLUMNS,
      def.studioId,
      def.seriesId,
      def.title,
      def.description,
      def.category,
      def.coverStoryId,
      def.titleBy,
      def.descriptionBy,
      now,
      now,
    ),
  );
}

function updateSeries(
  sql: SqlStorage,
  def: Series.Def,
  now: number,
): Series.Val {
  return Series.fromRow(
    one<Series.Row>(
      sql,
      "UPDATE Series SET title = ?, description = ?, category = ?, " +
        "coverStoryId = ?, titleBy = ?, descriptionBy = ?, updatedAt = ? " +
        "WHERE studioId = ? AND seriesId = ? RETURNING " +
        COLUMNS,
      def.title,
      def.description,
      def.category,
      def.coverStoryId,
      def.titleBy,
      def.descriptionBy,
      now,
      def.studioId,
      def.seriesId,
    ),
  );
}

/** Notes that the series changed, as its stories or order do. */
function touchSeries(sql: SqlStorage, ref: Series.Ref, now: number): void {
  sql.exec(
    "UPDATE Series SET updatedAt = ? WHERE studioId = ? AND seriesId = ?",
    now,
    ref.studioId,
    ref.seriesId,
  );
}

/** Deletes the series and its places; its stories stay, in no series. */
function deleteSeries(sql: SqlStorage, ref: Series.Ref): void {
  sql.exec(
    "DELETE FROM SeriesStory WHERE studioId = ? AND seriesId = ?",
    ref.studioId,
    ref.seriesId,
  );
  sql.exec(
    "DELETE FROM Series WHERE studioId = ? AND seriesId = ?",
    ref.studioId,
    ref.seriesId,
  );
}

/** The series' stories, in order. */
function selectStories(sql: SqlStorage, ref: Series.Ref): Series.Placement[] {
  return rows<PlacementRow>(
    sql,
    "SELECT " +
      PLACEMENT +
      " FROM SeriesStory WHERE studioId = ? AND seriesId = ? " +
      "ORDER BY position",
    ref.studioId,
    ref.seriesId,
  ).map(placementOf);
}

/** How many stories each series of the studio holds. */
function countStories(sql: SqlStorage, studioId: string): Map<string, number> {
  return new Map(
    rows<{ seriesId: string; n: number }>(
      sql,
      "SELECT seriesId, count(*) AS n FROM SeriesStory WHERE studioId = ? " +
        "GROUP BY seriesId",
      studioId,
    ).map((r) => [r.seriesId, r.n]),
  );
}

/** The story's place in its series, if it is in one. */
function selectPlacement(
  sql: SqlStorage,
  studioId: string,
  storyId: string,
): Series.Placement | undefined {
  const row = first<PlacementRow>(
    sql,
    "SELECT " +
      PLACEMENT +
      " FROM SeriesStory WHERE studioId = ? AND storyId = ?",
    studioId,
    storyId,
  );
  return row === undefined ? undefined : placementOf(row);
}

/** How many stories one IN list names: a statement binds 100 values at most. */
const IN_CHUNK = 90;

/** The places of these stories in their series: those in one alone. */
function selectPlacements(
  sql: SqlStorage,
  studioId: string,
  storyIds: readonly string[],
): Series.Placement[] {
  const out: Series.Placement[] = [];
  for (let i = 0; i < storyIds.length; i += IN_CHUNK) {
    const chunk = storyIds.slice(i, i + IN_CHUNK);
    out.push(
      ...rows<PlacementRow>(
        sql,
        "SELECT " +
          PLACEMENT +
          " FROM SeriesStory WHERE studioId = ? AND storyId IN (" +
          chunk.map(() => "?").join(", ") +
          ")",
        studioId,
        ...chunk,
      ).map(placementOf),
    );
  }
  return out;
}

/**
 * Writes the series' stories afresh, in this order, numbered from 1:
 * each story taken out of any series it was in. The caller holds a
 * transaction, so no reader sees a series half written.
 */
function putStories(
  sql: SqlStorage,
  ref: Series.Ref,
  stories: readonly { readonly storyId: string; readonly placedBy: string }[],
): void {
  sql.exec(
    "DELETE FROM SeriesStory WHERE studioId = ? AND seriesId = ?",
    ref.studioId,
    ref.seriesId,
  );
  stories.forEach((s, i) => {
    sql.exec(
      "INSERT INTO SeriesStory (" +
        PLACEMENT +
        ") VALUES (?, ?, ?, ?, ?) " +
        "ON CONFLICT (studioId, storyId) DO UPDATE SET " +
        "seriesId = excluded.seriesId, position = excluded.position, " +
        "placedBy = excluded.placedBy",
      ref.studioId,
      ref.seriesId,
      s.storyId,
      i + 1,
      s.placedBy,
    );
  });
}

/** Takes a story out of its series, if it is in one. */
function deletePlacement(
  sql: SqlStorage,
  studioId: string,
  storyId: string,
): void {
  sql.exec(
    "DELETE FROM SeriesStory WHERE studioId = ? AND storyId = ?",
    studioId,
    storyId,
  );
}

export {
  seriesMigrations as migrations,
  selectSeries as select,
  selectByTitle,
  selectAll,
  countSeries,
  insertSeries as insert,
  updateSeries as update,
  touchSeries as touch,
  deleteSeries as delete,
  selectStories,
  countStories,
  selectPlacement,
  selectPlacements,
  putStories,
  deletePlacement,
};
