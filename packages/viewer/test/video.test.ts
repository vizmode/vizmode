import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import { frameMoment, planVideo } from "@vizmode/core";
import type { Beat, PlayFrame } from "@vizmode/scene";
import { Player, frameToSvg } from "@vizmode/scene";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { Narration, Sounding } from "../src/audio.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";

const shaper = await testShaper();

/** Animation frames, run by hand. */
let pending: FrameRequestCallback[] = [];
globalThis.requestAnimationFrame = (callback) => {
  pending.push(callback);
  return pending.length;
};

function entry(id: string, beat: Beat, lines: BeatEntry["lines"]): BeatEntry {
  return {
    id,
    beat,
    library: 0,
    scene: "main",
    committed: "2026-12-01T00:00:00.000Z",
    lines,
  };
}

/** Even character timing over `seconds`, as the speech service gives. */
function voiced(id: string, text: string, seconds: number) {
  const n = text.length;
  return {
    id,
    text,
    audio: `audio/${id}`,
    alignment: {
      chars: Array.from({ length: text.length }, (_, i) => text.charAt(i)),
      starts: Array.from({ length: text.length }, (_, i) => (i / n) * seconds),
      ends: Array.from(
        { length: text.length },
        (_, i) => ((i + 1) / n) * seconds,
      ),
    },
  };
}

/**
 * A moon on a clock, which keeps moving all through the story; a turn
 * that moves something else on a word of voiced narration; and a turn
 * that opens a new scene, carrying the moon across the cut.
 */
const STORY: BeatEntry[] = [
  entry(
    "b1",
    {
      params: { t: { value: 0, clock: true } },
      script: [
        { say: "A moon goes round." },
        {
          add: {
            id: "moon",
            use: "Dot",
            props: { at: { $: "[2 * cos(t), 2 * sin(t)]" } },
          },
        },
        { add: { id: "dot", use: "Dot", props: { at: [-5, -2] } } },
      ],
    },
    [{ id: "l1", text: "A moon goes round." }],
  ),
  entry(
    "b2",
    {
      script: [
        { say: "The dot slides right, slowly." },
        { set: "dot", props: { at: [5, -2] }, at: "right", over: "line" },
      ],
    },
    [voiced("l1", "The dot slides right, slowly.", 2.4)],
  ),
  entry(
    "b3",
    {
      scene: { name: "far", carry: ["moon"] },
      script: [{ say: "Far away, it keeps going." }],
    },
    [voiced("l1", "Far away, it keeps going.", 1.8)],
  ),
];

void suite("a video of the story", () => {
  void test("shows what the viewer shows, playing the story through", async () => {
    pending = [];
    const clock = { now: 0 };
    const narration = {
      now: () => clock.now,
      play: (): Promise<Sounding | null> => Promise.resolve(null),
      stop: () => undefined,
      load: () => Promise.resolve(),
      ready: () => Promise.resolve(),
      settled: () => true,
      muted: false,
      tones: () => undefined,
    };
    const drawn: PlayFrame[] = [];
    const p = new Playback(
      new Player(shaper),
      narration as unknown as Narration,
      { draw: () => undefined } as unknown as Renderer,
      { send: () => undefined } as Partial<Source> as Source,
      {
        caption: () => undefined,
        status: () => undefined,
        chapter: () => undefined,
        position: () => undefined,
        drawn: (f) => drawn.push(f),
      },
    );
    p.speech = false;
    for (const e of STORY) {
      p.add(e, undefined);
    }
    const plan = planVideo(p.player, p.entries, 30);
    assert.deepEqual(plan.timeline, p.timeline());
    assert.equal(plan.narration.length, 2);

    await p.play(0, STORY.length - 1);
    const svg = (f: PlayFrame) => frameToSvg(f, { width: 640 });
    // Every frame but the last, whose rest the viewer times by the wall
    // clock: a few each second, and every one through the scene cut.
    const cut = plan.timeline.spans[2]!;
    const frames = [];
    for (let k = 0; k < plan.frames - 1; k++) {
      const inCut = k / 30 >= cut.start - 0.1 && k / 30 <= cut.start + 1.2;
      if (inCut || k % 7 === 0) {
        frames.push(k);
      }
    }
    let compared = 0;
    for (const k of frames) {
      clock.now = k / 30;
      // A tick that crosses into the next turn starts it and draws
      // nothing; the next one draws.
      const before = drawn.length;
      for (let tries = 0; drawn.length === before && tries < 3; tries++) {
        const run = pending;
        pending = [];
        for (const f of run) {
          f(0);
        }
      }
      const { index, t } = frameMoment(plan, k);
      assert.equal(p.current, index, `frame ${k}: the turn`);
      assert.equal(
        svg(drawn.at(-1)!),
        svg(p.player.frame(index, t, "sequence")),
        `frame ${k} (${(k / 30).toFixed(3)} s): the picture`,
      );
      compared++;
    }
    assert.ok(compared > 40);
  });
});
