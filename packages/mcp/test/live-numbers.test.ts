/**
 * A story's live messages, numbered, hosted (#210): the story's Durable
 * Object sends a turn's word that its voice is on its way before the
 * turn, with storage and RPC awaited between, and a viewer's socket may
 * be accepted between the two. So each message carries the next number
 * of the story's count (viewer-ops.ts's SocketChannel), and the state a
 * viewer reads says the count it holds: a viewer that finds a gap
 * catches up before it acts on what follows (viewer.ts's heardLive).
 * The voice is made in the Worker, behind the network guard, and takes
 * a second and a half a line, so the story is seen while it voices.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { Stack } from "./stack.ts";
import {
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  until,
  viewPage,
  viewer,
} from "./stack.ts";

/** A live message as the tests read it. */
interface Numbered {
  readonly type: string;
  readonly seq?: number;
  readonly lines?: readonly string[];
  readonly entry?: { readonly id: string };
}

/** The state a viewer reads first, as far as these tests read it. */
interface State {
  readonly seq?: number;
  readonly beats: readonly {
    readonly id: string;
    readonly lines: readonly { readonly id: string; readonly audio?: string }[];
  }[];
  readonly speaking?: readonly string[];
}

void suite(
  "a story's live messages, numbered",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_TEST_FAULTS: "test-voice,voice-ms:1500",
        },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("each carries the next number, the state says the count it holds, and a turn's word of its voice comes first", async () => {
      const p = await person(s, "numbers@example.com", true, "claude-ai");
      try {
        const id = sessionOf((await call(p.client, "scene_get")).text);
        await viewPage(p.browser, `/s/${id}`);
        const state = async (): Promise<State> => {
          const r = await p.browser.request(`${MCP}/api/sessions/${id}`);
          assert.equal(r.status, 200);
          return (await r.json()) as State;
        };
        const first = await state();
        assert.equal(typeof first.seq, "number", "the state says its count");
        const v = await viewer(s, p.browser, id);
        const heard = () => v.messages as unknown as readonly Numbered[];

        const committed = await call(p.client, "scene_beat", {
          session: id,
          script: [{ say: "A line said slowly." }],
        });
        assert.equal(committed.isError, false, committed.text);
        // The state holds the beat with its line on its way until its
        // audio is in, never the one without the other.
        const during = await state();
        assert.deepEqual(
          during.beats.map((b) => b.id),
          ["b1"],
        );
        assert.deepEqual(
          during.speaking,
          during.beats[0]!.lines[0]!.audio === undefined ? ["b1/l1"] : [],
        );
        assert.ok(
          (during.seq ?? 0) >= (first.seq ?? 0) + 2,
          "it holds the word and the turn",
        );
        await until(
          () =>
            heard().some((m) => m.type === "speaking" && m.lines?.length === 0),
          "the line voiced, and no longer on its way",
        );

        // Numbered on from the count the first state held, one by one.
        const seqs = heard().map((m) => m.seq);
        assert.deepEqual(
          seqs,
          seqs.map((_, i) => (first.seq ?? 0) + 1 + i),
          JSON.stringify(heard().map((m) => [m.type, m.seq])),
        );
        // The word that b1's line is on its way, then b1.
        const word = heard().findIndex(
          (m) => m.type === "speaking" && m.lines?.includes("b1/l1") === true,
        );
        const turn = heard().findIndex(
          (m) => m.type === "beat" && m.entry?.id === "b1",
        );
        assert.ok(word >= 0 && turn > word, "the word comes first");
        // The state read now holds every message sent.
        const now = await state();
        assert.equal(now.seq, heard().at(-1)!.seq);
        assert.notEqual(now.beats[0]!.lines[0]!.audio, undefined);
        assert.deepEqual(now.speaking, []);

        // The object leaves memory with its sockets open, as it does
        // when no viewer speaks: the count goes on from where it was, for
        // the socket kept and for one opened after.
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "hibernate",
        });
        const kept = heard().length;
        const w = await viewer(s, p.browser, id);
        const again = await call(p.client, "scene_beat", {
          session: id,
          script: [{ say: "Another." }],
        });
        assert.equal(again.isError, false, again.text);
        await until(
          () =>
            w.messages.some((m) => m.type === "beat") &&
            heard()
              .slice(kept)
              .some((m) => m.type === "beat"),
          "the second beat on both sockets",
        );
        const later = w.messages as unknown as readonly Numbered[];
        assert.equal(later[0]!.seq, (now.seq ?? 0) + 1);
        assert.equal(heard()[kept]!.seq, (now.seq ?? 0) + 1);
        v.socket.close();
        w.socket.close();
      } finally {
        await p.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
