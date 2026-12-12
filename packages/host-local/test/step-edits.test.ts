/**
 * Edits by step, and pictures that never refuse a call (#188), as four
 * test sessions met them: two steps that say the same, told apart by
 * "step"; a step taken out with "remove"; an "old" that matches in two
 * steps, refused naming both; and a misspelled word in a draft's "at",
 * which once discarded the edits sent beside it and now only warns. A
 * commit that sends again the edits its draft already holds is refused
 * saying the draft holds them, and its id alone commits it.
 *
 * Over MCP too, since the tool's schema must carry "step" and "remove"
 * through to the session, and a region outside the frame must reach it
 * rather than fail the call.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { DraftResult, SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-step-edits-");
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let counter = 0;

async function session(): Promise<Session> {
  const id = `e${++counter}`;
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

function drafted(r: DraftResult): string {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  const id = r.draft?.id;
  assert.ok(id !== undefined, "a draft id");
  return id;
}

function errorsOf(r: { ok: boolean; errors?: readonly string[] }): string {
  assert.equal(r.ok, false, "expected a refusal");
  return (r.errors ?? []).join("\n");
}

const dot = (id: string, x: number) => ({
  add: { id, use: "Dot", props: { at: [x, 0] } },
});

/** A bill read twice: steps 3 and 5 say the same. */
const BILL = {
  script: [
    { say: "A bill is read, then read again, then voted on." },
    dot("bill", -2),
    { pulse: "bill", at: "read" },
    dot("vote", 2),
    { pulse: "bill", at: "read" },
  ],
};

const scriptOf = (s: Session, i = 0) => s.record.beats[i]!.beat.script;

void suite("edits by step", () => {
  void test("two steps that say the same are told apart by step, in a draft and a committed beat", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BILL, draft: true }));
    const revised = await s.draft({
      draft: id,
      edits: [{ step: 5, old: '"at": "read"', new: '"at": "voted"' }],
    });
    assert.ok(revised.ok, revised.ok ? "" : revised.errors.join("\n"));
    assert.equal(revised.draft?.edits, 1);
    ok(await s.submit({ commit: id }));
    assert.deepEqual(scriptOf(s), [
      ...BILL.script.slice(0, 4),
      { pulse: "bill", at: "voted" },
    ]);
    // On the committed beat, "replace" takes them the same way.
    ok(
      await s.submit({
        replace: "b1",
        edits: [{ step: 3, old: '"at": "read"', new: '"at": "bill"' }],
      }),
    );
    assert.deepEqual(scriptOf(s)[2], { pulse: "bill", at: "bill" });
    assert.deepEqual(scriptOf(s)[4], { pulse: "bill", at: "voted" });
  });

  void test("a step is removed cleanly, and steps in one call count as the beat stood before it", async () => {
    const s = await session();
    ok(await s.submit(BILL));
    // Step 3 goes, and step 5 is still called 5.
    ok(
      await s.submit({
        replace: "b1",
        edits: [
          { step: 3, remove: true },
          { step: 5, old: '"read"', new: '"voted"' },
        ],
      }),
    );
    assert.deepEqual(scriptOf(s), [
      BILL.script[0],
      BILL.script[1],
      BILL.script[3],
      { pulse: "bill", at: "voted" },
    ]);
    // The last step too, with no comma left behind.
    const t = await session();
    const id = drafted(await t.draft({ ...BILL, draft: true }));
    const cut = await t.draft({
      draft: id,
      edits: [{ step: 5, remove: true }],
    });
    assert.ok(cut.ok, cut.ok ? "" : cut.errors.join("\n"));
    ok(await t.submit({ commit: id }));
    assert.deepEqual(scriptOf(t), BILL.script.slice(0, 4));
  });

  void test("an old text in two steps is refused naming both, and the draft stays as it was", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BILL, draft: true }));
    const r = await s.draft({
      draft: id,
      edits: [{ old: '{"pulse": "bill", "at": "read"}', new: "" }],
    });
    assert.equal(
      errorsOf(r),
      `edits[0]: "old" occurs 2 times in draft ${id}'s JSON: in step 3; step 5; add "step": 3 or "step": 5 to the edit to say which, or give "all": true to change every one`,
    );
    ok(await s.submit({ commit: id }));
    assert.deepEqual(scriptOf(s), BILL.script);
  });

  void test("a draft's picture never refuses its edits: a region outside the frame is a note, and scene_frame draws its words", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BILL, draft: true }));
    const r = await s.draft({
      draft: id,
      edits: [{ step: 4, old: "2", new: "3" }],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.equal(r.draft?.edits, 1);
    assert.deepEqual(r.warnings, [], "nothing counts against its commit");
    await assert.rejects(s.frame({ beat: id, at: ["voetd", "read"] }), /voetd/);
    // A region outside the frame is a note too, the whole frame drawn.
    const wide = await s.draft({ draft: id }, { region: [0, 0, 9, 1] });
    assert.ok(wide.ok, wide.ok ? "" : wide.errors.join("\n"));
    assert.match(
      (wide.notes ?? []).join("\n"),
      /^region: within the frame, .*, so the picture shows the whole frame$/m,
    );
    // The draft holds the edit, and nothing marks it as having errors.
    ok(await s.submit({ commit: id }));
    assert.deepEqual(scriptOf(s)[3], dot("vote", 3));
  });

  void test("a commit sending again the edits its draft holds is refused saying so, and its id alone commits it", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BILL, draft: true }));
    const edits = [{ step: 4, old: "2", new: "3" }];
    assert.ok((await s.draft({ draft: id, edits })).ok);
    const again = await s.submit({ commit: id, edits });
    assert.match(
      errorsOf(again),
      new RegExp(
        `^edits\\[0\\]: "old" is not in step 4 of draft ${id}'s JSON.*Edits beside "commit" change draft ${id} as it now is, which holds every edit already sent beside its id: \\{"commit": "${id}"\\} alone commits it as it is$`,
      ),
    );
    assert.equal(s.record.beats.length, 0);
    ok(await s.submit({ commit: id }));
    assert.deepEqual(scriptOf(s)[3], dot("vote", 3));
  });
});

void suite("edits by step, over MCP", () => {
  void test("the tool carries step and remove to the session, and a picture's key beside a draft points to scene_frame", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "step-edits", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: root, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    const call = async (args: Record<string, unknown>) => {
      const r = await client.callTool({ name: "scene_beat", arguments: args });
      return {
        isError: r.isError === true,
        text: ((r.content ?? []) as { type: string; text?: string }[])
          .filter((c) => c.type === "text")
          .map((c) => c.text ?? "")
          .join("\n"),
      };
    };
    try {
      const first = await call({ ...BILL, draft: true });
      assert.equal(first.isError, false, first.text);
      const id = /"commit": "(d[0-9a-f]{6})"/.exec(first.text)?.[1];
      assert.ok(id !== undefined, first.text);
      const revised = await call({
        draft: id,
        edits: [
          { step: 3, remove: true },
          { step: 5, old: '"read"', new: '"voted"' },
        ],
        region: [0, 0, 9, 1],
      });
      assert.equal(revised.isError, true);
      assert.match(
        revised.text,
        /^error: region: scene_frame draws a draft at words, values or parts/m,
      );
      const fixed = await call({
        draft: id,
        edits: [
          { step: 3, remove: true },
          { step: 5, old: '"read"', new: '"voted"' },
        ],
      });
      assert.equal(fixed.isError, false, fixed.text);
      assert.match(fixed.text, /^ok: draft /);
      const committed = await call({ commit: id });
      assert.equal(committed.isError, false, committed.text);
      const beat = await client.callTool({
        name: "scene_get",
        arguments: { beat: "b1" },
      });
      const json = ((beat.content ?? []) as { type: string; text?: string }[])
        .map((c) => c.text ?? "")
        .join("\n");
      assert.match(json, /\{"pulse":"bill","at":"voted"\}/);
      assert.doesNotMatch(json, /"at":"read"/);
    } finally {
      await client.close();
    }
  });
});
