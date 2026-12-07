/** An explainer's poster row, in its own storage. */

import migration0001 from "../../migrations/poster/0001-initial.sql";
import migration0002 from "../../migrations/poster/0002-light.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";
import type * as Poster from "./poster.ts";

const posterMigrations: readonly Migration[] = [
  { aspect: "poster", version: 1, name: "initial", sql: migration0001 },
  { aspect: "poster", version: 2, name: "light", sql: migration0002 },
];

const COLUMNS = "storyId, stamp, beat, at, bytes, drawn, stale";

function selectPoster(sql: SqlStorage, ref: Story.Ref): Poster.Val | undefined {
  return first<Poster.Val>(
    sql,
    "SELECT " + COLUMNS + " FROM Poster WHERE storyId = ?",
    ref.storyId,
  );
}

/** Counts a change that may have changed the poster. */
function markStale(sql: SqlStorage, ref: Story.Ref): void {
  sql.exec(
    "INSERT INTO Poster (storyId, stale) VALUES (?, 1) " +
      "ON CONFLICT (storyId) DO UPDATE SET stale = stale + 1",
    ref.storyId,
  );
}

/**
 * Records the poster as now drawn (or as none, with a null stamp), and
 * takes off the changes it was drawn after, `seen` of them; any made
 * while it was drawn stay counted.
 */
function savePoster(
  sql: SqlStorage,
  poster: Omit<Poster.Val, "stale">,
  seen: number,
): Poster.Val {
  sql.exec(
    "INSERT INTO Poster (" +
      COLUMNS +
      ") VALUES (?, ?, ?, ?, ?, ?, 0) " +
      "ON CONFLICT (storyId) DO UPDATE SET stamp = excluded.stamp, " +
      "beat = excluded.beat, at = excluded.at, bytes = excluded.bytes, " +
      "drawn = excluded.drawn, stale = MAX(stale - ?, 0)",
    poster.storyId,
    poster.stamp,
    poster.beat,
    poster.at,
    poster.bytes,
    poster.drawn,
    seen,
  );
  return selectPoster(sql, poster)!;
}

export {
  posterMigrations as migrations,
  selectPoster as select,
  markStale,
  savePoster as save,
};
