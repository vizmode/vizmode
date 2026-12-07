/**
 * Votes, views and the gallery's ranking (#143), end to end in workerd,
 * through SiteRpc as the site binds it. Most of it is attack: a vote on
 * one's own story, on a private one, on one that does not exist; votes
 * and views replayed; a person voting past their limit; another Worker
 * calling; a robot watching; and an author's account deleted, whose
 * votes leave everyone's totals.
 *
 * The gallery is ranked again, and views counted, by the PublicDomain's
 * alarm, every VIZMODE_RANK_EVERY_MS here rather than five minutes.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type {
  GalleryPage,
  MyStory,
  Outcome,
  StoryView,
  VoteOutcome,
} from "@vizmode/site/contract";
import { runReview } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  built,
  call,
  person,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";

/** The maintainer's token, as the Worker's secret holds it. */
const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A dot that people vote on",
      description: "A test of votes, views and the gallery's order.",
      category: "math",
    },
    script: [
      { say: "One dot sits alone in the middle." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "votes, views and the gallery's order",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let eve: Person;
    let bob: Person;
    /** Ada's story, shared and published, and its page and gallery ids. */
    let story: { id: string; page: string; gallery: string };

    /** A story service call, as the site makes it. */
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const vote = (personId: string, page: string, v: unknown) =>
      stories<VoteOutcome>("vote", personId, page, v);
    const view = (
      page: string,
      address: string,
      agent = CHROME,
      by = null as string | null,
    ) => stories<null>("view", page, { address, agent }, by);
    const tally = async () =>
      (await stories<MyStory>("myStory", ada.id, story.id)).tally;
    /** Waits for the alarm to count what came in, as `done` says. */
    const settled = async (done: () => Promise<boolean>, what: string) => {
      for (let i = 0; i < 60; i++) {
        if (await done()) {
          return;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      assert.fail(`waited for ${what}`);
    };
    const review = async (...argv: string[]) => {
      let out = "";
      let err = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (err += t),
      });
      return { code, out, err };
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      const id = token.split(".")[0]!;
      assert.match(id, /^[0-9a-f]{32}$/);
      return { ...p, id };
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    /** A story of Ada's: shared, and published if asked. */
    const told = async (publish: boolean) => {
      const id = await replay(ada.client, STEPS);
      await narrated(ada.browser, id);
      const page = ok(await stories("share", ada.id, id)).page;
      if (!publish) {
        return { id, page, gallery: "" };
      }
      ok(await stories("publish", ada.id, id, LICENSED));
      const waiting = await review("list", "--json");
      const gallery = (
        JSON.parse(waiting.out) as {
          submissions: { storyId: string; galleryId: string }[];
        }
      ).submissions.find((x) => x.storyId === id)!.galleryId;
      assert.equal((await review("approve", gallery, "--yes")).code, 0);
      return { id, page, gallery };
    };

    before(async () => {
      const recorded = await recordNarration(STEPS);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_RANK_EVERY_MS: "300",
        },
      });
      await seed(s, recorded);
      ada = await signedIn("ada@example.com");
      eve = await signedIn("eve@example.com");
      bob = await signedIn("bob@example.com");
      story = await told(true);
    });

    after(async () => {
      for (const p of [ada, eve, bob]) {
        await p?.client.close();
      }
      await s?.server.close();
    });

    void test("a person votes once on a story, changes it, and takes it back; its author alone sees the totals", async () => {
      assert.deepEqual(await vote(eve.id, story.page, "up"), {
        ok: true,
        vote: "up",
      });
      assert.deepEqual(await tally(), { up: 1, down: 0, views: 0 });
      // Replayed, it is still one vote.
      for (let i = 0; i < 5; i++) {
        assert.deepEqual(await vote(eve.id, story.page, "up"), {
          ok: true,
          vote: "up",
        });
      }
      assert.deepEqual(await tally(), { up: 1, down: 0, views: 0 });
      // Their page shows them their vote, and nobody else's.
      const theirs = await stories<StoryView>("story", story.page, eve.id);
      assert.equal(theirs.access, "published");
      assert.equal(theirs.access === "published" && theirs.vote, "up");
      const bobs = await stories<StoryView>("story", story.page, bob.id);
      assert.equal(bobs.access === "published" && bobs.vote, null);
      const anyone = await stories<StoryView>("story", story.page, null);
      assert.equal(anyone.access === "published" && anyone.vote, null);

      assert.deepEqual(await vote(bob.id, story.page, "down"), {
        ok: true,
        vote: "down",
      });
      assert.deepEqual(await vote(eve.id, story.page, "down"), {
        ok: true,
        vote: "down",
      });
      assert.deepEqual(await tally(), { up: 0, down: 2, views: 0 });
      assert.deepEqual(await vote(eve.id, story.page, null), {
        ok: true,
        vote: null,
      });
      assert.deepEqual(await tally(), { up: 0, down: 1, views: 0 });

      // No public answer carries a vote's count, or who cast it.
      for (const said of [
        JSON.stringify(await stories("galleryStory", story.gallery)),
        JSON.stringify(await stories("listGallery", {})),
        JSON.stringify(anyone),
      ]) {
        assert.doesNotMatch(said, /"up"|"down"|"tally"|"vote":"/);
        assert.ok(!said.includes(eve.id) && !said.includes(bob.id));
      }
    });

    void test("never on one's own story", async () => {
      const own = await vote(ada.id, story.page, "up");
      assert.equal(own.ok, false);
      assert.match(JSON.stringify(own), /yours/);
      const mine = await stories<StoryView>("story", story.page, ada.id);
      assert.equal(mine.access, "owner");
    });

    void test("never on a story one may not see, which is refused as one that does not exist", async () => {
      const hidden = await told(false);
      ok(await stories("unshare", ada.id, hidden.id));
      const refused = await vote(eve.id, hidden.page, "up");
      const missing = await vote(eve.id, "A".repeat(22), "up");
      const garbage = await vote(eve.id, "../../etc", "up");
      assert.equal(refused.ok, false);
      assert.deepEqual(refused, missing);
      assert.deepEqual(refused, garbage);
      // Its story id, which its author's assistant shows, is no page.
      assert.deepEqual(await vote(eve.id, hidden.id, "up"), missing);
      // Shared by link, it may be voted on, and is not in the gallery.
      ok(await stories("share", ada.id, hidden.id));
      assert.deepEqual(await vote(eve.id, hidden.page, "up"), {
        ok: true,
        vote: "up",
      });
      const t = (await stories<MyStory>("myStory", ada.id, hidden.id)).tally;
      assert.equal(t.up, 1);
    });

    void test("only a vote: no other value, and no person but a real one", async () => {
      for (const bad of ["sideways", 1, true, { vote: "up" }, "UP"]) {
        const r = await vote(eve.id, story.page, bad);
        assert.equal(r.ok, false, JSON.stringify(bad));
      }
      for (const bad of ["../x", "A".repeat(32), ""]) {
        const r = await s.site("/stories/vote", {
          method: "POST",
          body: JSON.stringify([bad, story.page, "up"]),
        });
        assert.equal(r.status, 403, `a person id: ${bad}`);
      }
    });

    void test("only the site may call: another Worker can neither vote nor count a view", async () => {
      for (const [method, args] of [
        ["vote", [eve.id, story.page, "up"]],
        [
          "view",
          [story.page, { address: "198.51.100.9", agent: CHROME }, null],
        ],
      ] as const) {
        const r = await s.site(`/stranger-stories/${method}`, {
          method: "POST",
          body: JSON.stringify(args),
        });
        assert.equal(r.status, 403, method);
        assert.match(await r.text(), /not a caller/);
      }
    });

    void test("votes are limited per person, in their own object", async () => {
      const mallory = await signedIn("mallory@example.com");
      try {
        let refused: VoteOutcome | undefined;
        // Each a change, so each is a vote cast: the limit is 120 an hour.
        for (let i = 0; i < 125 && refused === undefined; i++) {
          const r = await vote(
            mallory.id,
            story.page,
            i % 2 === 0 ? "up" : "down",
          );
          if (!r.ok) {
            refused = r;
            assert.ok(i >= 120, `refused after ${i}`);
          }
        }
        assert.ok(refused !== undefined && !refused.ok);
        assert.match(refused.problems.join(" "), /120 times in the last hour/);
        // Asking for the vote they already have costs nothing, and works.
        const current = await stories<StoryView>(
          "story",
          story.page,
          mallory.id,
        );
        const held = current.access === "published" ? current.vote : null;
        assert.deepEqual(await vote(mallory.id, story.page, held), {
          ok: true,
          vote: held,
        });
        // And another person is not limited by them.
        assert.equal((await vote(bob.id, story.page, "up")).ok, true);
      } finally {
        await mallory.client.close();
      }
    });

    void test("a view counts once per browser a day, never its author's, a robot's, or a private story's", async () => {
      const before = (await tally()).views;
      for (let i = 0; i < 4; i++) {
        await view(story.page, "203.0.113.7");
      }
      await view(story.page, "203.0.113.8");
      await view(story.page, "203.0.113.8", CHROME, ada.id);
      await view(story.page, "203.0.113.9", CHROME, ada.id);
      await view(story.page, "203.0.113.10", "Googlebot/2.1");
      await view(story.page, "203.0.113.11", "");
      await view("A".repeat(22), "203.0.113.12");
      await settled(
        async () => (await tally()).views >= before + 2,
        "two views",
      );
      // Counted in a batch: give a stray third the chance to show.
      await new Promise((r) => setTimeout(r, 1500));
      assert.equal((await tally()).views, before + 2);

      const card = await stories<{ views: number }>(
        "galleryStory",
        story.gallery,
      );
      assert.equal(card.views, before + 2, "the gallery shows its views");

      const hidden = await told(false);
      ok(await stories("unshare", ada.id, hidden.id));
      await view(hidden.page, "203.0.113.13");
      await new Promise((r) => setTimeout(r, 1500));
      assert.equal(
        (await stories<MyStory>("myStory", ada.id, hidden.id)).tally.views,
        0,
      );
    });

    void test("the gallery's order moves with votes, a snapshot at a time", async () => {
      const second = await told(true);
      const order = async (sort?: string) =>
        (
          await stories<GalleryPage>(
            "listGallery",
            sort === undefined ? {} : { sort },
          )
        ).stories.map((g) => g.id);
      // Newest first by publishing; Popular puts the newer first too
      // while it has more of nothing.
      assert.equal((await order("newest"))[0], second.gallery);
      // Three people like the older one: within moments it leads Top
      // and Popular, and Newest is as it was.
      for (const p of [eve, bob]) {
        await vote(p.id, story.page, "up");
      }
      await settled(
        async () => (await order("top"))[0] === story.gallery,
        "Top to follow the votes",
      );
      await settled(
        async () => (await order())[0] === story.gallery,
        "Popular to follow the votes",
      );
      assert.equal((await order("newest"))[0], second.gallery);
      assert.equal(
        (await order("toString"))[0],
        story.gallery,
        "an unknown sort is Popular",
      );

      // Opinion turns, with no story joining: the alarm ranks again,
      // and only then does the order change.
      for (const p of [eve, bob]) {
        await vote(p.id, story.page, "down");
        await vote(p.id, second.page, "up");
      }
      await settled(
        async () => (await order("top"))[0] === second.gallery,
        "the alarm to rank again",
      );
      assert.equal((await order())[0], second.gallery);
    });

    void test("deleting an account takes its votes from every story's totals", async () => {
      const carol = await signedIn("carol@example.com");
      await vote(carol.id, story.page, "down");
      const withCarol = await tally();
      assert.deepEqual(await stories("deleteAccount", carol.id), { ok: true });
      await carol.client.close();
      const without = await tally();
      assert.equal(without.down, withCarol.down - 1);
      assert.equal(without.up, withCarol.up);
    });

    void test("deleting a story takes its page, and every vote on it, with it", async () => {
      const doomed = await told(true);
      await vote(eve.id, doomed.page, "up");
      assert.deepEqual(await stories("deleteStory", ada.id, doomed.id), {
        ok: true,
      });
      const after = await vote(eve.id, doomed.page, "up");
      assert.equal(after.ok, false);
      assert.equal(await stories("story", doomed.page, eve.id), null);
      const gallery = await stories<GalleryPage>("listGallery", {});
      assert.ok(!gallery.stories.some((g) => g.id === doomed.gallery));
    });
  },
);
