/**
 * Series (PLAN.md, "Series"), over SQLite in Node (sqlite.ts): the
 * studio's series/ aspect, which holds a person's series and orders
 * their stories; and the PublicDomain's series-page/ aspect, which
 * decides from its rows alone who sees which story of a series, and
 * folds a series' stories into one card while the gallery is browsed.
 *
 * Most of it is visibility, at every state of a series and of each of
 * its stories: nobody but the owner ever sees a story they could not
 * see anyway, the numbering has no gaps, a published series lists only
 * published stories, and sharing or publishing a series shares or
 * publishes no story.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import type { CategoryId } from "@vizmode/core/categories";
import type { GalleryQuery } from "@vizmode/site/contract";
import type * as Publication from "../src/publication/publication.ts";
import type * as Series from "../src/series/series.ts";
import type * as SeriesPage from "../src/series-page/series-page.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { preparedAtOnce } from "./prepared.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
// The studio's storage brings in the Worker's types: typed by what is called.
interface StudioSqlT {
  readonly migrations: readonly import("../src/util/migrations.ts").Migration[];
  insertExplainer(
    sql: SqlStorage,
    ref: { studioId: string; storyId: string },
  ): unknown;
  selectExplainer(
    sql: SqlStorage,
    ref: { studioId: string; storyId: string },
  ): unknown;
}
const StudioSql = (await import(
  new URL("../src/studio/studio-sql.ts", import.meta.url).href
)) as StudioSqlT;
const SeriesSql = await import("../src/series/series-sql.ts");
const SeriesPageSql = await import("../src/series-page/series-page-sql.ts");
const SeriesPageRules = await import("../src/series-page/series-page.ts");
const ShareSql = await import("../src/share/share-sql.ts");
const PublicationSql = await import("../src/publication/publication-sql.ts");
const RankSql = await import("../src/rank/rank-sql.ts");
const VoteSql = await import("../src/vote/vote-sql.ts");
const ViewSql = await import("../src/view/view-sql.ts");
const VerdictSql = await import("../src/verdict/verdict-sql.ts");

interface Access {
  readonly context: { readonly sql: SqlStorage };
}

type Step<T> =
  | {
      readonly ok: true;
      readonly value: T;
      readonly changed: readonly Series.Ref[];
      readonly deleted: readonly Series.Ref[];
    }
  | { readonly ok: false; readonly problems: readonly string[] };

// The ops are typed here by what the tests call: their own types bring
// in the Worker's, which this project leaves out.
interface SeriesOpsT {
  createRows(
    sql: SqlStorage,
    studioId: string,
    making: {
      title: string;
      description?: string | null;
      category?: CategoryId | null;
      stories?: readonly string[];
      by: Series.By;
    },
    now: number,
  ): Step<Series.Held>;
  updateRows(
    sql: SqlStorage,
    ref: Series.Ref,
    change: {
      title?: string;
      description?: string | null;
      category?: CategoryId;
      cover?: string;
      by: Series.By;
    },
    now: number,
  ): Step<Series.Held>;
  arrangeRows(
    sql: SqlStorage,
    ref: Series.Ref,
    stories: readonly string[],
    o: { by: Series.By; exact: boolean },
    now: number,
  ): Step<Series.Held>;
  placeRows(
    sql: SqlStorage,
    studioId: string,
    storyId: string,
    seriesId: string | null,
    by: Series.By,
    now: number,
  ): Step<Series.Held | null>;
  deleteRows(sql: SqlStorage, ref: Series.Ref): Step<Series.Ref>;
  forgetStoryRows(
    sql: SqlStorage,
    studioId: string,
    storyId: string,
    now: number,
  ): Series.Ref | null;
  heldRows(sql: SqlStorage, ref: Series.Ref): Series.Held | null;
  listRows(
    sql: SqlStorage,
    studioId: string,
  ): { series: Series.Val; stories: number; cover: string | null }[];
  seriesOfRows(
    sql: SqlStorage,
    studioId: string,
    storyId: string,
  ): (Series.Held & { position: number }) | null;
  placesRows(
    sql: SqlStorage,
    studioId: string,
    storyIds: readonly string[],
  ): {
    storyId: string;
    seriesId: string;
    title: string;
    position: number;
    count: number;
  }[];
}
const SeriesOps = (await import(
  new URL("../src/series/series-ops.ts", import.meta.url).href
)) as SeriesOpsT;

interface Owner {
  readonly storyId: string;
  readonly studioId: string;
}
interface PublicationOpsT {
  submit(
    access: Access,
    def: Publication.Def,
  ): { readonly standing: { readonly galleryId: string } };
  decide(
    access: Access,
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
  ): { readonly ok: boolean };
  withdraw(access: Access, owner: Owner): string[];
}
const PublicationOps = preparedAtOnce(
  (await import(
    new URL("../src/publication/publication-ops.ts", import.meta.url).href
  )) as PublicationOpsT,
);

interface ShareOpsT {
  page(access: Access, owner: Owner): { readonly shareId: string };
  share(access: Access, owner: Owner): { readonly shareId: string };
  unshare(access: Access, owner: Owner): void;
}
const ShareOps = (await import(
  new URL("../src/share/share-ops.ts", import.meta.url).href
)) as ShareOpsT;

interface Seen {
  readonly seeing: SeriesPage.Seeing;
  readonly title: string;
  readonly description: string | null;
  readonly coverStoryId: string | null;
  readonly members: readonly SeriesPage.Member[];
}
interface SeriesPageOpsT {
  page(
    access: Access,
    owner: { studioId: string; seriesId: string },
  ): SeriesPage.PageVal;
  mirror(access: Access, m: Series.Mirror): SeriesPage.PageVal | undefined;
  share(access: Access, m: Series.Mirror, shared: boolean): SeriesPage.PageVal;
  submit(
    access: Access,
    m: Series.Mirror,
    revision: string,
    now: number,
  ):
    | { ok: true; submission: SeriesPage.SubmissionVal }
    | { ok: false; problems: readonly string[] };
  withdraw(access: Access, m: Series.Mirror): void;
  decide(
    access: Access,
    pageId: string,
    decision: Publication.Decision,
    reason: string | null,
    own: boolean,
    now: number,
  ):
    | { ok: true; submission: SeriesPage.SubmissionVal }
    | { ok: false; status: number; error: string };
  seen(access: Access, page: SeriesPage.PageVal): Seen | undefined;
  seenFromStory(
    access: Access,
    storyId: string,
    storyAccess: "published" | "shared",
  ): Seen | undefined;
  forget(access: Access, owner: { studioId: string; seriesId: string }): void;
  forgetStudio(access: Access, studioId: string): string[];
}
const SeriesPageOps = (await import(
  new URL("../src/series-page/series-page-ops.ts", import.meta.url).href
)) as SeriesPageOpsT;

interface Folded {
  readonly kind: "story" | "series";
  readonly id: string;
  readonly at: number;
}
interface RankOpsT {
  browse(
    access: Access,
    query: GalleryQuery,
    now: number,
  ): {
    readonly cards: readonly Folded[];
    readonly counts: Readonly<Record<string, number>>;
    readonly total: number;
    readonly cardsTotal: number;
    readonly next: string | null;
  };
  profileCards(
    access: Access,
    studioId: string,
    before: number | undefined,
    limit: number,
  ): Folded[];
  take(access: Access, now: number): number;
}
const RankOps = (await import(
  new URL("../src/rank/rank-ops.ts", import.meta.url).href
)) as RankOpsT;

interface PublicOpsT {
  forgetStory(access: Access, owner: Owner): void;
}
const PublicOps = (await import(
  new URL("../src/public/public-ops.ts", import.meta.url).href
)) as PublicOpsT;

const ADA = "a".repeat(32);
const EVE = "e".repeat(32);

let sql: SqlStorage;
let access: Access;
let made = 0;

beforeEach(() => {
  ({ sql } = memorySql());
  applyAspectMigrations(sql, [
    ...StudioSql.migrations,
    ...SeriesSql.migrations,
    ...ShareSql.migrations,
    ...PublicationSql.migrations,
    ...VoteSql.migrations,
    ...ViewSql.migrations,
    ...RankSql.migrations,
    ...SeriesPageSql.migrations,
    ...VerdictSql.migrations,
  ]);
  access = { context: { sql } };
});

/** A story of the studio's, as its studio lists it. */
function story(studioId = ADA): string {
  const storyId = `20261208-120000-${String(++made).padStart(8, "0")}`;
  StudioSql.insertExplainer(sql, { studioId, storyId });
  return storyId;
}

/** Submits a story to the gallery; answers its gallery id, in review. */
function submit(
  storyId: string,
  o: { studioId?: string; category?: CategoryId; title?: string } = {},
): string {
  return PublicationOps.submit(access, {
    storyId,
    studioId: o.studioId ?? ADA,
    category: o.category ?? "computing",
    revision: `r-${storyId}`,
    forkedFrom: null,
    license: { id: "by", version: "4.0", credit: "VizMode" },
    pictures: false,
    origin: null,
    entry: {
      title: o.title ?? `Story ${storyId.slice(-3)}`,
      description: "What it explains.",
      audience: "general",
      beats: 3,
      durationSeconds: 100,
      sources: [],
      narration: ["One line."],
    },
  }).standing.galleryId;
}

/** Publishes a story; answers its gallery id. */
function publish(
  storyId: string,
  o: { studioId?: string; category?: CategoryId; title?: string } = {},
): string {
  const id = submit(storyId, o);
  assert.ok(PublicationOps.decide(access, id, "approve", null).ok);
  return id;
}

/** Shares a story by its link; answers its page. */
function share(storyId: string, studioId = ADA): string {
  return ShareOps.share(access, { storyId, studioId }).shareId;
}

function made_(step: Step<Series.Held>): Series.Held {
  assert.ok(step.ok, JSON.stringify(step));
  return step.value;
}

/** A series of the studio's, with these stories, as the studio makes it. */
function series(
  stories: readonly string[],
  o: { title?: string; studioId?: string; category?: CategoryId } = {},
): Series.Held {
  return made_(
    SeriesOps.createRows(
      sql,
      o.studioId ?? ADA,
      {
        title: o.title ?? `Series ${++made}`,
        description: "Stories meant to be watched in order.",
        category: o.category ?? "computing",
        stories,
        by: "person",
      },
      Date.now(),
    ),
  );
}

function mirrorOf(held: Series.Held): Series.Mirror {
  return {
    studioId: held.series.studioId,
    seriesId: held.series.seriesId,
    title: held.series.title,
    description: held.series.description,
    category: held.series.category,
    coverStoryId: held.series.coverStoryId,
    stories: held.stories.map((s) => s.storyId),
  };
}

/** Tells the PublicDomain how a series stands, as its studio does. */
function tell(held: Series.Held | Series.Ref): void {
  const now = "series" in held ? held : SeriesOps.heldRows(sql, held)!;
  SeriesPageOps.mirror(access, mirrorOf(now));
}

function shareSeries(held: Series.Held, shared = true): SeriesPage.PageVal {
  return SeriesPageOps.share(access, mirrorOf(held), shared);
}

/** Submits a series and approves it; answers its page. */
function publishSeries(held: Series.Held): SeriesPage.PageVal {
  const submitted = SeriesPageOps.submit(
    access,
    mirrorOf(held),
    `rev-${held.series.seriesId}`,
    Date.now(),
  );
  assert.ok(submitted.ok, JSON.stringify(submitted));
  const decided = SeriesPageOps.decide(
    access,
    submitted.submission.pageId,
    "approve",
    null,
    false,
    Date.now(),
  );
  assert.ok(decided.ok);
  return SeriesPageSql.selectPage(sql, submitted.submission)!;
}

/** What anyone but the owner sees: each story by its page, in order. */
function seen(page: SeriesPage.PageVal): string[] | undefined {
  const fresh = SeriesPageSql.selectPage(sql, page)!;
  return SeriesPageOps.seen(access, fresh)?.members.map((m) => m.storyId);
}

void suite("the studio's series", () => {
  void test("a series holds the studio's own stories, in order, each in one series", () => {
    const [a, b, c] = [story(), story(), story()];
    const one = series([a, b]);
    assert.deepEqual(
      one.stories.map((s) => [s.storyId, s.position]),
      [
        [a, 1],
        [b, 2],
      ],
    );
    // Another person's story, or one never made, is refused alike.
    const theirs = story(EVE);
    for (const bad of [[theirs], ["20990101-000000-deadbeef"], [a, a]]) {
      const step = SeriesOps.createRows(
        sql,
        ADA,
        { title: `Bad ${bad.join()}`, stories: bad, by: "person" },
        Date.now(),
      );
      assert.equal(step.ok, false);
    }
    // A story placed in a second series leaves the first, which closes up.
    const two = series([c]);
    const placed = SeriesOps.placeRows(
      sql,
      ADA,
      a,
      two.series.seriesId,
      "person",
      Date.now(),
    );
    assert.ok(placed.ok);
    assert.deepEqual(
      placed.changed.map((r) => r.seriesId).sort(),
      [one.series.seriesId, two.series.seriesId].sort(),
    );
    assert.deepEqual(
      SeriesOps.heldRows(sql, one.series)!.stories.map((s) => [
        s.storyId,
        s.position,
      ]),
      [[b, 1]],
    );
    assert.deepEqual(
      SeriesOps.heldRows(sql, two.series)!.stories.map((s) => s.storyId),
      [c, a],
    );
    assert.equal(SeriesOps.seriesOfRows(sql, ADA, a)?.position, 2);
    // Eve can't place Ada's story, or hers in Ada's series.
    assert.equal(
      SeriesOps.placeRows(sql, EVE, b, null, "person", Date.now()).ok,
      false,
    );
    assert.equal(
      SeriesOps.placeRows(
        sql,
        EVE,
        theirs,
        two.series.seriesId,
        "person",
        Date.now(),
      ).ok,
      false,
    );
  });

  void test("titles are unique per person, words have limits, and the person's words win", () => {
    const held = series([story()], { title: "How VizMode works" });
    const again = SeriesOps.createRows(
      sql,
      ADA,
      { title: "how vizmode WORKS", by: "person" },
      Date.now(),
    );
    assert.ok(!again.ok && /already/.test(again.problems.join()));
    // Eve may use the same title: names are one person's own.
    assert.ok(
      SeriesOps.createRows(
        sql,
        EVE,
        { title: "How VizMode works", by: "model" },
        Date.now(),
      ).ok,
    );
    const long = SeriesOps.createRows(
      sql,
      ADA,
      { title: "x".repeat(81), description: "y".repeat(401), by: "person" },
      Date.now(),
    );
    assert.ok(!long.ok);
    assert.equal(long.problems.length, 2);
    // The model's later title for a series the person named is not taken.
    const model = SeriesOps.updateRows(
      sql,
      held.series,
      { title: "Something else", description: "New words", by: "model" },
      Date.now(),
    );
    assert.ok(model.ok);
    assert.equal(model.value.series.title, "How VizMode works");
    assert.equal(model.value.series.description, held.series.description);
    // The cover is one of its stories.
    const cover = SeriesOps.updateRows(
      sql,
      held.series,
      { cover: story(), by: "person" },
      Date.now(),
    );
    assert.equal(cover.ok, false);
  });

  void test("reorder takes exactly its stories; the maintainer's order sets the list", () => {
    const [a, b, c, d] = [story(), story(), story(), story()];
    const held = series([a, b, c]);
    const wrong = SeriesOps.arrangeRows(
      sql,
      held.series,
      [c, a],
      { by: "person", exact: true },
      Date.now(),
    );
    assert.equal(wrong.ok, false);
    const ok = SeriesOps.arrangeRows(
      sql,
      held.series,
      [c, a, b],
      { by: "person", exact: true },
      Date.now(),
    );
    assert.ok(ok.ok);
    assert.deepEqual(
      ok.value.stories.map((s) => [s.storyId, s.position]),
      [
        [c, 1],
        [a, 2],
        [b, 3],
      ],
    );
    const set = SeriesOps.arrangeRows(
      sql,
      held.series,
      [d, a],
      { by: "person", exact: false },
      Date.now(),
    );
    assert.ok(set.ok);
    assert.deepEqual(
      set.value.stories.map((s) => s.storyId),
      [d, a],
    );
    assert.equal(SeriesOps.seriesOfRows(sql, ADA, b), null);
  });

  void test("deleting a story closes the series up; deleting a series deletes no story", () => {
    const [a, b, c] = [story(), story(), story()];
    const held = series([a, b, c]);
    const left = SeriesOps.forgetStoryRows(sql, ADA, b, Date.now());
    assert.deepEqual(left, { studioId: ADA, seriesId: held.series.seriesId });
    assert.deepEqual(
      SeriesOps.heldRows(sql, held.series)!.stories.map((s) => [
        s.storyId,
        s.position,
      ]),
      [
        [a, 1],
        [c, 2],
      ],
    );
    const gone = SeriesOps.deleteRows(sql, held.series);
    assert.ok(gone.ok);
    assert.deepEqual(gone.deleted, [
      { studioId: ADA, seriesId: held.series.seriesId },
    ]);
    assert.equal(SeriesOps.heldRows(sql, held.series), null);
    for (const storyId of [a, c]) {
      assert.ok(
        StudioSql.selectExplainer(sql, { studioId: ADA, storyId }) !==
          undefined,
      );
      assert.equal(SeriesOps.seriesOfRows(sql, ADA, storyId), null);
    }
    assert.equal(SeriesOps.deleteRows(sql, held.series).ok, false);
  });

  void test("limits: 100 stories in a series, 50 series a person", () => {
    const many = Array.from({ length: 101 }, () => story());
    const over = SeriesOps.createRows(
      sql,
      ADA,
      { title: "Too many", stories: many, by: "person" },
      Date.now(),
    );
    assert.equal(over.ok, false);
    const full = series(many.slice(0, 100));
    assert.equal(
      SeriesOps.placeRows(
        sql,
        ADA,
        many[100]!,
        full.series.seriesId,
        "person",
        Date.now(),
      ).ok,
      false,
    );
    for (let i = 1; i < 50; i++) {
      series([], { title: `Empty ${i}` });
    }
    const fiftyFirst = SeriesOps.createRows(
      sql,
      ADA,
      { title: "One more", by: "person" },
      Date.now(),
    );
    assert.ok(!fiftyFirst.ok && /50 series/.test(fiftyFirst.problems.join()));
    assert.equal(SeriesOps.listRows(sql, ADA).length, 50);
  });

  void test("where each story stands, for My stories' rows: its series, place and count, past the 100 a statement binds", () => {
    const loose = Array.from({ length: 95 }, () => story());
    const course = series(loose.slice(0, 3), { title: "A course" });
    const owls = series([loose[3]!], { title: "Owls" });
    const theirs = story(EVE);
    series([theirs], { title: "Eve's", studioId: EVE });
    const places = SeriesOps.placesRows(sql, ADA, [...loose, theirs]);
    assert.deepEqual(
      places
        .map((p) => [p.storyId, p.title, p.position, p.count])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [
        [loose[0], "A course", 1, 3],
        [loose[1], "A course", 2, 3],
        [loose[2], "A course", 3, 3],
        [loose[3], "Owls", 1, 1],
      ],
    );
    assert.ok(places.every((p) => p.seriesId !== ""));
    assert.equal(
      places.find((p) => p.storyId === loose[3])?.seriesId,
      owls.series.seriesId,
    );
    assert.equal(
      places.find((p) => p.storyId === loose[0])?.seriesId,
      course.series.seriesId,
    );
    assert.deepEqual(SeriesOps.placesRows(sql, ADA, []), []);
  });
});

void suite("who sees which story of a series", () => {
  void test("a private series is seen by no one, and keeps nothing public", () => {
    const [a, b] = [story(), story()];
    publish(a);
    share(b);
    const held = series([a, b]);
    const page = SeriesPageOps.page(access, held.series);
    tell(held);
    assert.equal(seen(page), undefined);
    const row = SeriesPageSql.selectPage(sql, page)!;
    assert.equal(row.live, null, "a private series' words stay in its studio");
    assert.deepEqual(SeriesPageSql.selectMembers(sql, page), []);
  });

  void test("a shared series shows its shared and published stories, numbered without gaps, and shares none", () => {
    const [a, b, c, d] = [story(), story(), story(), story()];
    share(a);
    // b is private; c is published only; d is shared and published.
    publish(c);
    share(d);
    publish(d);
    const held = series([a, b, c, d]);
    const page = shareSeries(held);
    assert.deepEqual(seen(page), [a, c, d]);
    const s = SeriesPageOps.seen(access, SeriesPageSql.selectPage(sql, page)!);
    assert.equal(s?.seeing, "shared");
    assert.equal(s?.title, held.series.title, "its words as they stand");
    // Sharing the series shared no story: b is still private.
    const bShare = ShareSql.selectByStory(sql, b);
    assert.ok(bShare === undefined || !bShare.shared);
    // Unsharing a story takes it out at once.
    ShareOps.unshare(access, { storyId: a, studioId: ADA });
    assert.deepEqual(seen(page), [c, d]);
    // Unsharing the series shows nothing, and forgets its words.
    shareSeries(held, false);
    assert.equal(seen(page), undefined);
    assert.equal(SeriesPageSql.selectPage(sql, page)!.live, null);
  });

  void test("a published series shows only published stories, as approved, though shared too", () => {
    const [a, b, c, d] = [story(), story(), story(), story()];
    publish(a);
    share(b);
    publish(c);
    submit(d); // in review, unpublished
    const held = series([a, b, c, d], { title: "Words review approved" });
    shareSeries(held);
    const page = publishSeries(held);
    const s = SeriesPageOps.seen(access, SeriesPageSql.selectPage(sql, page)!);
    assert.equal(s?.seeing, "published");
    assert.deepEqual(
      s?.members.map((m) => m.storyId),
      [a, c],
      "never one shared by link alone, or in review",
    );
    // New words wait in review; the page keeps the approved ones.
    const renamed = SeriesOps.updateRows(
      sql,
      held.series,
      { title: "Words still in review", by: "person" },
      Date.now(),
    );
    assert.ok(renamed.ok);
    tell(renamed.value);
    const resubmitted = SeriesPageOps.submit(
      access,
      mirrorOf(renamed.value),
      "rev-2",
      Date.now(),
    );
    assert.ok(resubmitted.ok);
    assert.equal(resubmitted.submission.state, "published");
    assert.equal(resubmitted.submission.change?.state, "in-review");
    assert.equal(
      SeriesPageOps.seen(access, SeriesPageSql.selectPage(sql, page)!)?.title,
      "Words review approved",
    );
    // Unpublishing a story takes it out at once. Left with one published
    // story, it is not seen as published (a series of one is a story),
    // only by its link, as a shared series, with its words as they stand.
    PublicationOps.withdraw(access, { storyId: a, studioId: ADA });
    const shared = SeriesPageOps.seen(
      access,
      SeriesPageSql.selectPage(sql, page)!,
    );
    assert.equal(shared?.seeing, "shared");
    assert.deepEqual(
      shared?.members.map((m) => m.storyId),
      [b, c],
    );
    // Not shared, nothing is seen, as for no series at all.
    shareSeries(held, false);
    assert.equal(seen(page), undefined);
  });

  void test("a published series is seen as published once two of its stories are, and not before", () => {
    const [a, b, c] = [story(), story(), story()];
    const [ga, gb, gc] = [submit(a), submit(b), submit(c)];
    // Its words approved before any story: nothing is seen, and the
    // published story's page shows no series either.
    const held = series([a, b, c]);
    const page = publishSeries(held);
    assert.equal(seen(page), undefined);
    assert.ok(PublicationOps.decide(access, ga, "approve", null).ok);
    assert.equal(seen(page), undefined, "a series of one is a story");
    assert.equal(
      SeriesPageOps.seenFromStory(access, a, "published"),
      undefined,
    );
    assert.ok(PublicationOps.decide(access, gb, "approve", null).ok);
    assert.deepEqual(seen(page), [a, b]);
    // The rest join as they pass; one declined stays out.
    assert.ok(PublicationOps.decide(access, gc, "decline", "Not for it.").ok);
    assert.deepEqual(seen(page), [a, b]);
  });

  void test("submitting a series' words needs a description, a shelf and two stories, published or not", () => {
    const [a, b] = [story(), story()];
    share(b);
    const one = series([a]);
    const refused = SeriesPageOps.submit(
      access,
      { ...mirrorOf(one), description: null, category: null },
      "rev",
      Date.now(),
    );
    assert.ok(!refused.ok);
    assert.equal(refused.problems.length, 3);
    assert.match(refused.problems[2]!, /at least 2 stories; this one has 1/);
    // Two stories, neither published: the words may go to review. Its
    // stories go as themselves, from the site (site-series-publish.ts),
    // never from here.
    const held = series([b], { title: "Two of them" });
    const both = SeriesOps.placeRows(
      sql,
      ADA,
      a,
      held.series.seriesId,
      "person",
      Date.now(),
    );
    assert.ok(both.ok);
    assert.ok(
      SeriesPageOps.submit(
        access,
        mirrorOf(SeriesOps.heldRows(sql, held.series)!),
        "rev-2",
        Date.now(),
      ).ok,
    );
    assert.equal(
      PublicationSql.select(sql, { storyId: b }),
      undefined,
      "b was never submitted by the series' words",
    );
    // Refused, a private series keeps nothing public.
    assert.equal(
      SeriesPageSql.selectPage(sql, SeriesPageOps.page(access, one.series))!
        .live,
      null,
    );
  });

  void test("a deleted story leaves its series' listing at once", () => {
    const [a, b, c] = [story(), story(), story()];
    publish(a);
    publish(b);
    publish(c);
    const held = series([a, b, c]);
    const page = publishSeries(held);
    PublicOps.forgetStory(access, { storyId: b, studioId: ADA });
    assert.deepEqual(seen(page), [a, c]);
    // Another studio's "forget" of Ada's story does nothing to it.
    PublicOps.forgetStory(access, { storyId: a, studioId: EVE });
    assert.deepEqual(seen(page), [a, c]);
  });

  void test("a row of another studio's never counts as a member", () => {
    const mine = story();
    const theirs = story(EVE);
    publish(mine);
    publish(theirs, { studioId: EVE });
    const held = series([mine]);
    shareSeries(held);
    // A mirror naming Eve's story (the studio would refuse it) shows nothing of it.
    const page = SeriesPageOps.share(
      access,
      { ...mirrorOf(held), stories: [mine, theirs] },
      true,
    );
    assert.deepEqual(seen(page), [mine]);
  });

  void test("a story's page shows its series only where its viewer may see the series", () => {
    const [a, b, c] = [story(), story(), story()];
    publish(a);
    publish(b);
    share(c);
    const held = series([a, b, c]);
    // Shared only: a published story's public page shows no series,
    // since its panel would list c, shared by link alone.
    shareSeries(held);
    assert.equal(
      SeriesPageOps.seenFromStory(access, a, "published"),
      undefined,
    );
    assert.deepEqual(
      SeriesPageOps.seenFromStory(access, c, "shared")?.members.map(
        (m) => m.storyId,
      ),
      [a, b, c],
    );
    // Published: its published stories' pages show it; c, by its link,
    // is not in it, so its page shows none.
    publishSeries(held);
    assert.deepEqual(
      SeriesPageOps.seenFromStory(access, b, "published")?.members.map(
        (m) => m.storyId,
      ),
      [a, b],
    );
    assert.equal(SeriesPageOps.seenFromStory(access, c, "shared"), undefined);
  });

  void test("review: changes wait, a hold says why, and the series itself can leave the gallery", () => {
    const [a, b] = [story(), story()];
    publish(a);
    publish(b);
    const held = series([a, b]);
    const submitted = SeriesPageOps.submit(access, mirrorOf(held), "r1", 1);
    assert.ok(submitted.ok);
    const pageId = submitted.submission.pageId;
    const noReason = SeriesPageOps.decide(
      access,
      pageId,
      "hold",
      null,
      false,
      2,
    );
    assert.ok(!noReason.ok);
    const heldUp = SeriesPageOps.decide(
      access,
      pageId,
      "hold",
      "Say less.",
      false,
      2,
    );
    assert.ok(heldUp.ok && heldUp.submission.state === "held");
    const page = SeriesPageSql.selectPage(sql, { pageId })!;
    assert.equal(seen(page), undefined, "held, not published");
    const again = SeriesPageOps.submit(access, mirrorOf(held), "r1", 3);
    assert.ok(
      again.ok && again.submission.state === "held",
      "the same words stay held",
    );
    const approved = SeriesPageOps.decide(
      access,
      pageId,
      "approve",
      null,
      false,
      4,
    );
    assert.ok(approved.ok && approved.submission.state === "published");
    // A change, then the maintainer takes the series itself out.
    const change = SeriesPageOps.submit(
      access,
      { ...mirrorOf(held), title: "New" },
      "r2",
      5,
    );
    assert.ok(change.ok && change.submission.change?.state === "in-review");
    const out = SeriesPageOps.decide(
      access,
      pageId,
      "decline",
      "Spam.",
      true,
      6,
    );
    assert.ok(out.ok);
    assert.equal(out.submission.state, "declined");
    assert.equal(out.submission.change, null);
    assert.equal(seen(page), undefined);
  });

  void test("the rules of a series' submission, alone", () => {
    const entry = { title: "T", description: "D" };
    const first = SeriesPageRules.submitted(
      undefined,
      { studioId: ADA, pageId: "p" },
      entry,
      "r1",
      1,
    );
    assert.equal(first.state, "in-review");
    assert.throws(() =>
      SeriesPageRules.submitted(
        first,
        { studioId: EVE, pageId: "p" },
        entry,
        "r1",
        2,
      ),
    );
    const published = SeriesPageRules.judged(first, false, "approve", null, 3);
    const back = SeriesPageRules.submitted(
      {
        ...published,
        change: {
          entry,
          revision: "r9",
          state: "in-review",
          submittedAt: 4,
          decidedAt: null,
          reason: null,
        },
      },
      { studioId: ADA, pageId: "p" },
      entry,
      "r1",
      5,
    );
    assert.equal(
      back.change,
      null,
      "back to the approved words withdraws the change",
    );
  });
});

void suite("the gallery folds a series' stories into its card", () => {
  /** Three series stories and two others, Newest first by publishing. */
  function setUp() {
    const [a, b, c, x, y] = [story(), story(), story(), story(EVE), story(EVE)];
    publish(a, { title: "A" });
    publish(x, { studioId: EVE, title: "X" });
    publish(b, { title: "B", category: "science" });
    publish(y, { studioId: EVE, title: "Y" });
    publish(c, { title: "C" });
    const held = series([a, b, c], { category: "computing" });
    const page = publishSeries(held);
    return { a, b, c, x, y, held, page };
  }

  void test("Newest: the series takes its newest story's place, and stands in for all of them", () => {
    const { x, y, page } = setUp();
    const found = RankOps.browse(access, { sort: "newest" }, Date.now());
    assert.deepEqual(
      found.cards.map((f) => [f.kind, f.id]),
      [
        ["series", page.pageId],
        ["story", y],
        ["story", x],
      ],
    );
    assert.equal(found.total, 5, "the count still counts stories");
    assert.equal(found.cardsTotal, 3, "Showing N of M counts cards");
  });

  void test("a shelf: the series stands in only on its own; its stories elsewhere show alone", () => {
    const { b, x, y, page } = setUp();
    const computing = RankOps.browse(
      access,
      { sort: "newest", category: "computing" },
      Date.now(),
    );
    assert.deepEqual(
      computing.cards.map((f) => f.id),
      [page.pageId, y, x],
    );
    const science = RankOps.browse(
      access,
      { sort: "newest", category: "science" },
      Date.now(),
    );
    assert.deepEqual(
      science.cards.map((f) => f.id),
      [b],
    );
  });

  void test("Popular and Top: the series takes its best story's place, and pages hold", () => {
    const { x, y, page } = setUp();
    RankOps.take(access, Date.now());
    const found = RankOps.browse(access, { sort: "top", limit: 1 }, Date.now());
    const ids = [found.cards[0]!.id];
    let next = found.next;
    while (next !== null) {
      const p = RankOps.browse(
        access,
        { sort: "top", limit: 1, cursor: next },
        Date.now(),
      );
      ids.push(...p.cards.map((f) => f.id));
      next = p.next;
    }
    assert.deepEqual(ids.sort(), [page.pageId, x, y].sort());
    assert.equal(new Set(ids).size, 3, "no card twice");
  });

  void test("a series of one published story is a story; unpublished, it unfolds", () => {
    const { a, b, c, x, y } = setUp();
    PublicationOps.withdraw(access, { storyId: b, studioId: ADA });
    PublicationOps.withdraw(access, { storyId: c, studioId: ADA });
    const one = RankOps.browse(access, { sort: "newest" }, Date.now());
    assert.deepEqual(
      one.cards.map((f) => f.id),
      [y, x, a],
    );
  });

  void test("a held series unfolds at once; a private story never reaches a card", () => {
    const { a, b, c, x, y, page } = setUp();
    const out = SeriesPageOps.decide(
      access,
      page.pageId,
      "hold",
      "A person will look.",
      true,
      Date.now(),
    );
    assert.ok(out.ok);
    const found = RankOps.browse(access, { sort: "newest" }, Date.now());
    assert.deepEqual(
      found.cards.map((f) => f.id),
      [c, y, b, x, a],
    );
  });

  void test("profiles fold the same way, for their own series only", () => {
    const { x, y, page } = setUp();
    assert.deepEqual(
      RankOps.profileCards(access, ADA, undefined, 10).map((f) => f.id),
      [page.pageId],
    );
    assert.deepEqual(
      RankOps.profileCards(access, EVE, undefined, 10).map((f) => f.id),
      [y, x],
    );
  });

  void test("deleting a series unfolds its stories; deleting an account forgets its series", () => {
    const { a, b, c, held, page } = setUp();
    SeriesPageOps.forget(access, held.series);
    assert.equal(SeriesPageSql.selectPage(sql, page), undefined);
    const found = RankOps.browse(access, { sort: "newest" }, Date.now());
    assert.equal(found.cards.length, 5);
    for (const storyId of [a, b, c]) {
      assert.equal(SeriesPageSql.selectPageOfStory(sql, storyId), undefined);
    }
    const other = series([story()], { title: "Another" });
    SeriesPageOps.page(access, other.series);
    assert.equal(SeriesPageOps.forgetStudio(access, ADA).length, 1);
    assert.deepEqual(SeriesPageOps.forgetStudio(access, ADA), []);
  });
});
