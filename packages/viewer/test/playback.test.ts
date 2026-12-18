import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry, ViewerEvent } from "@vizmode/core";
import type { Beat, Mark } from "@vizmode/scene";
import { Player, markBox } from "@vizmode/scene";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { Narration, Sounding } from "../src/audio.ts";
import type { PlayState } from "../src/playback.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";

const shaper = await testShaper();

/** Animation frames asked for, by id, run by hand. */
let frames = new Map<number, FrameRequestCallback>();
let frameIds = 0;
globalThis.requestAnimationFrame = (callback) => {
  frames.set(++frameIds, callback);
  return frameIds;
};
globalThis.cancelAnimationFrame = (id) => {
  frames.delete(id);
};

/**
 * A playback with everything around it faked: a clock moved by hand
 * instead of the audio's, no sound, and a record of what it showed and
 * reported.
 */
function harness() {
  frames = new Map();
  const clock = { now: 0 };
  const narration = {
    now: () => clock.now,
    /** The origin of each chapter's lines played. */
    played: [] as number[],
    /** The audio of each chapter's lines played, by line. */
    voices: [] as (string | undefined)[][],
    play: (
      lines: readonly { audio?: string }[],
      origin: number,
    ): Promise<Sounding | null> => {
      narration.played.push(origin);
      narration.voices.push(lines.map((l) => l.audio));
      return Promise.resolve(null);
    },
    /** How often the narration was stopped. */
    stopped: 0,
    stop: () => {
      narration.stopped++;
    },
    load: () => Promise.resolve(),
    ready: () => Promise.resolve(),
    settled: () => true,
    muted: false,
    tones: () => undefined,
    /** How often the Tones were quieted. */
    quieted: 0,
    quiet: () => {
      narration.quieted++;
    },
  };
  const drawn: number[] = [];
  const shown: (readonly unknown[])[] = [];
  const renderer = {
    draw: (marks: readonly unknown[]) => {
      drawn.push(marks.length);
      shown.push(marks);
    },
  } as unknown as Renderer;
  const sent: Omit<ViewerEvent, "at">[] = [];
  const source = { send: (e) => sent.push(e) } as Partial<Source> as Source;
  const positions: number[] = [];
  const states: PlayState[] = [];
  /** What the view's status said, in order, null for nothing. */
  const statuses: (string | null)[] = [];
  /** What the view was told of waiting for a voice, in order. */
  const waits: boolean[] = [];
  const p = new Playback(
    new Player(shaper),
    narration as unknown as Narration,
    renderer,
    source,
    {
      caption: () => undefined,
      status: (text) => {
        statuses.push(text);
      },
      waiting: (on) => {
        waits.push(on);
      },
      chapter: () => undefined,
      position: (t, _total, state) => {
        positions.push(t);
        states.push(state);
      },
    },
  );
  // No narration to wait for: the beats have no audio, and say so.
  p.speech = false;
  const tick = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const f of pending) {
      f(0);
    }
  };
  return {
    p,
    clock,
    drawn,
    shown,
    sent,
    positions,
    states,
    statuses,
    waits,
    tick,
    narration,
  };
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
  void test("a replaced turn that is playing plays on in its new version from the same moment", async () => {
    const { p, clock, sent, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(1);
    clock.now = 1.5;
    tick();
    const was = positions.at(-1)!;
    assert.ok(was > 1, "playing, 1.5 s in");
    const r = p.replace([{ entry: B2_FIXED, library: undefined }]);
    assert.deepEqual(r, { edited: 1, idle: false });
    await settle();
    tick();
    // The user never loses their place: not back to the turn's start.
    assert.ok(Math.abs(positions.at(-1)! - was) < 1e-9, "where it was");
    assert.ok(p.playing);
    assert.equal(p.entries[1], B2_FIXED);
    assert.equal(p.player.schedule(1).lines[0]!.text, "It moves up instead.");
    assert.deepEqual(
      sent.filter((e) => e.kind === "play").map((e) => e.beat),
      ["b2", "b2"],
    );
  });

  void test("a replaced turn that is paused stays paused, at the same moment", () => {
    const { p, clock, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.hold(1);
    p.resume();
    clock.now = 1;
    tick();
    p.pause();
    tick();
    const was = positions.at(-1)!;
    assert.ok(p.paused);
    assert.ok(was > p.timeline().spans[1]!.start);
    p.replace([{ entry: B2_FIXED, library: undefined }]);
    tick();
    assert.ok(p.paused);
    assert.ok(Math.abs(positions.at(-1)! - was) < 1e-9);
    assert.deepEqual(p.head, { turn: 1, t: 1, end: false });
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

/** A third turn that opens a new scene, so it has a cut in sequence. */
const B3 = entry("b3", {
  scene: { name: "next", transition: "cut" },
  script: [
    { say: "A new scene, with a square." },
    { add: { id: "sq", use: "Box", props: { at: [0, 0] } } },
  ],
});

void suite("Playback, on the story's timeline", () => {
  void test("lays out every turn, the scene's cut included", () => {
    const { p } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.add(B3, undefined);
    const tl = p.timeline();
    assert.equal(tl.spans.length, 3);
    assert.equal(tl.spans[1]!.start, p.duration(0));
    assert.equal(
      tl.spans[2]!.cut,
      p.player.duration(2, "sequence") - p.player.duration(2, "alone"),
    );
    assert.ok(tl.spans[2]!.cut > 0 && tl.spans[2]!.scene);
    assert.equal(tl.total, tl.spans[2]!.end);
  });

  void test("a seek while playing plays on from that moment of another turn", async () => {
    const { p, clock, sent, positions, states, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(0, 1);
    clock.now = 0.5;
    tick();
    const target = p.timeline().spans[1]!.start + 1;
    p.seek(target);
    await settle();
    tick();
    assert.equal(p.current, 1);
    assert.ok(p.playing);
    assert.ok(Math.abs(positions.at(-1)! - target) < 1e-9);
    assert.equal(states.at(-1), "playing");
    assert.deepEqual(
      sent.filter((e) => e.kind === "play").map((e) => e.beat),
      ["b1", "b2"],
    );
  });

  void test("a control in hand holds the story where it is, and it goes on from there when let go (#219)", async () => {
    const { p, clock, sent, states, positions, narration, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(0, 1);
    clock.now = 0.5;
    tick();
    const stops = narration.stopped;
    p.inHand(true);
    // The narration stops where it is.
    assert.equal(narration.stopped, stops + 1);
    const at = positions.at(-1)!;
    // Long past b1's end, the hand still on the control: nothing moves.
    clock.now = p.duration(0) + 6;
    tick();
    tick();
    assert.equal(p.current, 0, "still b1");
    assert.ok(Math.abs(positions.at(-1)! - at) < 1e-9, "where it was held");
    // No pause: the run plays on, and Claude hears of nothing.
    assert.ok(p.playing);
    assert.ok(!p.paused);
    assert.ok(
      states.every((s) => s === "playing"),
      states.join(),
    );
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1"],
    );
    // A second hand, then the first let go: still held.
    p.inHand(true);
    p.inHand(false);
    clock.now += 1;
    tick();
    assert.ok(Math.abs(positions.at(-1)! - at) < 1e-9, "held by the other");
    // Let go: the narration goes on from that moment, not from b1's
    // start, nor from where the clock got to meanwhile.
    p.inHand(false);
    assert.equal(narration.played.at(-1), clock.now - 0.5);
    clock.now += 0.25;
    tick();
    assert.ok(
      Math.abs(positions.at(-1)! - (at + 0.25)) < 1e-9,
      "a quarter second on",
    );
    // And on into b2 as it would have, once b1 ends.
    clock.now += p.duration(0);
    tick();
    await settle();
    tick();
    assert.equal(p.current, 1);
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1", "ended b1", "play b2"],
    );
    // Let go more often than taken, the count never goes below none.
    p.inHand(false);
    p.inHand(true);
    clock.now += 0.1;
    tick();
    const held = positions.at(-1)!;
    clock.now += 1;
    tick();
    assert.ok(Math.abs(positions.at(-1)! - held) < 1e-9, "held again");
    p.inHand(false);
  });

  void test("a play begun while a control is in hand begins held, as a seek a slider makes does (#219)", async () => {
    const { p, clock, positions, narration, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.inHand(true);
    await p.play(0, 1);
    const plays = narration.played.length;
    clock.now = 3;
    tick();
    assert.ok(p.playing);
    assert.ok(positions.at(-1)! < 1e-9, "held at its start");
    // A slider that scrubs the story seeks while in hand: it rests at
    // the moment sought, held.
    const tl = p.timeline();
    p.seek(tl.spans[1]!.start + 1);
    clock.now = 10;
    tick();
    assert.ok(Math.abs(positions.at(-1)! - (tl.spans[1]!.start + 1)) < 1e-6);
    assert.equal(narration.played.length, plays, "nothing sounded while held");
    p.inHand(false);
    assert.equal(narration.played.length, plays + 1, "sounded once let go");
    clock.now = 10.5;
    tick();
    assert.ok(
      Math.abs(positions.at(-1)! - (tl.spans[1]!.start + 1.5)) < 1e-6,
      "and goes on from there",
    );
  });

  void test("paused while a control is in hand, it stays paused when let go", async () => {
    const { p, clock, sent, tick } = harness();
    p.add(B1, undefined);
    await p.play(0);
    clock.now = 0.5;
    tick();
    p.inHand(true);
    clock.now = 2;
    p.pause();
    p.inHand(false);
    clock.now = 3;
    tick();
    assert.ok(p.paused);
    assert.ok(Math.abs(p.head.t - 0.5) < 1e-9, "paused where it was held");
    assert.deepEqual(
      sent.map((e) => e.kind),
      ["play", "pause"],
    );
  });

  void test("a seek while at rest rests there, and play goes on through the story", async () => {
    const { p, clock, positions, states, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.hold(1);
    tick();
    assert.equal(states.at(-1), "ended");
    p.seek(1);
    tick();
    assert.equal(p.current, 0);
    assert.ok(p.paused);
    assert.equal(positions.at(-1), 1);
    assert.equal(states.at(-1), "paused");
    p.resume();
    clock.now = p.duration(0) + 0.5;
    tick();
    assert.equal(p.current, 1, "played on into the next turn");
    assert.ok(p.playing);
  });

  void test("the story's end rests at the last turn's end, ready to replay", () => {
    const { p, positions, states, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.hold(0);
    p.seek(p.timeline().total);
    tick();
    assert.equal(p.current, 1);
    assert.equal(p.paused, false);
    assert.equal(states.at(-1), "ended");
    assert.equal(positions.at(-1), p.timeline().total);
  });

  void test("a run started from a seek stops where the limit says", async () => {
    const { p, clock, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    // As in a view pinned to b1: the turns up to it play on to it only.
    p.limit = () => 0;
    p.hold(0);
    p.seek(0.5);
    p.resume();
    clock.now = p.duration(0) + 0.5;
    tick();
    assert.equal(p.playing, false);
    assert.equal(p.current, 0);
  });

  void test("a seek into a scene's cut plays the cut", () => {
    const { p, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B3, undefined);
    p.hold(0);
    const span = p.timeline().spans[1]!;
    p.seek(span.start + span.cut / 2);
    tick();
    assert.equal(p.current, 1);
    assert.ok(Math.abs(positions.at(-1)! - (span.start + span.cut / 2)) < 1e-9);
  });
});

void suite("Playback, reporting whether a turn was heard", () => {
  void test("a play says it was silent, and why", async () => {
    const { p, sent, narration } = harness();
    p.speech = true;
    narration.play = () =>
      Promise.resolve({ sound: "off", why: "the player is muted" });
    p.add(B1, undefined);
    await p.play(0);
    await settle();
    assert.deepEqual(
      sent.filter((e) => e.kind === "play"),
      [
        {
          kind: "play",
          beat: "b1",
          sound: "off",
          message: "the player is muted",
        },
      ],
    );
  });

  void test("a chapter that takes up its sound late says it plays with sound, and at rest says nothing", async () => {
    const { p, sent, narration } = harness();
    p.speech = true;
    narration.play = () => Promise.resolve({ sound: "off", why: "no output" });
    p.add(B1, undefined);
    p.heard();
    await p.play(0);
    await settle();
    p.heard();
    assert.deepEqual(
      sent.filter((e) => e.kind === "play").map((e) => [e.beat, e.sound]),
      [
        ["b1", "off"],
        ["b1", "on"],
      ],
    );
  });

  void test("a session without speech has nothing to say about sound", async () => {
    const { p, sent, narration } = harness();
    narration.play = () => Promise.resolve({ sound: "off", why: "never" });
    p.add(B1, undefined);
    await p.play(0);
    await settle();
    assert.deepEqual(
      sent.filter((e) => e.kind === "play"),
      [{ kind: "play", beat: "b1" }],
    );
  });

  void test("a turn's play goes before its end, even with its sound unknown", async () => {
    const { p, clock, sent, narration, tick } = harness();
    narration.play = () => new Promise<never>(() => undefined);
    p.add(B1, undefined);
    await p.play(0);
    clock.now = p.duration(0) + 0.1;
    tick();
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1", "ended b1"],
    );
  });

  void test("a pause the viewer makes itself is not reported as the user's", async () => {
    const { p, clock, sent, tick } = harness();
    p.add(B1, undefined);
    await p.play(0);
    clock.now = 0.5;
    tick();
    p.pause(false);
    assert.ok(p.paused);
    assert.equal(sent.filter((e) => e.kind === "pause").length, 0);
  });
});

void suite("Playback, paused while a play waits for its voice", () => {
  void test("the play never begins: it rests at its start, to go on from there", async () => {
    const { p, clock, sent, tick, narration } = harness();
    p.speech = true;
    // The voice decodes slowly, as on a phone: the play waits for it.
    let decoded = () => undefined as void;
    narration.ready = () =>
      new Promise<void>((r) => {
        decoded = r;
      });
    p.add(
      { ...B2, lines: B2.lines.map((l) => ({ ...l, audio: "voice" })) },
      undefined,
    );
    const playing = p.play(0);
    await settle();
    p.pause();
    decoded();
    await playing;
    clock.now = 2;
    tick();
    assert.equal(p.playing, false, "the pause held");
    assert.ok(p.paused);
    assert.deepEqual(p.head, { turn: 0, t: 0, end: false });
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["pause b2"],
    );
    // Play from there starts the turn, with its voice.
    narration.ready = () => Promise.resolve();
    await p.play(0);
    assert.ok(p.playing);
  });
});

void suite("Playback, at a story's poster", () => {
  void test("shows the poster while it rests at the start, and plays the story from there", () => {
    const { p, clock, shown, positions, states, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    const t = p.player.moment(1, "right");
    p.poster(1, t, 0, 1);
    tick();
    assert.deepEqual(shown.at(-1), p.player.frame(1, t, "alone").marks);
    assert.equal(positions.at(-1), 0, "the scrubber at the start");
    assert.equal(states.at(-1), "paused");
    // Play starts the story itself, not the poster's moment.
    p.resume();
    tick();
    assert.ok(p.playing);
    assert.deepEqual(shown.at(-1), p.player.frame(0, 0, "alone").marks);
    // And goes on through every turn.
    clock.now = p.timeline().spans[1]!.start + 0.5;
    tick();
    tick();
    assert.equal(p.current, 1);
  });

  void test("a scrub takes the poster away", () => {
    const { p, shown, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.poster(1, p.player.moment(1, "end"), 0, 1);
    tick();
    p.seek(0.4);
    tick();
    assert.deepEqual(shown.at(-1), p.player.frame(0, 0.4, "sequence").marks);
    assert.equal(positions.at(-1), 0.4);
  });

  void test("one turn rests at its own start under its end, and plays from that start", () => {
    // A reply's view on the site's home page: the second turn alone.
    const { p, shown, positions, states, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    p.poster(1, p.player.moment(1, "end"), 1, 1);
    tick();
    assert.deepEqual(
      shown.at(-1),
      p.player.frame(1, p.player.moment(1, "end"), "alone").marks,
    );
    const start = p.timeline().spans[1]!.start;
    assert.equal(positions.at(-1), start, "the scrubber at the turn's start");
    assert.equal(states.at(-1), "paused");
    assert.deepEqual(p.head, { turn: 1, t: 0, end: false });
    p.resume();
    tick();
    assert.ok(p.playing);
    assert.equal(p.current, 1);
    assert.deepEqual(shown.at(-1), p.player.frame(1, 0, "alone").marks);
  });
});

void suite("Playback, with what the user clicked", () => {
  const TANK = entry("b1", {
    params: {
      a: { value: 0.4, min: 0, max: 1, relax: { to: 0, rate: 0.2 } },
      swing: { value: 99, clock: true },
    },
    script: [
      { say: "Admiration leaks away, unless praise keeps topping it up." },
      {
        add: [
          { id: "tank", use: "Dot", props: { at: { $: "[a, 0]" } } },
          { id: "bat", use: "Dot", props: { at: { $: "[min(swing, 9), 2]" } } },
        ],
      },
    ],
  });
  /** Where the last frame drew a node's dot. */
  const at = (
    shown: readonly (readonly unknown[])[],
    node: string,
  ): number[] => {
    const m = (shown.at(-1) as readonly Mark[]).find(
      (x) => x.key === `${node}/dot`,
    )!;
    const b = markBox(m);
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  };
  const close = (a: number, b: number) =>
    assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

  void test("a value the user sets on a param that relaxes drains from then, and waits while paused", async () => {
    const { p, clock, shown, tick } = harness();
    p.add(TANK, undefined);
    await p.play(0);
    clock.now = 1;
    tick();
    // The script's level, drained for a second.
    close(at(shown, "tank")[0]!, 0.2);
    p.setParam("a", 0.9);
    clock.now = 2;
    tick();
    close(at(shown, "tank")[0]!, 0.7);
    p.pause();
    clock.now = 4;
    tick();
    close(at(shown, "tank")[0]!, 0.7);
    p.resume();
    clock.now = 5;
    tick();
    close(at(shown, "tank")[0]!, 0.5);
    // At rest at the turn's end it drains on, into empty.
    clock.now = 30;
    tick();
    tick();
    close(at(shown, "tank")[0]!, 0);
  });

  void test("a clock the user restarts reads the seconds since, at rest too", async () => {
    const { p, clock, shown, tick } = harness();
    p.add(TANK, undefined);
    await p.play(0);
    clock.now = 1;
    tick();
    close(at(shown, "bat")[0]!, 9);
    p.setParam("swing", 0);
    clock.now = 1.5;
    tick();
    close(at(shown, "bat")[0]!, 0.5);
    // Past the end, resting there, the moment plays on without a jump:
    // the rest counts on from where the run left off.
    const end = p.duration(0);
    clock.now = end + 0.1;
    tick();
    tick();
    assert.equal(p.playing, false);
    const resting = at(shown, "bat")[0]!;
    assert.ok(
      Math.abs(resting - (end + 0.1 - 1)) < 0.05,
      `the moment carries on into the rest: ${resting}, from ${end + 0.1 - 1}`,
    );
  });

  void test("a Toggle thrown on a number glides there, and what integrates it speeds up and slows without a jump (#197)", async () => {
    const { p, clock, shown, tick } = harness();
    p.add(
      entry("b1", {
        params: {
          closed: { value: 0, min: 0, max: 1 },
          pos: { value: 0, integrate: "2 * closed" },
        },
        script: [
          { say: "Close the switch, and the electrons run round the loop." },
          {
            add: [
              { id: "lever", use: "Dot", props: { at: { $: "[closed, 0]" } } },
              { id: "e", use: "Dot", props: { at: { $: "[pos, 2]" } } },
            ],
          },
        ],
      }),
      undefined,
    );
    await p.play(0);
    const glide = { seconds: 0.5, ease: "smooth" } as const;
    clock.now = 1;
    tick();
    close(at(shown, "e")[0]!, 0);
    p.setParam("closed", 1, glide);
    // Half way through the glide: the lever half thrown, the electrons
    // moved only as far as the rate building from rest takes them.
    clock.now = 1.25;
    tick();
    close(at(shown, "lever")[0]!, 0.5);
    close(
      at(shown, "e")[0]!,
      2 * 0.5 * (0.5 ** 6 - 3 * 0.5 ** 5 + 2.5 * 0.5 ** 4),
    );
    clock.now = 1.5;
    tick();
    close(at(shown, "lever")[0]!, 1);
    close(at(shown, "e")[0]!, 0.5);
    clock.now = 2;
    tick();
    close(at(shown, "e")[0]!, 1.5);
    // Thrown back, they slow to a stop where they are.
    p.setParam("closed", 0, glide);
    tick();
    close(at(shown, "e")[0]!, 1.5);
    clock.now = 2.5;
    tick();
    close(at(shown, "lever")[0]!, 0);
    close(at(shown, "e")[0]!, 2);
    clock.now = 3.5;
    tick();
    close(at(shown, "e")[0]!, 2);
  });
});

void suite("Playback, while it can't be seen", () => {
  void test("draws nothing and asks for no frame, and draws now's moment at once when seen again", async () => {
    const { p, clock, drawn, positions, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(1);
    clock.now = 0.5;
    tick();
    const seen = drawn.length;
    p.visible = false;
    assert.equal(frames.size, 0, "no frame asked for");
    clock.now = 2;
    tick();
    assert.equal(drawn.length, seen, "nothing drawn");
    p.visible = true;
    // At once, before any frame: the moment it is at now.
    assert.equal(drawn.length, seen + 1);
    const start = p.timeline().spans[1]!.start;
    assert.ok(Math.abs(positions.at(-1)! - (start + 2)) < 1e-9);
    assert.equal(frames.size, 1, "and on from there, a frame at a time");
  });

  void test("at rest, schedules nothing at all", (t) => {
    const { p, drawn, tick } = harness();
    let timers = 0;
    t.mock.method(globalThis, "setTimeout", () => {
      timers++;
      return 0;
    });
    p.add(B1, undefined);
    p.hold(0);
    tick();
    const seen = drawn.length;
    p.visible = false;
    tick();
    assert.equal(frames.size, 0);
    assert.equal(timers, 0);
    assert.equal(drawn.length, seen);
  });

  void test("quiets its Tones, which follow the picture", () => {
    const { p, narration } = harness();
    p.add(B1, undefined);
    p.hold(0);
    p.visible = false;
    assert.equal(narration.quieted, 1);
    p.visible = false;
    assert.equal(narration.quieted, 1, "once");
  });

  void test("a run plays on through its chapters by the audio's clock, one timer a chapter, drawing nothing", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { p, clock, drawn, sent, states, narration, tick } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(0, 1);
    tick();
    const seen = drawn.length;
    p.visible = false;
    const one = p.duration(0);
    // The timer comes at the end of b1, on the audio's clock.
    clock.now = one - 0.1;
    t.mock.timers.tick((one - 0.1) * 1000);
    assert.equal(p.current, 0, "not before its end");
    clock.now = one + 0.01;
    t.mock.timers.tick(120);
    assert.equal(p.current, 1, "b2 follows on");
    assert.ok(p.playing);
    assert.deepEqual(narration.played, [0, one], "its lines from b1's end");
    // And the run comes to rest at the end of b2.
    const both = one + p.duration(1);
    clock.now = both + 0.01;
    t.mock.timers.tick((p.duration(1) + 0.1) * 1000);
    assert.equal(p.playing, false);
    assert.equal(states.at(-1), "ended");
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1", "ended b1", "play b2", "ended b2"],
    );
    assert.equal(drawn.length, seen, "nothing drawn meanwhile");
    assert.equal(frames.size, 0);
  });

  void test("a pause while unseen clears its timer", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { p, clock, sent } = harness();
    p.add(B1, undefined);
    p.add(B2, undefined);
    await p.play(0, 1);
    p.visible = false;
    p.pause(false);
    clock.now = 60;
    t.mock.timers.tick(60_000);
    assert.equal(p.current, 0);
    assert.deepEqual(
      sent.map((e) => e.kind),
      ["play"],
    );
  });
});

/**
 * The voice of a turn's lines arriving, as the server tells it: each
 * line's audio and timing, then the line no longer on its way.
 */
function voiceArrives(p: Playback, beat: string): void {
  const entry = p.entries.find((e) => e.id === beat)!;
  for (const line of entry.lines) {
    line.audio = `audio/${beat}-${line.id}`;
    line.alignment = {
      chars: Array.from(line.text),
      starts: Array.from(line.text, (_, i) => i * 0.05),
      ends: Array.from(line.text, (_, i) => (i + 1) * 0.05),
    };
    p.timing(beat, line.id);
  }
  p.speaking = [];
}

/** Lets promises run, under mocked timers too. */
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

/** Turns committed this moment, their voice not yet made. */
const NEW_B1 = entry("b1", B1.beat, new Date().toISOString());
const NEW_B2 = entry("b2", B2.beat, new Date().toISOString());

void suite("Playback, waiting for a voice on its way", () => {
  void test("a turn whose voice is on its way waits for it, however long it takes, and plays voiced", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const { p, sent, statuses, narration } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b1/l1"];
    let begun = false;
    const playing = p.play(0).then(() => {
      begun = true;
    });
    await flush();
    // Longer than any clock the player once waited on: still waiting.
    t.mock.timers.tick(6000);
    await flush();
    assert.equal(begun, false, "still waiting after 6 s");
    assert.equal(p.playing, false);
    assert.equal(statuses.at(-1), "narration is on its way…");
    assert.deepEqual(sent, []);
    voiceArrives(p, "b1");
    await playing;
    assert.ok(p.playing, "plays the moment its voice is in");
    assert.deepEqual(narration.voices, [["audio/b1-l1"]], "voiced");
    assert.equal(statuses.at(-1), null, "and says so no longer");
  });

  void test("a turn whose voice is not on its way plays with captions at once", async () => {
    const { p, statuses, narration } = harness();
    p.speech = true;
    // Committed this moment, its line without audio, and not on its
    // way: voice off, held back, or failed.
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b2/l1"];
    await p.play(0);
    assert.ok(p.playing);
    assert.deepEqual(narration.voices, [[undefined]], "captions");
    assert.deepEqual(statuses, [], "never on its way");
  });

  void test("a voice that stops being on its way, failed, held back or the connection lost, ends the wait at once", async () => {
    const { p, statuses, narration } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b1/l1"];
    const playing = p.play(0);
    await flush();
    assert.equal(p.playing, false);
    // What the view sets as its connection is lost (viewer.ts).
    p.speaking = [];
    await playing;
    assert.ok(p.playing);
    assert.deepEqual(narration.voices, [[undefined]], "captions");
    assert.deepEqual(statuses, ["narration is on its way…", null]);
  });

  void test("muted, a play waiting for its voice waits no longer", async () => {
    const { p, narration } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b1/l1"];
    const playing = p.play(0);
    await flush();
    narration.muted = true;
    p.recheck();
    await playing;
    assert.ok(p.playing);
  });

  void test("a run holds at a turn's end for the next turn's voice while it is on its way, then plays it voiced", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const { p, clock, sent, statuses, narration, tick } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    voiceArrives(p, "b1");
    await p.play(0, 1);
    p.add(structuredClone(NEW_B2), undefined);
    p.speaking = ["b2/l1"];
    p.extend(1);
    // Long past b1's end, and past any clock the player once waited on.
    clock.now = p.duration(0) + 6;
    t.mock.timers.tick(6000);
    tick();
    assert.equal(p.current, 0, "held at b1's end");
    assert.ok(p.playing);
    assert.equal(statuses.at(-1), "narration is on its way…");
    voiceArrives(p, "b2");
    tick();
    await flush();
    assert.equal(p.current, 1, "b2 plays once its voice is in");
    assert.deepEqual(narration.voices.at(-1), ["audio/b2-l1"], "voiced");
    assert.equal(statuses.at(-1), null);
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1", "ended b1", "play b2"],
    );
  });

  void test("a pause while it waits ends the wait, and play waits again", async () => {
    const { p, statuses } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b1/l1"];
    const playing = p.play(0);
    await flush();
    p.pause();
    await playing;
    assert.equal(p.playing, false);
    assert.equal(statuses.at(-1), null, "no longer on its way");
    const again = p.play(0);
    await flush();
    assert.equal(statuses.at(-1), "narration is on its way…");
    voiceArrives(p, "b1");
    await again;
    assert.ok(p.playing);
  });
});

void suite("Playback, Play pressed while a voice is on its way", () => {
  void test("plays the turn at once with captions, keeps its timing as it plays, and plays the voice the next time", async () => {
    const { p, clock, statuses, waits, narration, tick } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b1/l1"];
    const playing = p.play(0);
    await flush();
    assert.equal(p.waitingForVoice, true);
    assert.deepEqual(waits, [true], "told it waits");
    const estimated = p.duration(0);
    p.playNow();
    await playing;
    assert.ok(p.playing, "at once");
    assert.equal(p.waitingForVoice, false);
    assert.deepEqual(waits, [true, false]);
    assert.equal(statuses.at(-1), null);
    assert.deepEqual(narration.voices, [[undefined]], "with captions");
    // Its voice arrives part-way: it plays on as it began, on the same
    // timing, its line still captions only.
    clock.now = 0.3;
    tick();
    voiceArrives(p, "b1");
    assert.equal(p.duration(0), estimated, "the timing it began with");
    assert.equal(p.captionsOnly("b1", "l1"), true);
    clock.now = estimated + 0.1;
    tick();
    assert.equal(p.playing, false, "to its end");
    // Played again, it plays its voice, on the voice's timing.
    await p.play(0);
    assert.deepEqual(narration.voices.at(-1), ["audio/b1-l1"], "voiced");
    assert.notEqual(p.duration(0), estimated);
    assert.equal(p.captionsOnly("b1", "l1"), false);
  });

  void test("a pause and a resume keep the captions; a seek back plays the voice", async () => {
    const { p, clock, narration, tick } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    p.speaking = ["b1/l1"];
    const playing = p.play(0);
    await flush();
    p.playNow();
    await playing;
    clock.now = 0.2;
    tick();
    p.pause();
    // Its voice arrives while it is paused part-way.
    voiceArrives(p, "b1");
    p.resume();
    assert.deepEqual(narration.voices.at(-1), [undefined], "still captions");
    p.seek(0);
    assert.deepEqual(narration.voices.at(-1), ["audio/b1-l1"], "voiced");
  });

  void test("a run held at a turn's end for the next one's voice plays it at once, with captions", async () => {
    const { p, clock, sent, narration, waits, tick } = harness();
    p.speech = true;
    p.add(structuredClone(NEW_B1), undefined);
    voiceArrives(p, "b1");
    await p.play(0, 1);
    p.add(structuredClone(NEW_B2), undefined);
    p.speaking = ["b2/l1"];
    p.extend(1);
    clock.now = p.duration(0) + 1;
    tick();
    assert.equal(p.current, 0, "held");
    assert.equal(p.waitingForVoice, true);
    p.playNow();
    tick();
    await flush();
    assert.equal(p.current, 1, "b2 at once");
    assert.ok(p.playing);
    assert.equal(p.waitingForVoice, false);
    assert.deepEqual(waits, [true, false]);
    assert.deepEqual(narration.voices.at(-1), [undefined], "with captions");
    assert.deepEqual(
      sent.map((e) => `${e.kind} ${e.beat}`),
      ["play b1", "ended b1", "play b2"],
    );
  });
});
