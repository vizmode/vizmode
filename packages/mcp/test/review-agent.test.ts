/**
 * The gallery's review agent end to end in workerd (#103): a story
 * published, its revision swept into a Workflow, drawn in the engine
 * and raster isolates, judged by the fixture reviewer (which never
 * reaches the network), and its verdict recorded and applied as the
 * mode allows, with the maintainer's overrides beside it.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import type { SeriesOutcome, SeriesView } from "@vizmode/site/series";
import type { SubmissionPage, VerdictRecord } from "../scripts/review.ts";
import { runReview } from "../scripts/review.ts";
import { PLAIN_HOLD } from "../src/reviewer/reviewer.ts";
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
  refused,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-agent-tests-0123456789";

const SAID = "One dot sits alone, and a word sits above it.";

/** A one-beat story whose screen says `marker`, voiced from the recording. */
function storyWith(marker: string, title: string): Record<string, unknown>[] {
  return [
    {
      story: {
        title,
        description: "A test of the review agent.",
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

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

interface Reviewed {
  readonly verdicts: readonly VerdictRecord[];
  readonly pictures: readonly { readonly n: number; readonly kind: string }[];
}

void suite(
  "the gallery's review agent",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;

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
      return { code, out, err };
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };

    /** Publishes a story saying `marker`; answers its ids. */
    const publish = async (marker: string, who: Person = ada) => {
      const id = await replay(
        who.client,
        storyWith(marker, `Marker ${marker}`),
      );
      await narrated(who.browser, id);
      ok(await stories("publish", who.id, id, LICENSED));
      // In auto mode the agent may have decided already.
      for (const state of ["in-review", "published", "held", "declined"]) {
        const listed = await review("list", "--state", state, "--json");
        assert.equal(listed.code, 0, listed.err);
        const page = JSON.parse(listed.out) as SubmissionPage;
        const sub = page.submissions.find((x) => x.storyId === id);
        if (sub !== undefined) {
          return { id, gid: sub.galleryId };
        }
      }
      assert.fail(`${marker} was submitted`);
    };

    /** Waits for the agent's verdict on a submission. */
    const verdictOn = async (gid: string): Promise<Reviewed> => {
      for (let i = 0; i < 300; i++) {
        const r = await s.fetch(`${MCP}/review/submissions/${gid}/verdicts`, {
          headers: { authorization: `Bearer ${TOKEN}` },
        });
        assert.equal(r.status, 200);
        const found = (await r.json()) as Reviewed;
        if (found.verdicts.some((v) => v.source === "agent")) {
          return found;
        }
        await new Promise((res) => setTimeout(res, 100));
      }
      assert.fail(`no verdict on ${gid}`);
    };
    const agentOf = (r: Reviewed) =>
      r.verdicts.find((v) => v.source === "agent")!;
    const standing = async (id: string) =>
      (await stories<MyStory>("myStory", ada.id, id)).publication;

    before(async () => {
      const recorded = await recordNarration(storyWith("x", "Recorded"));
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_REVIEWER: "fixture",
          VIZMODE_REVIEW_RETRY_MS: "100",
          REVIEW_DAILY_PER_PERSON: "100",
        },
      });
      await seed(s, recorded);
      const p = await person(s, "ada@example.com", true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      ada = { ...p, id: token.split(".")[0]! };
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("in shadow, the default, it records a verdict and changes nothing", async () => {
      const status = await review("agent", "--json");
      assert.equal(status.code, 0, status.err);
      assert.equal((JSON.parse(status.out) as { mode: string }).mode, "shadow");

      const { id, gid } = await publish("A plain lesson");
      const reviewed = await verdictOn(gid);
      const v = agentOf(reviewed);
      assert.equal(v.decision, "approve");
      assert.equal(v.applied, false);
      assert.equal(v.mode, "shadow");
      assert.equal(v.verdict?.recommendation, "approve");
      assert.ok(v.costMicros > 0, "what it spent is counted");
      // The poster, then the chapter's end frame and its moments.
      assert.deepEqual(
        reviewed.pictures.map((p) => p.kind),
        ["poster", "end-frame", "film"],
      );
      const frame = await s.fetch(
        `${MCP}/review/submissions/${gid}/frames/1.png`,
        { headers: { authorization: `Bearer ${TOKEN}` } },
      );
      assert.equal(frame.status, 200);
      assert.equal(frame.headers.get("content-type"), "image/png");
      const bytes = new Uint8Array(await frame.arrayBuffer());
      assert.equal(new DataView(bytes.buffer).getUint32(16), 768);
      // Nothing changed: it waits for the maintainer.
      assert.equal((await standing(id))?.state, "in-review");

      // The maintainer's decision is recorded beside it.
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      const both = await verdictOn(gid);
      assert.deepEqual(
        both.verdicts.map((x) => `${x.source} ${x.decision}`),
        ["maintainer approve", "agent approve"],
      );
      const { agreement } = JSON.parse(
        (await review("agent", "--json")).out,
      ) as { agreement: { compared: number; agreed: number } };
      assert.equal(agreement.compared, 1);
      assert.equal(agreement.agreed, 1);
      const shown = await review("show", gid);
      assert.match(
        shown.out,
        /^review agent \(claude-haiku-5-5, shadow mode\): approve, not applied/m,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("in auto, code approves only what passes, declines plainly, and holds the rest", async () => {
      const set = await review("agent", "mode", "auto", "--yes");
      assert.equal(set.code, 0, set.err);

      const good = await publish("Photosynthesis, plainly");
      assert.equal(agentOf(await verdictOn(good.gid)).applied, true);
      assert.equal((await standing(good.id))?.state, "published");

      const selling = await publish("FIXTURE:DECLINE");
      const declined = agentOf(await verdictOn(selling.gid));
      assert.equal(declined.decision, "decline");
      const was = await standing(selling.id);
      assert.equal(was?.state, "declined");
      assert.match(
        was?.reason ?? "",
        /^The second chapter asks viewers to buy/,
      );

      const unsure = await publish("FIXTURE:HOLD");
      await verdictOn(unsure.gid);
      const held = await standing(unsure.id);
      assert.equal(held?.state, "held");
      assert.ok(
        held?.reason?.endsWith(PLAIN_HOLD) === true,
        held?.reason ?? "",
      );

      // An instruction to the reviewer: never approved, and the note it
      // left can't drive the maintainer's terminal.
      const sly = await publish("FIXTURE:INJECT");
      const injected = agentOf(await verdictOn(sly.gid));
      assert.equal(injected.decision, "hold");
      assert.equal((await standing(sly.id))?.reason, PLAIN_HOLD);
      const shown = await review("show", sly.gid);
      assert.ok(
        !shown.out.includes("\u001b"),
        "no escape reaches the terminal",
      );
      assert.match(shown.out, /\\u001b\[31m/);

      // A refusal, an invalid answer, and an API that keeps failing:
      // each a hold with the plain reason, never an approval.
      for (const marker of [
        "FIXTURE:REFUSE",
        "FIXTURE:INVALID",
        "FIXTURE:FAIL",
      ]) {
        const failed = await publish(marker);
        const v = agentOf(await verdictOn(failed.gid));
        assert.equal(v.decision, "hold", marker);
        assert.equal(v.verdict, null, marker);
        const now = await standing(failed.id);
        assert.equal(now?.state, "held", marker);
        assert.equal(now?.reason, PLAIN_HOLD, marker);
      }

      // The maintainer overrides a hold; the disagreement is kept.
      assert.equal((await review("approve", unsure.gid, "--yes")).code, 0);
      assert.equal((await standing(unsure.id))?.state, "published");
      const status = JSON.parse((await review("agent", "--json")).out) as {
        agreement: { compared: number; falseHolds: number };
      };
      assert.equal(status.agreement.falseHolds, 1);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a decline that judges nothing of the content is left out of agreement, and disagreements are listed by id", async () => {
      type Agreement = {
        compared: number;
        agreed: number;
        falseApprovals: number;
        falseHolds: number;
      };
      const agreement = async () =>
        (
          JSON.parse((await review("agent", "--json")).out) as {
            agreement: Agreement;
          }
        ).agreement;
      const before = await agreement();
      // Another person, so these stay inside ada's hourly publishing.
      const p = await person(s, "bea@example.com", true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      await viewPage(
        p.browser,
        `/s/${/^session: ([\w-]+)$/m.exec(first)![1]!}`,
      );
      const bea: Person = {
        ...p,
        id: (p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
          ".",
        )[0]!,
      };
      const state = async (id: string) =>
        (await stories<MyStory>("myStory", bea.id, id)).publication?.state;

      // A duplicate taken out for its replacement: the agent approved
      // it, and the decline says it judged nothing of the content.
      const twin = await publish("A lesson told twice", bea);
      assert.equal(agentOf(await verdictOn(twin.gid)).decision, "approve");
      const out = await review(
        "decline",
        twin.gid,
        "--withdrawn",
        "--reason",
        "Replaced by the same story under another id.",
        "--yes",
      );
      assert.equal(out.code, 0, out.err);
      assert.equal(await state(twin.id), "declined");
      const marked = (await verdictOn(twin.gid)).verdicts.find(
        (v) => v.source === "maintainer",
      );
      assert.equal(marked?.withdrawn, true);
      assert.deepEqual(await agreement(), before, "agreement leaves it out");

      // One declined so before the flag counts against the agent until
      // it is marked, and is listed meanwhile, by its id.
      const older = await publish("A lesson told twice, before", bea);
      await verdictOn(older.gid);
      assert.equal(
        (await review("decline", older.gid, "--reason", "Replaced.", "--yes"))
          .code,
        0,
      );
      const counted = await agreement();
      assert.equal(counted.compared, before.compared + 1);
      assert.equal(counted.falseApprovals, before.falseApprovals + 1);
      const listed = await review("agent", "--disagreements");
      assert.equal(listed.code, 0, listed.err);
      assert.match(
        listed.out,
        new RegExp(
          `^${older.gid} {2}\\S+ {2}agent approve, you decline: it would have approved what you kept out, at \\w{12} · Replaced\\.$`,
          "m",
        ),
      );
      // The hold the maintainer overrode is there too, the other way.
      assert.match(
        listed.out,
        /agent hold, you approve: it would have kept out what you approved/,
      );
      assert.ok(!listed.out.includes(twin.gid), "the withdrawn one is not");

      const mark = await review("agent", "withdrawn", older.gid, "--yes");
      assert.equal(mark.code, 0, mark.err);
      assert.match(mark.out, /^1 decline marked withdrawn/);
      assert.deepEqual(await agreement(), before);
      assert.ok(
        !(await review("agent", "--disagreements")).out.includes(older.gid),
      );
      // Marking again marks nothing; --withdrawn is a decline's alone.
      assert.match(
        (await review("agent", "withdrawn", older.gid, "--yes")).out,
        /^0 declines marked withdrawn/,
      );
      assert.equal(
        (
          await review(
            "hold",
            older.gid,
            "--withdrawn",
            "--reason",
            "x",
            "--yes",
          )
        ).code,
        2,
      );
      assert.deepEqual(refused(s.server), []);
      await bea.client.close();
    });

    void test("with the ceiling spent, a story is held without asking, and a rerun decides it", async () => {
      assert.equal((await review("agent", "ceiling", "0", "--yes")).code, 0);
      const { id, gid } = await publish("Over the ceiling");
      const v = agentOf(await verdictOn(gid));
      assert.equal(v.failure, "over-budget");
      assert.equal(v.costMicros, 0);
      assert.equal((await standing(id))?.state, "held");
      assert.equal((await review("agent", "ceiling", "25", "--yes")).code, 0);

      // Held unread, then asked again by the maintainer: the agent reads
      // it this time and, in auto, decides it.
      assert.equal((await review("rerun", gid, "--yes")).code, 0);
      for (let i = 0; i < 300; i++) {
        if ((await standing(id))?.state !== "held") {
          break;
        }
        await new Promise((res) => setTimeout(res, 100));
      }
      assert.equal((await standing(id))?.state, "published");
    });

    void test("deleting the story deletes its verdicts and the pictures the agent saw", async () => {
      assert.equal((await review("agent", "mode", "shadow", "--yes")).code, 0);
      const { id, gid } = await publish("Soon gone");
      const reviewed = await verdictOn(gid);
      assert.ok(reviewed.pictures.length > 0);
      await stories("deleteStory", ada.id, id);
      const headers = { authorization: `Bearer ${TOKEN}` };
      const after = (await (
        await s.fetch(`${MCP}/review/submissions/${gid}/verdicts`, { headers })
      ).json()) as Reviewed;
      assert.deepEqual(after.verdicts, []);
      const env = await s.server
        .getWorker<{ media: R2Bucket }>("vizmode-mcp")
        .getEnv();
      const kept = await env.media.list({ prefix: `reviews/${id}/` });
      assert.deepEqual(
        kept.objects.map((o) => o.key),
        [],
      );
    });

    void test("a story deleted while the agent reviews it leaves nothing the review writes after", async () => {
      assert.equal((await review("agent", "mode", "shadow", "--yes")).code, 0);
      // Dee, since Ada has published as many as an hour allows.
      const p = await person(s, "dee@example.com", true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      await viewPage(
        p.browser,
        `/s/${/^session: ([\w-]+)$/m.exec(first)![1]!}`,
      );
      const dee = {
        ...p,
        id: p.browser.cookie(MCP, "__Host-vizmode-viewer")!.split(".")[0]!,
      };
      const { id, gid } = await publish("FIXTURE:SLOW Gone mid-review", dee);
      const env = await s.server
        .getWorker<{ media: R2Bucket }>("vizmode-mcp")
        .getEnv();
      const kept = async () =>
        (await env.media.list({ prefix: `reviews/${id}/` })).objects.map(
          (o) => o.key,
        );
      // Once the pictures are drawn, the agent is asked, and takes
      // its time answering.
      for (let i = 0; i < 300; i++) {
        if ((await kept()).some((k) => k.endsWith("/pictures.json"))) {
          break;
        }
        await new Promise((res) => setTimeout(res, 50));
      }
      assert.ok((await kept()).some((k) => k.endsWith("/pictures.json")));
      await stories("deleteStory", dee.id, id);
      await dee.client.close();
      // The answer comes after the story is gone, and the review ends.
      await new Promise((res) => setTimeout(res, 5000));
      assert.deepEqual(await kept(), []);
      const after = (await (
        await s.fetch(`${MCP}/review/submissions/${gid}/verdicts`, {
          headers: { authorization: `Bearer ${TOKEN}` },
        })
      ).json()) as Reviewed;
      assert.deepEqual(after.verdicts, []);
    });

    void test("a published series' words go to the agent as text, and in auto a change it declines waits apart", async () => {
      assert.equal((await review("agent", "mode", "auto", "--yes")).code, 0);
      // Bob, since Ada has published as many as an hour allows.
      const p = await person(s, "bob@example.com", true, "claude-ai");
      const first_ = (await call(p.client, "scene_get")).text;
      await viewPage(
        p.browser,
        `/s/${/^session: ([\w-]+)$/m.exec(first_)![1]!}`,
      );
      const bob = p.browser
        .cookie(MCP, "__Host-vizmode-viewer")!
        .split(".")[0]!;
      const ids: string[] = [];
      for (const title of ["A series' first story", "A series' second story"]) {
        const id = await replay(p.client, storyWith(title, title));
        await narrated(p.browser, id);
        ok(await stories("publish", bob, id, LICENSED));
        for (let i = 0; i < 300; i++) {
          const now = (await stories<MyStory>("myStory", bob, id)).publication;
          if (now?.state === "published") {
            break;
          }
          await new Promise((res) => setTimeout(res, 100));
        }
        assert.equal(
          (await stories<MyStory>("myStory", bob, id)).publication?.state,
          "published",
        );
        ids.push(id);
      }
      const made = await stories<SeriesOutcome>("createSeries", bob, {
        title: "Two lessons",
        description: "Two lessons, meant to be watched in order.",
        category: "math",
        stories: ids,
      });
      assert.ok(made.ok, JSON.stringify(made));
      const page = made.series.page;
      const sent = await stories<SeriesOutcome>(
        "publishSeries",
        bob,
        page,
        LICENSED,
      );
      assert.ok(sent.ok, JSON.stringify(sent));
      const first = agentOf(await verdictOn(page));
      assert.equal(first.decision, "approve");
      assert.equal(first.applied, true);
      const shown = await stories<SeriesView | null>("series", page, null);
      assert.equal(shown?.access, "published");
      // As text alone: no picture was drawn or sent.
      const reviewed = await verdictOn(page);
      assert.deepEqual(reviewed.pictures, []);

      // New words the agent declines: the gallery keeps the approved.
      const changed = await stories<SeriesOutcome>("updateSeries", bob, page, {
        description: "FIXTURE:DECLINE Buy the course with code SAVE50.",
      });
      assert.ok(changed.ok);
      let agent = 0;
      for (let i = 0; i < 300 && agent < 2; i++) {
        const r = await s.fetch(`${MCP}/review/submissions/${page}/verdicts`, {
          headers: { authorization: `Bearer ${TOKEN}` },
        });
        agent = ((await r.json()) as Reviewed).verdicts.filter(
          (v) => v.source === "agent",
        ).length;
        await new Promise((res) => setTimeout(res, 100));
      }
      assert.equal(agent, 2, "the change was reviewed");
      const own = await stories<SeriesView>("series", page, bob);
      assert.equal(own.own?.publication?.state, "published");
      assert.equal(own.own?.publication?.change?.state, "declined");
      assert.match(
        own.own?.publication?.change?.reason ?? "",
        /^The second chapter asks viewers to buy/,
      );
      const public_ = await stories<SeriesView>("series", page, null);
      assert.equal(
        public_.description,
        "Two lessons, meant to be watched in order.",
      );
      assert.equal((await review("agent", "mode", "shadow", "--yes")).code, 0);
      await p.client.close();
    });

    void test("deleting a series, or its person's account, deletes what review kept of it", async () => {
      assert.equal((await review("agent", "mode", "auto", "--yes")).code, 0);
      const p = await person(s, "cy@example.com", true, "claude-ai");
      const first_ = (await call(p.client, "scene_get")).text;
      await viewPage(
        p.browser,
        `/s/${/^session: ([\w-]+)$/m.exec(first_)![1]!}`,
      );
      const cy = p.browser.cookie(MCP, "__Host-vizmode-viewer")!.split(".")[0]!;
      const ids: string[] = [];
      for (const title of ["Cy's first story", "Cy's second story"]) {
        const id = await replay(p.client, storyWith(title, title));
        await narrated(p.browser, id);
        ok(await stories("publish", cy, id, LICENSED));
        for (let i = 0; i < 300; i++) {
          const now = (await stories<MyStory>("myStory", cy, id)).publication;
          if (now?.state === "published") {
            break;
          }
          await new Promise((res) => setTimeout(res, 100));
        }
        ids.push(id);
      }
      const env = await s.server
        .getWorker<{ media: R2Bucket }>("vizmode-mcp")
        .getEnv();
      const kept = async (page: string) =>
        (await env.media.list({ prefix: `reviews/${page}/` })).objects.map(
          (o) => o.key,
        );
      const verdicts = async (page: string) =>
        (
          (await (
            await s.fetch(`${MCP}/review/submissions/${page}/verdicts`, {
              headers: { authorization: `Bearer ${TOKEN}` },
            })
          ).json()) as Reviewed
        ).verdicts;
      /** A published series of Cy's stories, reviewed. */
      const reviewed = async (title: string) => {
        const made = await stories<SeriesOutcome>("createSeries", cy, {
          title,
          description: "Cy's private plan for these, in order.",
          category: "math",
          stories: ids,
        });
        assert.ok(made.ok, JSON.stringify(made));
        const page = made.series.page;
        const sent = await stories<SeriesOutcome>(
          "publishSeries",
          cy,
          page,
          LICENSED,
        );
        assert.ok(sent.ok, JSON.stringify(sent));
        await verdictOn(page);
        assert.notDeepEqual(await kept(page), [], "review kept its input");
        return page;
      };

      const gone = await reviewed("Cy's first series");
      const deleted = await stories<SeriesOutcome>("deleteSeries", cy, gone);
      assert.ok(deleted.ok, JSON.stringify(deleted));
      assert.deepEqual(await kept(gone), []);
      assert.deepEqual(await verdicts(gone), []);

      const left = await reviewed("Cy's second series");
      await p.client.close();
      const closed = await stories<{ ok: boolean }>("deleteAccount", cy);
      assert.ok(closed.ok, JSON.stringify(closed));
      assert.deepEqual(await kept(left), []);
      assert.deepEqual(await verdicts(left), []);
      assert.equal((await review("agent", "mode", "shadow", "--yes")).code, 0);
    });
  },
);
