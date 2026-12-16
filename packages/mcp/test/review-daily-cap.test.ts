/**
 * A submission past its person's daily reviews, end to end in workerd
 * with the review agent's fixture deciding in auto mode: the agent
 * reviews one of a person's submissions a day here
 * (REVIEW_DAILY_PER_PERSON). Past the cap, a submission stays in review
 * while its review waits for the person's next day, and is then
 * reviewed as any other; one withdrawn while it waits is never
 * reviewed. The monthly ceiling still holds a submission for the
 * maintainer at once.
 *
 * The days are counted on a clock the test moves (setReviewClock): it
 * holds the day while it publishes, however slowly a loaded computer
 * runs, then turns it, and wakes the reviews waiting for the turn as
 * the wall clock's turn would (verdict.ts's DAY_TURNED).
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import type { SubmissionPage, VerdictRecord } from "../scripts/review.ts";
import { runReview } from "../scripts/review.ts";
import { DAY_TURNED, instanceIdOf } from "../src/verdict/verdict.ts";
import { narrated, recordNarration, replay, seed } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  afterPrepared,
  built,
  call,
  person,
  refused,
  setReviewClock,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-daily-cap-0123456789abcd";

const DAY_MS = 24 * 60 * 60 * 1000;

const SAID = "One dot sits alone, and a word sits above it.";

/** A one-beat story whose screen says `marker`, voiced from the recording. */
function storyWith(marker: string): Record<string, unknown>[] {
  return [
    {
      story: {
        title: marker,
        description: "A test of the review agent's daily cap.",
        category: "math",
      },
      script: [
        { say: SAID },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
        {
          add: {
            id: "word",
            use: "Text",
            props: { text: marker },
            place: { at: "top", margin: 0.5 },
          },
        },
      ],
    },
  ];
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The review Workflow's binding, as much of it as this test reads: the
 * tests' project leaves Workers' types out (r2-bucket.d.ts).
 */
interface Workflow {
  get(id: string): Promise<{
    status(): Promise<{ readonly status: string; readonly output?: unknown }>;
    sendEvent(event: { type: string; payload?: unknown }): Promise<void>;
  }>;
}

void suite(
  "a submission past its person's daily reviews",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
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
      assert.equal(code, 0, err);
      return out;
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    /** Someone signed in, with a story of their own for each marker. */
    const author = async (email: string, markers: readonly string[]) => {
      const p = await person(s, email, true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      await viewPage(
        p.browser,
        `/s/${/^session: ([\w-]+)$/m.exec(first)![1]!}`,
      );
      const id = p.browser.cookie(MCP, "__Host-vizmode-viewer")!.split(".")[0]!;
      const ids: string[] = [];
      for (const m of markers) {
        const story = await replay(p.client, storyWith(m));
        await narrated(p.browser, story);
        ids.push(story);
      }
      return { ...p, id, ids };
    };
    /** A story's submission, in whatever state. */
    const submissionOf = async (storyId: string) => {
      for (const state of ["in-review", "published", "held", "declined"]) {
        const page = JSON.parse(
          await review("list", "--state", state, "--json"),
        ) as SubmissionPage;
        const sub = page.submissions.find((x) => x.storyId === storyId);
        if (sub !== undefined) {
          return sub;
        }
      }
      return assert.fail(`${storyId} was submitted`);
    };
    const galleryIdOf = async (storyId: string) =>
      (await submissionOf(storyId)).galleryId;
    const workflow = async () =>
      (
        await s.server
          .getWorker<{ REVIEW_WORKFLOW: Workflow }>("vizmode-mcp")
          .getEnv()
      ).REVIEW_WORKFLOW;
    /** The review of a submission as it was made: its Workflow instance. */
    const reviewOf = async (sub: { galleryId: string; revision: string }) => {
      const id = instanceIdOf(sub.galleryId, sub.revision);
      const flows = await workflow();
      // Made by the PublicDomain's sweep, a moment after submitting.
      for (let i = 0; i < 300; i++) {
        try {
          return await flows.get(id);
        } catch {
          await pause(100);
        }
      }
      return assert.fail(`${id} was never made`);
    };
    /**
     * Tells a review waiting for its person's next day that the day has
     * turned, as the wall clock's turn would; one that has ended already
     * needs no telling.
     */
    const dayTurned = async (sub: { galleryId: string; revision: string }) => {
      const instance = await reviewOf(sub);
      try {
        await instance.sendEvent({ type: DAY_TURNED });
      } catch (err) {
        assert.equal((await instance.status()).status, "complete", String(err));
      }
    };
    const verdicts = async (gid: string) => {
      const r = await s.fetch(`${MCP}/review/submissions/${gid}/verdicts`, {
        headers: { authorization: `Bearer ${TOKEN}` },
      });
      assert.equal(r.status, 200);
      return ((await r.json()) as { verdicts: VerdictRecord[] }).verdicts;
    };

    before(async () => {
      const recorded = await recordNarration(storyWith("Recorded"));
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_REVIEWER: "fixture",
          VIZMODE_REVIEW_RETRY_MS: "100",
          REVIEW_DAILY_PER_PERSON: "1",
        },
      });
      await seed(s, recorded);
      await review("agent", "mode", "auto", "--yes");
    });

    after(async () => {
      await s?.server.close();
    });

    void test("past the cap it stays in review, then is reviewed as the day turns; one withdrawn while it waits never is", async () => {
      const dee = await author("dee@example.com", [
        "The first of the day",
        "Past the cap",
        "Withdrawn while waiting",
      ]);
      const [first, past, withdrawn] = dee.ids as [string, string, string];
      const state = async (id: string) =>
        (await stories<MyStory>("myStory", dee.id, id)).publication?.state ??
        null;
      try {
        // Noon of the day, held there until the test turns it.
        const noon = (Math.floor(Date.now() / DAY_MS) + 0.5) * DAY_MS;
        await setReviewClock(s, noon);
        // The day's one review.
        ok(await stories("publish", dee.id, first, LICENSED));
        for (let i = 0; i < 200 && (await state(first)) !== "published"; i++) {
          await pause(100);
        }
        assert.equal(await state(first), "published");
        // Two more the same day: past the cap, each waits in review.
        ok(await stories("publish", dee.id, past, LICENSED));
        ok(await stories("publish", dee.id, withdrawn, LICENSED));
        const pastSub = await submissionOf(past);
        const withdrawnSub = await submissionOf(withdrawn);
        const pastGid = pastSub.galleryId;
        const withdrawnGid = withdrawnSub.galleryId;
        await pause(3000);
        assert.equal(await state(past), "in-review");
        assert.equal(await state(withdrawn), "in-review");
        assert.deepEqual(await verdicts(pastGid), [], "not held, not asked");
        assert.deepEqual(await verdicts(withdrawnGid), []);

        // One is withdrawn while its review waits.
        ok(await stories("unpublish", dee.id, withdrawn));
        assert.equal(await state(withdrawn), null);

        // As the day turns, the other is reviewed, and approved: on the
        // next day, of whose one review the withdrawn one took none.
        await setReviewClock(s, noon + DAY_MS);
        await dayTurned(pastSub);
        await dayTurned(withdrawnSub);
        for (let i = 0; i < 600 && (await state(past)) === "in-review"; i++) {
          await pause(100);
        }
        assert.equal(await state(past), "published");
        const v = await verdicts(pastGid);
        assert.deepEqual(
          v.map((x) => `${x.source} ${x.decision} ${x.failure}`),
          ["agent approve null"],
        );

        // The withdrawn one's review woke, found it out of review, and
        // ended without asking.
        const instance = await reviewOf(withdrawnSub);
        let ended = await instance.status();
        for (let i = 0; i < 100 && ended.status !== "complete"; i++) {
          await pause(100);
          ended = await instance.status();
        }
        assert.equal(ended.status, "complete");
        assert.equal(ended.output, "no longer in review at this revision");
        assert.deepEqual(await verdicts(withdrawnGid), []);
        assert.equal(await state(withdrawn), null);
        const { spend } = JSON.parse(await review("agent", "--json")) as {
          spend: { reservedMicros: number; reviews: number };
        };
        assert.equal(spend.reservedMicros, 0, "nothing left reserved");
        assert.equal(spend.reviews, 2, "two reviews asked, not three");
        assert.deepEqual(refused(s.server), []);
      } finally {
        await setReviewClock(s, null);
        await dee.client.close();
      }
    });

    void test("with the ceiling spent, a submission is held at once, not waited on", async () => {
      const eve = await author("eve@example.com", ["Over the ceiling"]);
      const [id] = eve.ids as [string];
      try {
        await review("agent", "ceiling", "0", "--yes");
        ok(await stories("publish", eve.id, id, LICENSED));
        const gid = await galleryIdOf(id);
        let v: VerdictRecord[] = [];
        for (let i = 0; i < 200 && v.length === 0; i++) {
          v = await verdicts(gid);
          await pause(100);
        }
        assert.equal(v.length, 1);
        assert.equal(v[0]!.failure, "over-budget");
        assert.equal(v[0]!.error, "not asked: ceiling");
        assert.equal(v[0]!.costMicros, 0);
        assert.equal(
          (await stories<MyStory>("myStory", eve.id, id)).publication?.state,
          "held",
        );
      } finally {
        await review("agent", "ceiling", "25", "--yes");
        await eve.client.close();
      }
    });
  },
);
