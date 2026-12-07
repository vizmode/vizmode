/**
 * Votes and each story's totals, in the PublicDomain's storage. Every
 * change of a vote changes its story's totals in the same step, so the
 * two never disagree: a totals row is recounted from the votes it sums
 * (recount), never added to by a caller.
 */

import migration0001 from "../../migrations/vote/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";
import type * as Vote from "./vote.ts";

const voteMigrations: readonly Migration[] = [
  { aspect: "vote", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS = "storyId, personId, vote, votedAt";

function selectVote(sql: SqlStorage, ref: Vote.Ref): Vote.Val | undefined {
  return first<Vote.Val>(
    sql,
    "SELECT " + COLUMNS + " FROM Vote WHERE storyId = ? AND personId = ?",
    ref.storyId,
    ref.personId,
  );
}

/** Casts the vote, replacing the person's on the story, and recounts. */
function upsertVote(sql: SqlStorage, def: Vote.Def, votedAt: number): void {
  sql.exec(
    "INSERT INTO Vote (" +
      COLUMNS +
      ") VALUES (?, ?, ?, ?) ON CONFLICT (storyId, personId) " +
      "DO UPDATE SET vote = excluded.vote, votedAt = excluded.votedAt",
    def.storyId,
    def.personId,
    def.vote,
    votedAt,
  );
  recount(sql, [def.storyId]);
}

/** Withdraws the person's vote on the story, if any, and recounts. */
function deleteVote(sql: SqlStorage, ref: Vote.Ref): void {
  sql.exec(
    "DELETE FROM Vote WHERE storyId = ? AND personId = ?",
    ref.storyId,
    ref.personId,
  );
  recount(sql, [ref.storyId]);
}

/**
 * Sets each story's totals to what its votes sum to now; a story left
 * with none has no row.
 */
function recount(sql: SqlStorage, storyIds: readonly string[]): void {
  if (storyIds.length === 0) {
    return;
  }
  const ids = JSON.stringify(storyIds);
  sql.exec(
    "DELETE FROM VoteTally WHERE storyId IN (SELECT value FROM json_each(?))",
    ids,
  );
  sql.exec(
    "INSERT INTO VoteTally (storyId, up, down) " +
      "SELECT storyId, sum(vote = 1), sum(vote = -1) FROM Vote " +
      "WHERE storyId IN (SELECT value FROM json_each(?)) GROUP BY storyId",
    ids,
  );
}

/** The totals of these stories, those that have any votes. */
function selectTallies(
  sql: SqlStorage,
  storyIds: readonly string[],
): Vote.Tally[] {
  if (storyIds.length === 0) {
    return [];
  }
  return rows<Vote.Tally>(
    sql,
    "SELECT storyId, up, down FROM VoteTally " +
      "WHERE storyId IN (SELECT value FROM json_each(?))",
    JSON.stringify(storyIds),
  );
}

/** Every story's totals: what a snapshot of the gallery ranks by. */
function selectAllTallies(sql: SqlStorage): Vote.Tally[] {
  return rows<Vote.Tally>(sql, "SELECT storyId, up, down FROM VoteTally");
}

/** Deletes a story's votes and its totals, as the story is deleted. */
function deleteByStory(sql: SqlStorage, storyId: string): void {
  sql.exec("DELETE FROM Vote WHERE storyId = ?", storyId);
  sql.exec("DELETE FROM VoteTally WHERE storyId = ?", storyId);
}

/**
 * Deletes at most `limit` of a person's votes, as their account is
 * deleted, and recounts the stories they were on; answers how many
 * were deleted, for the caller to ask again until none are.
 */
function deleteByPerson(
  sql: SqlStorage,
  personId: string,
  limit: number,
): number {
  const stories = rows<{ storyId: string }>(
    sql,
    "DELETE FROM Vote WHERE rowid IN " +
      "(SELECT rowid FROM Vote WHERE personId = ? LIMIT ?) RETURNING storyId",
    personId,
    limit,
  ).map((r) => r.storyId);
  recount(sql, stories);
  return stories.length;
}

export {
  voteMigrations as migrations,
  selectVote as select,
  upsertVote as upsert,
  deleteVote as delete,
  recount,
  selectTallies,
  selectAllTallies,
  deleteByStory,
  deleteByPerson,
};
