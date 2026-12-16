/**
 * A picture that waits on a search, where Callouts' labels stand
 * (scene's steps.ts): the page is never held for it. What is on screen
 * stays until the picture is whole, the story goes on meanwhile, and the
 * turn playing has its searches made before their moments come.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import type { Mark } from "@vizmode/scene";
import { Player, Searches } from "@vizmode/scene";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { Narration } from "../src/audio.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";

const shaper = await testShaper();

let frames: FrameRequestCallback[] = [];
globalThis.requestAnimationFrame = (callback) => {
  frames.push(callback);
  return frames.length;
};
const tick = () => {
  for (const f of frames.splice(0)) {
    f(0);
  }
};

const DOTS = Array.from({ length: 9 }, (_, i) => ({
  id: `d${i}`,
  use: "Dot",
  props: { at: [(i % 3) - 1, Math.floor(i / 3) - 1], r: 0.4 },
}));
const LABELS = {
  id: "labels",
  use: "Callouts",
  props: {
    around: DOTS.map((d) => d.id),
    labels: [0, 4, 5, 7].map((i) => ({ to: `d${i}`, text: `dot ${i}` })),
  },
};

function entry(id: string, beat: BeatEntry["beat"]): BeatEntry {
  return {
    id,
    beat,
    library: 0,
    scene: "main",
    committed: "2026-12-01T00:00:00.000Z",
    lines: beat.script.flatMap((s, i) =>
      "say" in s ? [{ id: `l${i}`, text: s.say }] : [],
    ),
  };
}

let scenes = 0;

/**
 * Dots, then their labels on a later word: in a scene of its own each
 * time, as what a page has laid out it keeps.
 */
const dotsThenLabels = (): BeatEntry =>
  entry("b1", {
    scene: { name: `dots${++scenes}` },
    script: [
      { add: DOTS },
      { say: "Here are nine dots, and after a while come the labels." },
      { add: LABELS, at: "labels" },
    ],
  });

/** A dot the reader drags, labeled from the start. */
const DRAGGED = entry("b1", {
  params: { x: { value: 0, min: -1, max: 1 } },
  script: [
    {
      add: [
        ...DOTS,
        {
          id: "mover",
          use: "Dot",
          props: { at: [{ $: "x" }, 2], r: 0.3 },
        },
        {
          ...LABELS,
          props: {
            around: DOTS.map((d) => d.id),
            labels: [...LABELS.props.labels, { to: "mover", text: "mover" }],
          },
        },
      ],
    },
    { say: "Drag it." },
  ],
});

/**
 * A playback whose page takes its turns by hand: a search goes no
 * further than `turn` lets it, a step at a time.
 */
function harness(beat: BeatEntry) {
  frames = [];
  const clock = { now: 0 };
  let now = 0;
  const gates: (() => void)[] = [];
  const searches = new Searches({
    now: () => (now += 100),
    next: () => new Promise((resolve) => gates.push(resolve)),
  });
  const drawn: (readonly Mark[])[] = [];
  const captions: (string | undefined)[] = [];
  const positions: number[] = [];
  const player = new Player(shaper);
  player.searches = searches;
  const p = new Playback(
    player,
    {
      now: () => clock.now,
      play: () => Promise.resolve(null),
      stop: () => undefined,
      tones: () => undefined,
      load: () => Promise.resolve(),
      ready: () => Promise.resolve(),
      settled: () => true,
    } as unknown as Narration,
    {
      draw: (marks: readonly Mark[]) => drawn.push(marks),
    } as unknown as Renderer,
    {
      send: () => undefined,
      report: () => undefined,
    } as Partial<Source> as Source,
    {
      caption: (f) => captions.push(f?.caption?.text),
      status: () => undefined,
      chapter: () => undefined,
      position: (t) => positions.push(t),
    },
  );
  p.speech = false;
  p.add(beat, undefined);
  /** One turn of the page for the search under way. */
  const turn = async () => {
    gates.shift()?.();
    await new Promise((resolve) => setImmediate(resolve));
  };
  /** Turns until no search is under way. */
  const finish = async () => {
    while (searches.busy) {
      await turn();
    }
  };
  return { p, clock, searches, drawn, captions, positions, turn, finish };
}

const labeled = (marks: readonly Mark[] | undefined) =>
  marks?.some((m) => m.node === "labels") === true;

void suite("a picture waiting on a search", () => {
  void test("keeps what is on screen, and is drawn whole once it is made", async () => {
    const { p, searches, drawn, turn, finish } = harness(dotsThenLabels());
    p.cue(0);
    tick();
    assert.equal(drawn.length, 1);
    p.hold(0);
    tick();
    assert.ok(searches.busy);
    assert.ok(p.waiting);
    for (let i = 0; i < 5; i++) {
      await turn();
      tick();
    }
    assert.ok(searches.busy, "still searching");
    assert.equal(drawn.length, 1, "nothing drawn without its labels");
    await finish();
    assert.ok(labeled(drawn.at(-1)), "drawn at once, labels and all");
    assert.equal(p.waiting, false);
  });

  void test("the story goes on meanwhile, its caption and playhead with it", async () => {
    const { p, clock, drawn, captions, positions, finish } = harness(DRAGGED);
    await p.play(0);
    clock.now = 0.2;
    tick();
    assert.ok(p.waiting);
    captions.length = 0;
    positions.length = 0;
    const at = p.player.schedule(0).lines[0]!.end - 0.1;
    clock.now = at;
    tick();
    assert.equal(drawn.length, 0);
    assert.deepEqual(captions, ["Drag it."]);
    assert.deepEqual(positions, [at]);
    await finish();
    assert.ok(labeled(drawn.at(-1)));
  });

  void test("somewhere else asked for meanwhile is shown at once", async () => {
    const { p, drawn, searches } = harness(dotsThenLabels());
    p.hold(0);
    tick();
    assert.ok(p.waiting);
    p.seek(0.5);
    tick();
    assert.equal(p.waiting, false);
    assert.equal(drawn.length, 1);
    assert.ok(!labeled(drawn[0]), "the start, with no labels yet");
    assert.ok(searches.busy, "the other search goes on");
  });

  void test("a param dragged on shows each value it searched for, not none", async () => {
    const { p, drawn, finish } = harness(DRAGGED);
    p.hold(0);
    tick();
    await finish();
    drawn.length = 0;
    const at = (marks: readonly Mark[]) =>
      marks.find((m) => m.node === "mover")!.matrix[4];
    const shown: number[] = [];
    let x = 0;
    for (let i = 0; i < 3; i++) {
      p.setParam("x", (x += 0.1));
      tick();
      assert.ok(p.waiting);
      // The hand has gone on before the labels are laid out.
      p.setParam("x", (x += 0.1));
      tick();
      await finish();
      shown.push(at(drawn.at(-1)!));
      tick();
      await finish();
    }
    assert.deepEqual(
      shown.map((v) => Math.round((v - shown[0]!) * 10) / 10),
      [0, 0.2, 0.4],
    );
  });

  void test("tracing where a drag may go searches for nothing", async () => {
    const { p, searches, finish } = harness(DRAGGED);
    p.hold(0);
    tick();
    await finish();
    const path = p.trace("mover", "center", "x", [-1, -0.5, 0.5, 1]);
    assert.deepEqual(
      path.map((v) => v?.[0]),
      [-1, -0.5, 0.5, 1],
    );
    assert.equal(searches.busy, false);
  });
});

void suite("searches made ahead", () => {
  void test("a turn playing has its labels laid out before they come", async () => {
    const { p, clock, drawn, searches, finish } = harness(dotsThenLabels());
    await p.play(0);
    const came = p.player.schedule(0).changes.at(-1)!;
    for (clock.now = 0.05; clock.now < came.start - 0.1; clock.now += 0.1) {
      tick();
      await finish();
    }
    assert.ok(!labeled(drawn.at(-1)), "not shown before their word");
    // From here no search is made, and none is waited on.
    for (; clock.now < p.duration(0); clock.now += 0.1) {
      const before = drawn.length;
      tick();
      assert.equal(searches.busy, false);
      assert.equal(drawn.length, before + 1, `drawn at ${clock.now}`);
    }
    assert.ok(labeled(drawn.at(-1)));
  });

  void test("a page no one plays searches for nothing but what it shows", async () => {
    const { p, searches } = harness(dotsThenLabels());
    p.cue(0);
    for (let i = 0; i < 5; i++) {
      tick();
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(searches.busy, false);
  });
});
