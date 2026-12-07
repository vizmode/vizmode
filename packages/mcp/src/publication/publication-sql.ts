/** The gallery's submissions in the PublicDomain's storage. */

import migration0001 from "../../migrations/publication/0001-initial.sql";
import migration0002 from "../../migrations/publication/0002-forked-from.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import * as Publication from "./publication.ts";

const publicationMigrations: readonly Migration[] = [
  { aspect: "publication", version: 1, name: "initial", sql: migration0001 },
  {
    aspect: "publication",
    version: 2,
    name: "forked-from",
    sql: migration0002,
  },
];

const COLUMNS =
  "storyId, galleryId, studioId, state, category, submittedAt, " +
  "decidedAt, publishedAt, reason, revision, entry, forkedFrom";

function selectPublication(
  sql: SqlStorage,
  ref: Publication.Ref,
): Publication.Val | undefined {
  const row = first<Publication.Row>(
    sql,
    "SELECT " + COLUMNS + " FROM Publication WHERE storyId = ?",
    ref.storyId,
  );
  return row === undefined ? undefined : Publication.fromRow(row);
}

function selectByGalleryId(
  sql: SqlStorage,
  galleryId: string,
): Publication.Val | undefined {
  const row = first<Publication.Row>(
    sql,
    "SELECT " + COLUMNS + " FROM Publication WHERE galleryId = ?",
    galleryId,
  );
  return row === undefined ? undefined : Publication.fromRow(row);
}

/** The submissions of these stories, those that have one. */
function selectByStories(
  sql: SqlStorage,
  storyIds: readonly string[],
): Publication.Val[] {
  if (storyIds.length === 0) {
    return [];
  }
  return rows<Publication.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Publication WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  ).map(Publication.fromRow);
}

/** Every submission in a state, oldest submitted first. */
function listByState(
  sql: SqlStorage,
  state: Publication.State,
): Publication.Val[] {
  return rows<Publication.Row>(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Publication WHERE state = ? ORDER BY submittedAt, storyId",
    state,
  ).map(Publication.fromRow);
}

function upsertPublication(sql: SqlStorage, val: Publication.Val): void {
  sql.exec(
    "INSERT INTO Publication (" +
      COLUMNS +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (storyId) DO UPDATE SET galleryId = excluded.galleryId, " +
      "studioId = excluded.studioId, state = excluded.state, " +
      "category = excluded.category, submittedAt = excluded.submittedAt, " +
      "decidedAt = excluded.decidedAt, publishedAt = excluded.publishedAt, " +
      "reason = excluded.reason, revision = excluded.revision, " +
      "entry = excluded.entry, forkedFrom = excluded.forkedFrom",
    val.storyId,
    val.galleryId,
    val.studioId,
    val.state,
    val.category,
    val.submittedAt,
    val.decidedAt,
    val.publishedAt,
    val.reason,
    val.revision,
    JSON.stringify(val.entry),
    val.forkedFrom,
  );
}

/** Deletes the story's submission, for its own studio only. */
function deleteByStory(
  sql: SqlStorage,
  owner: { readonly storyId: string; readonly studioId: string },
): void {
  sql.exec(
    "DELETE FROM Publication WHERE storyId = ? AND studioId = ?",
    owner.storyId,
    owner.studioId,
  );
}

export {
  publicationMigrations as migrations,
  selectPublication as select,
  selectByGalleryId,
  selectByStories,
  listByState,
  upsertPublication as upsert,
  deleteByStory,
};
