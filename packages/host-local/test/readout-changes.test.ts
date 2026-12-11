/**
 * Readouts that say what changed (#179). A story's first commit, and
 * scene_get, give the whole readout. Every later commit, replacement,
 * committed draft and removal lists what it changed against the story
 * as the call found it: nodes added and changed (their whole lines, as
 * they now read) and removed (ids); params and pronunciations new,
 * changed or removed; the scene opened and what it carried; then one
 * count of the rest and where the whole is. Issues, what the viewer did
 * and a part that could not be read out are always given whole. Where
 * listing what changed is no shorter than the whole, the whole is given.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Host } from "@vizmode/core";
import { Session, UNREADABLE } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-readout-changes-");
let counter = 0;

async function open(more: Partial<Host> = {}): Promise<Session> {
  const id = `c${++counter}`;
  return Session.open(id, {
    ...localHost({ session: id, shaper, tts: null, root }),
    ...more,
  });
}

/** A box of its own, where it stays whatever else moves. */
function box(id: string, x: number, y: number): Record<string, unknown> {
  return {
    add: {
      id,
      use: "Box",
      props: { label: id, width: 1.6 },
      place: { center: [x, y] },
    },
  };
}

/** Eight boxes in two rows, two params and a word said otherwise. */
const FIRST = {
  story: {
    title: "Eight boxes",
    category: "computing",
    pronounce: { SQL: "sequel" },
  },
  params: {
    speed: { value: 1, min: 0, max: 5, label: "speed" },
    depth: { value: 2, min: 0, max: 9 },
  },
  script: [
    { say: "Eight boxes, in two rows." },
    ...[0, 1, 2, 3].map((i) => box(`top${i + 1}`, -4.5 + 3 * i, 1.5)),
    ...[0, 1, 2, 3].map((i) => box(`low${i + 1}`, -4.5 + 3 * i, -1)),
  ],
};

/** A line of the readout, whole, as a regular expression matches it. */
function lineOf(readout: string, id: string): string {
  const line = new RegExp(`^ {2}${id} +.*$`, "m").exec(readout)?.[0];
  assert.ok(line !== undefined, `no line for ${id} in:\n${readout}`);
  return line.replace(/^ {2}(\S+) +/, "$1 ");
}

void suite("readouts that say what changed (#179)", () => {
  void test("the first commit is whole; a later one lists what it added, changed and removed, and counts the rest", async () => {
    const s = await open();
    const first = await s.submit(FIRST);
    assert.ok(first.ok, first.ok ? "" : first.errors.join("\n"));
    // Whole: every node, the box legend, every param and pronunciation.
    assert.match(
      first.snapshot,
      /^nodes \(in draw order; boxes are x0,y0\.\.x1,y1/m,
    );
    for (const id of ["top1", "top4", "low1", "low4"]) {
      lineOf(first.snapshot, id);
    }
    assert.match(
      first.snapshot,
      /^params: speed=1 \(0\.\.5, "speed"\) · depth=2 \(0\.\.9\)$/m,
    );
    assert.match(first.snapshot, /^pronounced: SQL as "sequel"$/m);
    assert.doesNotMatch(first.snapshot, /^unchanged: /m);

    const second = await s.submit({
      story: { pronounce: { SQL: "ess cue ell", GPU: "gee pee you" } },
      params: { depth: { value: 4, min: 0, max: 9 }, turns: { value: 0 } },
      script: [
        { say: "One box takes a new name, one goes, and one comes." },
        { set: "top1", props: { label: "first" } },
        { remove: "low4" },
        box("extra", 0, -3),
      ],
    });
    assert.ok(second.ok, second.ok ? "" : second.errors.join("\n"));
    const r = second.snapshot;
    // The session's lines Claude relies on are there, whole.
    assert.match(r, new RegExp(`^session: ${s.record.id}$`, "m"));
    assert.match(r, /^story: "Eight boxes"$/m);
    assert.match(r, /^scene "main" after b2 \(2 beats\)$/m);
    assert.match(r, /^library v0: none of its own · standard: /m);
    // What changed, each node by its whole line as it now reads.
    assert.match(
      r,
      /^pronounced new or changed: SQL as "ess cue ell" · GPU as "gee pee you"$/m,
    );
    assert.match(r, /^params new or changed: depth=4 \(0\.\.9\) · turns=0$/m);
    assert.match(r, /^nodes added \(in draw order\):\n {2}extra +Box /m);
    assert.match(r, /^nodes changed, as they now read:\n {2}top1 +Box /m);
    assert.equal(
      lineOf(r, "top1"),
      lineOf(await s.snapshot({ markSeen: false }), "top1"),
    );
    assert.match(lineOf(r, "top1"), /label:"first" .*· box /);
    assert.match(r, /^nodes removed: low4$/m);
    // Nothing that reads as it did.
    for (const id of ["top2", "top3", "top4", "low1", "low2", "low3"]) {
      assert.doesNotMatch(r, new RegExp(`^ {2}${id} `, "m"));
    }
    assert.doesNotMatch(r, /speed=/);
    // Then the count of the rest, and where the whole is.
    assert.match(
      r,
      /^unchanged: 6 nodes, 1 param; scene_get shows the whole$/m,
    );

    // scene_get gives the whole.
    const whole = await s.snapshot();
    assert.match(whole, /^nodes \(in draw order\):$/m);
    for (const id of ["top1", "top2", "low3", "extra"]) {
      lineOf(whole, id);
    }
    assert.match(
      whole,
      /^params: speed=1 \(0\.\.5, "speed"\) · depth=4 \(0\.\.9\) · turns=0$/m,
    );
    assert.match(
      whole,
      /^pronounced: SQL as "ess cue ell" · GPU as "gee pee you"$/m,
    );
    assert.doesNotMatch(whole, /^unchanged: /m);
    assert.ok(r.length < whole.length, `${r.length} ≥ ${whole.length}`);

    // A word no longer said otherwise is named as removed.
    const third = await s.submit({
      story: { pronounce: { GPU: null } },
      script: [{ say: "Nothing on screen moves." }],
    });
    assert.ok(third.ok, third.ok ? "" : third.errors.join("\n"));
    assert.match(third.snapshot, /^pronounced removed: GPU$/m);
    assert.doesNotMatch(third.snapshot, /^nodes /m);
    assert.match(
      third.snapshot,
      /^unchanged: 8 nodes, 3 params, 1 pronunciation; scene_get shows the whole$/m,
    );
  });

  void test("a node moved by another is changed, and shown whole", async () => {
    const s = await open();
    const first = await s.submit({
      ...FIRST,
      script: [
        ...FIRST.script,
        {
          add: {
            id: "tag",
            use: "Text",
            props: { text: "below" },
            place: { beside: "low2", side: "below" },
          },
        },
      ],
    });
    assert.ok(first.ok, first.ok ? "" : first.errors.join("\n"));
    const r = await s.submit({
      script: [
        { say: "The box moves, and its tag with it." },
        { set: "low2", place: { center: [-1.5, -2] } },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.match(r.snapshot, /^nodes changed, as they now read:$/m);
    // Its own placement is as it was; where it is drawn moved.
    assert.match(lineOf(r.snapshot, "tag"), /· below low2 · box /);
    lineOf(r.snapshot, "low2");
    assert.match(r.snapshot, /^unchanged: 7 nodes, 2 params, /m);
  });

  void test("a scene opened says what it took the place of and what it carried", async () => {
    const s = await open();
    assert.ok((await s.submit(FIRST)).ok);
    const r = await s.submit({
      scene: {
        name: "rows",
        carry: ["top1", "top2", "top3", "top4", "low1", "low2"],
      },
      script: [{ say: "Two boxes stay behind." }, box("more", 0, -3)],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.match(
      r.snapshot,
      /^scene "rows" after b2 \(2 beats\), new since before this call, in place of "main"; it carried top1, top2, top3, top4, low1, low2$/m,
    );
    assert.match(r.snapshot, /^nodes added \(in draw order\):\n {2}more /m);
    // The params nothing in the new scene reads are said to be dropped
    // with it, once, and not as removed (#178).
    assert.match(
      r.snapshot,
      /^params dropped as the scene opened, read by nothing here: speed, depth \(declare one to use it again\)$/m,
    );
    assert.doesNotMatch(r.snapshot, /^params removed:/m);
    // The nodes left behind are named once, where a carry finds them.
    assert.match(
      r.snapshot,
      /^nodes removed: the 2 that earlier scenes now list$/m,
    );
    assert.match(
      r.snapshot,
      /^earlier scenes new or changed: main: low3, low4$/m,
    );
    // Both params went with the old scene, so none is counted unchanged.
    assert.match(
      r.snapshot,
      /^unchanged: 6 nodes, 1 pronunciation; scene_get shows the whole$/m,
    );
  });

  void test("issues, and a part that could not be read out, are always whole", async () => {
    const s = await open({ faults: ["node top3"] });
    const first = await s.submit({
      ...FIRST,
      script: [...FIRST.script, box("low", 0, -3.9)],
    });
    assert.ok(first.ok, first.ok ? "" : first.errors.join("\n"));
    const issue =
      /^issues:\n {2}warning: node "low": sits [\d.]+ from the bottom of the view, where the captions cover it; leave at least 1\.1$/m;
    assert.match(first.snapshot, issue);
    const r = await s.submit({
      script: [
        { say: "One box takes a new name." },
        { set: "top1", props: { label: "first" } },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.match(r.snapshot, /^unchanged: 7 nodes, /m);
    // The warning on a node that did not change, given again.
    assert.match(r.snapshot, issue);
    // A node that could not be read out is never counted as unchanged.
    assert.ok(r.snapshot.includes(`  node top3: ${UNREADABLE}`), r.snapshot);
    assert.deepEqual(r.faults, ["the readout's node top3"]);

    // The rejected beat's errors and warnings are its answer, whole.
    const rejected = await s.submit({
      script: [{ say: "x" }, { set: "nobody", props: { label: "y" } }],
    });
    assert.equal(rejected.ok, false);
    assert.ok(!rejected.ok && rejected.errors.length > 0);
  });

  void test("a replacement compares the story's end before and after it", async () => {
    const s = await open();
    assert.ok((await s.submit(FIRST)).ok);
    assert.ok(
      (
        await s.submit({
          script: [
            { say: "The first box takes a new name." },
            { set: "top1", props: { label: "first" } },
          ],
        })
      ).ok,
    );
    // A change to b1 that b2 overrides leaves the story's end as it was.
    const hidden = await s.submit({
      replace: "b1",
      edits: [{ old: '"label": "top1"', new: '"label": "one"' }],
    });
    assert.ok(hidden.ok, hidden.ok ? "" : hidden.errors.join("\n"));
    assert.deepEqual(hidden.replaced?.later, ["b2"]);
    assert.doesNotMatch(hidden.snapshot, /^nodes /m);
    assert.match(
      hidden.snapshot,
      /^scene "main" after b2 \(2 beats\)$/m,
      "the readout is of the story's end",
    );
    assert.match(
      hidden.snapshot,
      /^unchanged: 8 nodes, 2 params, 1 pronunciation; scene_get shows the whole$/m,
    );
    // One that holds to the end shows there.
    const shown = await s.submit({
      replace: "b1",
      edits: [{ old: '"label": "low3"', new: '"label": "third"' }],
    });
    assert.ok(shown.ok, shown.ok ? "" : shown.errors.join("\n"));
    assert.match(shown.snapshot, /^nodes changed, as they now read:$/m);
    assert.match(lineOf(shown.snapshot, "low3"), /label:"third"/);
    assert.match(shown.snapshot, /^unchanged: 7 nodes, /m);
  });

  void test("a committed draft and a removal list what they changed; a draft's own answer has no readout", async () => {
    const s = await open();
    assert.ok((await s.submit(FIRST)).ok);
    const drafted = await s.draft({
      draft: true,
      script: [
        { say: "One box takes a new name." },
        { set: "top2", props: { label: "second" } },
      ],
    });
    assert.ok(drafted.ok, drafted.ok ? "" : drafted.errors.join("\n"));
    assert.equal("snapshot" in drafted, false);
    const committed = await s.submit({ commit: drafted.draft!.id });
    assert.ok(committed.ok, committed.ok ? "" : committed.errors.join("\n"));
    assert.equal(committed.draft?.id, drafted.draft!.id);
    assert.match(lineOf(committed.snapshot, "top2"), /label:"second"/);
    assert.match(committed.snapshot, /^unchanged: 7 nodes, /m);

    const removed = await s.remove("b2");
    assert.ok(removed.ok, removed.ok ? "" : removed.errors.join("\n"));
    assert.match(lineOf(removed.snapshot, "top2"), /label:"top2"/);
    assert.match(removed.snapshot, /^scene "main" after b1 \(1 beat\)$/m);
    assert.match(removed.snapshot, /^unchanged: 7 nodes, /m);
  });

  void test("where listing what changed is no shorter, the whole is given", async () => {
    const s = await open();
    assert.ok(
      (
        await s.submit({
          story: { title: "Two dots", category: "computing" },
          script: [{ say: "A dot." }, box("a", -2, 0)],
        })
      ).ok,
    );
    const r = await s.submit({
      script: [
        { say: "It gives way to another." },
        { remove: "a" },
        box("b", 2, 0),
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.doesNotMatch(r.snapshot, /^unchanged: /m);
    assert.match(r.snapshot, /^nodes \(in draw order\):\n {2}b +Box /m);
    assert.equal(r.snapshot, await s.snapshot());
  });
});
