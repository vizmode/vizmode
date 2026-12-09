/** Stories' pages and their sharing, in the PublicDomain's storage. */

import migration0001 from "../../migrations/share/0001-initial.sql";
import migration0002 from "../../migrations/share/0002-pages.sql";
import migration0003 from "../../migrations/share/0003-snapshot.sql";
import type { Migration } from "../util/migrations.ts";
import { rows } from "../util/sql.ts";
import type * as Share from "./share.ts";

const shareMigrations: readonly Migration[] = [
  { aspect: "share", version: 1, name: "initial", sql: migration0001 },
  { aspect: "share", version: 2, name: "pages", sql: migration0002 },
  { aspect: "share", version: 3, name: "snapshot", sql: migration0003 },
];

const COLUMNS =
  "shareId, storyId, studioId, sharedAt, shared, revision, about";

/** A row as SQLite gives it: `shared` is 0 or 1, `about` JSON. */
interface Row {
  readonly shareId: string;
  readonly storyId: string;
  readonly studioId: string;
  readonly sharedAt: number;
  readonly shared: number;
  readonly revision: string | null;
  readonly about: string | null;
}

/** A row as SQLite gives it, as a value: the read model's too (reads/). */
function fromRow(r: Row): Share.Val {
  return {
    shareId: r.shareId,
    storyId: r.storyId,
    studioId: r.studioId,
    sharedAt: r.sharedAt,
    shared: r.shared === 1,
    revision: r.revision,
    about: r.about === null ? null : (JSON.parse(r.about) as Share.About),
  };
}

function vals(sql: SqlStorage, query: string, ...bindings: unknown[]) {
  return rows<Row>(sql, query, ...bindings).map(fromRow);
}

function selectShare(sql: SqlStorage, ref: Share.Ref): Share.Val | undefined {
  return vals(
    sql,
    "SELECT " + COLUMNS + " FROM Share WHERE shareId = ?",
    ref.shareId,
  )[0];
}

function selectByStory(
  sql: SqlStorage,
  storyId: string,
): Share.Val | undefined {
  return vals(
    sql,
    "SELECT " + COLUMNS + " FROM Share WHERE storyId = ?",
    storyId,
  )[0];
}

/** The pages of these stories, those that have one. */
function selectByStories(
  sql: SqlStorage,
  storyIds: readonly string[],
): Share.Val[] {
  if (storyIds.length === 0) {
    return [];
  }
  return vals(
    sql,
    "SELECT " +
      COLUMNS +
      " FROM Share WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  );
}

function insertShare(
  sql: SqlStorage,
  def: Share.Def,
  shared: boolean,
): Share.Val {
  return vals(
    sql,
    "INSERT INTO Share (shareId, storyId, studioId, sharedAt, shared) " +
      "VALUES (?, ?, ?, ?, ?) RETURNING " +
      COLUMNS,
    def.shareId,
    def.storyId,
    def.studioId,
    Date.now(),
    shared ? 1 : 0,
  )[0]!;
}

/**
 * Turns the story's sharing on or off, for its own studio only; turned
 * on, it is shared from now. Undefined if the story has no page there.
 */
function updateShared(
  sql: SqlStorage,
  owner: { readonly storyId: string; readonly studioId: string },
  shared: boolean,
): Share.Val | undefined {
  return shared
    ? vals(
        sql,
        "UPDATE Share SET shared = 1, sharedAt = ? " +
          "WHERE storyId = ? AND studioId = ? RETURNING " +
          COLUMNS,
        Date.now(),
        owner.storyId,
        owner.studioId,
      )[0]
    : vals(
        sql,
        // Unshared, its snapshot names nothing any more: shared again,
        // a new one is kept before anyone sees it.
        "UPDATE Share SET shared = 0, revision = NULL, about = NULL " +
          "WHERE storyId = ? AND studioId = ? RETURNING " +
          COLUMNS,
        owner.storyId,
        owner.studioId,
      )[0];
}

/**
 * Names the snapshot visitors play of the story, for its own studio
 * only and only while it is shared: answers whether it was named, so a
 * snapshot kept as the story was being unshared is let go.
 */
function updateSnapshot(
  sql: SqlStorage,
  owner: { readonly storyId: string; readonly studioId: string },
  revision: string,
  about: Share.About,
): boolean {
  return (
    rows(
      sql,
      "UPDATE Share SET revision = ?, about = ? " +
        "WHERE storyId = ? AND studioId = ? AND shared = 1 RETURNING shareId",
      revision,
      JSON.stringify(about),
      owner.storyId,
      owner.studioId,
    ).length > 0
  );
}

/** Deletes the story's page, if it has one, for its own studio only. */
function deleteByStory(
  sql: SqlStorage,
  owner: { readonly storyId: string; readonly studioId: string },
): void {
  sql.exec(
    "DELETE FROM Share WHERE storyId = ? AND studioId = ?",
    owner.storyId,
    owner.studioId,
  );
}

/**
 * The stories of a studio that have a page, at most `limit`: as its
 * account is deleted, which is rare enough to read the whole table.
 */
function selectStoriesOf(
  sql: SqlStorage,
  studioId: string,
  limit: number,
): string[] {
  return rows<{ storyId: string }>(
    sql,
    "SELECT storyId FROM Share WHERE studioId = ? LIMIT ?",
    studioId,
    limit,
  ).map((r) => r.storyId);
}

/** How many of a studio's stories anyone with the link may watch now. */
function countSharedOf(sql: SqlStorage, studioId: string): number {
  return (
    rows<{ n: number }>(
      sql,
      "SELECT count(*) AS n FROM Share WHERE studioId = ? AND shared = 1",
      studioId,
    )[0]?.n ?? 0
  );
}

/** How many stories anyone with the link may watch now, for the census. */
function countShared(sql: SqlStorage): number {
  return (
    rows<{ n: number }>(
      sql,
      "SELECT count(*) AS n FROM Share WHERE shared = 1",
    )[0]?.n ?? 0
  );
}

export {
  shareMigrations as migrations,
  selectStoriesOf,
  countSharedOf,
  countShared,
  selectShare as select,
  selectByStory,
  selectByStories,
  insertShare as insert,
  updateShared,
  updateSnapshot,
  deleteByStory,
  fromRow,
  COLUMNS,
};
export type { Row };
