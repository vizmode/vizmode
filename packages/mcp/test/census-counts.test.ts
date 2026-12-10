/**
 * vizmode-mcp's census over Node's own SQLite: what a studio counts of
 * itself (its stories by the day each was begun, those that ever showed
 * a beat, its series and the stories placed in them, and nothing once
 * its account goes), told to a census as a studio's life goes on, each
 * kind of going taking its counts back; the PublicDomain's totals,
 * exact from its own rows where it keeps them; and `review stats`'s
 * table, which marks a lower bound until the backfill, says what each
 * number counts, and names no one. test/census.test.ts runs it all end
 * to end in workerd.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Count } from "@vizmode/auth/census";
import { changes, dayOf, sync } from "@vizmode/auth/census";
import type { CategoryId } from "@vizmode/core/categories";
import { runReview } from "../scripts/review.ts";
import type { Stats } from "../scripts/review-stats.ts";
import { STATS_HELP, statsText } from "../scripts/review-stats.ts";
import type * as Series from "../src/series/series.ts";
import type { StoriesCensus } from "../src/census/census.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const CensusSql = await import("../src/census/census-sql.ts");
const SeriesSql = await import("../src/series/series-sql.ts");
const ShareSql = await import("../src/share/share-sql.ts");
const PublicationSql = await import("../src/publication/publication-sql.ts");
const SeriesPageSql = await import("../src/series-page/series-page-sql.ts");
const FeedbackSql = await import("../src/feedback/feedback-sql.ts");

// Typed by what the tests call: their own types bring in the Worker's,
// which this project leaves out.
interface StudioSqlT {
  readonly migrations: readonly import("../src/util/migrations.ts").Migration[];
  insertExplainer(
    sql: SqlStorage,
    ref: { studioId: string; storyId: string },
  ): unknown;
}
const StudioSql = (await import(
  new URL("../src/studio/studio-sql.ts", import.meta.url).href
)) as StudioSqlT;

interface SeriesOpsT {
  createRows(
    sql: SqlStorage,
    studioId: string,
    making: {
      title: string;
      category?: CategoryId | null;
      stories?: readonly string[];
      by: Series.By;
    },
    now: number,
  ): { ok: boolean; value?: Series.Held };
  placeRows(
    sql: SqlStorage,
    studioId: string,
    storyId: string,
    seriesId: string | null,
    by: Series.By,
    now: number,
  ): { ok: boolean };
  deleteRows(sql: SqlStorage, ref: Series.Ref): { ok: boolean };
  forgetStoryRows(
    sql: SqlStorage,
    studioId: string,
    storyId: string,
    now: number,
  ): unknown;
}
const SeriesOps = (await import(
  new URL("../src/series/series-ops.ts", import.meta.url).href
)) as SeriesOpsT;

interface CensusOpsT {
  studioCounts(
    sql: SqlStorage,
    ref: { studioId: string },
    gone: boolean,
  ): Count[];
  storiesCensus(context: { sql: SqlStorage }, now: number): StoriesCensus;
  isObjects(objects: unknown): boolean;
}
const CensusOps = (await import(
  new URL("../src/census/census-ops.ts", import.meta.url).href
)) as CensusOpsT;

const ADA = "a".repeat(32);
const T0 = Date.UTC(2026, 11, 10, 12);
const DAY = 24 * 60 * 60 * 1000;

/** A studio's storage: its stories, series and what it told. */
function studio() {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...StudioSql.migrations,
    ...SeriesSql.migrations,
    ...CensusSql.sentMigrations,
  ]);
  sql.exec("INSERT INTO Studio (studioId, createdAt) VALUES (?, ?)", ADA, T0);
  return sql;
}

/** The PublicDomain's storage, as far as the census reads it. */
function publicStore() {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...ShareSql.migrations,
    ...PublicationSql.migrations,
    ...SeriesPageSql.migrations,
    ...FeedbackSql.migrations,
    ...CensusSql.migrations,
  ]);
  return sql;
}

/** A story of Ada's begun at `at`, with a beat shown or not. */
function story(sql: SqlStorage, storyId: string, at: number, shown: boolean) {
  sql.exec(
    "INSERT INTO Explainer (studioId, storyId, createdAt, updatedAt, listedAt) " +
      "VALUES (?, ?, ?, ?, ?)",
    ADA,
    storyId,
    at,
    at,
    shown ? at : null,
  );
}

void suite("what a studio counts of itself", () => {
  void test("its stories by the day each was begun, those shown, its series and their stories", () => {
    const sql = studio();
    story(sql, "s1", T0, true);
    story(sql, "s2", T0, false);
    story(sql, "s3", T0 - 3 * DAY, true);
    const made = SeriesOps.createRows(
      sql,
      ADA,
      { title: "Two", stories: ["s1", "s3"], by: "person" },
      T0,
    );
    assert.ok(made.ok);
    SeriesOps.createRows(sql, ADA, { title: "Empty", by: "person" }, T0);
    assert.deepEqual(
      changes([], CensusOps.studioCounts(sql, { studioId: ADA }, false)),
      [
        { name: "placed", period: "", count: 2 },
        { name: "series", period: "", count: 2 },
        { name: "shown", period: dayOf(T0 - 3 * DAY), count: 1 },
        { name: "shown", period: dayOf(T0), count: 1 },
        { name: "story", period: dayOf(T0 - 3 * DAY), count: 1 },
        { name: "story", period: dayOf(T0), count: 2 },
      ],
    );
    assert.deepEqual(CensusOps.studioCounts(sql, { studioId: ADA }, true), []);
  });

  void test("each change of a studio's life is told, and each kind of going takes its counts back", async () => {
    const sql = studio();
    const census = publicStore();
    const tell = (changed: readonly Count[]) => {
      CensusSql.addCounts(census, changed);
      return Promise.resolve();
    };
    const told = (gone = false) =>
      sync(
        CensusSql.toldOf(sql),
        CensusOps.studioCounts(sql, { studioId: ADA }, gone),
        tell,
      );
    const totals = () => CensusOps.storiesCensus({ sql: census }, T0);

    // A conversation begins a story: counted, not shown.
    StudioSql.insertExplainer(sql, { studioId: ADA, storyId: "s1" });
    assert.equal(await told(), 1);
    assert.equal(totals().stories, 1);
    assert.equal(totals().shown, 0);
    // Its first beat shows it.
    sql.exec("UPDATE Explainer SET listedAt = createdAt WHERE storyId = 's1'");
    await told();
    assert.equal(totals().shown, 1);
    assert.equal(totals().shownNew7, 1);
    // An empty one, which the clean-up then discards.
    StudioSql.insertExplainer(sql, { studioId: ADA, storyId: "s2" });
    await told();
    assert.equal(totals().stories, 2);
    sql.exec("DELETE FROM Explainer WHERE storyId = 's2'");
    await told();
    assert.equal(totals().stories, 1);
    // A series, the story placed in it, and taken out again.
    const made = SeriesOps.createRows(
      sql,
      ADA,
      { title: "One", by: "model" },
      T0,
    );
    const seriesId = made.value!.series.seriesId;
    SeriesOps.placeRows(sql, ADA, "s1", seriesId, "person", T0);
    await told();
    assert.equal(totals().series, 1);
    assert.equal(totals().placed, 1);
    SeriesOps.placeRows(sql, ADA, "s1", null, "person", T0);
    await told();
    assert.equal(totals().placed, 0);
    // Placed again, and then the story deleted by its person.
    SeriesOps.placeRows(sql, ADA, "s1", seriesId, "person", T0);
    await told();
    sql.exec("DELETE FROM Explainer WHERE storyId = 's1'");
    SeriesOps.forgetStoryRows(sql, ADA, "s1", T0);
    await told();
    assert.deepEqual(
      [totals().stories, totals().shown, totals().placed, totals().series],
      [0, 0, 0, 1],
    );
    // The series deleted.
    SeriesOps.deleteRows(sql, { studioId: ADA, seriesId });
    await told();
    assert.equal(totals().series, 0);
    // Nothing changed, nothing told.
    assert.equal(await told(), 0);
  });

  void test("an account deleted takes everything of its studio back, whatever was left", async () => {
    const sql = studio();
    const census = publicStore();
    const tell = (changed: readonly Count[]) => {
      CensusSql.addCounts(census, changed);
      return Promise.resolve();
    };
    story(sql, "s1", T0, true);
    story(sql, "s2", T0 - 40 * DAY, true);
    SeriesOps.createRows(
      sql,
      ADA,
      { title: "Both", stories: ["s1", "s2"], by: "person" },
      T0,
    );
    // Another studio's, which stays.
    CensusSql.addCounts(census, [
      { name: "story", period: dayOf(T0), count: 4 },
    ]);
    const counts = (gone: boolean) =>
      CensusOps.studioCounts(sql, { studioId: ADA }, gone);
    await sync(CensusSql.toldOf(sql), counts(false), tell);
    const before = CensusOps.storiesCensus({ sql: census }, T0);
    assert.deepEqual(
      [
        before.stories,
        before.storiesNew7,
        before.storiesNew30,
        before.shown,
        before.shownNew30,
        before.series,
        before.placed,
      ],
      [6, 5, 5, 2, 1, 1, 2],
    );
    await sync(CensusSql.toldOf(sql), counts(true), tell);
    const after = CensusOps.storiesCensus({ sql: census }, T0);
    assert.deepEqual(
      [after.stories, after.shown, after.series, after.placed],
      [4, 0, 0, 0],
    );
  });

  void test("a backfill's visit to a studio the census never heard of tells all of it, once", async () => {
    const sql = studio();
    const census = publicStore();
    const tell = (changed: readonly Count[]) => {
      CensusSql.addCounts(census, changed);
      return Promise.resolve();
    };
    story(sql, "old", T0 - 100 * DAY, true);
    story(sql, "new", T0, false);
    const visit = () =>
      sync(
        CensusSql.toldOf(sql),
        CensusOps.studioCounts(sql, { studioId: ADA }, false),
        tell,
      );
    assert.equal(await visit(), 3);
    assert.equal(await visit(), 0);
    const t = CensusOps.storiesCensus({ sql: census }, T0);
    assert.deepEqual(
      [t.stories, t.storiesNew7, t.shown, t.shownNew7],
      [2, 1, 1, 0],
    );
  });

  void test("a backfill's batch names object ids alone, at most a hundred", () => {
    assert.ok(CensusOps.isObjects([]));
    assert.ok(CensusOps.isObjects(["0123456789abcdef".repeat(4)]));
    for (const bad of [
      null,
      ["../studio"],
      [ADA],
      ["A".repeat(64)],
      Array(101).fill("a".repeat(64)),
    ]) {
      assert.equal(CensusOps.isObjects(bad), false);
    }
  });
});

void suite("the PublicDomain's totals", () => {
  void test("links, reviews, series and feedback are counted exactly from its own rows", () => {
    const sql = publicStore();
    const share = (storyId: string, shared: boolean) =>
      sql.exec(
        "INSERT INTO Share (shareId, storyId, studioId, sharedAt, shared) VALUES (?, ?, ?, ?, ?)",
        `p-${storyId}`,
        storyId,
        ADA,
        T0,
        shared ? 1 : 0,
      );
    share("s1", true);
    share("s2", true);
    share("s3", false);
    const publication = (storyId: string, state: string) =>
      sql.exec(
        "INSERT INTO Publication (storyId, galleryId, studioId, state, category, submittedAt, revision, entry) " +
          "VALUES (?, ?, ?, ?, 'math', ?, 'r1', '{}')",
        storyId,
        `g-${storyId}`,
        ADA,
        state,
        T0,
      );
    publication("s1", "published");
    publication("s2", "in-review");
    publication("s3", "held");
    publication("s4", "published");
    sql.exec(
      "INSERT INTO PublicationChange (storyId, state, submittedAt, revision, entry) VALUES ('s1', 'in-review', ?, 'r2', '{}')",
      T0,
    );
    sql.exec(
      "INSERT INTO SeriesPage (pageId, studioId, seriesId, shared, createdAt) VALUES ('page1', ?, 'x', 1, ?), ('page2', ?, 'y', 0, ?)",
      ADA,
      T0,
      ADA,
      T0,
    );
    sql.exec(
      "INSERT INTO SeriesSubmission (pageId, studioId, state, entry, revision, submittedAt, changeState) " +
        "VALUES ('page1', ?, 'published', '{}', 'r', ?, 'held')",
      ADA,
      T0,
    );
    for (const [id, state] of [
      ["1", "new"],
      ["2", "new"],
      ["3", "acknowledged"],
      ["4", "cleared"],
    ] as const) {
      sql.exec(
        "INSERT INTO Feedback (reportId, personId, filedAt, state) VALUES (?, ?, ?, ?)",
        id,
        state === "cleared" ? null : ADA,
        T0,
        state,
      );
    }
    const t = CensusOps.storiesCensus({ sql }, T0);
    assert.equal(t.shared, 2);
    assert.equal(t.seriesShared, 1);
    assert.deepEqual(t.reviews, {
      stories: { published: 2, "in-review": 1, held: 1 },
      changes: { "in-review": 1 },
      series: { published: 1 },
      seriesChanges: { held: 1 },
    });
    assert.deepEqual(t.feedback, { new: 2, acknowledged: 1, cleared: 1 });
    assert.equal(t.backfilledAt, null);
    assert.equal(JSON.stringify(t).includes(ADA), false);
  });
});

/** Totals as the route answers them, for the table. */
function statsOf(
  o: { people?: number | null; studios?: number | null } = {},
): Stats {
  return {
    at: "2026-12-08T18:30:12.000Z",
    people: {
      personal: { google: 2, github: 1 },
      personalNew7: 2,
      personalNew30: 3,
      work: 1,
      workNew7: 0,
      workNew30: 1,
      organizations: 1,
      registered: 0,
      months: [
        { month: "2026-12", used: { voice: 12_900, export: 2 } },
        { month: "2026-11", used: {} },
      ],
      backfilledAt: o.people === undefined ? null : o.people,
    },
    stories: {
      stories: 41,
      storiesNew7: 20,
      storiesNew30: 41,
      shown: 12,
      shownNew7: 5,
      shownNew30: 12,
      series: 1,
      placed: 2,
      shared: 3,
      seriesShared: 0,
      reviews: {
        stories: { published: 1, "in-review": 1 },
        changes: {},
        series: {},
        seriesChanges: {},
      },
      feedback: { new: 1, acknowledged: 1, cleared: 4 },
      backfilledAt: o.studios === undefined ? null : o.studios,
    },
  };
}

void suite("review stats's table", () => {
  void test("one short line a subject, with ≥ on the counts not yet backfilled alone", () => {
    const text = statsText(statsOf({ studios: T0 }));
    assert.equal(
      text,
      [
        "VizMode at 2026-12-08 18:30 UTC",
        "",
        "Accounts       ≥4 (≥2 Google, ≥1 GitHub, 1 work) · new ≥2 in 7 days, ≥4 in 30",
        "Organizations  1 with work accounts · 0 registered",
        "Stories        12 with a beat, 41 with empty ones · new 5 in 7 days, 12 in 30",
        "               3 shared by link · 1 published · 2 in a series",
        "Series         1 · 0 shared by link · 0 published",
        "Narration      December ≥12,900 characters (≥15 min) · November ≥0 characters (≥0 min)",
        "Exports        December ≥2 · November ≥0",
        "Reviews        stories: 1 in review, 0 held, 1 published, 0 declined",
        "               changes waiting: 0 in review, 0 held · series: 0 in review, 0 held, 0 published, 0 declined",
        "Feedback       2 open (1 new, 1 acknowledged, 0 escalated) · 6 in all",
        "",
        "≥ marks a lower bound, until `review stats backfill --yes` has reached every person.",
        "review stats --help says what each number counts.",
        "",
      ].join("\n"),
    );
    const studios = statsText(statsOf({ people: T0 }));
    assert.match(
      studios,
      /^Stories +≥12 with a beat, ≥41 with empty ones · new ≥5 in 7 days, ≥12 in 30$/m,
    );
    assert.match(studios, /· ≥2 in a series$/m);
    assert.match(studios, /^Series +≥1 · 0 shared by link/m);
    assert.match(studios, /^Accounts +4 \(2 Google, 1 GitHub, 1 work\)/m);
    assert.match(studios, /has reached every studio\.$/m);
    const both = statsText(statsOf({ people: T0, studios: T0 }), {
      people: 4,
      active: 2,
      failed: 0,
    });
    assert.doesNotMatch(both, /≥/);
    assert.match(both, /^Narration +December 12,900 characters \(15 min\)/m);
    assert.match(both, /^Active +2 of 4 people in the last 7 days$/m);
    // The VoiceDomain's gate, from a Worker that has one.
    const gate = (pausedUntil: number) => ({
      allowed: 9,
      limit: 10,
      external: 1,
      held: 3,
      waiting: 2,
      pausedUntil,
      most: 7,
    });
    assert.match(
      statsText({ ...statsOf(), voice: { gate: gate(0) } }),
      /^Narration .*\nVoice gate +3 of 9 open \(the account allows 10\) · 2 waiting\nExports /m,
    );
    assert.match(
      statsText({ ...statsOf(), voice: { gate: gate(T0) } }),
      /^Voice gate +3 of 9 open \(the account allows 10\) · 2 waiting · paused after a refusal$/m,
    );
  });

  void test("its help says what every number counts, and how the backfill makes them exact", async () => {
    for (const label of [
      "Accounts",
      "Organizations",
      "Stories",
      "Series",
      "Narration",
      "Exports",
      "Reviews",
      "Feedback",
      "Active",
      "lower bound",
      "review stats backfill --yes",
    ]) {
      assert.ok(STATS_HELP.includes(label), label);
    }
    let out = "";
    const io = {
      fetch: () => Promise.reject(new Error("no request for help")),
      origin: "http://localhost:8787",
      token: "t".repeat(32),
      out: (t: string) => (out += t),
      err: (t: string) => (out += t),
    };
    assert.equal(await runReview(["stats", "--help"], io), 0);
    assert.equal(out, STATS_HELP);
    out = "";
    assert.equal(await runReview(["stats", "everything"], io), 2);
    assert.match(out, /no such command everything/);
  });
});
