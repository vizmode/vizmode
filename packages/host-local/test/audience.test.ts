import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-audience-"));
let counter = 0;

/** A voice that records the speed it was asked for, a second a line. */
class Recorder implements TTSProvider {
  readonly voiceKey = "test:voice";
  readonly speeds: (number | undefined)[] = [];
  speak(
    text: string,
    context: { previous?: string; next?: string; speed?: number },
  ): Promise<Speech> {
    this.speeds.push(context.speed);
    // One entry per code point, as the voice service times characters.
    const chars = Array.from(text);
    return Promise.resolve({
      audio: new Uint8Array([1, 2, 3]),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / chars.length),
        ends: chars.map((_, i) => (i + 1) / chars.length),
      },
    });
  }
}

async function session(tts: TTSProvider | null = null) {
  const channel = new NullChannel();
  const id = `aud${++counter}`;
  const s = await Session.open(
    id,
    // In this process: these tests read the player itself.
    localHost({ session: id, shaper, channel, tts, root, inProcess: true }),
  );
  return { s, channel };
}

const LONG =
  "Plants take in light through their leaves and use it with water from the soil and air to make the sugar they grow on every day.";

void suite("a story's audience", () => {
  void test("for a child, lines rest longer, small text and long lines are warned of, and the readout says how to write", async () => {
    const { s } = await session();
    const beat = (audience?: string) => ({
      ...(audience === undefined ? {} : { story: { audience } }),
      script: [
        { say: LONG },
        {
          add: {
            id: "note",
            use: "Text",
            props: { text: "small print", size: 0.25 },
          },
        },
        { say: "Then it grows." },
      ],
    });
    const general = await s.check(beat());
    const child = await s.check(beat("child"));
    assert.equal(general.ok, true);
    assert.equal(child.ok, true);
    const warned = (r: typeof child) => (r.ok ? r.warnings.join("\n") : "");
    assert.doesNotMatch(warned(general), /tall on screen/);
    assert.match(
      warned(child),
      /its text "small print" \(note\.text\) is 0\.25 tall on screen, under the 0\.3 this story's audience reads easily; give it "size": 0\.3, or zoom in/,
    );
    assert.match(
      warned(child),
      /line l1 has 26 words; for a child keep a line to about 16/,
    );
    const r = await s.submit(beat("child"));
    assert.equal(r.ok, true);
    assert.equal(s.record.audience, "child");
    assert.equal(s.record.beats[0]!.audience, "child");
    assert.match(
      await s.snapshot(),
      /\naudience: child · lines of 16 words or fewer, one idea each/,
    );
    // The rest between lines is the child's, longer than anyone's.
    const lines = s.player().schedule(0).lines;
    const gap = lines[1]!.start - lines[0]!.end;
    assert.ok(Math.abs(gap - 0.9) < 1e-9, `gap ${gap}`);
  });

  void test("the voice is asked to slow for a child, and a change of audience tells every beat again", async () => {
    const tts = new Recorder();
    const { s, channel } = await session(tts);
    await s.submit({ script: [{ say: "One." }] });
    await s.speech("b1");
    assert.deepEqual(tts.speeds, [undefined]);
    const before = s.record.beats[0]!.lines[0]!.audio;
    assert.ok(before !== undefined);
    await s.submit({ story: { audience: "child" }, script: [{ say: "Two." }] });
    await s.speech("b1");
    await s.speech("b2");
    // b1 is spoken again at the child's pace, under a key of its own.
    assert.deepEqual(
      tts.speeds.slice(1).sort((x, y) => (x ?? 0) - (y ?? 0)),
      [0.85, 0.85],
    );
    assert.equal(s.record.beats[0]!.audience, "child");
    assert.notEqual(s.record.beats[0]!.lines[0]!.audio, before);
    // Views are told every beat is now told to a child.
    const replaced = channel.sent.find((m) => m.type === "replace");
    assert.ok(replaced?.type === "replace");
    assert.deepEqual(
      replaced.entries.map((e) => e.audience),
      ["child"],
    );
    // Back to a general audience: the stamp goes, and so does the speed.
    await s.submit({
      story: { audience: "general" },
      script: [{ say: "Three." }],
    });
    await s.speech("b3");
    assert.equal(s.record.audience, undefined);
    assert.equal(s.record.beats[0]!.audience, undefined);
    assert.deepEqual(tts.speeds.slice(-1), [undefined]);
  });

  void test("an unknown audience is refused, saying which there are", async () => {
    const { s } = await session();
    const r = await s.submit({
      story: { audience: "kids" },
      script: [{ say: "Hi." }],
    });
    assert.equal(r.ok, false);
    assert.match(
      r.ok ? "" : r.errors.join("\n"),
      /story\.audience: who the story is told to, one of "child", "general", "expert"/,
    );
  });
});
