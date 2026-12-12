/**
 * A first beat written loosely but plainly commits as if written exactly
 * (core/src/tolerate.ts), and a poster may name a beat still to come:
 * the manual eval's most common refusals that had one meaning only
 * (notebooks/authoring.md, 2026-12-12).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-tolerance-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `t${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
    }),
  );
}

void suite("a beat written loosely", () => {
  void test("a null cite, a line at its start, a play's over and a step's place commit as if written exactly", async () => {
    const s = await session();
    const r = await s.submit({
      id: "notes",
      script: [
        { say: "Here is a dot, and a chord.", at: "start", cite: null },
        {
          add: { id: "d", use: "Dot", confidence: null },
          place: { at: "left", margin: 1 },
          at: "dot",
        },
        { play: { notes: ["C4", "E4", "G4"], over: "line" }, at: "chord" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(s.record.beats[0]!.beat.script, [
      { say: "Here is a dot, and a chord." },
      {
        add: { id: "d", use: "Dot", place: { at: "left", margin: 1 } },
        at: "dot",
      },
      { play: { notes: ["C4", "E4", "G4"] }, at: "chord", over: "line" },
    ]);
  });

  void test("a line at any word but its start is still refused", async () => {
    const s = await session();
    const r = await s.submit({
      script: [{ say: "A line.", at: "line" }],
    });
    assert.equal(r.ok, false);
    assert.match(r.ok ? "" : r.errors.join("\n"), /\(say\): unknown key "at"/);
  });

  void test("a poster naming a beat still to come is kept, with a note, and is the poster once that beat commits", async () => {
    const s = await session();
    const first = await s.draft({
      id: "open",
      story: { title: "Posters", poster: { beat: "later", at: "end" } },
      script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      draft: true,
    });
    assert.ok(first.ok, first.ok ? "" : first.errors.join("\n"));
    assert.ok(
      (first.notes ?? []).some((n) =>
        n.includes('story.poster: there is no beat "later" yet'),
      ),
      JSON.stringify(first.notes),
    );
    const c = await s.submit({ commit: first.draft!.id });
    assert.ok(c.ok, c.ok ? "" : c.errors.join("\n"));
    assert.deepEqual(s.poster(), { beat: "open", at: "end", chosen: false });
    const later = await s.submit({
      id: "later",
      script: [
        { say: "Another dot." },
        { add: { id: "e", use: "Dot", props: { at: [1, 0] } } },
      ],
    });
    assert.ok(later.ok, later.ok ? "" : later.errors.join("\n"));
    assert.deepEqual(s.poster(), { beat: "later", at: "end", chosen: true });
  });
});
