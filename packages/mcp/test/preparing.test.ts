/**
 * Submitting to the gallery answers at once, end to end in workerd:
 * the submission is recorded, in review, and its story keeps what
 * review reads (its snapshot) in the background, from its alarm
 * (freeze-ops.ts). Review neither reads nor decides on it until then;
 * a story that changed before it was kept is held, with the reason for
 * its author, who submits it again; and one revision is kept once,
 * however often it is submitted.
 *
 * The Worker's "prepare-waits" fault (cloudflare.ts) leaves each
 * snapshot to the story's alarm's next run for another reason, as a
 * change to the story or its shelf makes, so the test sees the moment
 * before it is kept.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  rowsOf,
  seed,
} from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A lever and its fulcrum",
      description: "Why a long lever lifts a heavy stone.",
      category: "science",
    },
    script: [
      { say: "A stone sits at one end of a plank." },
      { add: { id: "a", use: "Dot", props: { at: [-2, 0] } } },
    ],
  },
  {
    script: [
      { say: "The fulcrum sits close beside it." },
      { add: { id: "b", use: "Dot", props: { at: [-1, 0] } } },
    ],
  },
];

/** A beat its assistant commits while the story is being submitted. */
const EDIT: Record<string, unknown> = {
  script: [
    { say: "Push down on the far end, and the stone rises." },
    { add: { id: "c", use: "Dot", props: { at: [3, 0] } } },
  ],
};

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "submitting answers at once",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let media: R2Bucket;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return (await r.json()) as T;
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
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    const mine = (id: string) => stories<MyStory>("myStory", ada.id, id);
    /** Waits until the story stands as `done` says. */
    const until = async (id: string, done: (m: MyStory) => boolean) => {
      for (let i = 0; i < 300; i++) {
        const m = await mine(id);
        if (done(m)) {
          return m;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.fail(`${id} never stood as asked`);
    };
    /** The story's own rows of what it is to keep. */
    const freezes = (id: string) =>
      rowsOf(s, "StoryDomain", id, "SELECT revision, outcome FROM Freeze");
    /** What R2 keeps of the story's submissions. */
    const kept = async (id: string) =>
      (await media.list({ prefix: `publications/${id}/` })).objects.map(
        (o) => o.key,
      );
    /**
     * Waits until the story's alarm has drawn its poster after its last
     * change, and so has nothing left to run.
     */
    const quiet = async (id: string) => {
      for (let i = 0; i < 300; i++) {
        const rows = await rowsOf(
          s,
          "StoryDomain",
          id,
          "SELECT stale FROM Poster",
        );
        if (rows[0]?.["stale"] === 0) {
          return;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.fail(`${id}'s poster was never drawn`);
    };

    before(async () => {
      const recorded = await recordNarration([...STEPS, EDIT]);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_TEST_FAULTS: "prepare-waits",
        },
      });
      await seed(s, recorded);
      media = (
        await s.server.getWorker<{ media: R2Bucket }>("vizmode-mcp").getEnv()
      ).media;
      const p = await person(s, "ada@example.com", true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      ada = { ...p, id: token.split(".")[0]! };
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("review waits until the story is kept; one changed meanwhile is held, to submit again", async () => {
      const id = await replay(ada.client, STEPS);
      await narrated(ada.browser, id);
      await quiet(id);

      // Submit answers in review, before anything is kept.
      const sent = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(sent.publication?.state, "in-review");
      assert.equal(sent.publication?.prepared, false);
      assert.deepEqual(await kept(id), []);
      // Submitted twice, it is asked for once.
      const twice = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(
        twice.publication?.submittedAt,
        sent.publication?.submittedAt,
      );
      assert.equal((await freezes(id)).length, 1);

      // Review sees it waiting, and can't decide on it yet.
      const listed = await review("list", "--json");
      const waiting = (
        JSON.parse(listed.out) as SubmissionPage
      ).submissions.find((x) => x.storyId === id)!;
      assert.equal(waiting.prepared, false);
      const gid = waiting.galleryId;
      assert.match(
        (await review("list")).out,
        new RegExp(
          `^${gid} .* · being prepared for review: decide in a moment`,
          "m",
        ),
      );
      // Asked to decide now, the review route says to ask again in a
      // moment (409), which the maintainer's script waits out.
      const early = await s.fetch(`${MCP}/review/submissions/${gid}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ decision: "approve" }),
      });
      assert.equal(early.status, 409);
      assert.match(await early.text(), /still being prepared/);

      // Its assistant commits a beat before it is kept: the story no
      // longer shows what was submitted, and it is held, for its author.
      await replay(ada.client, [{ ...EDIT, session: id }]);
      await narrated(ada.browser, id);
      const held = await until(id, (m) => m.publication?.state === "held");
      assert.equal(held.publication?.prepared, false);
      assert.equal(
        held.publication?.reason,
        "The story changed while it was being submitted. Submit it again once your AI has finished.",
      );
      assert.deepEqual(await freezes(id), []);
      assert.deepEqual(await kept(id), []);
      const heldList = await review("list", "--state", "held");
      assert.match(
        heldList.out,
        /could not be prepared: its author submits it again/,
      );
      const refusedApproval = await review("approve", gid, "--yes");
      assert.match(refusedApproval.err, /could not be prepared/);

      // Submitted again, it waits in review anew, under its gallery id,
      // and is kept the next time its story is looked at: here, as its
      // shelf changes, which review never sees.
      const again = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(again.publication?.state, "in-review");
      assert.equal(again.publication?.prepared, false);
      assert.equal(again.publication?.reason, null);
      ok(await stories("setCategory", ada.id, id, "history"));
      const ready = await until(id, (m) => m.publication?.prepared === true);
      assert.equal(ready.publication?.state, "in-review");
      assert.deepEqual(await freezes(id), []);
      const files = await kept(id);
      assert.equal(files.length, 5, files.join(", "));
      assert.ok(files.some((k) => k.endsWith(".content.json")));
      const approved = await review("approve", gid, "--yes");
      assert.equal(approved.code, 0, approved.err);

      // Submitted again unchanged, nothing is asked for or kept again.
      const unchanged = ok(
        await stories("publish", ada.id, id, {
          ...LICENSED,
          category: "history",
        }),
      );
      assert.equal(unchanged.publication?.state, "published");
      assert.deepEqual(await freezes(id), []);
      assert.deepEqual(await kept(id), files);

      // Renamed while published, it goes to review again at once, as a
      // change, kept in the background while the gallery keeps the
      // approved name; the rename itself is what next wakes its story.
      const renamed = await stories<{
        readonly ok: boolean;
        readonly story: MyStory;
        readonly unsent: readonly string[];
      }>("rename", ada.id, id, { title: "A lever, a fulcrum, a stone" });
      assert.ok(renamed.ok, JSON.stringify(renamed));
      assert.deepEqual(renamed.unsent, []);
      assert.equal(renamed.story.publication?.state, "published");
      assert.equal(renamed.story.publication?.change?.state, "in-review");
      assert.equal(renamed.story.publication?.change?.prepared, false);
      const change = await until(
        id,
        (m) => m.publication?.change?.prepared === true,
      );
      assert.equal(change.publication?.change?.state, "in-review");
      assert.deepEqual(await freezes(id), []);
      assert.equal((await kept(id)).length, 10, "the approved and the change");
      assert.deepEqual(refused(s.server), []);
    });
  },
);
