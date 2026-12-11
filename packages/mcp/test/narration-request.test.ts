/**
 * Narration on request, hosted (notebooks/costs.md, 2026-12-11): only
 * new beats spend voice minutes on their own.
 *
 * - With "Narrate new beats" off (the person's own, in vizmode-auth),
 *   a beat's lines are captions only, kept so ("off"), nothing is
 *   spent, and the readout says so once.
 * - The owner's request from their view (scene_view_narrate) voices
 *   them whatever the switch says, spends once however often asked,
 *   and through the sandbox endpoint voices nothing.
 * - Lines left for want of minutes are not voiced when minutes come
 *   back, as the story is opened and played: only when asked.
 *
 * The voice is made in the Worker (the test voice), since the network
 * guard lets nothing reach ElevenLabs. Needs `pnpm build`.
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { speechCharacters } from "@vizmode/core";
import type { CreditsView } from "@vizmode/site/billing";
import type { Stack } from "./stack.ts";
import {
  MCP,
  UNVOICED_URL,
  built,
  call,
  person,
  refused,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const LINES = [
  "A ribosome sits on a copy of a gene.",
  "It reads the copy three letters at a time.",
];
const COST = LINES.reduce((n, l) => n + speechCharacters(l), 0);

/** The story's narration, as its owner's view is told. */
interface Told {
  readonly speaks: boolean;
  readonly missing: number;
  readonly why: Record<string, number>;
  readonly narrating?: { done: number; total: number };
}

/** Reads `read` until `ok` holds of it, for up to `ms`. */
async function until<T>(
  read: () => Promise<T>,
  ok: (t: T) => boolean,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last = await read();
  while (!ok(last) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 150));
    last = await read();
  }
  return last;
}

void suite(
  "narration on request, hosted",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_TEST_FAULTS: "test-voice",
          VIZMODE_REVIEW_TOKEN: TOKEN,
        },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    /** A method of the site's services, as the site calls it. */
    async function site<T>(method: string, ...args: unknown[]): Promise<T> {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${await r.clone().text()}`);
      return (await r.json()) as T;
    }

    /** A person through `endpoint`, with their id, and a story begun. */
    async function begin(email: string, endpoint?: URL) {
      const p = await person(s, email, true, "claude-ai", endpoint);
      const shown = await call(p.client, "scene_show");
      const story = shown.structured?.["session"] as string;
      const told = async (): Promise<Told> =>
        (
          await call(p.client, "scene_view_state", {
            session: story,
            known: "",
          })
        ).structured?.["voice"] as Told;
      return { p, story, told };
    }

    /** The person's id, once their viewer page has signed them in. */
    async function idOf(
      p: Awaited<ReturnType<typeof person>>,
      story: string,
    ): Promise<string> {
      await viewPage(p.browser, `/s/${story}`);
      return (p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
        ".",
      )[0]!;
    }

    void test("narration off: captions only, nothing spent, said once; asked by hand, narrated and spent once", async () => {
      const { p, story, told } = await begin("off@example.com");
      const id = await idOf(p, story);
      const first = await call(p.client, "scene_beat", {
        session: story,
        script: [{ say: "A first beat, narrated as usual." }],
      });
      assert.equal(first.isError, false, first.text);
      const off = await site<CreditsView>("setNarrateNew", id, false);
      assert.equal(off.narrateNew, false);
      const used = (await site<CreditsView>("credits", id)).free.used;
      const r = await call(p.client, "scene_beat", {
        session: story,
        script: LINES.map((say) => ({ say })),
      });
      assert.equal(r.isError, false, r.text);
      assert.match(
        r.text,
        /\nvoice: off: the user turned off "Narrate new beats"/,
      );
      const v = await until(told, (t) => t.missing === 2);
      assert.deepEqual(v.why, { off: 2 });
      // A second beat with narration off: not said again.
      const again = await call(p.client, "scene_beat", {
        session: story,
        script: [{ say: "Another beat, still captions only." }],
      });
      assert.doesNotMatch(again.text, /\nvoice: off:/);
      assert.equal((await site<CreditsView>("credits", id)).free.used, used);
      // Asked twice from the view: narrated, and spent once.
      const [a, b] = await Promise.all([
        call(p.client, "scene_view_narrate", { session: story }),
        call(p.client, "scene_view_narrate", { session: story }),
      ]);
      assert.equal(a.isError, false, a.text);
      assert.equal(b.isError, false, b.text);
      const done = await until(told, (t) => t.missing === 0 && !t.narrating);
      assert.equal(done.missing, 0);
      const spent = await until(
        () => site<CreditsView>("credits", id),
        (c) => c.held === 0 && c.free.used > used,
      );
      assert.equal(
        spent.free.used - used,
        COST + speechCharacters("Another beat, still captions only."),
      );
      await new Promise((r) => setTimeout(r, 1000));
      assert.equal(
        (await site<CreditsView>("credits", id)).free.used,
        spent.free.used,
      );
      await p.client.close();
    });

    void test("the sandbox endpoint keeps its lines as made there, and narrates nothing when asked", async () => {
      const { p, story, told } = await begin(
        "sandbox@example.com",
        UNVOICED_URL,
      );
      const r = await call(p.client, "scene_beat", {
        session: story,
        script: LINES.map((say) => ({ say })),
      });
      assert.equal(r.isError, false, r.text);
      const v = await until(told, (t) => t.missing === 2);
      assert.deepEqual(
        { speaks: v.speaks, why: v.why },
        { speaks: false, why: { sandbox: 2 } },
      );
      const asked = await call(p.client, "scene_view_narrate", {
        session: story,
      });
      assert.equal(asked.isError, false, asked.text);
      await new Promise((r) => setTimeout(r, 1500));
      assert.deepEqual((await told()).why, { sandbox: 2 });
      await p.client.close();
    });

    void test("out of minutes: minutes come back, and opening and playing voice nothing until asked", async () => {
      const { p, story, told } = await begin("out@example.com");
      const id = await idOf(p, story);
      // Spend the month's free minutes, all but a sliver, then a beat
      // past them.
      const before = await site<CreditsView>("credits", id);
      const words = "the ribosome reads each word and adds an amino acid ";
      let long = "";
      while (long.length < before.free.left - 20) {
        long += words;
      }
      long = `${long.slice(0, before.free.left - 21).trimEnd()}.`;
      const spend = await call(p.client, "scene_beat", {
        session: story,
        script: [{ say: long }],
      });
      assert.equal(spend.isError, false, spend.text);
      await until(
        () => site<CreditsView>("credits", id),
        (c) => c.held === 0,
      );
      const r = await call(p.client, "scene_beat", {
        session: story,
        script: LINES.map((say) => ({ say })),
      });
      assert.equal(r.isError, false, r.text);
      const out = await until(told, (t) => t.missing === 2);
      assert.deepEqual(out.why, { out: 2 });
      // Minutes come back.
      const granted = await s.fetch(`${MCP}/review/minutes/${id}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ grant: 30, note: "the test's purchase" }),
      });
      assert.equal(granted.status, 200, await granted.text());
      const was = await site<CreditsView>("credits", id);
      // Opened, in the site's player and Claude's view, and played.
      await viewPage(p.browser, `/s/${story}`);
      await told();
      for (const kind of ["play", "replay"] as const) {
        await call(p.client, "scene_view_event", {
          session: story,
          kind,
          beat: "b2",
        });
      }
      await new Promise((r) => setTimeout(r, 2000));
      assert.deepEqual((await told()).why, { out: 2 });
      const after = await site<CreditsView>("credits", id);
      assert.equal(after.bought, was.bought, "nothing spent");
      // Asked: narrated.
      await call(p.client, "scene_view_narrate", { session: story });
      const done = await until(told, (t) => t.missing === 0 && !t.narrating);
      assert.equal(done.missing, 0);
      await p.client.close();
      assert.deepEqual(refused(s.server), []);
    });
  },
);
