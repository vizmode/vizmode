/**
 * Params scoped to the scene that uses them (#178), through a session:
 * the readout lists only the params the scene reads and its scene line
 * names the ones it dropped; a story committed before scenes dropped
 * params, whose later scene reads one without declaring it, still
 * commits and draws as it did; a beat removes a node and then its param;
 * and one animate sets several params at once on a word, without the
 * warning a short span gives.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-scoped-params-");
let counter = 0;

/** A session that draws here, in process, so its player can be read. */
async function session(): Promise<Session> {
  const id = `p${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
      inProcess: true,
    }),
  );
}

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

const range = (value: number) => ({ value, min: 0, max: 2 });

/** Where a node's box is centered at a moment of a beat. */
function centerAt(s: Session, beat: number, t: number, id: string): number {
  const b = s.player().frame(beat, t, "alone").nodes.get(id)!.box;
  return (b.x0 + b.x1) / 2;
}

void suite("params scoped to scenes", () => {
  void test("the readout lists the params the scene reads, and names those it dropped", async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { x: range(1), lr: range(0.5), unused: range(0) },
        script: [
          { say: "A dot at x, and a slider." },
          { add: { id: "d", use: "Dot", props: { at: [{ $: "x" }, 0] } } },
          {
            add: {
              id: "knob",
              use: "Slider",
              props: { param: "lr" },
              place: { at: "bottom", margin: 1.4 },
            },
          },
        ],
      }),
    );
    assert.match(await s.snapshot(), /^params: .*\bunused\b/m);
    ok(
      await s.submit({
        scene: { name: "two", carry: ["d"] },
        script: [{ say: "Only the dot goes on." }],
      }),
    );
    const readout = await s.snapshot();
    assert.match(
      readout,
      /^scene "two" after b2 \(2 beats\) · dropped as it opened, read by nothing here: lr, unused \(declare one to use it again\)$/m,
    );
    const params = readout.split("\n").find((l) => l.startsWith("params:"))!;
    assert.match(params, /\bx\b/);
    assert.doesNotMatch(params, /\blr\b|\bunused\b/);
  });

  void test("a later scene that reads a dropped param without declaring it draws as it did", async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { s: { value: 0, min: 0, max: 1 } },
        script: [
          { say: "A dot crosses." },
          {
            add: {
              id: "d",
              use: "Dot",
              props: { at: [{ $: "-4 + 8 * s" }, 0] },
            },
          },
          { animate: "s", to: 0.75, over: "line" },
        ],
      }),
    );
    ok(
      await s.submit({
        scene: { name: "two" },
        script: [
          { say: "Something else for a while." },
          { add: { id: "box", use: "Box", props: { label: "aside" } } },
        ],
      }),
    );
    assert.deepEqual(s.scene().dropped, ["s"]);
    // As a story committed before scenes dropped params did: it reads s
    // again, undeclared, and takes it as it stood, 0.75.
    ok(
      await s.submit({
        scene: { name: "three" },
        script: [
          { say: "The dot again, where it stopped." },
          {
            add: {
              id: "again",
              use: "Dot",
              props: { at: [{ $: "-4 + 8 * s" }, 0] },
            },
          },
        ],
      }),
    );
    assert.equal(s.scene().dropped, undefined);
    const end = s.player().schedule(2).duration;
    assert.ok(Math.abs(centerAt(s, 2, end, "again") - 2) < 1e-6);
  });

  void test("a beat removes a node and then the param it read", async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { x: range(1) },
        script: [
          { say: "A dot at x." },
          { add: { id: "d", use: "Dot", props: { at: [{ $: "x" }, 0] } } },
        ],
      }),
    );
    ok(
      await s.submit({
        params: { x: null },
        script: [{ say: "The dot goes, and x with it." }, { remove: "d" }],
      }),
    );
    assert.equal("x" in s.scene().params, false);
    const kept = await s.submit({
      params: { y: range(1) },
      script: [
        { say: "Nothing reads x now." },
        { add: { id: "e", use: "Dot", props: { at: [{ $: "x" }, 1] } } },
      ],
    });
    assert.equal(kept.ok, false);
  });

  void test("a node called back from an earlier scene brings back the param it reads, and the answer says so (#226)", async () => {
    const s = await session();
    ok(
      await s.submit({
        scene: { name: "front" },
        params: { angle: range(0) },
        script: [
          { say: "The joint from the front." },
          {
            add: { id: "arm", use: "Dot", props: { at: [{ $: "angle" }, 0] } },
          },
          { animate: "angle", to: 1.5, over: "line" },
        ],
      }),
    );
    ok(
      await s.submit({
        scene: { name: "side" },
        params: { angle: null },
        script: [
          { say: "From the side, where nothing reads the angle." },
          { add: { id: "box", use: "Box", props: { label: "side" } } },
        ],
      }),
    );
    assert.equal("angle" in s.scene().params, false);
    const r = ok(
      await s.submit({
        scene: { name: "front again", carry: ["arm"] },
        script: [{ say: "And the front again, where it was." }],
      }),
    );
    assert.match(
      (r.notes ?? []).join("\n"),
      /"arm", called back from scene "front", brings back the param it reads as that scene ended: "angle" at 1\.5/,
    );
    const params = (await s.snapshot())
      .split("\n")
      .find((l) => l.startsWith("params:"))!;
    assert.match(params, /\bangle\b/);
    assert.ok(Math.abs(centerAt(s, 2, 0, "arm") - 1.5) < 1e-6);
  });

  void test("one animate sets several params at once on a word, without a warning", async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { a: range(0), b: range(0) },
        script: [
          { say: "Two dots." },
          {
            add: [
              { id: "p", use: "Dot", props: { at: [{ $: "a" }, 0] } },
              { id: "q", use: "Dot", props: { at: [{ $: "b" }, 1] } },
            ],
          },
        ],
      }),
    );
    const r = ok(
      await s.submit({
        script: [
          { say: "Now both of them jump together, here and now." },
          { animate: { a: 2, b: 1 }, at: "jump", ease: "snap" },
        ],
      }),
    );
    assert.deepEqual(r.warnings, []);
    const change = s.player().schedule(1).changes[0]!;
    assert.deepEqual(change.cue.params, ["a", "b"]);
    // Before its word, as they were; from it on, where they went.
    assert.equal(centerAt(s, 1, change.start - 0.05, "p"), 0);
    assert.equal(centerAt(s, 1, change.start + 0.05, "p"), 2);
    assert.equal(centerAt(s, 1, change.start + 0.05, "q"), 1);
    // A short span is what a change at once is first guessed as; its
    // warning says how to write one.
    const short = ok(
      await s.submit({
        script: [
          { say: "And back again, all at once, quickly now." },
          { animate: { a: 0, b: 0 }, at: "back", over: "back" },
        ],
      }),
    );
    assert.match(
      short.warnings.join("\n"),
      /to set them at once on the word, with no motion, give it "ease": "snap" instead of "over"/,
    );
  });

  void test("several params over a line ease together as each would alone", async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { a: range(0), b: range(0) },
        script: [
          { say: "Two dots." },
          {
            add: [
              { id: "p", use: "Dot", props: { at: [{ $: "a" }, 0] } },
              { id: "q", use: "Dot", props: { at: [{ $: "b" }, 1] } },
            ],
          },
        ],
      }),
    );
    ok(
      await s.submit({
        script: [
          { say: "They slide across together over this line." },
          { animate: { a: 2, b: 1 }, over: "line" },
        ],
      }),
    );
    const t = s.player().schedule(1).changes[0]!;
    const mid = (t.start + t.end) / 2;
    const p = centerAt(s, 1, mid, "p");
    const q = centerAt(s, 1, mid, "q");
    // Halfway in time, each is as far along its own way.
    assert.ok(p > 0 && p < 2, String(p));
    assert.ok(Math.abs(p / 2 - q / 1) < 1e-9, `${p} ${q}`);
  });
});
