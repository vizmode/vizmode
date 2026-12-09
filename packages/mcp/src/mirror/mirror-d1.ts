/**
 * The read model in D1, as its one writer, the PublicDomain, writes it
 * (mirror.ts): each entity's rows read whole from the writer's own
 * storage (a Projection) and written whole, the entity's old rows
 * deleted and its rows now inserted, in one batch, which D1 runs as one
 * transaction; a revocation's statements; the schema; and the reads
 * that verify the read model against the writer.
 */

import migration0001 from "../../migrations/reads/0001-initial.sql";
import * as Publication from "../publication/publication.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import { rows } from "../util/sql.ts";
import type { Key, Revocation } from "./mirror.ts";

/** One statement, before it is bound to a database. */
export interface Stmt {
  readonly sql: string;
  readonly params: readonly unknown[];
}

/** The read model's schema, as statements, by version from 1. */
const SCHEMA: readonly string[] = [migration0001];

/** The version the read model's schema is at, once applied. */
export const SCHEMA_VERSION = SCHEMA.length;

/** One migration's statements, split where each ends a line with `;`. */
function statementsOf(text: string): string[] {
  return text
    .replace(/--[^\n]*/g, "")
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/**
 * Applies the read model's schema from `from` on: each statement is
 * idempotent, so applying it again, or twice at once, changes nothing.
 */
export async function applySchema(db: D1Database, from: number): Promise<void> {
  for (let v = from; v < SCHEMA.length; v++) {
    const statements = statementsOf(SCHEMA[v]!).map((s) => db.prepare(s));
    statements.push(
      db
        .prepare(
          "INSERT OR REPLACE INTO ReadsSchema (version, appliedAt) VALUES (?, ?)",
        )
        .bind(v + 1, Date.now()),
    );
    await db.batch(statements);
  }
}

/** A table of the read model and the columns mirrored, as both name them. */
interface Table {
  readonly name: string;
  readonly columns: readonly string[];
}

const SHARE: Table = {
  name: "Share",
  columns: [
    "shareId",
    "storyId",
    "studioId",
    "sharedAt",
    "shared",
    "revision",
    "about",
  ],
};

const PUBLICATION: Table = {
  name: "Publication",
  columns: [
    "storyId",
    "galleryId",
    "studioId",
    "state",
    "category",
    "submittedAt",
    "decidedAt",
    "publishedAt",
    "publishedSeq",
    "reason",
    "revision",
    "content",
    "entry",
    "forkedFrom",
    "license",
    "licenseVersion",
    "credit",
    "licensedAt",
    "picturesAt",
    "origin",
    "prepared",
  ],
};

const CHANGE: Table = {
  name: "PublicationChange",
  columns: [
    "storyId",
    "state",
    "submittedAt",
    "decidedAt",
    "reason",
    "revision",
    "entry",
    "forkedFrom",
    "license",
    "licenseVersion",
    "credit",
    "licensedAt",
    "picturesAt",
    "origin",
    "prepared",
  ],
};

const RANK_ENTRY: Table = {
  name: "RankEntry",
  columns: ["snapshot", "storyId", "popular", "top"],
};

const RANK_SNAPSHOT: Table = {
  name: "RankSnapshot",
  columns: ["snapshot", "takenAt", "supersededAt"],
};

const VOTE_TALLY: Table = {
  name: "VoteTally",
  columns: ["storyId", "up", "down"],
};

const VIEW_COUNT: Table = { name: "ViewCount", columns: ["storyId", "views"] };

const VOTE: Table = {
  name: "Vote",
  columns: ["storyId", "personId", "vote", "votedAt"],
};

const SERIES_PAGE: Table = {
  name: "SeriesPage",
  columns: [
    "pageId",
    "studioId",
    "seriesId",
    "shared",
    "sharedAt",
    "createdAt",
    "title",
    "description",
    "category",
    "coverStoryId",
  ],
};

const SERIES_LISTING: Table = {
  name: "SeriesListing",
  columns: ["storyId", "pageId", "position"],
};

const SERIES_SUBMISSION: Table = {
  name: "SeriesSubmission",
  columns: [
    "pageId",
    "studioId",
    "state",
    "entry",
    "revision",
    "submittedAt",
    "decidedAt",
    "publishedAt",
    "reason",
    "change",
    "changeRevision",
    "changeState",
    "changeSubmittedAt",
    "changeDecidedAt",
    "changeReason",
  ],
};

const HANDLE: Table = {
  name: "Handle",
  columns: ["handle", "personId", "claimedAt", "releasedAt", "heldUntil"],
};

/** An entity's rows in one table, by the condition that finds them. */
interface Part {
  readonly table: Table;
  /** The condition, as `column = ?` joined by AND. */
  readonly where: readonly string[];
  readonly params: readonly unknown[];
  /** Its rows in the writer's storage, each in `table.columns`' order. */
  readonly rows: readonly (readonly unknown[])[];
}

/**
 * An entity as the writer holds it: its rows, table by table, and the
 * search index's row of a story published, which is written from its
 * Publication row rather than read, as the index keeps no text.
 */
export interface Projection {
  readonly key: Key;
  readonly parts: readonly Part[];
  /** A published story's index row, as searchText makes it. */
  readonly search: {
    readonly storyId: string;
    readonly text: readonly string[];
  } | null;
}

type Row = Record<string, unknown>;

function read(
  sql: SqlStorage,
  table: Table,
  where: readonly string[],
  params: readonly unknown[],
): Part {
  const found = rows<Row>(
    sql,
    "SELECT " +
      table.columns.join(", ") +
      " FROM " +
      table.name +
      " WHERE " +
      where.map((w) => `${w} = ?`).join(" AND ") +
      " ORDER BY " +
      table.columns.join(", "),
    ...params,
  );
  return {
    table,
    where,
    params,
    rows: found.map((r) => table.columns.map((c) => r[c] ?? null)),
  };
}

/** An entity's rows as the writer holds them now: read in one step. */
export function project(sql: SqlStorage, key: Key): Projection {
  switch (key.kind) {
    case "story": {
      const id = [key.storyId];
      const publication = read(sql, PUBLICATION, ["storyId"], id);
      const row = rows<Publication.Row>(
        sql,
        "SELECT " +
          PublicationSql.COLUMNS +
          " FROM Publication WHERE storyId = ?",
        key.storyId,
      )[0];
      const val = row === undefined ? undefined : Publication.fromRow(row);
      return {
        key,
        parts: [
          read(sql, SHARE, ["storyId"], id),
          publication,
          read(sql, CHANGE, ["storyId"], id),
          read(sql, RANK_ENTRY, ["storyId"], id),
        ],
        search:
          val?.state === "published"
            ? { storyId: key.storyId, text: PublicationSql.searchText(val) }
            : null,
      };
    }
    case "count":
      return {
        key,
        parts: [
          read(sql, VOTE_TALLY, ["storyId"], [key.storyId]),
          read(sql, VIEW_COUNT, ["storyId"], [key.storyId]),
        ],
        search: null,
      };
    case "vote":
      return {
        key,
        parts: [
          read(sql, VOTE, ["storyId", "personId"], [key.storyId, key.personId]),
        ],
        search: null,
      };
    case "series": {
      const id = [key.pageId];
      return {
        key,
        parts: [
          read(sql, SERIES_PAGE, ["pageId"], id),
          read(sql, SERIES_LISTING, ["pageId"], id),
          read(sql, SERIES_SUBMISSION, ["pageId"], id),
        ],
        search: null,
      };
    }
    case "handle":
      return {
        key,
        parts: [read(sql, HANDLE, ["handle"], [key.handle])],
        search: null,
      };
    case "rank": {
      const id = [key.snapshot];
      return {
        key,
        parts: [
          read(sql, RANK_SNAPSHOT, ["snapshot"], id),
          read(sql, RANK_ENTRY, ["snapshot"], id),
        ],
        search: null,
      };
    }
    case "tell":
      return { key, parts: [], search: null };
  }
}

function deleteOf(part: Part): Stmt {
  return {
    sql:
      "DELETE FROM " +
      part.table.name +
      " WHERE " +
      part.where.map((w) => `${w} = ?`).join(" AND "),
    params: part.params,
  };
}

/**
 * An entity's rows inserted: one statement for a single row, and one
 * reading a JSON array for many, as a snapshot's places are. A row of
 * the same key elsewhere is replaced (a story moved between series).
 */
function insertsOf(part: Part): Stmt[] {
  const { name, columns } = part.table;
  if (part.rows.length === 0) {
    return [];
  }
  if (part.rows.length === 1) {
    return [
      {
        sql:
          "INSERT OR REPLACE INTO " +
          name +
          " (" +
          columns.join(", ") +
          ") VALUES (" +
          columns.map(() => "?").join(", ") +
          ")",
        params: part.rows[0]!,
      },
    ];
  }
  return [
    {
      sql:
        "INSERT OR REPLACE INTO " +
        name +
        " (" +
        columns.join(", ") +
        ") SELECT " +
        columns.map((_, i) => `value ->> '$[${i}]'`).join(", ") +
        " FROM json_each(?)",
      params: [JSON.stringify(part.rows)],
    },
  ];
}

/**
 * What writes an entity to the read model as the writer holds it: its
 * rows there deleted, then its rows now inserted. A story's search
 * index row is deleted first, through its Publication row, and written
 * last, by the read model's own rowid.
 */
export function writesOf(p: Projection): Stmt[] {
  const out: Stmt[] = [];
  if (p.key.kind === "story") {
    out.push({
      sql:
        "DELETE FROM PublicationSearch WHERE rowid IN " +
        "(SELECT rowid FROM Publication WHERE storyId = ?)",
      params: [p.key.storyId],
    });
  }
  for (const part of p.parts) {
    out.push(deleteOf(part));
  }
  for (const part of p.parts) {
    out.push(...insertsOf(part));
  }
  if (p.search !== null) {
    out.push({
      sql: PublicationSql.INDEX_SEARCH,
      params: [...p.search.text, p.search.storyId],
    });
  }
  return out;
}

/**
 * What takes something out of public view in the read model, before
 * its writer commits it (mirror.ts): enough that nothing a visitor
 * reads shows it, whatever the writer's rows say until they do too.
 */
export function revocationOf(r: Revocation): Stmt[] {
  switch (r.kind) {
    case "story":
      return storyRevocation(r.storyId, r.what);
    case "series":
      return seriesRevocation(r.pageId, r.what);
    case "studio": {
      const id = [r.studioId];
      return [
        {
          sql: "UPDATE Share SET shared = 0, revision = NULL, about = NULL WHERE studioId = ?",
          params: id,
        },
        unindex("studioId", r.studioId),
        { sql: "DELETE FROM Publication WHERE studioId = ?", params: id },
        {
          sql: "UPDATE SeriesPage SET shared = 0 WHERE studioId = ?",
          params: id,
        },
        { sql: "DELETE FROM SeriesSubmission WHERE studioId = ?", params: id },
      ];
    }
  }
}

/** A story's rows of the search index, by a column of its Publication row. */
function unindex(column: "storyId" | "studioId", id: string): Stmt {
  return {
    sql:
      "DELETE FROM PublicationSearch WHERE rowid IN " +
      `(SELECT rowid FROM Publication WHERE ${column} = ?)`,
    params: [id],
  };
}

function storyRevocation(
  storyId: string,
  what: "unshare" | "unpublish" | "forget",
): Stmt[] {
  const id = [storyId];
  const unpublish: Stmt[] = [
    unindex("storyId", storyId),
    { sql: "DELETE FROM Publication WHERE storyId = ?", params: id },
    { sql: "DELETE FROM PublicationChange WHERE storyId = ?", params: id },
  ];
  switch (what) {
    case "unshare":
      return [
        {
          sql: "UPDATE Share SET shared = 0, revision = NULL, about = NULL WHERE storyId = ?",
          params: id,
        },
      ];
    case "unpublish":
      return unpublish;
    case "forget":
      return [
        ...unpublish,
        { sql: "DELETE FROM Share WHERE storyId = ?", params: id },
        { sql: "DELETE FROM SeriesListing WHERE storyId = ?", params: id },
      ];
  }
}

function seriesRevocation(
  pageId: string,
  what: "unshare" | "withdraw" | "forget",
): Stmt[] {
  const id = [pageId];
  const withdraw: Stmt = {
    sql: "DELETE FROM SeriesSubmission WHERE pageId = ?",
    params: id,
  };
  switch (what) {
    case "unshare":
      return [
        {
          sql: "UPDATE SeriesPage SET shared = 0 WHERE pageId = ?",
          params: id,
        },
      ];
    case "withdraw":
      return [withdraw];
    case "forget":
      return [
        withdraw,
        { sql: "DELETE FROM SeriesListing WHERE pageId = ?", params: id },
        { sql: "DELETE FROM SeriesPage WHERE pageId = ?", params: id },
      ];
  }
}

/** Statements bound to a database, for its batch. */
export function bound(
  db: D1Database,
  statements: readonly Stmt[],
): D1PreparedStatement[] {
  return statements.map((s) => db.prepare(s.sql).bind(...s.params));
}

/**
 * Where the read model differs from the writer for one entity: each
 * table whose rows differ, with both sides, and a story published
 * that the search index lacks (or one indexed that is not published).
 * Empty where they agree.
 */
export async function differences(
  db: D1Database,
  p: Projection,
): Promise<string[]> {
  if (p.parts.length === 0) {
    return [];
  }
  const asked = p.parts.map((part) =>
    db
      .prepare(
        "SELECT " +
          part.table.columns.join(", ") +
          " FROM " +
          part.table.name +
          " WHERE " +
          part.where.map((w) => `${w} = ?`).join(" AND ") +
          " ORDER BY " +
          part.table.columns.join(", "),
      )
      .bind(...part.params),
  );
  if (p.key.kind === "story") {
    asked.push(
      db
        .prepare(
          "SELECT count(*) AS n FROM PublicationSearch WHERE rowid IN " +
            "(SELECT rowid FROM Publication WHERE storyId = ?)",
        )
        .bind(p.key.storyId),
    );
  }
  const results = await db.batch<Row>(asked);
  const out: string[] = [];
  p.parts.forEach((part, i) => {
    const mirrored = (results[i]?.results ?? []).map((r) =>
      part.table.columns.map((c) => r[c] ?? null),
    );
    const want = JSON.stringify(part.rows);
    const have = JSON.stringify(mirrored);
    if (want !== have) {
      out.push(`${part.table.name}: writer ${want} read model ${have}`);
    }
  });
  if (p.key.kind === "story") {
    const n = Number(results.at(-1)?.results[0]?.["n"] ?? 0);
    const indexed = n > 0;
    if (indexed !== (p.search !== null)) {
      out.push(
        `PublicationSearch: ${p.search !== null ? "published but not indexed" : "indexed but not published"}`,
      );
    }
  }
  return out;
}

/**
 * Every source of keys, as a query for one table's: its keys after a
 * cursor, in order, at most a limit. One query each, since SQLite in a
 * Durable Object refuses a compound SELECT of so many terms.
 */
const KEY_SOURCES: readonly string[] = [
  "SELECT 'story:' || storyId AS key FROM Share",
  "SELECT 'story:' || storyId AS key FROM Publication",
  "SELECT 'story:' || storyId AS key FROM PublicationChange",
  "SELECT 'count:' || storyId AS key FROM VoteTally",
  "SELECT 'count:' || storyId AS key FROM ViewCount",
  "SELECT 'vote:' || storyId || ':' || personId AS key FROM Vote",
  "SELECT 'series:' || pageId AS key FROM SeriesPage",
  "SELECT 'series:' || pageId AS key FROM SeriesListing",
  "SELECT 'series:' || pageId AS key FROM SeriesSubmission",
  "SELECT 'handle:' || handle AS key FROM Handle",
  "SELECT 'rank:' || snapshot AS key FROM RankSnapshot",
];

/** The writer alone tells its stories whether they are shared. */
const WRITER_SOURCES: readonly string[] = [
  ...KEY_SOURCES,
  "SELECT 'tell:' || storyId AS key FROM Share WHERE shared = 1",
];

function keyQuery(source: string): string {
  return `SELECT key FROM (${source}) WHERE key > ? ORDER BY key LIMIT ?`;
}

/** The first `limit` of several sorted lists of keys, merged, each once. */
function merged(
  lists: readonly (readonly string[])[],
  limit: number,
): string[] {
  return [...new Set(lists.flat())].sort().slice(0, limit);
}

/**
 * Every key the read model holds rows of, a page at a time after
 * `after` in key order, for the verification to find rows the writer
 * no longer has.
 */
export async function mirroredKeys(
  db: D1Database,
  after: string,
  limit: number,
): Promise<string[]> {
  const results = await db.batch<{ key: string }>(
    KEY_SOURCES.map((source) =>
      db.prepare(keyQuery(source)).bind(after, limit),
    ),
  );
  return merged(
    results.map((r) => r.results.map((k) => k.key)),
    limit,
  );
}

/**
 * Every key the writer holds rows of, after `after` in key order: what
 * the backfill marks, and the verification compares.
 */
export function writerKeys(
  sql: SqlStorage,
  after: string,
  limit: number,
): string[] {
  return merged(
    WRITER_SOURCES.map((source) =>
      rows<{ key: string }>(sql, keyQuery(source), after, limit).map(
        (k) => k.key,
      ),
    ),
    limit,
  );
}

/**
 * Marks every entity the writer holds rows of, in one step, as the
 * read model's first fill (mirror-ops.ts's startFill): each source's
 * keys inserted into the outbox at once.
 */
export function markAll(sql: SqlStorage): void {
  sql.exec("UPDATE MirrorSeq SET value = value + 1 WHERE name = 'mark'");
  for (const source of WRITER_SOURCES) {
    sql.exec(
      "INSERT OR REPLACE INTO MirrorDirty (key, mark, due, attempts) " +
        "SELECT key, (SELECT value FROM MirrorSeq WHERE name = 'mark'), 0, 0 " +
        "FROM (" +
        source +
        ")",
    );
  }
}
