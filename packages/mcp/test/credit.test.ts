/**
 * The name a person's stories are credited by, as their StudioDomain
 * keeps it following their handle, over Node's own SQLite (sqlite.ts):
 * their handle, written out, is the default; a changed handle carries
 * the stories waiting in a series' queue with it; and a credit stored
 * before the Account page followed a changed handle (migration 0008)
 * that is exactly a handle they held is the default again, once, while
 * any other name they gave stays theirs.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import type { Migration } from "../src/util/migrations.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`. The
// layers are typed here by what the tests call: their own types bring
// in the Worker's, which this project leaves out.
interface Studio {
  readonly studioId: string;
  readonly credit: string | null;
  readonly creditChecked: boolean;
}
interface Access {
  readonly context: {
    readonly sql: SqlStorage;
    entity: Studio;
  };
}
interface Sql {
  readonly migrations: readonly Migration[];
  select(sql: SqlStorage): Studio | undefined;
  insert(sql: SqlStorage, ref: { studioId: string }): Studio;
}
interface Ops {
  setCredit(access: Access, credit: string | null): Studio;
  followCredit(access: Access, handle: string, held: readonly string[]): Studio;
  followHandle(access: Access, from: string, to: string): Studio;
}
const load = async <T>(path: string): Promise<T> =>
  (await import(new URL(path, import.meta.url).href)) as T;
const StudioSql = await load<Sql>("../src/studio/studio-sql.ts");
const StudioOps = await load<Ops>("../src/studio/studio-ops.ts");
const SeriesSql = await import("../src/series/series-sql.ts");
const QueueSql = await import("../src/series-queue/series-queue-sql.ts");

const ADA = "a".repeat(32);
const GIVEN = "quiet-otter-417";
const NOW = Date.parse("2026-12-10T12:00:00Z");

let sql: SqlStorage;

function all(): Migration[] {
  return [
    ...StudioSql.migrations,
    ...SeriesSql.migrations,
    ...QueueSql.migrations,
  ];
}

/** A studio made now, as a person first signs in. */
function made(): Access {
  applyAspectMigrations(sql, all());
  return { context: { sql, entity: StudioSql.insert(sql, { studioId: ADA }) } };
}

/**
 * A studio whose credit was saved before migration 0008, as the Account
 * page's credit row saved it, then migrated.
 */
function savedBefore(credit: string): Access {
  applyAspectMigrations(
    sql,
    all().filter((m) => m.aspect !== "studio" || m.version < 8),
  );
  sql.exec(
    "INSERT INTO Studio (studioId, createdAt, credit) VALUES (?, ?, ?)",
    ADA,
    NOW,
    credit,
  );
  applyAspectMigrations(sql, all());
  return { context: { sql, entity: StudioSql.select(sql)! } };
}

beforeEach(() => {
  ({ sql } = memorySql());
});

void suite("the credit name follows the handle", () => {
  void test("a new studio's credit is the handle, checked, and follows every handle", () => {
    const a = made();
    assert.equal(a.context.entity.credit, null);
    assert.equal(a.context.entity.creditChecked, true);
    assert.equal(StudioOps.followCredit(a, GIVEN, []).credit, null);
    assert.equal(StudioOps.followHandle(a, GIVEN, "ada-draws").credit, null);
  });

  void test("a credit saved now is the person's, even a handle they gave up", () => {
    const a = made();
    StudioOps.setCredit(a, GIVEN);
    assert.equal(StudioOps.followCredit(a, "ada-draws", [GIVEN]).credit, GIVEN);
    StudioOps.setCredit(a, "Ada of the Dots");
    assert.equal(
      StudioOps.followHandle(a, "ada-draws", "ada-paints").credit,
      "Ada of the Dots",
    );
    assert.equal(StudioSql.select(sql)?.credit, "Ada of the Dots");
  });

  void test("a credit that becomes the handle is the default, and follows it on", () => {
    const a = made();
    StudioOps.setCredit(a, "ada-draws");
    assert.equal(StudioOps.followHandle(a, GIVEN, "ada-draws").credit, null);
    assert.equal(
      StudioOps.followHandle(a, "ada-draws", "ada-paints").credit,
      null,
    );
  });

  void test("a credit saved before that is a handle they held is the default again, once", () => {
    const a = savedBefore(GIVEN);
    assert.equal(a.context.entity.creditChecked, false);
    assert.equal(StudioOps.followCredit(a, "ada-draws", [GIVEN]).credit, null);
    const after = StudioSql.select(sql)!;
    assert.equal(after.credit, null);
    assert.equal(after.creditChecked, true);
  });

  void test("a credit saved before that was the handle given up as it changes follows it", () => {
    const a = savedBefore(GIVEN);
    assert.equal(StudioOps.followHandle(a, GIVEN, "ada-draws").credit, null);
  });

  void test("a credit saved before that no handle of theirs matches exactly stays theirs", () => {
    for (const typed of ["Quiet-Otter-417", "quiet otter 417", "Ada"]) {
      ({ sql } = memorySql());
      const a = savedBefore(typed);
      assert.equal(
        StudioOps.followCredit(a, "ada-draws", [GIVEN]).credit,
        typed,
        typed,
      );
      assert.equal(StudioSql.select(sql)?.creditChecked, true, typed);
      // Checked once: a handle claimed later never takes it back.
      assert.equal(
        StudioOps.followCredit(a, "ada-paints", [GIVEN, "ada-draws", typed])
          .credit,
        typed,
      );
    }
  });

  void test("the stories waiting in a series' queue credited by the old handle follow it", () => {
    const a = made();
    const queued = (storyId: string, credit: string) =>
      QueueSql.putQueued(
        sql,
        {
          studioId: ADA,
          storyId,
          seriesId: "s1",
          license: "by",
          credit,
          pictures: false,
          category: null,
        },
        NOW,
      );
    queued("20261210-120000-00000001", GIVEN);
    queued("20261210-120000-00000002", "Ada of the Dots");
    queued("20261210-120000-00000003", `${GIVEN} and friends`);
    StudioOps.followHandle(a, GIVEN, "ada-draws");
    const credits = sql
      .exec("SELECT credit FROM SeriesQueue ORDER BY storyId")
      .toArray()
      .map((r) => r["credit"]);
    assert.deepEqual(credits, [
      "ada-draws",
      "Ada of the Dots",
      `${GIVEN} and friends`,
    ]);
  });
});
