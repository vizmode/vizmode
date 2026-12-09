/**
 * The mirror's outbox in the PublicDomain's storage (mirror.ts): the
 * entities whose rows changed since they were last written to the read
 * model, and the edge cache's tags to purge.
 *
 * Triggers on every mirrored table mark what changed, in the same
 * transaction as the change, so no write path can forget to. Each mark
 * takes the next number of one counter that only grows, so a drain that
 * read an entity at one mark clears it only if no change marked it
 * again while D1 was being written. Purge tags are marked only where
 * what a visitor may see changes: sharing, publishing, a published
 * story's card or revision, a series' words or stories, a handle.
 */

import type { Migration } from "../util/migrations.ts";
import { first, rows } from "../util/sql.ts";

/** One trigger's body: marks `key`, an SQL expression, dirty. */
function dirty(key: string): string {
  return (
    "UPDATE MirrorSeq SET value = value + 1 WHERE name = 'mark'; " +
    `DELETE FROM MirrorDirty WHERE key = ${key}; ` +
    `INSERT INTO MirrorDirty (key, mark, due, attempts) SELECT ${key}, value, 0, 0 FROM MirrorSeq WHERE name = 'mark'; `
  );
}

/** Marks the tags an SQL SELECT gives (one column, `tag`) to purge. */
function purge(select: string): string {
  return `INSERT OR REPLACE INTO MirrorPurge (tag, due, attempts) SELECT tag, 0, 0 FROM (${select}) WHERE tag IS NOT NULL; `;
}

/** The page tag of a story, by an SQL expression for its id. */
function storyPage(storyId: string): string {
  return `SELECT 'p:' || shareId AS tag FROM Share WHERE storyId = ${storyId}`;
}

/** The series tag of the series a story is listed in. */
function storySeries(storyId: string): string {
  return `SELECT 's:' || pageId AS tag FROM SeriesListing WHERE storyId = ${storyId}`;
}

/** The page tags of every story a series lists. */
function seriesStories(pageId: string): string {
  return (
    "SELECT 'p:' || s.shareId AS tag FROM SeriesListing AS l " +
    `JOIN Share AS s ON s.storyId = l.storyId WHERE l.pageId = ${pageId}`
  );
}

const LISTS = "SELECT 'lists' AS tag";

interface Trigger {
  readonly name: string;
  readonly on: string;
  readonly event: "INSERT" | "UPDATE" | "DELETE";
  readonly when?: string;
  readonly body: string;
}

/** Every trigger of the outbox, on each event of each mirrored table. */
function triggers(): Trigger[] {
  const all: Trigger[] = [];
  const each = (
    table: string,
    body: (row: "NEW" | "OLD") => string,
    when?: (event: Trigger["event"]) => string | undefined,
  ) => {
    for (const event of ["INSERT", "UPDATE", "DELETE"] as const) {
      const condition = when?.(event);
      all.push({
        name: `Mirror${table}${event[0]}${event.slice(1).toLowerCase()}${when === undefined ? "" : "Purge"}`,
        on: table,
        event,
        ...(condition === undefined ? {} : { when: condition }),
        body:
          event === "UPDATE"
            ? body("OLD") + body("NEW")
            : body(event === "DELETE" ? "OLD" : "NEW"),
      });
    }
  };
  // Entities: each table's rows mark the entity they belong to.
  each("Share", (r) => dirty(`'story:' || ${r}.storyId`));
  each("Publication", (r) => dirty(`'story:' || ${r}.storyId`));
  each("PublicationChange", (r) => dirty(`'story:' || ${r}.storyId`));
  each("VoteTally", (r) => dirty(`'count:' || ${r}.storyId`));
  each("ViewCount", (r) => dirty(`'count:' || ${r}.storyId`));
  each("Vote", (r) => dirty(`'vote:' || ${r}.storyId || ':' || ${r}.personId`));
  each("SeriesPage", (r) => dirty(`'series:' || ${r}.pageId`));
  each("SeriesListing", (r) => dirty(`'series:' || ${r}.pageId`));
  each("SeriesSubmission", (r) => dirty(`'series:' || ${r}.pageId`));
  each("Handle", (r) => dirty(`'handle:' || ${r}.handle`));
  each("RankSnapshot", (r) => dirty(`'rank:' || ${r}.snapshot`));

  // A story's sharing: its StoryDomain is told (it keeps the snapshot
  // visitors play while it is shared), and its page and its series
  // stop showing at once. A new snapshot changes only the series'
  // panel, which shows its title; its page is never kept by the edge.
  all.push({
    name: "MirrorShareShared",
    on: "Share",
    event: "UPDATE",
    when: "OLD.shared IS NOT NEW.shared",
    body:
      dirty("'tell:' || NEW.storyId") +
      purge(`SELECT 'p:' || NEW.shareId AS tag`) +
      purge(storySeries("NEW.storyId")),
  });
  all.push({
    name: "MirrorShareAbout",
    on: "Share",
    event: "UPDATE",
    when: "OLD.about IS NOT NEW.about",
    body: purge(storySeries("NEW.storyId")),
  });
  all.push({
    name: "MirrorShareGone",
    on: "Share",
    event: "DELETE",
    body:
      dirty("'tell:' || OLD.storyId") +
      purge(`SELECT 'p:' || OLD.shareId AS tag`) +
      purge(storySeries("OLD.storyId")),
  });

  // A published story's card, revision or place, or its joining or
  // leaving the gallery: its page, its series, and every list.
  const shown = (r: "NEW" | "OLD") =>
    purge(storyPage(`${r}.storyId`)) +
    purge(storySeries(`${r}.storyId`)) +
    purge(LISTS);
  all.push({
    name: "MirrorPublicationJoined",
    on: "Publication",
    event: "INSERT",
    when: "NEW.state = 'published'",
    body: shown("NEW"),
  });
  all.push({
    name: "MirrorPublicationShown",
    on: "Publication",
    event: "UPDATE",
    when:
      "(OLD.state = 'published' OR NEW.state = 'published') AND (" +
      [
        "state",
        "revision",
        "entry",
        "category",
        "license",
        "licenseVersion",
        "credit",
        "origin",
        "forkedFrom",
        "publishedSeq",
        "galleryId",
        "publishedAt",
      ]
        .map((c) => `OLD.${c} IS NOT NEW.${c}`)
        .join(" OR ") +
      ")",
    body: shown("NEW"),
  });
  all.push({
    name: "MirrorPublicationLeft",
    on: "Publication",
    event: "DELETE",
    when: "OLD.state = 'published'",
    body: shown("OLD"),
  });

  // A series' words, sharing, stories or submission: its page, its
  // stories' panels, and the lists it is a card of.
  const series = (r: "NEW" | "OLD") =>
    purge(`SELECT 's:' || ${r}.pageId AS tag`) +
    purge(seriesStories(`${r}.pageId`)) +
    purge(LISTS);
  for (const table of ["SeriesPage", "SeriesSubmission"]) {
    for (const event of ["INSERT", "UPDATE", "DELETE"] as const) {
      all.push({
        name: `Mirror${table}${event[0]}${event.slice(1).toLowerCase()}Shown`,
        on: table,
        event,
        body: series(event === "DELETE" ? "OLD" : "NEW"),
      });
    }
  }
  for (const event of ["INSERT", "UPDATE", "DELETE"] as const) {
    const r = event === "DELETE" ? "OLD" : "NEW";
    all.push({
      name: `MirrorSeriesListing${event[0]}${event.slice(1).toLowerCase()}Shown`,
      on: "SeriesListing",
      event,
      body:
        purge(`SELECT 's:' || ${r}.pageId AS tag`) +
        purge(storyPage(`${r}.storyId`)) +
        purge(LISTS),
    });
  }

  // A handle: its page, and the bylines that name it.
  for (const event of ["INSERT", "UPDATE", "DELETE"] as const) {
    const r = event === "DELETE" ? "OLD" : "NEW";
    all.push({
      name: `MirrorHandle${event[0]}${event.slice(1).toLowerCase()}Shown`,
      on: "Handle",
      event,
      body: purge(`SELECT 'h:' || ${r}.handle AS tag`) + purge(LISTS),
    });
  }
  return all;
}

function triggerSql(t: Trigger): string {
  return (
    `CREATE TRIGGER ${t.name} AFTER ${t.event} ON ${t.on} FOR EACH ROW` +
    (t.when === undefined ? "" : ` WHEN ${t.when}`) +
    ` BEGIN ${t.body}END;`
  );
}

/**
 * The outbox and its triggers. The tables mirrored must exist first:
 * this aspect's migrations run after every other of the PublicDomain's.
 */
const initial =
  "CREATE TABLE MirrorSeq (name TEXT PRIMARY KEY, value INTEGER NOT NULL);\n" +
  "INSERT INTO MirrorSeq (name, value) VALUES ('mark', 0);\n" +
  // An entity changed since it was written to D1, by its key
  // (mirror.ts): `mark` the counter's value at its latest change,
  // `due` when to try it next (0: at once), `attempts` failed tries.
  "CREATE TABLE MirrorDirty (key TEXT PRIMARY KEY, mark INTEGER NOT NULL, " +
  "due INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0);\n" +
  "CREATE INDEX MirrorDirtyDue ON MirrorDirty (due);\n" +
  // An edge cache tag to purge, once D1 shows what changed.
  "CREATE TABLE MirrorPurge (tag TEXT PRIMARY KEY, " +
  "due INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0);\n" +
  // The read model's schema version this object applied to D1.
  "CREATE TABLE MirrorState (name TEXT PRIMARY KEY, value INTEGER NOT NULL);\n" +
  triggers().map(triggerSql).join("\n");

const mirrorMigrations: readonly Migration[] = [
  { aspect: "mirror", version: 1, name: "initial", sql: initial },
];

/** A dirty entity as the drain reads it. */
export interface Dirty {
  readonly key: string;
  readonly mark: number;
  readonly attempts: number;
}

/** Up to `limit` entities due by `now`, oldest marks first. */
function selectDue(sql: SqlStorage, now: number, limit: number): Dirty[] {
  return rows<Dirty>(
    sql,
    "SELECT key, mark, attempts FROM MirrorDirty WHERE due <= ? " +
      "ORDER BY mark LIMIT ?",
    now,
    limit,
  );
}

/** Clears entities written, each only if no change marked it again since. */
function clear(sql: SqlStorage, done: readonly Dirty[]): void {
  for (const d of done) {
    sql.exec(
      "DELETE FROM MirrorDirty WHERE key = ? AND mark = ?",
      d.key,
      d.mark,
    );
  }
}

/** Puts off entities whose batch failed, each by its own backoff. */
function putOff(
  sql: SqlStorage,
  failed: readonly Dirty[],
  dueOf: (attempts: number) => number,
): void {
  for (const d of failed) {
    sql.exec(
      "UPDATE MirrorDirty SET due = ?, attempts = attempts + 1 " +
        "WHERE key = ? AND mark = ?",
      dueOf(d.attempts + 1),
      d.key,
      d.mark,
    );
  }
}

/** Marks keys dirty by hand, as the backfill does. */
function mark(sql: SqlStorage, keys: readonly string[]): void {
  if (keys.length === 0) {
    return;
  }
  sql.exec(
    "UPDATE MirrorSeq SET value = value + 1 WHERE name = 'mark'",
  );
  sql.exec(
    "INSERT OR REPLACE INTO MirrorDirty (key, mark, due, attempts) " +
      "SELECT value, (SELECT value FROM MirrorSeq WHERE name = 'mark'), 0, 0 " +
      "FROM json_each(?)",
    JSON.stringify(keys),
  );
}

/** How many entities wait, and how many tags. */
function countWaiting(sql: SqlStorage): {
  readonly dirty: number;
  readonly purges: number;
  readonly failing: number;
} {
  return first(
    sql,
    "SELECT (SELECT count(*) FROM MirrorDirty) AS dirty, " +
      "(SELECT count(*) FROM MirrorPurge) AS purges, " +
      "(SELECT count(*) FROM MirrorDirty WHERE attempts > 0) AS failing",
  )!;
}

/** When the next entity or tag is due; null for none. */
function selectNextDue(sql: SqlStorage): number | null {
  return (
    first<{ at: number | null }>(
      sql,
      "SELECT min(at) AS at FROM (SELECT min(due) AS at FROM MirrorDirty " +
        "UNION ALL SELECT min(due) FROM MirrorPurge)",
    )?.at ?? null
  );
}

/** Tags due by `now`, at most `limit`. */
function selectPurgesDue(
  sql: SqlStorage,
  now: number,
  limit: number,
): { readonly tag: string; readonly attempts: number }[] {
  return rows(
    sql,
    "SELECT tag, attempts FROM MirrorPurge WHERE due <= ? ORDER BY due LIMIT ?",
    now,
    limit,
  );
}

/** Marks tags to purge, as a revocation and the backfill do. */
function markPurges(sql: SqlStorage, tags: readonly string[]): void {
  if (tags.length > 0) {
    sql.exec(
      "INSERT OR REPLACE INTO MirrorPurge (tag, due, attempts) " +
        "SELECT value, 0, 0 FROM json_each(?)",
      JSON.stringify(tags),
    );
  }
}

function clearPurges(sql: SqlStorage, tags: readonly string[]): void {
  sql.exec(
    "DELETE FROM MirrorPurge WHERE tag IN (SELECT value FROM json_each(?))",
    JSON.stringify(tags),
  );
}

function putOffPurges(
  sql: SqlStorage,
  tags: readonly { readonly tag: string; readonly attempts: number }[],
  dueOf: (attempts: number) => number,
): void {
  for (const t of tags) {
    sql.exec(
      "UPDATE MirrorPurge SET due = ?, attempts = attempts + 1 WHERE tag = ?",
      dueOf(t.attempts + 1),
      t.tag,
    );
  }
}

/** The read model's schema version this object applied to D1; 0 for none. */
function selectSchema(sql: SqlStorage): number {
  return (
    first<{ value: number }>(
      sql,
      "SELECT value FROM MirrorState WHERE name = 'schema'",
    )?.value ?? 0
  );
}

function upsertSchema(sql: SqlStorage, version: number): void {
  sql.exec(
    "INSERT OR REPLACE INTO MirrorState (name, value) VALUES ('schema', ?)",
    version,
  );
}

export {
  mirrorMigrations as migrations,
  selectDue,
  clear,
  putOff,
  mark,
  countWaiting,
  selectNextDue,
  selectPurgesDue,
  markPurges,
  clearPurges,
  putOffPurges,
  selectSchema,
  upsertSchema,
};
