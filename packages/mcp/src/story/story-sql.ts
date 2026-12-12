/**
 * An explainer's storage: its row, and core's SessionRecord spread over
 * tables, written whole by `saveRecord` as core's SessionStore asks.
 */

import type {
  BeatEntry,
  ChangeEntry,
  Draft,
  EditEntry,
  ImageEntry,
  LibraryVersion,
  SessionRecord,
  ViewerEvent,
} from "@vizmode/core/hosted";
import migration0001 from "../../migrations/story/0001-initial.sql";
import migration0002 from "../../migrations/story/0002-pending.sql";
import migration0003 from "../../migrations/story/0003-lifetime.sql";
import migration0004 from "../../migrations/story/0004-story-fields.sql";
import migration0005 from "../../migrations/story/0005-forked-from.sql";
import migration0006 from "../../migrations/story/0006-citations.sql";
import migration0007 from "../../migrations/story/0007-named.sql";
import migration0008 from "../../migrations/story/0008-checked.sql";
import migration0009 from "../../migrations/story/0009-held-checks.sql";
import migration0010 from "../../migrations/story/0010-drafts.sql";
import migration0011 from "../../migrations/story/0011-voice.sql";
import migration0012 from "../../migrations/story/0012-changes.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one, rows } from "../util/sql.ts";
import type * as Story from "./story.ts";

const storyMigrations: readonly Migration[] = [
  { aspect: "story", version: 1, name: "initial", sql: migration0001 },
  { aspect: "story", version: 2, name: "pending", sql: migration0002 },
  { aspect: "story", version: 3, name: "lifetime", sql: migration0003 },
  { aspect: "story", version: 4, name: "story-fields", sql: migration0004 },
  { aspect: "story", version: 5, name: "forked-from", sql: migration0005 },
  { aspect: "story", version: 6, name: "citations", sql: migration0006 },
  { aspect: "story", version: 7, name: "named", sql: migration0007 },
  { aspect: "story", version: 8, name: "checked", sql: migration0008 },
  { aspect: "story", version: 9, name: "held-checks", sql: migration0009 },
  { aspect: "story", version: 10, name: "drafts", sql: migration0010 },
  { aspect: "story", version: 11, name: "voice", sql: migration0011 },
  { aspect: "story", version: 12, name: "changes", sql: migration0012 },
];

interface StoryRow {
  readonly storyId: string;
  readonly studioId: string;
  readonly created: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly poster: string | null;
  readonly eventsSeen: number;
  readonly replies: string | null;
  readonly pronounce: string | null;
  readonly sources: string | null;
  readonly audience: string | null;
  readonly category: string | null;
  readonly forkedFrom: string | null;
  readonly confidence: string | null;
  readonly sourcesCard: number | null;
  readonly named: string | null;
  readonly voice: string | null;
}

function selectStory(sql: SqlStorage): Story.Val | undefined {
  try {
    return first<Story.Val>(
      sql,
      "SELECT storyId, studioId, created FROM Story",
    );
  } catch {
    return undefined;
  }
}

function insertStory(
  sql: SqlStorage,
  params: Story.Def & Partial<Story.Val>,
): Story.Val {
  return one<Story.Val>(
    sql,
    "INSERT INTO Story (storyId, studioId, created) VALUES (?, ?, ?) " +
      "RETURNING storyId, studioId, created",
    params.storyId,
    params.studioId,
    params.created ?? new Date().toISOString(),
  );
}

/** The record core's Session keeps, as stored. */
function loadRecord(sql: SqlStorage, ref: Story.Ref): SessionRecord | null {
  const row = first<StoryRow>(
    sql,
    "SELECT storyId, studioId, created, title, description, poster, " +
      "eventsSeen, replies, pronounce, sources, audience, category, " +
      "forkedFrom, confidence, sourcesCard, named, voice " +
      "FROM Story WHERE storyId = ?",
    ref.storyId,
  );
  if (row === undefined) {
    return null;
  }
  const beats = rows<{ entry: string }>(
    sql,
    "SELECT entry FROM Beat WHERE storyId = ? ORDER BY position",
    ref.storyId,
  ).map((r) => JSON.parse(r.entry) as BeatEntry);
  const libraries = rows<{
    version: number;
    sources: string;
    compiled: string;
  }>(
    sql,
    "SELECT version, sources, compiled FROM Library WHERE storyId = ? " +
      "ORDER BY version",
    ref.storyId,
  ).map((r): LibraryVersion => ({
    version: r.version,
    sources: JSON.parse(r.sources) as Record<string, string>,
    compiled: JSON.parse(r.compiled) as Record<string, string>,
  }));
  const edits = rows<{ beatId: string; kind: string; at: string }>(
    sql,
    "SELECT beatId, kind, at FROM Edit WHERE storyId = ? ORDER BY position",
    ref.storyId,
  ).map((r): EditEntry => ({
    beat: r.beatId,
    kind: r.kind as EditEntry["kind"],
    at: r.at,
  }));
  const images = rows<{ name: string; entry: string }>(
    sql,
    "SELECT name, entry FROM Image WHERE storyId = ? ORDER BY name",
    ref.storyId,
  );
  const changes = rows<{ change: string }>(
    sql,
    "SELECT change FROM Change WHERE storyId = ? ORDER BY position",
    ref.storyId,
  ).map((r) => JSON.parse(r.change) as ChangeEntry);
  return {
    id: row.storyId,
    created: row.created,
    beats,
    libraries,
    eventsSeen: row.eventsSeen,
    edits,
    ...(changes.length === 0 ? {} : { changes }),
    ...(row.title === null ? {} : { title: row.title }),
    ...(row.description === null ? {} : { description: row.description }),
    ...(row.poster === null
      ? {}
      : {
          poster: JSON.parse(row.poster) as NonNullable<
            SessionRecord["poster"]
          >,
        }),
    ...(row.replies === null
      ? {}
      : { replies: JSON.parse(row.replies) as number[] }),
    ...(row.pronounce === null
      ? {}
      : {
          pronounce: JSON.parse(row.pronounce) as NonNullable<
            SessionRecord["pronounce"]
          >,
        }),
    ...(row.sources === null
      ? {}
      : {
          sources: JSON.parse(row.sources) as NonNullable<
            SessionRecord["sources"]
          >,
        }),
    ...(row.audience === null
      ? {}
      : { audience: row.audience as NonNullable<SessionRecord["audience"]> }),
    ...(row.confidence === null
      ? {}
      : {
          confidence: row.confidence as NonNullable<
            SessionRecord["confidence"]
          >,
        }),
    ...(row.sourcesCard === 1 ? { sourcesCard: true } : {}),
    ...(row.voice === null ? {} : { voice: row.voice }),
    ...(row.named === null
      ? {}
      : {
          named: JSON.parse(row.named) as NonNullable<SessionRecord["named"]>,
        }),
    ...(row.category === null
      ? {}
      : {
          category: JSON.parse(row.category) as NonNullable<
            SessionRecord["category"]
          >,
        }),
    ...(row.forkedFrom === null
      ? {}
      : {
          forkedFrom: JSON.parse(row.forkedFrom) as NonNullable<
            SessionRecord["forkedFrom"]
          >,
        }),
    ...(images.length === 0
      ? {}
      : {
          images: Object.fromEntries(
            images.map((r) => [r.name, JSON.parse(r.entry) as ImageEntry]),
          ),
        }),
  };
}

/**
 * Writes a record whole, in one transaction. Beats are rewritten, since
 * a commit may replace any of them and a line's narration lands in its
 * beat; library versions never change once made, so only new ones are
 * written, and those past the record's are gone after a reset; edits
 * and pictures only grow, except that a reset empties the edits.
 */
function saveRecord(
  storage: DurableObjectStorage,
  record: SessionRecord,
): void {
  storage.transactionSync(() => writeRecord(storage.sql, record));
}

/**
 * Replaces the story's content whole with `record`, in one transaction:
 * its beats, library versions, edits, pictures, what checks left
 * pending, the latest check and its viewers' events go, and the
 * record's are written in their place. For the maintainer's import of
 * a new revision into a curated story (review-ops.ts), where library
 * versions and pictures, which saveRecord only ever adds to, must be
 * the new record's and no others.
 */
function replaceRecord(
  storage: DurableObjectStorage,
  record: SessionRecord,
): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    for (const table of REPLACED) {
      sql.exec(`DELETE FROM ${table} WHERE storyId = ?`, record.id);
    }
    writeRecord(sql, record);
  });
}

/** The tables replaceRecord empties before writing the record. */
const REPLACED = [
  "Library",
  "Change",
  "Edit",
  "Image",
  "Carried",
  "Draft",
  "Event",
] as const;

function writeRecord(sql: SqlStorage, record: SessionRecord): void {
  const id = record.id;
  sql.exec(
    "UPDATE Story SET title = ?, description = ?, poster = ?, " +
      "eventsSeen = ?, replies = ?, pronounce = ?, sources = ?, " +
      "audience = ?, category = ?, forkedFrom = ?, confidence = ?, " +
      "sourcesCard = ?, named = ?, voice = ?, " +
      "everCommitted = MAX(everCommitted, ?) " +
      "WHERE storyId = ?",
    record.title ?? null,
    record.description ?? null,
    record.poster === undefined ? null : JSON.stringify(record.poster),
    record.eventsSeen,
    record.replies === undefined ? null : JSON.stringify(record.replies),
    record.pronounce === undefined ? null : JSON.stringify(record.pronounce),
    record.sources === undefined ? null : JSON.stringify(record.sources),
    record.audience ?? null,
    record.category === undefined ? null : JSON.stringify(record.category),
    record.forkedFrom === undefined ? null : JSON.stringify(record.forkedFrom),
    record.confidence ?? null,
    record.sourcesCard === true ? 1 : null,
    record.named === undefined ? null : JSON.stringify(record.named),
    record.voice ?? null,
    record.beats.length > 0 ? 1 : 0,
    id,
  );
  sql.exec("DELETE FROM Beat WHERE storyId = ?", id);
  record.beats.forEach((entry, position) => {
    sql.exec(
      "INSERT INTO Beat (storyId, position, beatId, entry) VALUES (?, ?, ?, ?)",
      id,
      position,
      entry.id,
      JSON.stringify(entry),
    );
  });
  sql.exec(
    "DELETE FROM Library WHERE storyId = ? AND version > ?",
    id,
    record.libraries.length,
  );
  for (const v of record.libraries) {
    sql.exec(
      "INSERT INTO Library (storyId, version, sources, compiled) " +
        "VALUES (?, ?, ?, ?) ON CONFLICT (storyId, version) DO NOTHING",
      id,
      v.version,
      JSON.stringify(v.sources),
      JSON.stringify(v.compiled),
    );
  }
  const edits = record.edits ?? [];
  sql.exec(
    "DELETE FROM Edit WHERE storyId = ? AND position >= ?",
    id,
    edits.length,
  );
  edits.forEach((e, position) => {
    sql.exec(
      "INSERT INTO Edit (storyId, position, beatId, kind, at) " +
        "VALUES (?, ?, ?, ?, ?) ON CONFLICT (storyId, position) DO NOTHING",
      id,
      position,
      e.beat,
      e.kind,
      e.at,
    );
  });
  // Change sets only grow, but for undo, which takes the last away.
  const changes = record.changes ?? [];
  sql.exec(
    "DELETE FROM Change WHERE storyId = ? AND position >= ?",
    id,
    changes.length,
  );
  changes.forEach((c, position) => {
    sql.exec(
      "INSERT INTO Change (storyId, position, change) VALUES (?, ?, ?) " +
        "ON CONFLICT (storyId, position) DO NOTHING",
      id,
      position,
      JSON.stringify(c),
    );
  });
  for (const [name, entry] of Object.entries(record.images ?? {})) {
    sql.exec(
      "INSERT INTO Image (storyId, name, entry) VALUES (?, ?, ?) " +
        "ON CONFLICT (storyId, name) DO UPDATE SET entry = excluded.entry",
      id,
      name,
      JSON.stringify(entry),
    );
  }
}

function appendEvent(
  sql: SqlStorage,
  ref: Story.Ref,
  event: ViewerEvent,
): void {
  sql.exec(
    "INSERT INTO Event (storyId, position, event) VALUES (?, " +
      "(SELECT COUNT(*) FROM Event WHERE storyId = ?), ?)",
    ref.storyId,
    ref.storyId,
    JSON.stringify(event),
  );
}

function selectEvents(sql: SqlStorage, ref: Story.Ref): ViewerEvent[] {
  return rows<{ event: string }>(
    sql,
    "SELECT event FROM Event WHERE storyId = ? ORDER BY position",
    ref.storyId,
  ).map((r) => JSON.parse(r.event) as ViewerEvent);
}

function deleteEvents(sql: SqlStorage, ref: Story.Ref): void {
  sql.exec("DELETE FROM Event WHERE storyId = ?", ref.storyId);
}

/** The components scene_new carried in, by name (core's SessionStore). */
function selectCarried(
  sql: SqlStorage,
  ref: Story.Ref,
): Record<string, string> {
  return Object.fromEntries(
    rows<{ name: string; source: string }>(
      sql,
      "SELECT name, source FROM Carried WHERE storyId = ? ORDER BY name",
      ref.storyId,
    ).map((r) => [r.name, r.source]),
  );
}

/** Replaces what is carried, whole, in one transaction. */
function replaceCarried(
  storage: DurableObjectStorage,
  ref: Story.Ref,
  carried: Readonly<Record<string, string>>,
): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    sql.exec("DELETE FROM Carried WHERE storyId = ?", ref.storyId);
    for (const [name, source] of Object.entries(carried)) {
      sql.exec(
        "INSERT INTO Carried (storyId, name, source) VALUES (?, ?, ?)",
        ref.storyId,
        name,
        source,
      );
    }
  });
}

/** The story's drafts, oldest first (core's SessionStore). */
function selectDrafts(sql: SqlStorage, ref: Story.Ref): Draft[] {
  return rows<{ draft: string }>(
    sql,
    "SELECT draft FROM Draft WHERE storyId = ? ORDER BY position",
    ref.storyId,
  ).map((r) => JSON.parse(r.draft) as Draft);
}

/** Replaces the story's drafts, whole, in one transaction. */
function replaceDrafts(
  storage: DurableObjectStorage,
  ref: Story.Ref,
  drafts: readonly Draft[],
): void {
  const sql = storage.sql;
  storage.transactionSync(() => {
    sql.exec("DELETE FROM Draft WHERE storyId = ?", ref.storyId);
    drafts.forEach((draft, position) => {
      sql.exec(
        "INSERT INTO Draft (storyId, position, draft) VALUES (?, ?, ?)",
        ref.storyId,
        position,
        JSON.stringify(draft),
      );
    });
  });
}

/** Notes that a client or a viewer reached the explainer just now. */
function touch(sql: SqlStorage, ref: Story.Ref, now: number): void {
  sql.exec("UPDATE Story SET touched = ? WHERE storyId = ?", now, ref.storyId);
}

/**
 * What says whether an explainer holds anything a person made, for the
 * clean-up of empty ones (story-ops.ts), and when it was last reached.
 */
interface Contents {
  readonly created: string;
  readonly touched: number | null;
  readonly everCommitted: number;
  readonly named: number;
  readonly beats: number;
  readonly libraries: number;
  readonly images: number;
  readonly carried: number;
  readonly drafts: number;
}

function selectContents(sql: SqlStorage, ref: Story.Ref): Contents {
  return one<Contents>(
    sql,
    "SELECT created, touched, everCommitted, " +
      "(title IS NOT NULL OR description IS NOT NULL OR poster IS NOT NULL) AS named, " +
      "(SELECT COUNT(*) FROM Beat WHERE storyId = ?) AS beats, " +
      "(SELECT COUNT(*) FROM Library WHERE storyId = ?) AS libraries, " +
      "(SELECT COUNT(*) FROM Image WHERE storyId = ?) AS images, " +
      "(SELECT COUNT(*) FROM Carried WHERE storyId = ?) AS carried, " +
      "(SELECT COUNT(*) FROM Draft WHERE storyId = ?) AS drafts " +
      "FROM Story WHERE storyId = ?",
    ...Array<string>(6).fill(ref.storyId),
  );
}

export type { Contents };

export {
  storyMigrations as migrations,
  touch,
  selectContents,
  selectCarried,
  replaceCarried,
  selectDrafts,
  replaceDrafts,
  selectStory as select,
  insertStory as insert,
  loadRecord,
  saveRecord,
  replaceRecord,
  appendEvent,
  selectEvents,
  deleteEvents,
};
