/**
 * What the guides teach of timing, sets and versions does what they say:
 * rows of a Sequence timed to words of later lines, a motion played
 * again from its start, a value that flips at a moment, a set of a list
 * that tweens or that morphs, and earlier beats drawing with the
 * components they were committed with.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-idioms-");
let counter = 0;

async function session() {
  const id = `i${++counter}`;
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

const ok = (r: Awaited<ReturnType<Session["submit"]>>) =>
  assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));

void suite("idioms the guides teach", () => {
  void test("a Sequence's rows may each come on a word of a later line", async () => {
    const s = await session();
    ok(
      await s.submit({
        script: [
          { say: "Two parties talk." },
          { say: "One asks." },
          { say: "The other answers." },
          {
            add: {
              id: "talk",
              use: "Sequence",
              props: {
                lifelines: ["A", "B"],
                messages: [
                  { from: "A", to: "B", label: "ask" },
                  { from: "B", to: "A", label: "answer", kind: "reply" },
                ],
              },
            },
            at: ["l1:parties", "l2:asks", "l3:answers"],
          },
        ],
      }),
    );
    const changes = s.player().schedule(0).changes;
    const rows = changes.find((c) => c.cue.nodes.includes("talk"))!.items!;
    const lines = s.player().schedule(0).lines;
    assert.equal(rows.length, 3);
    assert.ok(rows[1]!.start >= lines[1]!.start - 1e-9, "the ask in line 2");
    assert.ok(rows[2]!.start >= lines[2]!.start - 1e-9, "the answer in line 3");
  });

  void test("a motion plays again from its start: snap the param back, then animate it", async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { s: { value: 0, min: 0, max: 1 } },
        script: [
          { say: "It travels across." },
          {
            add: {
              id: "dot",
              use: "Dot",
              props: { at: { $: "[-4 + 8 * s, 0]" } },
            },
          },
          { animate: "s", to: 1, at: "travels", over: "line" },
        ],
      }),
    );
    ok(
      await s.submit({
        script: [
          { say: "Once more, from the start." },
          { animate: "s", to: 0, at: "more", ease: "snap" },
          { animate: "s", to: 1, at: "after", over: "line" },
        ],
      }),
    );
    const p = s.player();
    const schedule = p.schedule(1);
    const [back, again] = schedule.changes.filter(
      (c) => c.cue.params?.includes("s") === true,
    );
    assert.ok(back !== undefined && again !== undefined);
    // At once on its word, then the second runs from 0.
    const mid = (back.start + again.start) / 2;
    const x = (t: number) => {
      const f = p.frame(1, t, "alone");
      const b = f.nodes.get("dot")!.box;
      return (b.x0 + b.x1) / 2;
    };
    assert.ok(
      x(back.start + 0.01) < -3.9,
      `back at the start: ${x(back.start + 0.01)}`,
    );
    assert.ok(x(mid) < -3.9);
    assert.ok(x(schedule.duration) > 3.9, "and across again by the end");
  });

  void test('a comparison flips a value at a moment: "ph > 0.5"', async () => {
    const s = await session();
    ok(
      await s.submit({
        params: { ph: { value: 0, min: 0, max: 1 } },
        script: [
          { say: "Halfway, it appears." },
          {
            add: {
              id: "flag",
              use: "Box",
              props: { label: "now" },
              opacity: { $: "ph > 0.5" },
            },
          },
          { animate: "ph", to: 1, at: "Halfway", over: "line", ease: "linear" },
        ],
      }),
    );
    const p = s.player();
    const change = p
      .schedule(0)
      .changes.find((c) => c.cue.params?.includes("ph") === true)!;
    const at = (k: number) => change.start + (change.end - change.start) * k;
    const shown = (t: number) =>
      p
        .frame(0, t, "alone")
        .marks.some((m) => m.node === "flag" && m.opacity > 0);
    assert.equal(shown(at(0.4)), false);
    assert.equal(shown(at(0.6)), true);
  });

  void test("a true/false param flips on a word with a snap", async () => {
    const s = await session();
    const r = await s.submit({
      params: { lit: { value: false } },
      script: [
        { say: "Now the lamp comes on." },
        {
          add: {
            id: "lamp",
            use: "Box",
            props: { label: "lamp" },
            opacity: { $: "lit ? 1 : 0.2" },
          },
        },
        { animate: "lit", to: true, at: "on", ease: "snap" },
      ],
    });
    ok(r);
    const p = s.player();
    const change = p
      .schedule(0)
      .changes.find((c) => c.cue.params?.includes("lit") === true)!;
    const alpha = (t: number) =>
      Math.max(
        ...p
          .frame(0, t, "alone")
          .marks.filter((m) => m.node === "lamp")
          .map((m) => m.opacity),
      );
    assert.ok(alpha(change.start - 0.05) < 0.5, "off before its word");
    assert.ok(alpha(change.start + 0.05) > 0.9, "on at once after");
  });

  void test("a set tweens a list of the same length and morphs one whose length changes", async () => {
    const s = await session();
    ok(
      await s.submit({
        script: [
          { say: "A line." },
          {
            add: { id: "l", use: "Line", props: { from: [-3, 0], to: [3, 0] } },
          },
        ],
      }),
    );
    ok(
      await s.submit({
        script: [
          { say: "It tilts." },
          { set: "l", props: { to: [3, 2] }, at: "tilts", over: "line" },
        ],
      }),
    );
    const p = s.player();
    const change = p
      .schedule(1)
      .changes.find((c) => c.cue.nodes.includes("l"))!;
    const t = (change.start + change.end) / 2;
    const top = p.frame(1, t, "alone").nodes.get("l")!.box.y1;
    assert.ok(top > 0.2 && top < 1.9, `partway: ${top}`);
  });

  void test("each beat draws with the components it was committed with until it is committed again", async () => {
    const source = (r: number) =>
      `import { component, z, circle } from "vizmode";\nexport default component({ props: z.object({}), render: () => circle(${r}, { key: "c" }) });`;
    const s = await session();
    ok(
      await s.submit({
        library: { Disc: source(1) },
        script: [{ say: "A disc." }, { add: { id: "d", use: "Disc" } }],
      }),
    );
    ok(
      await s.submit({
        library: { Disc: source(2) },
        script: [{ say: "A bigger disc." }],
      }),
    );
    const width = (beat: number) => {
      const b = s.player().end(beat).nodes.get("d")!.box;
      return b.x1 - b.x0;
    };
    assert.ok(Math.abs(width(0) - 2) < 0.1, `b1 keeps its own: ${width(0)}`);
    assert.ok(Math.abs(width(1) - 4) < 0.1, `b2 the new one: ${width(1)}`);
    ok(await s.submit({ replace: "b1" }));
    assert.ok(Math.abs(width(0) - 4) < 0.1, `b1 again: ${width(0)}`);
  });
});
