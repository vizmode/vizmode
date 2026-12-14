/**
 * Two checks of a beat (#235). A beat replaced whole keeps the scene it
 * opened unless the replacement gives another, or `"scene": null` to
 * drop it, and the answer says which; and every word a step's "at" or
 * "over" names must be a word of its line, so a line reworded under a
 * step refuses the commit rather than leave the step on a word it does
 * not name.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import type { SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-beat-checks-");
let counter = 0;

async function session(id = `k${++counter}`): Promise<Session> {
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

function refused(r: SubmitResult): string {
  assert.equal(r.ok, false, "committed, but should have been refused");
  return r.ok ? "" : r.errors.join("\n");
}

/** A story of two scenes: "front" with a box, then "side" with a dot. */
async function twoScenes(): Promise<Session> {
  const s = await session();
  ok(
    await s.submit({
      script: [
        { say: "A box, seen from the front." },
        { add: { id: "box", use: "Box", props: { label: "front" } } },
      ],
    }),
  );
  ok(
    await s.submit({
      scene: { name: "side" },
      script: [
        { say: "Now a dot, from the side." },
        { add: { id: "dot", use: "Dot" } },
      ],
    }),
  );
  return s;
}

/** The ids of the nodes where the story's latest beat ends. */
function nodeIds(s: Session): string[] {
  return s.scene().nodes.map((n) => n.id);
}

void suite("a beat replaced whole", () => {
  void test("keeps the scene it opened when the replacement gives none, and says so", async () => {
    const s = await twoScenes();
    const r = ok(
      await s.submit({
        replace: "b2",
        script: [
          { say: "Now a ring, from the side." },
          { add: { id: "ring", use: "Dot" } },
        ],
      }),
    );
    // The box stayed in the scene b2 left behind.
    assert.deepEqual(nodeIds(s), ["ring"]);
    assert.equal(s.scene().name, "side");
    const note = (r.notes ?? []).join("\n");
    assert.match(note, /b2 keeps the scene it opened, "side"/);
    assert.match(note, /"scene": null/);
  });

  void test('drops it with "scene": null, continuing the scene before', async () => {
    const s = await twoScenes();
    const r = ok(
      await s.submit({
        replace: "b2",
        scene: null,
        script: [
          { say: "Now a ring, beside the box." },
          { add: { id: "ring", use: "Dot" } },
        ],
      }),
    );
    assert.deepEqual(nodeIds(s), ["box", "ring"]);
    assert.doesNotMatch((r.notes ?? []).join("\n"), /keeps the scene/);
  });

  void test("gives another with a scene of its own, and is told nothing", async () => {
    const s = await twoScenes();
    const r = ok(
      await s.submit({
        replace: "b2",
        scene: { name: "top", carry: ["box"] },
        script: [
          { say: "The box, from the top." },
          { add: { id: "ring", use: "Dot" } },
        ],
      }),
    );
    assert.deepEqual(nodeIds(s), ["box", "ring"]);
    assert.equal(s.scene().name, "top");
    assert.doesNotMatch((r.notes ?? []).join("\n"), /keeps the scene/);
  });

  void test("by edits that take its scene out drops it", async () => {
    const s = await twoScenes();
    ok(
      await s.submit({
        replace: "b2",
        edits: [{ old: '"scene": {"name": "side"},', new: "" }],
      }),
    );
    assert.deepEqual(nodeIds(s), ["box", "dot"]);
  });

  void test("as a draft keeps it too, and commits so", async () => {
    const s = await twoScenes();
    const d = await s.draft({
      draft: true,
      replace: "b2",
      script: [
        { say: "Now a ring, from the side." },
        { add: { id: "ring", use: "Dot" } },
      ],
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    assert.match((d.notes ?? []).join("\n"), /b2 keeps the scene it opened/);
    ok(await s.submit({ commit: d.draft!.id }));
    assert.deepEqual(nodeIds(s), ["ring"]);
  });

  void test("in a change set, the same", async () => {
    const b1 = {
      replace: "b1",
      script: [
        { say: "A box, from the front." },
        { add: { id: "box", use: "Box", props: { label: "front" } } },
      ],
    };
    const b2 = {
      replace: "b2",
      script: [
        { say: "Now a ring, from the side." },
        { add: { id: "ring", use: "Dot" } },
      ],
    };
    const kept = await twoScenes();
    const r = ok(await kept.submit({ beats: [b1, b2] }));
    assert.deepEqual(nodeIds(kept), ["ring"]);
    assert.match(
      (r.notes ?? []).join("\n"),
      /b2: scene: b2 keeps the scene it opened/,
    );
    const dropped = await twoScenes();
    ok(await dropped.submit({ beats: [b1, { ...b2, scene: null }] }));
    assert.deepEqual(nodeIds(dropped), ["box", "ring"]);
  });

  void test("a draft of it that edits its scene out drops it", async () => {
    const s = await twoScenes();
    const d = await s.draft({
      draft: true,
      replace: "b2",
      scene: { name: "side" },
      script: [
        { say: "Now a ring, from the side." },
        { add: { id: "ring", use: "Dot" } },
      ],
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    ok(
      await s.submit({
        commit: d.draft!.id,
        edits: [{ old: '"scene": {"name": "side"},', new: "" }],
      }),
    );
    assert.deepEqual(nodeIds(s), ["box", "ring"]);
  });

  void test('"scene": null on a beat that replaces none is refused, saying what it is for', async () => {
    const s = await twoScenes();
    const why = refused(
      await s.submit({
        scene: null,
        script: [{ say: "A third beat." }],
      }),
    );
    assert.match(
      why,
      /"scene": null drops the scene of the beat a "replace" names/,
    );
  });
});

void suite("every word a step names is a word of its line", () => {
  void test("a step whose word the line now says in another form is refused, naming the step, the word and the line's words", async () => {
    const s = await session();
    ok(
      await s.submit({
        script: [
          { say: "The sensor reads the light." },
          { add: { id: "eye", use: "Dot" }, at: "reads" },
        ],
      }),
    );
    // The line reworded, the step's word left as it was.
    const why = refused(
      await s.submit({
        replace: "b1",
        edits: [{ old: "sensor reads", new: "sensors read" }],
      }),
    );
    assert.match(why, /step 2 \(add "eye"\)/);
    assert.match(why, /"reads" is not a word of line l1/);
    assert.match(why, /"read"/);
    assert.match(why, /Its words: the, sensors, read, light/);
  });

  void test("a new beat is refused the same, for at, a list of words and over", async () => {
    const s = await session();
    const why = refused(
      await s.submit({
        script: [
          { say: "Two columns hold the roof up." },
          { add: { id: "a", use: "Dot" }, at: "column" },
          {
            add: [
              { id: "b", use: "Dot" },
              { id: "c", use: "Dot" },
            ],
            at: ["two", "roofs"],
          },
          { set: "a", props: { r: 0.3 }, at: "two", over: "holds" },
        ],
      }),
    );
    assert.match(
      why,
      /step 2 \(add "a"\): "at": "column" is not a word of line l1/,
    );
    assert.match(why, /step 3 \(add "b", "c"\): "at": "roofs" is not a word/);
    assert.match(why, /step 4 \(set "a"\): "over": "holds" is not a word/);
  });

  void test("a word said with its possessive, its punctuation or in capitals still names it", async () => {
    const s = await session();
    ok(
      await s.submit({
        script: [
          { say: "Nvidia's chips run --model fast." },
          { add: { id: "a", use: "Dot" }, at: "Nvidia" },
          { add: { id: "b", use: "Dot" }, at: "--model" },
          { add: { id: "c", use: "Dot" }, at: "FAST" },
        ],
      }),
    );
  });

  void test("a beat committed under the looser rule draws as it did, and a replace that leaves its step and line as they were commits", async () => {
    const id = `loose${++counter}`;
    const s = await session(id);
    ok(
      await s.submit({
        script: [
          { say: "Two columns hold the roof." },
          { add: { id: "a", use: "Dot" }, at: "columns" },
        ],
      }),
    );
    // As a story committed before the rule stands: its step names
    // "column", which the line says only as "columns".
    const file = path.join(root, id, "session.json");
    const record = JSON.parse(await fs.readFile(file, "utf8")) as {
      beats: { beat: { script: Record<string, unknown>[] } }[];
    };
    record.beats[0]!.beat.script[1]!["at"] = "column";
    await fs.writeFile(file, JSON.stringify(record));
    const again = await session(id);
    assert.deepEqual(nodeIds(again), ["a"]);
    ok(await again.submit({ replace: "b1", story: { title: "Columns" } }));
    ok(
      await again.submit({
        script: [{ say: "And a beam." }, { add: { id: "b", use: "Dot" } }],
      }),
    );
    // A change to its line brings the looser word in anew.
    const why = refused(
      await again.submit({
        replace: "b1",
        edits: [{ old: "the roof", new: "the roof up" }],
      }),
    );
    assert.match(why, /"column" is not a word of line l1/);
  });

  void test("a number is the words its commas part: 38,563 is 38 and 563", async () => {
    const s = await session();
    ok(
      await s.submit({
        script: [
          { say: "It holds 38,563 rows." },
          { add: { id: "a", use: "Dot" }, at: "38" },
          { add: { id: "b", use: "Dot" }, at: "563" },
        ],
      }),
    );
    const why = refused(
      await s.submit({
        script: [
          { say: "It holds 38,563 rows." },
          { add: { id: "c", use: "Dot" }, at: "38,563" },
        ],
      }),
    );
    assert.match(
      why,
      /"38,563" is not a word of line l1.* A number's commas part it into words: "38,563" is "38" then "563"; name the first/,
    );
  });
});

void suite("a component that imports a module of the story's", () => {
  const PALETTE = "export const SKY = '#4a90d9';";
  const cloud = (from: string) =>
    `import { component, z, circle } from 'vizmode'; import { SKY } from '${from}'; export default component({ props: z.object({}), render: () => circle(1, { key: 'c', fill: SKY }) });`;
  const beat = (from: string) => ({
    library: { palette: PALETTE, Cloud: cloud(from) },
    script: [{ say: "A cloud." }, { add: { id: "cloud", use: "Cloud" } }],
  });

  void test('by its bare name is refused, saying to write "./palette"', async () => {
    const s = await session();
    const why = refused(await s.submit(beat("palette")));
    assert.match(
      why,
      /imports "palette"; import a session module by its path, "\.\/palette"/,
    );
    ok(await s.submit(beat("./palette")));
  });
});
