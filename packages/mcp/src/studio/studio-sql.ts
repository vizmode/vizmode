/** A studio's storage: its row, its explainers and its conversations. */

import migration0001 from "../../migrations/studio/0001-initial.sql";
import migration0002 from "../../migrations/studio/0002-client.sql";
import migration0003 from "../../migrations/studio/0003-listing.sql";
import migration0004 from "../../migrations/studio/0004-deleted.sql";
import migration0005 from "../../migrations/studio/0005-pages.sql";
import migration0006 from "../../migrations/studio/0006-credit.sql";
import migration0007 from "../../migrations/studio/0007-listed.sql";
import migration0008 from "../../migrations/studio/0008-credit-checked.sql";
import migration0009 from "../../migrations/studio/0009-narration.sql";
import type { StoryListing } from "@vizmode/core/hosted";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import * as Studio from "./studio.ts";

const studioMigrations: readonly Migration[] = [
  { aspect: "studio", version: 1, name: "initial", sql: migration0001 },
  { aspect: "studio", version: 2, name: "client", sql: migration0002 },
  { aspect: "studio", version: 3, name: "listing", sql: migration0003 },
  { aspect: "studio", version: 4, name: "deleted", sql: migration0004 },
  { aspect: "studio", version: 5, name: "pages", sql: migration0005 },
  { aspect: "studio", version: 6, name: "credit", sql: migration0006 },
  { aspect: "studio", version: 7, name: "listed", sql: migration0007 },
  {
    aspect: "studio",
    version: 8,
    name: "credit-checked",
    sql: migration0008,
  },
  { aspect: "studio", version: 9, name: "narration", sql: migration0009 },
];

const STUDIO_COLUMNS =
  "studioId, createdAt, captionsOn, muted, credit, creditChecked";
const EXPLAINER_COLUMNS =
  "studioId, storyId, title, beats, description, audience, category, " +
  "categoryChosen, voiced, opening, createdAt, updatedAt, listedAt, " +
  "lines, narrated";
const CONVERSATION_COLUMNS =
  "studioId, conversationId, storyId, views, client, createdAt, updatedAt";

function selectStudio(sql: SqlStorage): Studio.Val | undefined {
  try {
    const row = first<Studio.Row>(
      sql,
      "SELECT " + STUDIO_COLUMNS + " FROM Studio",
    );
    return row === undefined ? undefined : Studio.fromRow(row);
  } catch {
    return undefined;
  }
}

function insertStudio(
  sql: SqlStorage,
  params: Studio.Ref & Partial<Studio.Val>,
): Studio.Val {
  const row = one<Studio.Row>(
    sql,
    "INSERT INTO Studio (studioId, createdAt) VALUES (?, ?) " +
      "RETURNING " +
      STUDIO_COLUMNS,
    params.studioId,
    params.createdAt ?? Date.now(),
  );
  return Studio.fromRow(row);
}

function updatePrefs(
  sql: SqlStorage,
  studio: Studio.Ref & { captionsOn: boolean; muted: boolean },
): Studio.Val {
  const row = one<Studio.Row>(
    sql,
    "UPDATE Studio SET captionsOn = ?, muted = ? WHERE studioId = ? " +
      "RETURNING " +
      STUDIO_COLUMNS,
    studio.captionsOn ? 1 : 0,
    studio.muted ? 1 : 0,
    studio.studioId,
  );
  return Studio.fromRow(row);
}

/**
 * Sets the name publishing offers to credit the person by, null for
 * their handle, as checked (migration 0008): the person's own choice.
 */
function updateCredit(
  sql: SqlStorage,
  studio: Studio.Ref & { credit: string | null },
): Studio.Val {
  const row = one<Studio.Row>(
    sql,
    "UPDATE Studio SET credit = ?, creditChecked = 1 WHERE studioId = ? " +
      "RETURNING " +
      STUDIO_COLUMNS,
    studio.credit,
    studio.studioId,
  );
  return Studio.fromRow(row);
}

/** Notes the credit checked (migration 0008), as it stands. */
function updateCreditChecked(sql: SqlStorage, ref: Studio.Ref): Studio.Val {
  const row = one<Studio.Row>(
    sql,
    "UPDATE Studio SET creditChecked = 1 WHERE studioId = ? RETURNING " +
      STUDIO_COLUMNS,
    ref.studioId,
  );
  return Studio.fromRow(row);
}

function selectExplainer(
  sql: SqlStorage,
  ref: Studio.ExplainerRef,
): Studio.ExplainerVal | undefined {
  const row = first<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ? AND storyId = ?",
    ref.studioId,
    ref.storyId,
  );
  return row === undefined ? undefined : Studio.fromExplainerRow(row);
}

/**
 * The person's newest explainers, at most `limit`, listed or not: by
 * when each was begun, then by name. Read along ExplainerNewest.
 */
function selectNewest(
  sql: SqlStorage,
  ref: Studio.Ref,
  limit: number,
): Studio.ExplainerVal[] {
  return rows<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ?" +
      " ORDER BY createdAt DESC, storyId DESC LIMIT ?",
    ref.studioId,
    limit,
  ).map(Studio.fromExplainerRow);
}

/** An explainer's place in its person's list (selectListedPage). */
interface ListPlace {
  readonly listedAt: number;
  readonly storyId: string;
}

/**
 * One page of the person's list, newest first, at most `limit`, after
 * `after` (the last one a page showed): only the explainers that ever
 * had a beat to show, by when each first had one, which nothing changes
 * after, then by name, so the order is total and a page's place holds
 * while explainers are begun, shown, changed or deleted. Read along
 * ExplainerListed, so a page reads its own rows alone.
 */
function selectListedPage(
  sql: SqlStorage,
  ref: Studio.Ref,
  after: ListPlace | undefined,
  limit: number,
): Studio.ExplainerVal[] {
  const keyset = after === undefined ? "" : " AND (listedAt, storyId) < (?, ?)";
  const params = after === undefined ? [] : [after.listedAt, after.storyId];
  return rows<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ? AND listedAt IS NOT NULL" +
      keyset +
      " ORDER BY listedAt DESC, storyId DESC LIMIT ?",
    ref.studioId,
    ...params,
    limit,
  ).map(Studio.fromExplainerRow);
}

/** The explainer with something to show that changed last, if any. */
/** How many explainers My stories lists: those with a turn to show. */
function countShown(sql: SqlStorage, ref: Studio.Ref): number {
  return (
    first<{ n: number }>(
      sql,
      "SELECT count(*) AS n FROM Explainer WHERE studioId = ? AND beats > 0",
      ref.studioId,
    )?.n ?? 0
  );
}

/**
 * For the census: the studio's explainers by the UTC day each was
 * begun, and how many of each day's have ever shown a beat (listedAt).
 */
function countByDay(
  sql: SqlStorage,
  ref: Studio.Ref,
): { day: string; explainers: number; listed: number }[] {
  return rows(
    sql,
    "SELECT strftime('%Y-%m-%d', createdAt / 1000, 'unixepoch') AS day, " +
      "count(*) AS explainers, count(listedAt) AS listed FROM Explainer " +
      "WHERE studioId = ? GROUP BY day ORDER BY day",
    ref.studioId,
  );
}

function selectLatestShown(
  sql: SqlStorage,
  ref: Studio.Ref,
): Studio.ExplainerVal | undefined {
  const row = first<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ? AND beats > 0 " +
      "ORDER BY updatedAt DESC, storyId DESC LIMIT 1",
    ref.studioId,
  );
  return row === undefined ? undefined : Studio.fromExplainerRow(row);
}

/**
 * The stories the person's list shows (listedAt), as scene_open finds
 * among them: name, title, description, opening and when each last
 * changed, the latest first. Read along ExplainerListed's studioId.
 */
function selectOpenable(sql: SqlStorage, ref: Studio.Ref): StoryListing[] {
  return rows<{
    storyId: string;
    title: string | null;
    description: string | null;
    opening: string | null;
    updatedAt: number;
  }>(
    sql,
    "SELECT storyId, title, description, opening, updatedAt FROM Explainer " +
      "WHERE studioId = ? AND listedAt IS NOT NULL " +
      "ORDER BY updatedAt DESC, storyId DESC",
    ref.studioId,
  ).map((r) => ({
    id: r.storyId,
    title: r.title,
    description: r.description,
    opening: r.opening,
    changedAt: r.updatedAt,
  }));
}

function insertExplainer(
  sql: SqlStorage,
  ref: Studio.ExplainerRef,
): Studio.ExplainerVal {
  const now = Date.now();
  const row = one<Studio.ExplainerRow>(
    sql,
    "INSERT INTO Explainer (studioId, storyId, createdAt, updatedAt) " +
      "VALUES (?, ?, ?, ?) RETURNING " +
      EXPLAINER_COLUMNS,
    ref.studioId,
    ref.storyId,
    now,
    now,
  );
  return Studio.fromExplainerRow(row);
}

/**
 * Notes what the story says of itself, and lists it from its first beat
 * on: `listedAt` is set once, the first time it has one.
 */
function updateExplainer(
  sql: SqlStorage,
  explainer: Studio.Ref & Studio.ExplainerNote,
): Studio.ExplainerVal | undefined {
  const now = Date.now();
  const row = first<Studio.ExplainerRow>(
    sql,
    "UPDATE Explainer SET title = ?, beats = ?, description = ?, " +
      "audience = ?, category = ?, categoryChosen = ?, voiced = ?, " +
      "opening = ?, lines = ?, narrated = ?, updatedAt = ?, " +
      "listedAt = coalesce(listedAt, CASE WHEN ? > 0 THEN ? END) " +
      "WHERE studioId = ? AND storyId = ? RETURNING " +
      EXPLAINER_COLUMNS,
    explainer.title,
    explainer.beats,
    explainer.description,
    explainer.audience,
    explainer.category,
    explainer.categoryChosen ? 1 : 0,
    explainer.voiced ? 1 : 0,
    explainer.opening,
    explainer.lines,
    explainer.narrated,
    now,
    explainer.beats,
    now,
    explainer.studioId,
    explainer.storyId,
  );
  return row === undefined ? undefined : Studio.fromExplainerRow(row);
}

/**
 * Notes what a story listed before its studio kept openings says
 * first, leaving when it last changed as it was, since nothing did.
 */
function updateOpening(
  sql: SqlStorage,
  explainer: Studio.ExplainerRef & { readonly opening: string },
): void {
  sql.exec(
    "UPDATE Explainer SET opening = ? WHERE studioId = ? AND storyId = ?",
    explainer.opening,
    explainer.studioId,
    explainer.storyId,
  );
}

/**
 * Lists an explainer that showed a beat before its studio kept when,
 * and that a reset has emptied since, by when it was begun, where the
 * list placed it before.
 */
function markListed(sql: SqlStorage, ref: Studio.ExplainerRef): void {
  sql.exec(
    "UPDATE Explainer SET listedAt = createdAt " +
      "WHERE studioId = ? AND storyId = ? AND listedAt IS NULL",
    ref.studioId,
    ref.storyId,
  );
}

/** An explainer's place in the clean-up's walk (listIdleEmpty). */
interface IdlePlace {
  readonly updatedAt: number;
  readonly storyId: string;
}

/**
 * Explainers never listed, nothing ever shown in them, whose listing
 * has not changed since `before`: those the clean-up asks about
 * (studio-ops.ts), at most
 * `limit`, longest idle first, after `after`, the last one a run of
 * the clean-up asked about. Read along ExplainerChanged.
 */
function listIdleEmpty(
  sql: SqlStorage,
  ref: Studio.Ref,
  before: number,
  after: IdlePlace | undefined,
  limit: number,
): Studio.ExplainerVal[] {
  const keyset =
    after === undefined ? "" : " AND (updatedAt, storyId) > (?, ?)";
  const params = after === undefined ? [] : [after.updatedAt, after.storyId];
  return rows<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ? AND updatedAt <= ?" +
      keyset +
      " AND listedAt IS NULL ORDER BY updatedAt, storyId LIMIT ?",
    ref.studioId,
    before,
    ...params,
    limit,
  ).map(Studio.fromExplainerRow);
}

/** Whether any explainer was never listed. */
function hasEmpty(sql: SqlStorage, ref: Studio.Ref): boolean {
  return (
    first<{ storyId: string }>(
      sql,
      "SELECT storyId FROM Explainer WHERE studioId = ? " +
        "AND listedAt IS NULL LIMIT 1",
      ref.studioId,
    ) !== undefined
  );
}

/**
 * Forgets an explainer. Every conversation working on it is left with
 * none, keeping what its client said of itself as it began, and gets a
 * new one with its next tool call that works on one.
 */
function deleteExplainer(
  storage: DurableObjectStorage,
  ref: Studio.ExplainerRef,
): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    sql.exec(
      "UPDATE Conversation SET storyId = '' " +
        "WHERE studioId = ? AND storyId = ?",
      ref.studioId,
      ref.storyId,
    );
    sql.exec(
      "DELETE FROM Explainer WHERE studioId = ? AND storyId = ?",
      ref.studioId,
      ref.storyId,
    );
  });
}

/**
 * Forgets an explainer the person deleted: its listing goes, and its
 * name is kept as deleted. Conversations working on it keep it, so
 * their next call is told (service.ts).
 */
function forgetExplainer(
  storage: DurableObjectStorage,
  ref: Studio.ExplainerRef,
): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    sql.exec(
      "DELETE FROM Explainer WHERE studioId = ? AND storyId = ?",
      ref.studioId,
      ref.storyId,
    );
    sql.exec(
      "INSERT OR IGNORE INTO Deleted (studioId, storyId, deletedAt) " +
        "VALUES (?, ?, ?)",
      ref.studioId,
      ref.storyId,
      Date.now(),
    );
  });
}

/** Whether the person deleted an explainer by this name. */
function isDeleted(sql: SqlStorage, ref: Studio.ExplainerRef): boolean {
  return (
    first(
      sql,
      "SELECT deletedAt FROM Deleted WHERE studioId = ? AND storyId = ?",
      ref.studioId,
      ref.storyId,
    ) !== undefined
  );
}

function selectConversation(
  sql: SqlStorage,
  ref: Studio.ConversationRef,
): Studio.ConversationVal | undefined {
  const row = first<Studio.ConversationRow>(
    sql,
    "SELECT " +
      CONVERSATION_COLUMNS +
      " FROM Conversation WHERE studioId = ? AND conversationId = ?",
    ref.studioId,
    ref.conversationId,
  );
  return row === undefined ? undefined : Studio.fromConversationRow(row);
}

/** Records a conversation's explainer, new or changed, or that it has none. */
function upsertConversation(
  sql: SqlStorage,
  conversation: Studio.ConversationDef,
): Studio.ConversationVal {
  const now = Date.now();
  const row = one<Studio.ConversationRow>(
    sql,
    "INSERT INTO Conversation (studioId, conversationId, storyId, views, " +
      "client, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (studioId, conversationId) DO UPDATE SET " +
      "storyId = excluded.storyId, views = excluded.views, " +
      "client = excluded.client, updatedAt = excluded.updatedAt RETURNING " +
      CONVERSATION_COLUMNS,
    conversation.studioId,
    conversation.conversationId,
    conversation.storyId ?? "",
    conversation.views ? 1 : 0,
    conversation.client,
    now,
    now,
  );
  return Studio.fromConversationRow(row);
}

export type { IdlePlace, ListPlace };
export {
  studioMigrations as migrations,
  selectStudio as select,
  insertStudio as insert,
  updatePrefs,
  updateCredit,
  updateCreditChecked,
  selectExplainer,
  selectNewest,
  selectListedPage,
  selectLatestShown,
  selectOpenable,
  countShown,
  countByDay,
  insertExplainer,
  updateExplainer,
  updateOpening,
  markListed,
  listIdleEmpty,
  hasEmpty,
  deleteExplainer,
  forgetExplainer,
  isDeleted,
  selectConversation,
  upsertConversation,
};
