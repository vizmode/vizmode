/**
 * How people received what is public, as the PublicDomain keeps it, in
 * Node's own SQLite (sqlite.ts): votes and their totals, views counted
 * once per browser a day with nothing kept that names anyone, and the
 * gallery ranked in snapshots whose pages hold still while votes move.
 * The workerd suite (votes.test.ts) attacks the same through SiteRpc.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import type { GalleryPage, GalleryQuery } from "@vizmode/site/contract";
import type * as Publication from "../src/publication/publication.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";
import { preparedAtOnce } from "./prepared.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const PublicationSql = await import("../src/publication/publication-sql.ts");
const VoteSql = await import("../src/vote/vote-sql.ts");
const ViewSql = await import("../src/view/view-sql.ts");
const RankSql = await import("../src/rank/rank-sql.ts");
const ShareSql = await import("../src/share/share-sql.ts");
const VerdictSql = await import("../src/verdict/verdict-sql.ts");
const SeriesPageSql = await import("../src/series-page/series-page-sql.ts");
// Typed by what the tests call, as the ops below are: its own types
// bring in the Worker's.
const PublicOps = (await import(
  new URL("../src/public/public-ops.ts", import.meta.url).href
)) as {
  forgetStory(
    access: { readonly context: { readonly sql: SqlStorage } },
    owner: { readonly storyId: string; readonly studioId: string },
  ): void;
  votableOf(
    access: { readonly context: { readonly sql: SqlStorage } },
    pageId: string,
  ):
    | {
        storyId: string;
        studioId: string;
        shared: boolean;
        published: boolean;
      }
    | undefined;
};

interface Access {
  readonly context: { readonly sql: SqlStorage };
}
interface Ops {
  readonly PublicationOps: {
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
    gallery(
      access: Access,
      query: GalleryQuery,
      snapshotFor: (asked: number | undefined) => number,
    ): GalleryPage;
  };
  readonly VoteOps: {
    mayVote(
      story:
        | {
            storyId: string;
            studioId: string;
            shared: boolean;
            published: boolean;
          }
        | undefined,
      personId: string,
    ): "unseen" | "own" | null;
    cast(
      access: Access,
      ref: { storyId: string; personId: string },
      vote: "up" | "down" | null,
      now: number,
    ): "up" | "down" | null;
    voteOf(
      access: Access,
      ref: { storyId: string; personId: string },
    ): "up" | "down" | null;
  };
  readonly ViewOps: {
    MAX_PER_ADDRESS: number;
    isRobot(agent: string): boolean;
    record(
      access: Access,
      storyId: string,
      viewing: { address: string; agent: string },
      now: number,
    ): Promise<boolean>;
    rollUp(access: Access, now: number): number;
  };
  readonly RankOps: {
    KEEP_MS: number;
    take(access: Access, now: number): number;
    snapshotFor(access: Access, asked: number | undefined, now: number): number;
    refresh(access: Access, now: number): number | null;
  };
}
const load = async <K extends keyof Ops>(path: string): Promise<Ops[K]> =>
  (await import(new URL(path, import.meta.url).href)) as Ops[K];
const PublicationOps = preparedAtOnce(
  await load<"PublicationOps">("../src/publication/publication-ops.ts"),
);
const VoteOps = await load<"VoteOps">("../src/vote/vote-ops.ts");
const ViewOps = await load<"ViewOps">("../src/view/view-ops.ts");
const RankOps = await load<"RankOps">("../src/rank/rank-ops.ts");

const ADA = "a".repeat(32);
const EVE = "e".repeat(32);
const BOB = "b".repeat(32);
const T0 = Date.parse("2026-12-07T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

let access: Access;
let sql: SqlStorage;
let made = 0;

beforeEach(() => {
  ({ sql } = memorySql());
  applyAspectMigrations(sql, [
    ...ShareSql.migrations,
    ...PublicationSql.migrations,
    ...VoteSql.migrations,
    ...ViewSql.migrations,
    ...RankSql.migrations,
    ...VerdictSql.migrations,
    ...SeriesPageSql.migrations,
  ]);
  access = { context: { sql } };
});

/** Submits and approves a story of Ada's; answers its story and gallery ids. */
function publish(title = "A story"): { storyId: string; galleryId: string } {
  const storyId = `story-${++made}`;
  const { galleryId } = PublicationOps.submit(access, {
    storyId,
    studioId: ADA,
    category: "science",
    revision: `r-${made}`,
    forkedFrom: null,
    license: { id: "by", version: "4.0", credit: "Ada" },
    pictures: false,
    origin: null,
    entry: {
      title,
      description: "What it explains.",
      audience: "general",
      beats: 3,
      durationSeconds: 60,
      sources: [],
      narration: ["One line."],
    },
  }).standing;
  assert.ok(PublicationOps.decide(access, galleryId, "approve", null).ok);
  RankSql.markChanged(sql, "members");
  return { storyId, galleryId };
}

function tallyOf(storyId: string) {
  const t = VoteSql.selectTallies(sql, [storyId])[0];
  return t === undefined ? { up: 0, down: 0 } : { ...t };
}

void suite("votes", () => {
  const story = {
    storyId: "s1",
    studioId: ADA,
    shared: true,
    published: false,
  };

  void test("only on a story anyone may see, and never one's own", () => {
    assert.equal(VoteOps.mayVote(story, EVE), null);
    assert.equal(VoteOps.mayVote({ ...story, published: true }, EVE), null);
    assert.equal(VoteOps.mayVote(story, ADA), "own");
    assert.equal(
      VoteOps.mayVote({ ...story, shared: false }, EVE),
      "unseen",
      "private: as if there were none",
    );
    assert.equal(VoteOps.mayVote(undefined, EVE), "unseen");
  });

  void test("one per person per story: a new vote replaces theirs, and the totals follow", () => {
    VoteOps.cast(access, { storyId: "s1", personId: EVE }, "up", T0);
    VoteOps.cast(access, { storyId: "s1", personId: EVE }, "up", T0 + 1);
    assert.deepEqual(tallyOf("s1"), { storyId: "s1", up: 1, down: 0 });
    VoteOps.cast(access, { storyId: "s1", personId: EVE }, "down", T0 + 2);
    VoteOps.cast(access, { storyId: "s1", personId: BOB }, "down", T0 + 3);
    assert.deepEqual(tallyOf("s1"), { storyId: "s1", up: 0, down: 2 });
    assert.equal(
      VoteOps.voteOf(access, { storyId: "s1", personId: EVE }),
      "down",
    );
    VoteOps.cast(access, { storyId: "s1", personId: EVE }, null, T0 + 4);
    assert.equal(
      VoteOps.voteOf(access, { storyId: "s1", personId: EVE }),
      null,
    );
    assert.deepEqual(tallyOf("s1"), { storyId: "s1", up: 0, down: 1 });
    VoteOps.cast(access, { storyId: "s1", personId: BOB }, null, T0 + 5);
    assert.deepEqual(
      VoteSql.selectTallies(sql, ["s1"]),
      [],
      "a story with no votes has no totals row",
    );
  });

  void test("withdrawing a vote never cast changes nothing", () => {
    VoteOps.cast(access, { storyId: "s1", personId: BOB }, "up", T0);
    VoteOps.cast(access, { storyId: "s1", personId: EVE }, null, T0);
    assert.deepEqual(tallyOf("s1"), { storyId: "s1", up: 1, down: 0 });
  });

  void test("a deleted story's votes go with it, and no one else's", () => {
    VoteOps.cast(access, { storyId: "s1", personId: EVE }, "up", T0);
    VoteOps.cast(access, { storyId: "s2", personId: EVE }, "up", T0);
    VoteSql.deleteByStory(sql, "s1");
    assert.equal(
      VoteSql.select(sql, { storyId: "s1", personId: EVE }),
      undefined,
    );
    assert.deepEqual(VoteSql.selectTallies(sql, ["s1"]), []);
    assert.deepEqual(tallyOf("s2"), { storyId: "s2", up: 1, down: 0 });
  });

  void test("a deleted account's votes go, a batch at a time, and every total is recounted", () => {
    for (let i = 0; i < 7; i++) {
      VoteOps.cast(access, { storyId: `s${i}`, personId: EVE }, "up", T0);
      VoteOps.cast(access, { storyId: `s${i}`, personId: BOB }, "down", T0);
    }
    let batches = 0;
    while (VoteSql.deleteByPerson(sql, EVE, 3) > 0) {
      batches++;
    }
    assert.equal(batches, 3);
    for (let i = 0; i < 7; i++) {
      assert.deepEqual(tallyOf(`s${i}`), { storyId: `s${i}`, up: 0, down: 1 });
      assert.equal(
        VoteSql.select(sql, { storyId: `s${i}`, personId: BOB })?.vote,
        -1,
      );
    }
  });
});

void suite("views", () => {
  const viewing = { address: "203.0.113.7", agent: CHROME };
  const counts = (storyIds: string[]) =>
    Object.fromEntries(
      ViewSql.selectCounts(sql, storyIds).map((c) => [c.storyId, c.views]),
    );

  void test("count once per browser per story a day, in a batch", async () => {
    assert.equal(await ViewOps.record(access, "s1", viewing, T0), true);
    assert.equal(
      await ViewOps.record(access, "s1", viewing, T0 + 1000),
      false,
      "replayed: counted once",
    );
    assert.equal(await ViewOps.record(access, "s2", viewing, T0), true);
    assert.equal(
      await ViewOps.record(
        access,
        "s1",
        { ...viewing, agent: CHROME.replace("142", "143") },
        T0,
      ),
      true,
      "another browser at the same address",
    );
    assert.deepEqual(counts(["s1"]), {}, "not yet counted");
    assert.equal(ViewOps.rollUp(access, T0), 3);
    assert.equal(ViewOps.rollUp(access, T0), 0, "counted once");
    assert.deepEqual(counts(["s1", "s2"]), { s1: 2, s2: 1 });
    // The next day, the same browser counts again.
    assert.equal(await ViewOps.record(access, "s1", viewing, T0 + DAY), true);
    ViewOps.rollUp(access, T0 + DAY);
    assert.deepEqual(counts(["s1"]), { s1: 3 });
  });

  void test("keep nothing that names anyone, and forget each day's secret with the day", async () => {
    await ViewOps.record(access, "s1", viewing, T0);
    const kept = JSON.stringify([
      ...sql.exec("SELECT * FROM ViewSeen").toArray(),
      ...sql.exec("SELECT * FROM ViewSalt").toArray(),
    ]);
    assert.ok(!kept.includes(viewing.address), "no address");
    // Digests and salts are random hex, which may hold any run of digits
    // by chance; outside them, nothing holds a part of the address.
    const outside = kept.replace(/[0-9a-f]{64}/g, "<hex>");
    assert.ok(!outside.includes("203"), "no part of one");
    assert.ok(!kept.includes("Chrome"), "no user agent");
    const seen = sql.exec("SELECT visitor, address FROM ViewSeen").one();
    assert.match(String(seen["visitor"]), /^[0-9a-f]{64}$/);
    assert.match(String(seen["address"]), /^[0-9a-f]{64}$/);
    const salt = sql.exec("SELECT salt FROM ViewSalt").one()["salt"];

    // A new day: a new secret, so the same browser's digest is another.
    await ViewOps.record(access, "s1", viewing, T0 + DAY);
    const digests = sql
      .exec("SELECT visitor, day FROM ViewSeen ORDER BY day")
      .toArray();
    assert.equal(digests.length, 2);
    assert.notEqual(digests[0]!["visitor"], digests[1]!["visitor"]);

    // Once counted, the day before goes, its secret with it.
    ViewOps.rollUp(access, T0 + DAY);
    const days = sql
      .exec("SELECT day FROM ViewSalt")
      .toArray()
      .map((r) => r["day"]);
    assert.deepEqual(days, ["2026-12-08"]);
    assert.notEqual(sql.exec("SELECT salt FROM ViewSalt").one()["salt"], salt);
    assert.equal(
      sql
        .exec("SELECT count(*) AS n FROM ViewSeen WHERE day < '2026-12-08'")
        .one()["n"],
      0,
    );
  });

  void test("a browser's views of two stories can't be told to be one browser's", async () => {
    await ViewOps.record(access, "s1", viewing, T0);
    await ViewOps.record(access, "s2", viewing, T0);
    const rows = sql.exec("SELECT visitor, address FROM ViewSeen").toArray();
    assert.notEqual(rows[0]!["visitor"], rows[1]!["visitor"]);
    assert.notEqual(rows[0]!["address"], rows[1]!["address"]);
  });

  void test("one address counts for at most a few browsers a story a day", async () => {
    let counted = 0;
    for (let i = 0; i < 50; i++) {
      if (
        await ViewOps.record(
          access,
          "s1",
          { address: viewing.address, agent: `${CHROME} build/${i}` },
          T0,
        )
      ) {
        counted++;
      }
    }
    assert.equal(counted, ViewOps.MAX_PER_ADDRESS);
    assert.equal(
      await ViewOps.record(
        access,
        "s1",
        { ...viewing, address: "198.51.100.2" },
        T0,
      ),
      true,
      "another address still counts",
    );
  });

  void test("a robot, a script, or a browser that says nothing isn't counted", async () => {
    for (const agent of [
      "",
      "   ",
      "Googlebot/2.1 (+http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      "facebookexternalhit/1.1",
      "Slackbot-LinkExpanding 1.0",
      "curl/8.7.1",
      "python-requests/2.32.3",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/142.0.0.0",
      "Wget/1.24.5",
      "node-fetch/1.0",
    ]) {
      assert.ok(ViewOps.isRobot(agent), agent);
      assert.equal(
        await ViewOps.record(access, "s1", { ...viewing, agent }, T0),
        false,
        agent,
      );
    }
    assert.ok(!ViewOps.isRobot(CHROME));
    assert.ok(
      !ViewOps.isRobot(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
      ),
    );
  });

  void test("a deleted story's views go with it", async () => {
    await ViewOps.record(access, "s1", viewing, T0);
    ViewOps.rollUp(access, T0);
    await ViewOps.record(
      access,
      "s1",
      { ...viewing, agent: `${CHROME} x` },
      T0,
    );
    ViewSql.deleteByStory(sql, "s1");
    assert.deepEqual(counts(["s1"]), {});
    assert.equal(sql.exec("SELECT count(*) AS n FROM ViewSeen").one()["n"], 0);
  });
});

void suite("ranking in snapshots", () => {
  const page = (query: GalleryQuery, now = T0): GalleryPage =>
    PublicationOps.gallery(access, query, (asked) =>
      RankOps.snapshotFor(access, asked, now),
    );
  const ids = (p: GalleryPage) => p.stories.map((s) => s.id);
  const up = (storyId: string, personId: string) => {
    VoteOps.cast(access, { storyId, personId }, "up", T0);
    RankSql.markChanged(sql, "scores");
  };

  void test("Popular is newest first until people vote, then the liked come first", () => {
    const a = publish("Alpha");
    const b = publish("Beta");
    const c = publish("Gamma");
    assert.deepEqual(ids(page({})), [c.galleryId, b.galleryId, a.galleryId]);
    up(a.storyId, EVE);
    up(a.storyId, BOB);
    // Until the alarm ranks again, the snapshot stands.
    assert.deepEqual(ids(page({})), [c.galleryId, b.galleryId, a.galleryId]);
    RankOps.refresh(access, T0 + 1);
    assert.deepEqual(ids(page({})), [a.galleryId, c.galleryId, b.galleryId]);
    assert.deepEqual(ids(page({ sort: "top" })), [
      a.galleryId,
      c.galleryId,
      b.galleryId,
    ]);
    assert.deepEqual(ids(page({ sort: "newest" })), [
      c.galleryId,
      b.galleryId,
      a.galleryId,
    ]);
  });

  void test("a visitor pages through the snapshot they began on while votes move", () => {
    const all = Array.from({ length: 9 }, (_, i) => publish(`Story ${i}`));
    const first = page({ limit: 3 });
    // Everyone votes the last of the first page's order to the top, and
    // the alarm ranks again, between the visitor's pages.
    const last = all[0]!;
    up(last.storyId, EVE);
    up(last.storyId, BOB);
    RankOps.refresh(access, T0 + 1);
    const second = page({ limit: 3, cursor: first.next! }, T0 + 2);
    const third = page({ limit: 3, cursor: second.next! }, T0 + 3);
    const seen = [...ids(first), ...ids(second), ...ids(third)];
    assert.equal(new Set(seen).size, 9, "none repeated, none skipped");
    assert.equal(
      seen.at(-1),
      last.galleryId,
      "where it stood at the first page",
    );
    assert.equal(third.next, null);
    // A visitor beginning now sees the new order.
    assert.equal(ids(page({ limit: 3 }))[0], last.galleryId);
  });

  void test("a story approved joins Popular at once, and a page under way never shows it", () => {
    const old = Array.from({ length: 4 }, (_, i) => publish(`Old ${i}`));
    const first = page({ limit: 2 });
    const fresh = publish("Fresh");
    const rest = [];
    let cursor = first.next;
    while (cursor !== null) {
      const p = page({ limit: 2, cursor });
      rest.push(...ids(p));
      cursor = p.next;
    }
    assert.ok(!rest.includes(fresh.galleryId));
    assert.equal(ids(first).length + rest.length, old.length);
    assert.equal(ids(page({ limit: 2 }))[0], fresh.galleryId);
  });

  void test("a cursor whose snapshot is gone carries on in the newest, never failing", () => {
    Array.from({ length: 6 }, (_, i) => publish(`Story ${i}`));
    const first = page({ limit: 2 });
    up("story-1", EVE);
    RankOps.refresh(access, T0 + 1);
    // Long enough for the first snapshot to go.
    RankOps.refresh(access, T0 + 1 + RankOps.KEEP_MS + 1);
    assert.equal(
      sql.exec("SELECT count(*) AS n FROM RankSnapshot").one()["n"],
      1,
    );
    const second = page(
      { limit: 2, cursor: first.next! },
      T0 + RankOps.KEEP_MS * 2,
    );
    assert.equal(second.stories.length, 2, "the next places, in the newest");
    assert.notEqual(second.next, null);
  });

  void test("a snapshot is kept a while once superseded, then deleted", () => {
    publish();
    page({});
    up("story-1", EVE);
    assert.equal(RankOps.refresh(access, T0), T0 + RankOps.KEEP_MS);
    assert.equal(
      sql.exec("SELECT count(*) AS n FROM RankSnapshot").one()["n"],
      2,
    );
    assert.equal(RankOps.refresh(access, T0 + RankOps.KEEP_MS + 1), null);
    assert.equal(
      sql.exec("SELECT count(*) AS n FROM RankSnapshot").one()["n"],
      1,
    );
    assert.equal(
      sql
        .exec(
          "SELECT count(*) AS n FROM RankEntry WHERE snapshot NOT IN " +
            "(SELECT snapshot FROM RankSnapshot)",
        )
        .one()["n"],
      0,
      "no places left of a snapshot deleted",
    );
  });

  void test("search ranks the best matches first, and the order chosen ranks those that match alike", () => {
    const liked = publish("Cell");
    const plain = publish("Cell");
    const longer = publish("Cell membrane");
    up(liked.storyId, EVE);
    up(liked.storyId, BOB);
    RankOps.refresh(access, T0 + 1);
    // A better match outranks any number of votes.
    assert.deepEqual(ids(page({ q: "cell membrane" })), [longer.galleryId]);
    assert.equal(ids(page({ q: "membrane cell" }))[0], longer.galleryId);
    // All three match "cell" alike, in their titles: Popular puts the
    // liked one first, then the newer; Newest, the newest first.
    assert.deepEqual(ids(page({ q: "cell" })), [
      liked.galleryId,
      longer.galleryId,
      plain.galleryId,
    ]);
    assert.deepEqual(ids(page({ q: "cell", sort: "newest" })), [
      longer.galleryId,
      plain.galleryId,
      liked.galleryId,
    ]);
    // And its pages follow one another in that order.
    const one = page({ q: "cell", limit: 1 });
    const two = page({ q: "cell", limit: 1, cursor: one.next! });
    const three = page({ q: "cell", limit: 1, cursor: two.next! });
    assert.deepEqual(
      [...ids(one), ...ids(two), ...ids(three)],
      [liked.galleryId, longer.galleryId, plain.galleryId],
    );
    assert.equal(three.next, null);
  });

  void test("counts and shelves read the same snapshot", () => {
    publish();
    publish();
    const p = page({ sort: "top" });
    assert.equal(p.total, 2);
    assert.equal(p.counts.science, 2);
  });
});

void suite("a story deleted", () => {
  const viewing = { address: "203.0.113.7", agent: CHROME };
  const rowsOf = (table: string, storyId: string) =>
    Number(
      sql
        .exec(`SELECT count(*) AS n FROM ${table} WHERE storyId = ?`, storyId)
        .one()["n"],
    );

  /** Ada's story, shared and published, voted on, watched and ranked. */
  async function received(): Promise<{ storyId: string; page: string }> {
    const { storyId } = publish("Doomed");
    const page = "P".repeat(22);
    ShareSql.insert(sql, { shareId: page, storyId, studioId: ADA }, true);
    VoteOps.cast(access, { storyId, personId: EVE }, "up", T0);
    await ViewOps.record(access, storyId, viewing, T0);
    ViewOps.rollUp(access, T0);
    await ViewOps.record(access, storyId, { ...viewing, agent: "x" }, T0);
    RankOps.take(access, T0);
    return { storyId, page };
  }

  void test("takes its votes, views and places with it", async () => {
    const { storyId, page } = await received();
    assert.equal(PublicOps.votableOf(access, page)?.published, true);
    for (const table of [
      "Vote",
      "VoteTally",
      "ViewCount",
      "ViewSeen",
      "RankEntry",
    ]) {
      assert.ok(rowsOf(table, storyId) > 0, table);
    }
    PublicOps.forgetStory(access, { storyId, studioId: ADA });
    for (const table of [
      "Vote",
      "VoteTally",
      "ViewCount",
      "ViewSeen",
      "RankEntry",
    ]) {
      assert.equal(rowsOf(table, storyId), 0, table);
    }
    assert.equal(PublicOps.votableOf(access, page), undefined);
  });

  void test("by anyone but its owner, takes nothing", async () => {
    const { storyId, page } = await received();
    PublicOps.forgetStory(access, { storyId, studioId: EVE });
    for (const table of ["Vote", "VoteTally", "ViewCount", "RankEntry"]) {
      assert.ok(rowsOf(table, storyId) > 0, table);
    }
    assert.equal(PublicOps.votableOf(access, page)?.studioId, ADA);
  });

  void test("a private story's page may be found, but not voted on or watched", () => {
    const { storyId } = publish("Private soon");
    const page = "Q".repeat(22);
    ShareSql.insert(sql, { shareId: page, storyId, studioId: ADA }, false);
    PublicationSql.deleteByStory(sql, { storyId, studioId: ADA });
    const found = PublicOps.votableOf(access, page);
    assert.deepEqual(
      { shared: found?.shared, published: found?.published },
      { shared: false, published: false },
    );
    assert.equal(VoteOps.mayVote(found, EVE), "unseen");
    assert.equal(PublicOps.votableOf(access, "../" + page), undefined);
  });
});
