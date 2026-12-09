/**
 * A keyed element named by its path through nested groups,
 * "win.counter.r1", wherever a part is named: a focus, a pulse, a flow,
 * a place beside it, a label's "to", and a remove. A key alone still
 * names every element keyed so; a path that more than one element fits
 * is an error that names their whole paths.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-paths-"));
let counter = 0;

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

/** A session; `inProcess` for a test that reads the drawing itself. */
async function session(inProcess = false): Promise<Session> {
  const id = `p${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      tts: null,
      root,
      ...(inProcess ? { inProcess: true as const } : {}),
    }),
  );
}

/** Two rows of cells keyed r0…r2, in groups keyed "log" and "counter". */
const WINDOW = `
import { component, z, group, rect } from "vizmode";
const row = (key, y, fill) =>
  group({ key, at: [0, y] }, [0, 1, 2].map((i) => rect(0.4, 0.4, { key: "r" + i, at: [i * 0.6 - 0.6, 0], fill })));
export default component({
  props: z.object({}),
  render: () => group([row("log", 0.4, "teal"), row("counter", -0.4, "gold")]),
});`;

/** The same rows twice over, in groups keyed "a" and "b". */
const TWICE = `
import { component, z, group, rect } from "vizmode";
const row = (key, y) =>
  group({ key, at: [0, y] }, [0, 1].map((i) => rect(0.4, 0.4, { key: "r" + i, at: [i * 0.6, 0], fill: "teal" })));
export default component({
  props: z.object({}),
  render: () => group([
    group({ key: "a", at: [-1, 0] }, [row("counter", 0)]),
    group({ key: "b", at: [1, 0] }, [row("counter", 0)]),
  ]),
});`;

const win = { add: { id: "win", use: "Window", place: { at: "center" } } };

void suite("a part named by its path through nested groups", () => {
  void test("is focused, pulsed, flowed through, placed beside, labeled and removed", async () => {
    const s = await session(true);
    const r = await s.submit({
      library: { Window: WINDOW },
      script: [
        { say: "Two rows of cells, and one of them counts." },
        win,
        { focus: ["win.counter.r1"], at: "one" },
        { pulse: "win.log.r2", at: "counts" },
        { say: "A token runs from the log to the counter." },
        {
          add: {
            id: "tag",
            use: "Text",
            props: { text: "here" },
            place: { beside: "win.counter.r2", side: "below", gap: 0.3 },
          },
        },
        {
          add: {
            id: "labels",
            use: "Callouts",
            props: { labels: [{ to: "win.counter.r0", text: "first" }] },
          },
        },
        { flow: ["win.log.r0", "win.counter.r0"], at: "token" },
        { remove: "win.log.r1" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    // The tag sits under the counter's r2, not the log's.
    const frame = s.evaluate(s.scene());
    const keys = frame.marks.map((m) => m.key);
    assert.ok(keys.includes("win/group0/counter/r2"), keys.join(" "));
    // Under the counter's row, at the x of its third cell.
    const tag = frame.nodes.get("tag")!.box;
    const drawn = frame.nodes.get("win")!.box;
    assert.ok(tag.y1 < drawn.y0 + 0.01, JSON.stringify({ tag, drawn }));
    const x = (tag.x0 + tag.x1) / 2 - (drawn.x0 + drawn.x1) / 2;
    assert.ok(Math.abs(x - 0.6) < 0.05, `the tag is at ${x}`);
    // The log's r1 is gone and the counter's is not.
    assert.equal(
      frame.marks.some((m) => m.key === "win/group0/log/r1"),
      false,
    );
    assert.equal(
      frame.marks.some((m) => m.key === "win/group0/counter/r1"),
      true,
    );
  });

  void test("a path no element fits is an error wherever it is named, a flow's waypoint too", async () => {
    const s = await session();
    for (const [step, verb] of [
      [{ focus: ["win.log.r7"] }, "focus"],
      [{ pulse: "win.counter.r9" }, "pulse"],
      [{ flow: ["win.log.r0", "win.counter.r7"] }, "flow"],
      [{ remove: "win.log.counter" }, "remove"],
    ] as const) {
      const r = await s.check({
        library: { Window: WINDOW },
        script: [{ say: "Two rows." }, win, step],
      });
      assert.match(
        r.ok ? "" : r.errors.join("\n"),
        new RegExp(
          `^(after )?step 3 \\(${verb} .*\\): ${verb}: "win" (has no part or|draws no) keyed element`,
        ),
      );
    }
  });

  void test("a path that more than one element fits is refused, naming each one's whole path", async () => {
    const s = await session();
    const r = await s.check({
      library: { Window: TWICE },
      script: [
        { say: "Two counters." },
        win,
        { focus: ["win.counter.r1"], at: "counters" },
      ],
    });
    assert.equal(r.ok, false);
    assert.match(
      r.ok ? "" : r.errors.join("\n"),
      /"win\.counter\.r1" fits 2 keyed elements, so it names none of them; name one by its whole path: "win\.a\.counter\.r1", "win\.b\.counter\.r1"/,
    );
    // Its whole path names one.
    const one = await s.check({
      library: { Window: TWICE },
      script: [
        { say: "Two counters." },
        win,
        { focus: ["win.b.counter.r1"], at: "counters" },
      ],
    });
    assert.ok(one.ok, one.ok ? "" : one.errors.join("\n"));
  });
});
