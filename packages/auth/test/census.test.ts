/**
 * The census's rule and vizmode-auth's side of it, over Node's own
 * SQLite: what an object tells is only what changed of what it holds,
 * told once, told again after a telling that failed, and withdrawn as
 * it goes; the totals added and taken back, a total that falls to
 * nothing deleted; the windows and months they are read by; what a
 * person's object counts of itself (a personal account on the day it
 * was made, never a work account, and usage that stays once the
 * account goes); and the totals the DirectoryDomain answers, with work
 * accounts and organizations from the directory's own index. The
 * end-to-end census, with the backfill, is vizmode-mcp's
 * test/census.test.ts.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Count } from "../src/census/census.ts";
import type * as Person from "../src/person/person.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const Census = await import("../src/census/census.ts");
const CensusSql = await import("../src/census/census-sql.ts");
const CensusOps = await import("../src/census/census-ops.ts");
const DirectorySql = await import("../src/directory/directory-sql.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");

/** Mid-December, 2026, at noon UTC. */
const T0 = Date.UTC(2026, 11, 10, 12);
const DAY = 24 * 60 * 60 * 1000;

function c(name: string, period: string, count: number): Count {
  return { name, period, count };
}

/** The directory's storage, census and member index. */
function directory() {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...DirectorySql.migrations,
    ...CensusSql.migrations,
  ]);
  return sql;
}

/** A person's storage, with their usage and what they told. */
function personStore() {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...CensusSql.sentMigrations,
  ]);
  return sql;
}

function person(over: Partial<Person.Val> = {}): Person.Val {
  return {
    personId: "a".repeat(32),
    provider: "google",
    subject: "1234",
    email: "ada@example.com",
    name: "Ada",
    createdAt: T0,
    signedInAt: T0,
    ...over,
  };
}

void suite("the census's rule", () => {
  void test("what changed is the difference of what is held and what was told, the unchanged left out", () => {
    assert.deepEqual(Census.changes([], []), []);
    assert.deepEqual(
      Census.changes(
        [c("story", "2026-12-01", 2), c("series", "", 1)],
        [c("story", "2026-12-01", 2), c("story", "2026-12-02", 1)],
      ),
      [c("series", "", -1), c("story", "2026-12-02", 1)],
    );
    // A total given twice is one total.
    assert.deepEqual(
      Census.changes(
        [],
        [c("usage.voice", "2026-12", 5), c("usage.voice", "2026-12", 7)],
      ),
      [c("usage.voice", "2026-12", 12)],
    );
    // Nothing held: everything told is withdrawn.
    assert.deepEqual(
      Census.changes([c("account.google", "2026-12-10", 1)], []),
      [c("account.google", "2026-12-10", -1)],
    );
  });

  void test("sync tells only what changed, once; a telling that failed is told with the next", async () => {
    let told: Count[] = [];
    const ledger = {
      told: () => told,
      add: (changed: readonly Count[]) => {
        told = Census.changes(
          changed.map((x) => ({ ...x, count: -x.count })),
          told,
        );
      },
    };
    const heard: Count[][] = [];
    const tell = (changed: readonly Count[]) => {
      heard.push([...changed]);
      return Promise.resolve();
    };
    assert.equal(
      await Census.sync(ledger, [c("story", "2026-12-10", 1)], tell),
      1,
    );
    assert.equal(
      await Census.sync(ledger, [c("story", "2026-12-10", 1)], tell),
      0,
    );
    assert.deepEqual(heard, [[c("story", "2026-12-10", 1)]]);

    // The census can't be reached: nothing is kept as told.
    await assert.rejects(
      Census.sync(ledger, [c("story", "2026-12-10", 2)], () =>
        Promise.reject(new Error("unreachable")),
      ),
      /unreachable/,
    );
    assert.deepEqual(told, [c("story", "2026-12-10", 1)]);
    // The next change tells both.
    await Census.sync(ledger, [c("story", "2026-12-10", 3)], tell);
    assert.deepEqual(heard.at(-1), [c("story", "2026-12-10", 2)]);
    // Gone: all of it withdrawn.
    await Census.sync(ledger, [], tell);
    assert.deepEqual(heard.at(-1), [c("story", "2026-12-10", -3)]);
    assert.deepEqual(told, []);
  });

  void test("a Serial runs one at a time, in order, past a failure", async () => {
    const serial = new Census.Serial();
    const order: string[] = [];
    const slow = serial.run(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push("first");
      throw new Error("first failed");
    });
    const second = serial.run(() => {
      order.push("second");
      return Promise.resolve(2);
    });
    await assert.rejects(slow, /first failed/);
    assert.equal(await second, 2);
    assert.deepEqual(order, ["first", "second"]);
  });

  void test("days, months and windows are UTC, and a window ends today", () => {
    assert.equal(Census.dayOf(T0), "2026-12-10");
    assert.equal(Census.monthOf(T0), "2026-12");
    assert.equal(Census.monthBefore(T0), "2026-11");
    assert.equal(Census.monthBefore(Date.UTC(2027, 0, 1)), "2026-12");
    assert.equal(Census.windowStart(T0, 1), "2026-12-10");
    assert.equal(Census.windowStart(T0, 7), "2026-12-04");
    assert.equal(Census.windowStartMs(T0, 7), Date.UTC(2026, 11, 4));
    assert.equal(
      Census.dayOf(Date.UTC(2026, 11, 10, 23, 59, 59)),
      "2026-12-10",
    );
  });

  void test("a caller's changes are bare totals or refused", () => {
    assert.ok(Census.isCounts([c("account.github", "2026-12-10", -1)]));
    assert.ok(
      Census.isCounts([c("series", "", 3), c("usage.voice", "2026-12", 900)]),
    );
    for (const bad of [
      null,
      {},
      [c("Account", "", 1)],
      [c("story; DROP TABLE Census", "", 1)],
      [c("story", "2026-12-10T00", 1)],
      [c("story", "ada@example.com", 1)],
      [c("story", "", 1.5)],
      [{ name: "story", period: "" }],
      Array.from({ length: 1001 }, () => c("story", "", 1)),
    ]) {
      assert.equal(
        Census.isCounts(bad),
        false,
        JSON.stringify(bad)?.slice(0, 60),
      );
    }
  });

  void test("only where the tests ask does the census go untold", () => {
    assert.equal(Census.untold({}), false);
    assert.equal(Census.untold({ VIZMODE_TEST_CENSUS: "later" }), false);
    assert.equal(
      Census.untold({ VIZMODE_NO_NETWORK: "1", VIZMODE_TEST_CENSUS: "later" }),
      true,
    );
  });
});

void suite("the census's totals", () => {
  void test("changes are added and taken back, and a total at nothing is deleted", () => {
    const sql = directory();
    CensusSql.addCounts(sql, [
      c("account.google", "2026-12-10", 1),
      c("account.google", "2026-12-01", 2),
      c("account.github", "2026-11-01", 1),
      c("usage.voice", "2026-12", 1000),
    ]);
    CensusSql.addCounts(sql, [
      c("account.google", "2026-12-01", -1),
      c("account.github", "2026-11-01", -1),
      c("usage.voice", "2026-12", 500),
    ]);
    assert.deepEqual(CensusSql.selectTotals(sql, "account."), { google: 2 });
    assert.equal(CensusSql.sumFrom(sql, "account.", "2026-12-04"), 1);
    assert.equal(CensusSql.sumFrom(sql, "account.", "2026-11-11"), 2);
    assert.deepEqual(CensusSql.selectPeriod(sql, "usage.", "2026-12"), {
      voice: 1500,
    });
    assert.deepEqual(
      sql.exec("SELECT name FROM Census WHERE count = 0").toArray(),
      [],
    );
    assert.equal(CensusSql.selectBackfilled(sql, "people"), null);
    CensusSql.upsertBackfilled(sql, "people", T0);
    CensusSql.upsertBackfilled(sql, "people", T0 + 1);
    assert.equal(CensusSql.selectBackfilled(sql, "people"), T0 + 1);
    assert.equal(CensusSql.selectBackfilled(sql, "studios"), null);
  });

  void test("an object never written reads as empty, and stays unwritten", () => {
    const { sql } = memorySql();
    assert.equal(CensusSql.isEmpty(sql), true);
    assert.deepEqual(UsageSql.selectAllMonths(sql), []);
    assert.equal(UsageSql.lastWorkAt(sql), null);
    assert.equal(CensusSql.isEmpty(sql), true);
  });
});

void suite("what a person counts of themselves", () => {
  void test("a personal account on the day it was made, and its usage by month and kind", () => {
    const sql = personStore();
    const ref = { personId: "a".repeat(32) };
    UsageSql.addToMonth(sql, ref, "2026-11", "voice", 4000);
    UsageSql.addToMonth(sql, ref, "2026-12", "voice", 1200);
    UsageSql.addToMonth(sql, ref, "2026-12", "story", 2);
    UsageSql.addToMonth(sql, ref, "2026-12", "export", 1);
    assert.deepEqual(
      Census.changes([], CensusOps.personCounts(sql, person(), false)),
      [
        c("account.google", "2026-12-10", 1),
        c("usage.export", "2026-12", 1),
        c("usage.story", "2026-12", 2),
        c("usage.voice", "2026-11", 4000),
        c("usage.voice", "2026-12", 1200),
      ],
    );
    // A GitHub account counts as GitHub's.
    assert.deepEqual(
      CensusOps.personCounts(
        personStore(),
        person({ provider: "github" }),
        false,
      ),
      [c("account.github", "2026-12-10", 1)],
    );
  });

  void test("a work account is the directory's to count, and its usage still counts", () => {
    const sql = personStore();
    UsageSql.addToMonth(
      sql,
      { personId: "b".repeat(32) },
      "2026-12",
      "voice",
      300,
    );
    for (const provider of ["claude", "organization"]) {
      assert.deepEqual(
        CensusOps.personCounts(
          sql,
          person({ provider, subject: "https://idp.example#x" }),
          false,
        ),
        [c("usage.voice", "2026-12", 300)],
      );
    }
  });

  void test("gone, the account is withdrawn and the usage stays counted", async () => {
    const sql = personStore();
    const ref = { personId: "a".repeat(32) };
    const census = directory();
    const tell = (changed: readonly Count[]) => {
      CensusSql.addCounts(census, changed);
      return Promise.resolve();
    };
    UsageSql.addToMonth(sql, ref, "2026-12", "voice", 900);
    await Census.sync(
      CensusSql.toldOf(sql),
      CensusOps.personCounts(sql, person(), false),
      tell,
    );
    assert.deepEqual(CensusSql.selectTotals(census, "account."), { google: 1 });
    // More voice, told on the next report.
    UsageSql.addToMonth(sql, ref, "2026-12", "voice", 100);
    await Census.sync(
      CensusSql.toldOf(sql),
      CensusOps.personCounts(sql, person(), false),
      tell,
    );
    assert.deepEqual(CensusSql.selectPeriod(census, "usage.", "2026-12"), {
      voice: 1000,
    });
    // The account deleted.
    await Census.sync(
      CensusSql.toldOf(sql),
      CensusOps.personCounts(sql, person(), true),
      tell,
    );
    assert.deepEqual(CensusSql.selectTotals(census, "account."), {});
    assert.deepEqual(CensusSql.selectPeriod(census, "usage.", "2026-12"), {
      voice: 1000,
    });
    // A backfill's visit after the change finds nothing to tell.
    assert.equal(
      await Census.sync(
        CensusSql.toldOf(sql),
        CensusOps.personCounts(sql, person(), true),
        tell,
      ),
      0,
    );
  });

  void test("a person active lately: their last costly work, read from their buckets", () => {
    const sql = personStore();
    assert.equal(UsageSql.lastWorkAt(sql), null);
    const ref = { personId: "a".repeat(32) };
    UsageSql.saveBucket(sql, ref, "voice", { tokens: 1, updatedAt: T0 - DAY });
    UsageSql.saveBucket(sql, ref, "story", { tokens: 1, updatedAt: T0 });
    assert.equal(UsageSql.lastWorkAt(sql), T0);
  });
});

void suite("the DirectoryDomain's totals", () => {
  void test("personal accounts from the census, work accounts and organizations from the index, usage by month", () => {
    const sql = directory();
    CensusSql.addCounts(sql, [
      c("account.google", Census.dayOf(T0), 1),
      c("account.google", Census.dayOf(T0 - 10 * DAY), 1),
      c("account.github", Census.dayOf(T0 - 40 * DAY), 1),
      c("usage.voice", "2026-12", 12_400),
      c("usage.export", "2026-12", 2),
      c("usage.voice", "2026-11", 860),
      c("usage.voice", "2026-10", 99),
    ]);
    const member = (personId: string, issuer: string, createdAt: number) =>
      DirectorySql.insertMember(sql, {
        personId,
        issuer,
        emailHash: "e".repeat(64),
        createdAt,
      });
    member("1".repeat(32), "https://idp.one.example", T0 - DAY);
    member("2".repeat(32), "https://idp.one.example", T0 - 20 * DAY);
    member("3".repeat(32), "https://idp.two.example", T0 - 60 * DAY);
    DirectorySql.upsertListing(sql, {
      issuer: "https://idp.one.example",
      name: "One",
      tenant: null,
      registeredAt: T0,
    });
    assert.deepEqual(CensusOps.peopleCensus(sql, T0), {
      personal: { github: 1, google: 2 },
      personalNew7: 1,
      personalNew30: 2,
      work: 3,
      workNew7: 1,
      workNew30: 2,
      organizations: 2,
      registered: 1,
      months: [
        { month: "2026-12", used: { export: 2, voice: 12_400 } },
        { month: "2026-11", used: { voice: 860 } },
      ],
      backfilledAt: null,
    });
    // A deleted work account leaves the index, and so the counts.
    DirectorySql.deleteMember(sql, "1".repeat(32));
    const after = CensusOps.peopleCensus(sql, T0);
    assert.equal(after.work, 2);
    assert.equal(after.workNew7, 0);
  });

  void test("the answer names no one", () => {
    const sql = directory();
    DirectorySql.insertMember(sql, {
      personId: "9".repeat(32),
      issuer: "https://idp.example",
      emailHash: "f".repeat(64),
      createdAt: T0,
    });
    const text = JSON.stringify(CensusOps.peopleCensus(sql, T0));
    for (const secret of ["9".repeat(32), "f".repeat(64), "idp.example"]) {
      assert.equal(text.includes(secret), false, secret);
    }
  });
});
