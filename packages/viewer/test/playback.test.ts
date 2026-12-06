import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry, ViewerEvent } from "@vizmode/core";
import type { Beat } from "@vizmode/scene";
import { Player } from "@vizmode/scene";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { Narration } from "../src/audio.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";

const shaper = await testShaper();

/** Animation frames, run by hand. */
let frames: FrameRequestCallback[] = [];
globalThis.requestAnimationFrame = (callback) => {
  frames.push(callback);
  return frames.length;
};

/**
 * A playback with everything around it faked: a clock moved by hand
 * instead of the audio's, no sound, and a record of what it showed and
 * reported.
 */
function harness() {
  frames = [];
  const clock = { now: 0 };
  const narration = {
    now: () => clock.now,
    play: () => Promise.resolve(),
    stop: () => undefined,
    load: () => Promise.resolve(),
    ready: () => Promise.resolve(),
    settled: () => true,
    muted: false,
  } as unknown as Narration;
  const drawn: number[] = [];
  const renderer = {
    draw: (marks: readonly unknown[]) => drawn.push(marks.length),
  } as unknown as Renderer;
  const sent: Omit<ViewerEvent, "at">[] = [];
  const source = { send: (e) => sent.push(e) } as Partial<Source> as Source;
  const positions: number[] = [];
  const p = new Playback(new Player(shaper), narration, renderer, source, {
    caption: () => undefined,
    status: () => undefined,
    chapter: () => undefined,
    position: (t) => positions.push(t),
  });
  // No narration to wait for: the beats have no audio, and say so.
  p.speech = false;
  const tick = () => {
    const pending = frames;
    frames = [];
    for (const f of pending) {
      f(0);
    }
  };
  return { p, clock, drawn, sent, positions, tick };
}

/** A committed turn, long enough ago that no narration is awaited. */
function entry(
  id: string,
  beat: Beat,
  committed = "2026-12-01T00:00:00.000Z",
): BeatEntry {
  const says = beat.script.flatMap((s) => ("say" in s ? [s.say] : []));
  return {
    id,
    beat,
    library: 0,
    scene: "main",
    committed,
    lines: says.map((text, i) => ({ id: `l${i + 1}`, text })),
  };
}

const B1 = entry("b1", {
  script: [
    { say: "A dot." },
    { add: { id: "dot", use: "Dot", props: { at: [-2, 0] } } },
  ],
});
const B2 = entry("b2", {
  script: [
    { say: "It moves to the right, and keeps going for a while." },
    { set: "dot", props: { at: [2, 0] } },
  ],
});
const B2_FIXED = entry(
  "b2",
  {
    script: [
      { say: "It moves up instead." },
      { set: "dot", props: { at: [-2, 2] } },
    ],
  },
  "2026-12-02T00:00:00.000Z",
);

/** Lets the async parts of a play run. */
const settle = () => new Promise((r) => setTimeout(r, 0));

void suite("Playback, when turns are edited", () => {
  void test("a replaced turn that is playing starts over in its new version", async () => {
    const { p, clock, sent, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(1);
    clock.now = 1.5;
    tick();
    assert.ok(positions.at(-1)! > 1, "playing, 1.5 s in");
    const r = p.replace([{ entry: B2_FIXED, library: undefined }]);
    assert.deepEqual(r, { edited: 1, idle: false });
    await settle();
    tick();
    assert.equal(positions.at(-1), 0, "back at the start");
    assert.ok(p.playing);
    assert.equal(p.entries[1], B2_FIXED);
    assert.equal(p.player.schedule(1).lines[0]!.text, "It moves up instead.");
    assert.deepEqual(
      sent.filter((e) => e.kind === "play").map((e) => e.beat),
      ["b2", "b2"],
    );
  });

  void test("a replaced turn that is paused stays paused, at its start", () => {
    const { p, clock, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.hold(1);
    p.resume();
    clock.now = 2;
    tick();
    p.pause();
    assert.ok(p.paused);
    p.replace([{ entry: B2_FIXED, library: undefined }]);
    tick();
    assert.ok(p.paused);
    assert.equal(positions.at(-1), 0);
  });

  void test("a view at rest reports the edit as idle, and later turns start from it", () => {
    const { p } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.hold(1);
    const dotAt = () =>
      p.player.frame(1, 0, "alone").nodes.get("dot")!.anchors.center!;
    assert.deepEqual(dotAt(), [-2, 0]);
    const moved = entry(
      "b1",
      {
        script: [
          { say: "A dot, lower." },
          { add: { id: "dot", use: "Dot", props: { at: [-2, -1] } } },
        ],
      },
      "2026-12-02T00:00:00.000Z",
    );
    assert.deepEqual(p.replace([{ entry: moved, library: undefined }]), {
      edited: 0,
      idle: true,
    });
    assert.deepEqual(dotAt(), [-2, -1]);
    // The same version again, as from a state read later, edits nothing.
    assert.deepEqual(p.replace([{ entry: moved, library: undefined }]), {
      edited: null,
      idle: false,
    });
  });

  void test("removing the last turn shows the one before, then nothing", () => {
    const { p, drawn } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.hold(1);
    p.removeLast("b1");
    assert.equal(p.entries.length, 2, "only the last turn can go");
    p.removeLast("b2");
    assert.equal(p.entries.length, 1);
    assert.equal(p.player.length, 1);
    assert.equal(p.current, 0);
    p.removeLast("b1");
    assert.equal(p.current, -1);
    assert.equal(drawn.at(-1), 0, "the stage is cleared");
  });

  void test("a run going on into a removed turn stops before it", async () => {
    const { p, clock, sent, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(0, 1);
    p.removeLast("b2");
    clock.now = p.duration(0) + 0.5;
    tick();
    assert.equal(p.playing, false);
    assert.equal(p.current, 0);
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1", "ended b1"],
    );
  });
});
