/**
 * The census, end to end in workerd (src/review/review-stats.ts and
 * scripts/review-stats.ts): accounts, stories, series, links, usage
 * and feedback counted as people make and delete them, every count
 * back where it was once they are gone but the usage, which stays in
 * its month; the routes refused without the maintainer's token, the
 * census refused to the site, and limited even for the maintainer;
 * and, on a stack whose census was never told (VIZMODE_TEST_CENSUS
 * "later", as before the deploy), the backfill counting exactly what
 * the objects hold, adding nothing when run again, and the count of
 * people active lately. Nothing the census answers names anyone.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { Deletion, Outcome } from "@vizmode/site/contract";
import type { SeriesOutcome } from "@vizmode/site/series";
import { Browser } from "../../auth/test/browser.ts";
import { inOneWindow } from "../../auth/test/limit-window.ts";
import { runReview } from "../scripts/review.ts";
import type { Stats } from "../src/census/census.ts";
import { connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  MCP_URL,
  RING,
  built,
  call,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

const TOKEN = "review-token-for-the-census-tests-0123456789abcdef";

/** What each suite asks of its stack. */
function harness(get: () => Stack) {
  const review = async (...argv: string[]) => {
    let out = "";
    let err = "";
    const code = await runReview(argv, {
      fetch: (url, init) => get().fetch(url, init),
      origin: MCP,
      token: TOKEN,
      out: (t) => (out += t),
      err: (t) => (err += t),
      objects: (family) =>
        family === "people"
          ? get()
              .server.getWorker("vizmode-auth")
              .listDurableObjectIds("PersonDomain")
          : get()
              .server.getWorker("vizmode-mcp")
              .listDurableObjectIds("StudioDomain"),
      wait: () => Promise.resolve(),
    });
    return { code, out, err };
  };
  const stats = async (): Promise<Stats> => {
    const r = await review("stats", "--json");
    assert.equal(r.code, 0, r.err);
    return JSON.parse(r.out) as Stats;
  };
  const stories = async <T>(method: string, ...args: unknown[]) => {
    const r = await get().site(`/stories/${method}`, {
      method: "POST",
      body: JSON.stringify(args),
    });
    assert.equal(r.status, 200, `${method}: ${r.status}`);
    return (await r.json()) as T;
  };
  /** Signed in through an MCP client, with a story of one beat. */
  const signedIn = async (email: string) => {
    const browser = new Browser(get().fetch);
    const { client } = await connectSignedIn(MCP_URL, {
      browser,
      email,
      fetch: get().fetch,
      modern: true,
      client: "claude-ai",
    });
    const committed = await call(client, "scene_beat", BEAT);
    assert.equal(committed.isError, false, committed.text);
    const session = browser.cookie(AUTH, "__Host-vizmode-session")!;
    return {
      client,
      email,
      session,
      personId: session.split(".")[0]!,
      story: sessionOf(committed.text),
    };
  };
  /** Another story of one beat, in a new conversation's way. */
  const another = async (
    client: Awaited<ReturnType<typeof signedIn>>["client"],
  ) => {
    const fresh = await call(client, "scene_new");
    assert.equal(fresh.isError, false, fresh.text);
    const committed = await call(client, "scene_beat", {
      ...BEAT,
      session: sessionOf(fresh.text),
    });
    assert.equal(committed.isError, false, committed.text);
    return sessionOf(committed.text);
  };
  /**
   * Polls the totals until `done` holds of them, for up to a minute: the
   * census counts after the change it counts, later on a busy machine.
   */
  const until = async (done: (s: Stats) => boolean, what: string) => {
    let last = await stats();
    const by = Date.now() + 60_000;
    while (!done(last) && Date.now() < by) {
      await new Promise((r) => setTimeout(r, 100));
      last = await stats();
    }
    assert.ok(done(last), `waited for ${what}: ${JSON.stringify(last)}`);
    return last;
  };
  return { review, stats, stories, signedIn, another, until };
}

/** Whether the answer names any of these, anywhere. */
function names(answer: unknown, ...secrets: string[]): string[] {
  const text = JSON.stringify(answer);
  return secrets.filter((x) => text.includes(x));
}

void suite(
  "the census, told as things change",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    const h = harness(() => s);

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN } });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("the routes answer nothing without the maintainer's token, and the census only to vizmode-mcp", async () => {
      for (const [path, init] of [
        ["/review/stats", {}],
        [
          "/review/stats/backfill",
          { method: "POST", body: JSON.stringify({ done: "people" }) },
        ],
        [
          "/review/stats/active",
          { method: "POST", body: JSON.stringify({ objects: [] }) },
        ],
      ] as const) {
        for (const authorization of [
          null,
          "Bearer not-the-token-but-long-enough-0123456789",
          `Basic ${TOKEN}`,
        ]) {
          const r = await s.fetch(`${MCP}${path}`, {
            ...init,
            headers: authorization === null ? {} : { authorization },
          });
          assert.equal(r.status, 404, `${path} with ${authorization}`);
          assert.doesNotMatch(await r.text(), /account|stories|census/i);
        }
      }
      let err = "";
      const wrong = await runReview(["stats"], {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: "not-the-token-but-long-enough-0123456789",
        out: () => undefined,
        err: (t) => (err += t),
      });
      assert.equal(wrong, 1);
      assert.match(err, /404 to a wrong token/);

      const site = await s.site("/auth/census");
      assert.equal(site.status, 403);
      assert.match(await site.text(), /not a caller/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("accounts, stories, series, links and usage count as they change, and leave the counts as they go", async () => {
      const before = await h.stats();
      assert.equal(before.people.backfilledAt, null);
      assert.equal(before.stories.backfilledAt, null);
      const standin = (x: Stats) => x.people.personal["standin"] ?? 0;
      const made = (x: Stats) => x.people.months[0]!.used["story"] ?? 0;

      const ada = await h.signedIn("ada.census@example.com");
      let now = await h.until(
        (x) => made(x) >= made(before) + 1,
        "Ada's first story's usage",
      );
      assert.equal(standin(now), standin(before) + 1);
      assert.equal(now.people.personalNew7, before.people.personalNew7 + 1);
      assert.equal(now.people.personalNew30, before.people.personalNew30 + 1);
      assert.equal(now.stories.shown, before.stories.shown + 1);
      assert.equal(now.stories.shownNew7, before.stories.shownNew7 + 1);
      assert.ok(now.stories.stories >= now.stories.shown);
      assert.ok(now.stories.storiesNew7 >= now.stories.shownNew7);

      const second = await h.another(ada.client);
      const shared = (await h.stories<Outcome>(
        "share",
        ada.personId,
        ada.story,
      )) as { ok: boolean };
      assert.ok(shared.ok);
      const series = await h.stories<SeriesOutcome>(
        "createSeries",
        ada.personId,
        { title: "Two lessons", stories: [ada.story, second] },
      );
      assert.ok(series.ok, JSON.stringify(series));
      const filed = await call(ada.client, "scene_feedback", {
        message: "The census test files one report.",
      });
      assert.equal(filed.isError, false, filed.text);
      now = await h.until(
        (x) => made(x) >= made(before) + 2,
        "Ada's second story's usage",
      );
      assert.equal(now.stories.shown, before.stories.shown + 2);
      assert.equal(now.stories.shared, before.stories.shared + 1);
      assert.equal(now.stories.series, before.stories.series + 1);
      assert.equal(now.stories.placed, before.stories.placed + 2);
      assert.equal(
        now.stories.feedback["new"] ?? 0,
        (before.stories.feedback["new"] ?? 0) + 1,
      );
      // A second account, so a deletion is seen to take one alone.
      const ben = await h.signedIn("ben.census@example.com");
      now = await h.until(
        (x) => made(x) >= made(before) + 3,
        "Ben's story's usage",
      );
      assert.equal(standin(now), standin(before) + 2);
      assert.equal(now.stories.shown, before.stories.shown + 3);

      // The table, and the answer, name no one and nothing of theirs.
      const text = await h.review("stats");
      assert.equal(text.code, 0, text.err);
      for (const answer of [now, text.out]) {
        assert.deepEqual(
          names(
            answer,
            ada.personId,
            ben.personId,
            ada.email,
            ben.email,
            "ada",
            ada.story,
            second,
            ben.story,
            "Two lessons",
            "Two dots",
          ),
          [],
        );
      }
      assert.match(
        text.out,
        /^Accounts +≥\d+ \(≥0 Google, ≥0 GitHub, ≥\d+ stand-in, 0 work\)/m,
      );
      assert.match(
        text.out,
        /^Stories +≥\d+ with a beat, ≥\d+ with empty ones/m,
      );
      assert.match(text.out, /≥ marks a lower bound/);

      // A story deleted leaves its counts: shown, its link, its place.
      const gone = await h.stories<{ ok: boolean }>(
        "deleteStory",
        ada.personId,
        ada.story,
      );
      assert.ok(gone.ok);
      now = await h.stats();
      assert.equal(now.stories.shown, before.stories.shown + 2);
      assert.equal(now.stories.shared, before.stories.shared);
      assert.equal(now.stories.placed, before.stories.placed + 1);
      assert.equal(now.stories.series, before.stories.series + 1);

      // Ada's account deleted, as the Account page does: her account,
      // stories and series leave every count; her usage stays.
      const deleted = await h.stories<Deletion>("deleteAccount", ada.personId);
      assert.deepEqual(deleted, { ok: true });
      const closed = await s.site(
        `/auth/close?token=${encodeURIComponent(ada.session)}`,
      );
      assert.equal(await closed.json(), true);
      now = await h.stats();
      assert.equal(standin(now), standin(before) + 1);
      assert.equal(now.people.personalNew7, before.people.personalNew7 + 1);
      assert.equal(now.stories.shown, before.stories.shown + 1);
      assert.equal(now.stories.series, before.stories.series);
      assert.equal(now.stories.placed, before.stories.placed);
      assert.ok(made(now) >= made(before) + 3, "usage stays in its month");
      // Her report was cleared as `deleted`, and stays counted in all.
      assert.equal(
        now.stories.feedback["new"] ?? 0,
        before.stories.feedback["new"] ?? 0,
      );

      // Ben's goes too, and the counts are back where they began.
      assert.deepEqual(
        await h.stories<Deletion>("deleteAccount", ben.personId),
        { ok: true },
      );
      await s.site(`/auth/close?token=${encodeURIComponent(ben.session)}`);
      now = await h.stats();
      assert.equal(standin(now), standin(before));
      assert.equal(now.stories.shown, before.stories.shown);
      assert.equal(now.stories.stories, before.stories.stories);
      assert.equal(now.stories.series, before.stories.series);
      assert.deepEqual(refused(s.server), []);
    });

    void test("the routes are limited, even for the maintainer", async () => {
      // MCP_LIMIT's 300 a minute, under a key of the routes' own: one
      // past it, in one of the limiter's minutes.
      const answers = await inOneWindow(() =>
        Promise.all(
          Array.from({ length: 301 }, async () => {
            const r = await s.fetch(`${MCP}/review/stats`, {
              headers: { authorization: `Bearer ${TOKEN}` },
            });
            return { status: r.status, text: await r.text() };
          }),
        ),
      );
      const limited = answers.filter((a) => a.status === 429);
      assert.ok(limited.length > 0, "a 429 past 300 requests");
      for (const a of limited) {
        assert.match(a.text, /wait a minute/);
      }
      for (const a of answers.filter((a) => a.status !== 429)) {
        assert.equal(a.status, 200, a.text);
      }
    });
  },
);

void suite(
  "the backfill counts what the census never heard of",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    const h = harness(() => s);

    before(async () => {
      s = await stack({
        mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN, VIZMODE_TEST_CENSUS: "later" },
        authVars: { VIZMODE_TEST_CENSUS: "later" },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("before the backfill, the census holds nothing but what is indexed; after it, exactly what is there", async () => {
      const cy = await h.signedIn("cy.census@example.com");
      const dee = await h.signedIn("dee.census@example.com");
      const series = await h.stories<SeriesOutcome>(
        "createSeries",
        cy.personId,
        { title: "Cy's one", stories: [cy.story] },
      );
      assert.ok(series.ok, JSON.stringify(series));
      const shared = (await h.stories<Outcome>(
        "share",
        dee.personId,
        dee.story,
      )) as { ok: boolean };
      assert.ok(shared.ok);

      const untold = await h.stats();
      assert.deepEqual(untold.people.personal, {});
      assert.equal(untold.stories.stories, 0);
      assert.equal(untold.stories.shown, 0);
      assert.equal(untold.stories.series, 0);
      assert.deepEqual(untold.people.months[0]!.used, {});
      // What the PublicDomain indexes is exact all along.
      assert.equal(untold.stories.shared, 1);

      const refusedRun = await h.review("stats", "backfill");
      assert.equal(refusedRun.code, 2);
      assert.match(refusedRun.err, /add --yes/);

      // Each story's usage reaches its person's record a moment after
      // its beat; the backfill, run again, tells whatever came since.
      let now = untold;
      for (let i = 0; i < 20; i++) {
        const run = await h.review("stats", "backfill", "--yes");
        assert.equal(run.code, 0, run.err);
        assert.match(run.out, /^people: \d+ records, \d+ told/m);
        assert.match(run.out, /^studios: \d+ records, \d+ told/m);
        now = await h.stats();
        if ((now.people.months[0]!.used["story"] ?? 0) >= 2) {
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.deepEqual(now.people.personal, { standin: 2 });
      assert.equal(now.people.personalNew7, 2);
      assert.equal(now.people.months[0]!.used["story"], 2);
      assert.equal(now.stories.shown, 2);
      assert.equal(now.stories.shownNew30, 2);
      assert.ok(now.stories.stories >= 2);
      assert.equal(now.stories.series, 1);
      assert.equal(now.stories.placed, 1);
      assert.equal(now.stories.shared, 1);
      assert.ok(now.people.backfilledAt !== null);
      assert.ok(now.stories.backfilledAt !== null);

      // Run again, it finds nothing to tell, and changes nothing.
      const again = await h.review("stats", "backfill", "--yes");
      assert.equal(again.code, 0, again.err);
      assert.match(again.out, /^people: \d+ records, 0 told/m);
      assert.match(again.out, /^studios: \d+ records, 0 told/m);
      const after = await h.stats();
      assert.deepEqual(
        { ...after, at: "" },
        {
          ...now,
          at: "",
          people: { ...now.people, backfilledAt: after.people.backfilledAt },
          stories: {
            ...now.stories,
            backfilledAt: after.stories.backfilledAt,
          },
        },
      );

      const text = await h.review("stats", "--active");
      assert.equal(text.code, 0, text.err);
      assert.doesNotMatch(text.out, /≥/);
      assert.match(
        text.out,
        /^Accounts +2 \(0 Google, 0 GitHub, 2 stand-in, 0 work\)/m,
      );
      assert.match(text.out, /^Active +2 of 2 people in the last 7 days$/m);
      const json = await h.review("stats", "--active", "--json");
      const active = (JSON.parse(json.out) as { active: unknown }).active;
      assert.deepEqual(active, { people: 2, active: 2, failed: 0 });
      assert.deepEqual(
        names(
          [json.out, text.out, again.out],
          cy.personId,
          dee.personId,
          cy.email,
          dee.email,
          cy.story,
          dee.story,
        ),
        [],
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a batch names at most a hundred objects, each an object's id", async () => {
      const post = (body: unknown) =>
        s.fetch(`${MCP}/review/stats/backfill`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${TOKEN}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        });
      for (const body of [
        { family: "people", objects: ["../x"] },
        { family: "everyone", objects: [] },
        { family: "studios", objects: Array(101).fill("a".repeat(64)) },
        { done: "everyone" },
        [],
      ]) {
        const r = await post(body);
        assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
      }
      // An id of no object of the namespace fails alone, by count.
      const r = await post({ family: "studios", objects: ["f".repeat(64)] });
      assert.equal(r.status, 200);
      const v = (await r.json()) as { asked: number; failed: number };
      assert.equal(v.asked, 1);
      assert.equal(v.failed, 1);
    });

    void test("where nothing lists the objects, the backfill says so and does nothing", async () => {
      let err = "";
      const code = await runReview(["stats", "backfill", "--yes"], {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: () => undefined,
        err: (t) => (err += t),
      });
      assert.equal(code, 1);
      assert.match(err, /a local stack has none of/);
    });
  },
);

void suite(
  "the census follows the clean-up and an account's retried last sweep",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    const h = harness(() => s);

    before(async () => {
      // A second's idleness instead of a day's, fifteen seconds instead
      // of thirty days' for a draft, and a last sweep that fails once and
      // is tried again a moment later instead of a minute. The draft's
      // must outlast the count read just after it is drafted: at three
      // seconds a loaded computer's clean-up deleted it first.
      s = await stack({
        mcpVars: {
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_EMPTY_IDLE_MS: "1000",
          VIZMODE_DRAFT_IDLE_MS: "15000",
          VIZMODE_TEST_FAULTS: "last-sweep:1",
          VIZMODE_CLOSE_RETRY_MS: "300",
        },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("a draft never shown leaves the counts when the clean-up deletes it", async () => {
      const before = await h.stats();
      const eve = await h.signedIn("eve.census@example.com");
      const made = await call(eve.client, "scene_new", {});
      assert.equal(made.isError, false, made.text);
      const drafted = await call(eve.client, "scene_beat", {
        session: sessionOf(made.text),
        draft: true,
        library: { Ring: RING },
        script: [
          { say: "Three rings." },
          { add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } } },
        ],
      });
      assert.equal(drafted.isError, false, drafted.text);
      const counted = await h.stats();
      assert.ok(counted.stories.stories >= before.stories.stories + 2);
      assert.equal(counted.stories.shown, before.stories.shown + 1);
      // Past fifteen idle seconds, the clean-up deletes the draft (and any
      // empty explainer), and the studio tells the census.
      const now = await h.until(
        (x) => x.stories.stories === before.stories.stories + 1,
        "the draft's deletion",
      );
      assert.equal(now.stories.shown, before.stories.shown + 1);
      await eve.client.close();
    });

    void test("an account whose last sweep failed leaves the counts when its retry finishes", async () => {
      const before = await h.stats();
      const mo = await h.signedIn("mo.census@example.com");
      assert.deepEqual(
        await h.stories<Deletion>("deleteAccount", mo.personId),
        { ok: true },
      );
      // An assistant makes something in the moment before the sign-in
      // goes, which only the last sweep finds.
      const late = await call(mo.client, "scene_beat", {
        script: [
          { say: "Made as the account went." },
          { add: { id: "a", use: "Dot", props: {} } },
        ],
      });
      assert.equal(late.isError, false, late.text);
      assert.equal((await h.stats()).stories.shown, before.stories.shown + 1);
      const closed = await s.site(
        `/auth/close?token=${encodeURIComponent(mo.session)}`,
      );
      assert.equal(await closed.json(), true);
      // The last sweep fails, and the studio's alarm finishes it.
      const last = await h.stories<Deletion>(
        "deleteAccount",
        mo.personId,
        true,
      );
      assert.equal(last.ok, false);
      const now = await h.until(
        (x) =>
          x.stories.shown === before.stories.shown &&
          x.stories.stories === before.stories.stories,
        "the retried last sweep",
      );
      assert.deepEqual(now.people.personal, before.people.personal);
      await mo.client.close();
      assert.deepEqual(refused(s.server), []);
    });
  },
);
