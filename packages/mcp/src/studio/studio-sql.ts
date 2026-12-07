/** A studio's storage: its row, its explainers and its conversations. */

import migration0001 from "../../migrations/studio/0001-initial.sql";
import migration0002 from "../../migrations/studio/0002-client.sql";
import migration0003 from "../../migrations/studio/0003-listing.sql";
import migration0004 from "../../migrations/studio/0004-deleted.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import * as Studio from "./studio.ts";

const studioMigrations: readonly Migration[] = [
  { aspect: "studio", version: 1, name: "initial", sql: migration0001 },
  { aspect: "studio", version: 2, name: "client", sql: migration0002 },
  { aspect: "studio", version: 3, name: "listing", sql: migration0003 },
  { aspect: "studio", version: 4, name: "deleted", sql: migration0004 },
];

const STUDIO_COLUMNS = "studioId, createdAt, captionsOn, muted";
const EXPLAINER_COLUMNS =
  "studioId, storyId, title, beats, description, audience, category, " +
  "categoryChosen, voiced, createdAt, updatedAt";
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

/** The person's explainers, most recently changed first. */
function listExplainers(
  sql: SqlStorage,
  ref: Studio.Ref,
): Studio.ExplainerVal[] {
  return rows<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ? ORDER BY updatedAt DESC, storyId",
    ref.studioId,
  ).map(Studio.fromExplainerRow);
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

function updateExplainer(
  sql: SqlStorage,
  explainer: Studio.Ref & Studio.ExplainerNote,
): Studio.ExplainerVal | undefined {
  const row = first<Studio.ExplainerRow>(
    sql,
    "UPDATE Explainer SET title = ?, beats = ?, description = ?, " +
      "audience = ?, category = ?, categoryChosen = ?, voiced = ?, " +
      "updatedAt = ? WHERE studioId = ? AND storyId = ? RETURNING " +
      EXPLAINER_COLUMNS,
    explainer.title,
    explainer.beats,
    explainer.description,
    explainer.audience,
    explainer.category,
    explainer.categoryChosen ? 1 : 0,
    explainer.voiced ? 1 : 0,
    Date.now(),
    explainer.studioId,
    explainer.storyId,
  );
  return row === undefined ? undefined : Studio.fromExplainerRow(row);
}

/**
 * Explainers listed with no beats whose listing has not changed since
 * `before`: those the clean-up asks about (studio-ops.ts).
 */
function listIdleEmpty(
  sql: SqlStorage,
  ref: Studio.Ref,
  before: number,
): Studio.ExplainerVal[] {
  return rows<Studio.ExplainerRow>(
    sql,
    "SELECT " +
      EXPLAINER_COLUMNS +
      " FROM Explainer WHERE studioId = ? AND beats = 0 AND updatedAt <= ? " +
      "ORDER BY updatedAt",
    ref.studioId,
    before,
  ).map(Studio.fromExplainerRow);
}

/** Whether any explainer is listed with no beats. */
function hasEmpty(sql: SqlStorage, ref: Studio.Ref): boolean {
  return (
    first<{ storyId: string }>(
      sql,
      "SELECT storyId FROM Explainer WHERE studioId = ? AND beats = 0 LIMIT 1",
      ref.studioId,
    ) !== undefined
  );
}

/**
 * Forgets an explainer, and every conversation working on it, which
 * gets a new one when it next calls.
 */
function deleteExplainer(
  storage: DurableObjectStorage,
  ref: Studio.ExplainerRef,
): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    sql.exec(
      "DELETE FROM Conversation WHERE studioId = ? AND storyId = ?",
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

/** Records a conversation's explainer, new or changed. */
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
    conversation.storyId,
    conversation.views ? 1 : 0,
    conversation.client,
    now,
    now,
  );
  return Studio.fromConversationRow(row);
}

export {
  studioMigrations as migrations,
  selectStudio as select,
  insertStudio as insert,
  updatePrefs,
  selectExplainer,
  listExplainers,
  insertExplainer,
  updateExplainer,
  listIdleEmpty,
  hasEmpty,
  deleteExplainer,
  forgetExplainer,
  isDeleted,
  selectConversation,
  upsertConversation,
};
