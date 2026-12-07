/**
 * A person's list of explainers, a page at a time, as their
 * StudioDomain reads it, over Node's own SQLite (sqlite.ts): pages
 * that follow one another to the end and hold still while stories are
 * begun, changed and deleted between them; cursors forged, truncated
 * or another person's, which start over and never show anyone else's;
 * limits; the index each page is read along; and the clean-up, which
 * walks the idle, empty explainers a batch at a time and reaches the
 * end even when it keeps every one.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`. The
// layers are typed here by what the tests call: their own types bring
// in the Worker's, which this project leaves out.
interface Explainer {
  readonly studioId: string;
  readonly storyId: string;
  readonly beats: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}
interface Page {
  readonly explainers: readonly Explainer[];
  readonly next: string | null;
}
interface Storage {
  readonly sql: SqlStorage;
  transactionSync<T>(f: () => T): T;
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  getAlarm(): Promise<number | null>;
  setAlarm(at: number): Promise<void>;
}
interface Context {
  readonly env: unknown;
  readonly storage: Storage;
  readonly sql: SqlStorage;
  readonly entity: { readonly studioId: string };
}
interface Access {
  readonly context: Context;
}
interface Sql {
  readonly migrations: readonly {
    aspect: string;
    version: number;
    name: string;
    sql: string;
  }[];
  insert(sql: SqlStorage, ref: { studioId: string }): unknown;
  updateExplainer(sql: SqlStorage, note: Record<string, unknown>): unknown;
  forgetExplainer(
    storage: Storage,
    ref: { studioId: string; storyId: string },
  ): void;
}
interface Ops {
  readonly LIST_PAGE: number;
  readonly MAX_LIST_PAGE: number;
  readonly SWEEP_RUN: number;
  explainerPage(
    access: Access,
    ask: { cursor?: unknown; limit?: unknown },
  ): Page;
  sweep(access: Access): Promise<void>;
}
const load = async <T>(path: string): Promise<T> =>
  (await import(new URL(path, import.meta.url).href)) as T;
const StudioSql = await load<Sql>("../src/studio/studio-sql.ts");
const StudioOps = await load<Ops>("../src/studio/studio-ops.ts");
const { encodeKeyset, listScope } = await import("../src/util/keyset.ts");

const ADA = "a".repeat(32);
const EVE = "e".repeat(32);

let sql: SqlStorage;
let db: ReturnType<typeof memorySql>["db"];
let kv: Map<string, unknown>;
let alarm: number | null;
/** What each explainer says when the clean-up asks it (sweep). */
let verdict: (storyId: string) => "discarded" | "recent" | "kept";
let asked: string[];

function storage(): Storage {
  return {
    sql,
    transactionSync: (f) => f(),
    get: <T>(key: string) => Promise.resolve(kv.get(key) as T | undefined),
    put: (key, value) => {
      kv.set(key, structuredClone(value));
      return Promise.resolve();
    },
    delete: (key) => Promise.resolve(kv.delete(key)),
    getAlarm: () => Promise.resolve(alarm),
    setAlarm: (at) => {
      alarm = at;
      return Promise.resolve();
    },
  };
}

/** One studio's view of the database, as its StudioDomain has it. */
function as(studioId: string, env: Record<string, unknown> = {}): Access {
  return {
    context: {
      env: {
        StoryDomain: {
          idFromName: (name: string) => name,
          get: (name: string) => ({
            discardIfEmpty: () => {
              asked.push(name);
              return Promise.resolve(verdict(name));
            },
          }),
        },
        ...env,
      },
      storage: storage(),
      sql,
      entity: { studioId },
    },
  };
}

beforeEach(() => {
  ({ sql, db } = memorySql());
  applyAspectMigrations(sql, StudioSql.migrations);
  StudioSql.insert(sql, { studioId: ADA });
  kv = new Map();
  alarm = null;
  verdict = () => "kept";
  asked = [];
});

/**
 * Lists an explainer begun at `createdAt`, last changed at `updatedAt`,
 * as a studio's insert would have at those times.
 */
function begin(
  studioId: string,
  storyId: string,
  createdAt: number,
  o: { beats?: number; updatedAt?: number } = {},
): string {
  sql.exec(
    "INSERT INTO Explainer (studioId, storyId, beats, createdAt, updatedAt) " +
      "VALUES (?, ?, ?, ?, ?)",
    studioId,
    storyId,
    o.beats ?? 1,
    createdAt,
    o.updatedAt ?? createdAt,
  );
  return storyId;
}

/** `n` of Ada's explainers, begun a second apart; newest first. */
function many(n: number, from = 1_000_000): string[] {
  return Array.from({ length: n }, (_, i) =>
    begin(ADA, `s${String(i).padStart(4, "0")}`, from + i * 1000),
  ).reverse();
}

function page(ask: { cursor?: unknown; limit?: unknown } = {}, who = ADA) {
  return StudioOps.explainerPage(as(who), ask);
}

function ids(ask: { cursor?: unknown; limit?: unknown } = {}, who = ADA) {
  return page(ask, who).explainers.map((e) => e.storyId);
}

/** Every page, following each cursor, with `between` run between pages. */
function allPages(
  limit: number,
  between: (n: number) => void = () => undefined,
): string[] {
  const out: string[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < 1000; n++) {
    const p = page({ limit, ...(cursor === undefined ? {} : { cursor }) });
    out.push(...p.explainers.map((e) => e.storyId));
    if (p.next === null) {
      return out;
    }
    cursor = p.next;
    between(n);
  }
  throw new Error("the pages never ended");
}

void suite("a person's list, a page at a time", () => {
  void test("follows to the end, newest first, without repeating or skipping", () => {
    const all = many(23);
    assert.deepEqual(allPages(5), all);
    assert.deepEqual(allPages(1), all);
    assert.deepEqual(allPages(23), all);
    const first = page({ limit: 5 });
    assert.equal(first.explainers.length, 5);
    assert.ok(first.next !== null && first.next.length <= 200);
    assert.equal(page({ limit: 23 }).next, null, "no page after the last");
    assert.deepEqual(page({}, EVE), { explainers: [], next: null }, "none");
  });

  void test("settles explainers begun in the same millisecond by name", () => {
    const same = ["b", "d", "a", "c", "e"].map((id) => begin(ADA, id, 5000));
    begin(ADA, "older", 4000);
    begin(ADA, "newer", 6000);
    const expected = ["newer", ...[...same].sort().reverse(), "older"];
    assert.deepEqual(allPages(2), expected);
    assert.deepEqual(allPages(1), expected);
  });

  void test("holds still while stories are begun between pages", () => {
    const before = many(12);
    let at = 9_000_000;
    const added: string[] = [];
    const pages = allPages(5, () => {
      added.push(begin(ADA, `new${added.length}`, at++));
    });
    assert.deepEqual(pages, before, "none shown twice, none skipped");
    assert.equal(added.length, 2);
    // A list begun afresh shows them first.
    assert.deepEqual(ids({ limit: 2 }), [...added].reverse());
  });

  void test("holds still while stories are changed between pages", () => {
    const before = many(12);
    let t = 50_000_000;
    const pages = allPages(4, (n) => {
      // The oldest still to come, and one shown already, change now.
      for (const storyId of [before.at(-1)!, before[n]!]) {
        StudioSql.updateExplainer(sql, {
          studioId: ADA,
          storyId,
          title: `Changed at ${t}`,
          beats: 9,
          description: null,
          audience: null,
          category: null,
          categoryChosen: false,
          voiced: true,
        });
        sql.exec(
          "UPDATE Explainer SET updatedAt = ? WHERE storyId = ?",
          t++,
          storyId,
        );
      }
    });
    assert.deepEqual(pages, before);
  });

  void test("holds still while stories are deleted between pages", () => {
    const before = many(12);
    const gone: string[] = [];
    const pages = allPages(4, (n) => {
      // The last one shown, and one still to come.
      for (const storyId of [before[n * 4 + 3]!, before[n * 4 + 5]!]) {
        StudioSql.forgetExplainer(storage(), { studioId: ADA, storyId });
        gone.push(storyId);
      }
    });
    assert.deepEqual(
      pages,
      before.filter((id, i) => i % 4 === 3 || !gone.includes(id)),
      "every story still there is shown once",
    );
  });

  void test("shows a person their own stories alone, whatever cursor they bring", () => {
    many(6);
    const eves = [begin(EVE, "eve-1", 2_000_000), begin(EVE, "eve-2", 2_500)];
    assert.deepEqual(ids({}, EVE), eves);
    for (const ask of [
      { cursor: page({ limit: 2 }).next },
      { cursor: encodeKeyset(listScope("explainers", EVE), [9e15, "zzz"]) },
      { cursor: encodeKeyset(listScope("explainers", ADA), [9e15, "zzz"]) },
    ]) {
      const shown = ids(ask, EVE);
      assert.ok(
        shown.every((id) => id.startsWith("eve-")),
        JSON.stringify(shown),
      );
    }
  });
});

void suite("a cursor the list cannot read", () => {
  void test("starts from the first page: forged, truncated, another person's, another list's", () => {
    const all = many(9);
    const top = all.slice(0, 3);
    const real = page({ limit: 3 }).next!;
    const eves = encodeKeyset(listScope("explainers", EVE), [
      1_004_000,
      "s0004",
    ]);
    const otherList = encodeKeyset(listScope("review", ADA), [
      1_004_000,
      "s0004",
    ]);
    const scope = listScope("explainers", ADA);
    const bad: unknown[] = [
      undefined,
      null,
      42,
      { createdAt: 1 },
      "",
      "m30", // the offset cursor this list used to give
      real.slice(0, -1),
      real.slice(0, Math.floor(real.length / 2)),
      real + "A",
      "../../etc/passwd",
      "%%%",
      "x".repeat(500),
      eves,
      otherList,
      encodeKeyset(scope, [-1, "s0004"]),
      encodeKeyset(scope, [1.5, "s0004"]),
      encodeKeyset(scope, [Number.MAX_SAFE_INTEGER + 2, "s0004"]),
      encodeKeyset(scope, ["1004000", "s0004"]),
      encodeKeyset(scope, [1_004_000, "s0004'; DROP TABLE Explainer; --"]),
      encodeKeyset(scope, [1_004_000, ""]),
      encodeKeyset(scope, [1_004_000]),
      encodeKeyset(scope, [1_004_000, "s0004", "extra"]),
      btoa(JSON.stringify([2, scope, 1_004_000, "s0004"])),
    ];
    for (const cursor of bad) {
      assert.deepEqual(ids({ limit: 3, cursor }), top, String(cursor));
    }
    assert.equal(
      (sql.exec("SELECT count(*) AS n FROM Explainer").one() as { n: number })
        .n,
      9,
      "nothing a cursor said was run",
    );
    // A well-formed one of the person's own is only a place in their list.
    assert.deepEqual(
      ids({ limit: 3, cursor: encodeKeyset(scope, [1_004_000, "s0004"]) }),
      all.slice(5, 8),
    );
  });
});

void suite("limits", () => {
  void test("a page is at most the list's longest, whatever is asked", () => {
    many(130);
    const length = (limit: unknown) => page({ limit }).explainers.length;
    assert.equal(StudioOps.MAX_LIST_PAGE, 100);
    assert.equal(length(1000), 100);
    assert.equal(length(Number.POSITIVE_INFINITY), StudioOps.LIST_PAGE);
    assert.equal(length(undefined), StudioOps.LIST_PAGE);
    assert.equal(length(Number.NaN), StudioOps.LIST_PAGE);
    assert.equal(length("1000"), StudioOps.LIST_PAGE);
    assert.equal(length(0), 1);
    assert.equal(length(-5), 1);
    assert.equal(length(2.9), 2);
  });
});

void suite("the queries", () => {
  const plan = (query: string, ...bindings: unknown[]): string =>
    db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .all(...(bindings as string[]))
      .map((r) => String((r as { detail: string }).detail))
      .join("\n");

  void test("a page reads along ExplainerNewest, and never sorts the person's list", () => {
    many(40);
    const query =
      "SELECT storyId FROM Explainer WHERE studioId = ? " +
      "AND (createdAt, storyId) < (?, ?) " +
      "ORDER BY createdAt DESC, storyId DESC LIMIT ?";
    const p = plan(query, ADA, 1_020_000, "s0020", 10);
    assert.match(p, /USING (COVERING )?INDEX ExplainerNewest/);
    assert.doesNotMatch(p, /TEMP B-TREE/);
  });

  void test("the latest with a beat, and the clean-up's walk, read along ExplainerChanged", () => {
    many(40);
    const latest = plan(
      "SELECT storyId FROM Explainer WHERE studioId = ? AND beats > 0 " +
        "ORDER BY updatedAt DESC, storyId DESC LIMIT 1",
      ADA,
    );
    assert.match(latest, /INDEX ExplainerChanged/);
    assert.doesNotMatch(latest, /TEMP B-TREE/);
    const walk = plan(
      "SELECT storyId FROM Explainer WHERE studioId = ? AND updatedAt <= ? " +
        "AND (updatedAt, storyId) > (?, ?) AND beats = 0 " +
        "ORDER BY updatedAt, storyId LIMIT ?",
      ADA,
      9e9,
      0,
      "",
      25,
    );
    assert.match(walk, /INDEX ExplainerChanged/);
    assert.doesNotMatch(walk, /TEMP B-TREE/);
  });
});

void suite("the clean-up", () => {
  /** `n` idle, empty explainers, oldest first; and some with beats. */
  function idle(n: number): string[] {
    for (let i = 0; i < 5; i++) {
      begin(ADA, `full${i}`, 10 + i, { beats: 3 });
    }
    return Array.from({ length: n }, (_, i) =>
      begin(ADA, `e${String(i).padStart(4, "0")}`, 100 + i, { beats: 0 }),
    );
  }
  const run = () =>
    StudioOps.sweep(as(ADA, { VIZMODE_EMPTY_IDLE_MS: String(60 * 60 * 1000) }));
  const left = () =>
    (
      sql.exec("SELECT storyId FROM Explainer ORDER BY storyId").toArray() as {
        storyId: string;
      }[]
    ).map((r) => r.storyId);

  void test("asks about a run's worth at a time, and reaches the end though it keeps every one", async () => {
    const empty = idle(250);
    const runs: number[] = [];
    for (let i = 0; i < 10; i++) {
      const before = asked.length;
      alarm = null;
      await run();
      runs.push(asked.length - before);
      if (!kv.has("sweep-at")) {
        break;
      }
      assert.ok(alarm !== null && alarm - Date.now() < 5000, "again soon");
    }
    assert.deepEqual(runs, [StudioOps.SWEEP_RUN, StudioOps.SWEEP_RUN, 50]);
    assert.deepEqual(asked, empty, "each once, longest idle first");
    assert.ok(alarm !== null && alarm - Date.now() > 5000, "then daily");
    assert.equal(left().length, 255, "all kept");
  });

  void test("forgets those that went, a batch at a time, and keeps the rest", async () => {
    const empty = idle(60);
    verdict = (id) => (Number(id.slice(1)) % 2 === 0 ? "discarded" : "kept");
    await run();
    assert.equal(kv.has("sweep-at"), false);
    assert.deepEqual(asked, empty);
    assert.deepEqual(
      left().filter((id) => id.startsWith("e")),
      empty.filter((id) => Number(id.slice(1)) % 2 === 1),
    );
    assert.equal(left().filter((id) => id.startsWith("full")).length, 5);
  });

  void test("with nothing idle, asks no one and leaves no place kept", async () => {
    idle(0);
    await run();
    assert.deepEqual(asked, []);
    assert.equal(kv.has("sweep-at"), false);
    assert.equal(alarm, null, "nothing empty, no alarm");
  });
});
