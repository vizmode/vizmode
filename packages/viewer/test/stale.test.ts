import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry, LibraryVersion } from "@vizmode/core";
import type { Beat } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  Player,
  STANDARD_COMPONENTS,
  foldBeat,
} from "@vizmode/scene";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { Narration, Sounding } from "../src/audio.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";
import { cannotDraw, tooOld } from "../src/stale.ts";

const shaper = await testShaper();

let frames: FrameRequestCallback[] = [];
globalThis.requestAnimationFrame = (callback) => {
  frames.push(callback);
  return frames.length;
};

const DOTS: Beat = {
  script: [
    { say: "Two dots." },
    { add: { id: "a", use: "Dot", props: { at: [-2, 0], label: "a" } } },
    { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
  ],
};

/** What this build makes of a beat folded from the start. */
const unknownIn = (
  beat: Beat,
  standardProps?: Readonly<Record<string, readonly string[]>>,
) =>
  cannotDraw(
    foldBeat(EMPTY_SCENE, beat, STANDARD_COMPONENTS),
    STANDARD_COMPONENTS,
    standardProps,
  );

void suite("when a view says it is too old", () => {
  void test("a build different from the server's alone says nothing", () => {
    assert.equal(tooOld("newer", "mine", 0), false);
  });

  void test("a turn it can't draw says so only when the server runs another build", () => {
    assert.equal(tooOld("newer", "mine", 1), true);
    // The same build failing is a fault to report, not a reason to reopen.
    assert.equal(tooOld("mine", "mine", 1), false);
    // A story's own page or a file names no build, and is never older.
    assert.equal(tooOld(undefined, "mine", 1), false);
  });
});

void suite("what of a turn this build can't draw", () => {
  void test("a turn of components and props it knows: nothing", () => {
    assert.deepEqual(unknownIn(DOTS, { Dot: ["at", "label"] }), []);
    // Beats committed before the list was kept are read without it.
    assert.deepEqual(unknownIn(DOTS), []);
  });

  void test("a component it lacks", () => {
    const beat: Beat = {
      script: [
        { say: "A hologram." },
        { add: { id: "h", use: "Hologram", props: { at: [0, 0] } } },
      ],
    };
    assert.deepEqual(unknownIn(beat), ["component Hologram"]);
    // Named by the committing build, though no node of it is left.
    assert.deepEqual(unknownIn(DOTS, { Hologram: [] }), ["component Hologram"]);
  });

  void test("a prop the committing build knows and its own component lacks", () => {
    const beat: Beat = {
      script: [
        { say: "A glowing dot." },
        { add: { id: "a", use: "Dot", props: { at: [0, 0], glow: 0.5 } } },
      ],
    };
    assert.deepEqual(unknownIn(beat, { Dot: ["at", "glow"] }), [
      "Dot prop glow",
    ]);
  });

  void test("a misspelled prop the server only warned about is no sign of age", () => {
    const beat: Beat = {
      script: [
        { say: "A dot." },
        { add: { id: "a", use: "Dot", props: { at: [0, 0], colour: "red" } } },
      ],
    };
    // The committing build lists only the props it knows itself.
    assert.deepEqual(unknownIn(beat, { Dot: ["at"] }), []);
  });

  void test("a step of a kind it does not know", () => {
    const beat = {
      script: [
        { say: "A dot sparkles." },
        { add: { id: "a", use: "Dot" } },
        { sparkle: "a" },
      ],
    } as unknown as Beat;
    const unknown = unknownIn(beat);
    assert.equal(unknown.length, 1);
    assert.match(unknown[0]!, /is not a step this format knows/);
  });
});

/** A playback whose view records what it can't draw, turn by turn. */
function harness() {
  frames = [];
  const narration = {
    now: () => 0,
    play: (): Promise<Sounding | null> => Promise.resolve(null),
    stop: () => undefined,
    load: () => Promise.resolve(),
    ready: () => Promise.resolve(),
    settled: () => true,
    muted: false,
    tones: () => undefined,
  };
  const renderer = { draw: () => undefined } as unknown as Renderer;
  const source = { send: () => undefined } as Partial<Source> as Source;
  const said: { beat: string; what: readonly string[]; whole: boolean }[] = [];
  const p = new Playback(
    new Player(shaper),
    narration as unknown as Narration,
    renderer,
    source,
    {
      caption: () => undefined,
      status: () => undefined,
      chapter: () => undefined,
      position: () => undefined,
      unable: (beat, what, whole) => said.push({ beat, what, whole }),
    },
  );
  p.speech = false;
  const tick = () => {
    const pending = frames;
    frames = [];
    for (const f of pending) {
      f(0);
    }
  };
  return { p, said, tick };
}

function entry(id: string, beat: Beat, extra: Partial<BeatEntry> = {}) {
  const says = beat.script.flatMap((s) => ("say" in s ? [s.say] : []));
  return {
    id,
    beat,
    library: 0,
    scene: "main",
    committed: "2026-12-01T00:00:00.000Z",
    lines: says.map((text, i) => ({ id: `l${i + 1}`, text })),
    ...extra,
  } satisfies BeatEntry;
}

/** A session's component, compiled, drawing with what the kit has. */
const RING = (draw: string) => `const { component, z } = require("vizmode");
const kit = require("vizmode");
module.exports.default = component({
  props: z.object({}),
  render() {
    return ${draw};
  },
});`;

const ringVersion = (draw: string): LibraryVersion => ({
  version: 1,
  sources: { Ring: "// source" },
  compiled: { Ring: RING(draw) },
});

const RING_BEAT: Beat = {
  script: [{ say: "A ring." }, { add: { id: "r", use: "Ring" } }],
};

void suite("a playback says what of each turn it can't draw", () => {
  void test("as each turn arrives, nothing for a turn it knows", () => {
    const { p, said } = harness();
    p.add(
      entry("b1", DOTS, { standardProps: { Dot: ["at", "label"] } }),
      undefined,
    );
    assert.deepEqual(said, [{ beat: "b1", what: [], whole: true }]);
  });

  void test("a turn using what a newer build has, and again once it is replaced", () => {
    const { p, said } = harness();
    p.add(entry("b1", DOTS), undefined);
    const glowing = entry(
      "b2",
      {
        script: [{ say: "It glows." }, { set: "a", props: { glow: 1 } }],
      },
      { standardProps: { Dot: ["at", "glow", "label"] } },
    );
    p.add(glowing, undefined);
    assert.deepEqual(said.at(-1), {
      beat: "b2",
      what: ["Dot prop glow"],
      whole: true,
    });
    p.replace([
      {
        entry: entry(
          "b2",
          {
            script: [{ say: "It moves." }, { set: "a", props: { at: [0, 1] } }],
          },
          { committed: "2026-12-02T00:00:00.000Z" },
        ),
        library: undefined,
      },
    ]);
    assert.deepEqual(said.at(-1), { beat: "b2", what: [], whole: true });
  });

  void test("a component whose code calls on what this build's kit lacks fails as drawn", async () => {
    const { p, said, tick } = harness();
    p.add(
      { ...entry("b1", RING_BEAT), library: 1 },
      ringVersion("kit.glowRing(1)"),
    );
    assert.deepEqual(said, [{ beat: "b1", what: [], whole: true }]);
    p.hold(0);
    tick();
    await new Promise((r) => setTimeout(r, 0));
    tick();
    const drawn = said.filter((s) => !s.whole);
    assert.equal(drawn.length, 1);
    assert.equal(drawn[0]!.beat, "b1");
    assert.match(drawn[0]!.what[0]!, /^r: .*glowRing/);
  });

  void test("a library version this build can't run leaves its components out, and says so", () => {
    const { p, said } = harness();
    // A version number of its own: the page keeps each version it linked.
    p.add(
      { ...entry("b1", RING_BEAT), library: 2 },
      {
        version: 2,
        sources: { Ring: "// source" },
        compiled: { Ring: `require("vizmode").newThing();` },
      },
    );
    assert.equal(said.length, 1);
    assert.equal(said[0]!.whole, true);
    assert.match(said[0]!.what[0]!, /^library v2: /);
    assert.ok(said[0]!.what.includes("component Ring"));
  });
});
