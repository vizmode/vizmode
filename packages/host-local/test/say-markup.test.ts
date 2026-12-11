/**
 * A session voicing a line with `<say>` markup: the record keeps the
 * caption and the line as written, the voice is sent what its model
 * takes, a step at the marked word starts as the voice begins it, a new
 * pronunciation is new speech though the caption is the same, a check
 * shows the line as it will be said, and a host with no voice sends
 * nothing.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  Pronunciation,
  Speech,
  TTSProvider,
  VoiceCatalog,
} from "@vizmode/core";
import { Session } from "@vizmode/core";
import {
  EMPTY_SCENE,
  foldBeat,
  schedule,
  timingFromAlignment,
} from "@vizmode/scene";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-say-");
let counter = 0;

/**
 * A speech service saying a tenth of a second a character, with a
 * catalog of one voice that takes `pronunciation`, as its model would.
 */
class Recorder implements TTSProvider {
  readonly spoken: string[] = [];
  readonly voices: VoiceCatalog;
  constructor(pronunciation: Pronunciation) {
    this.voices = {
      voices: {
        test: {
          key: "test",
          name: "Test",
          provider: "elevenlabs",
          id: "test-id",
          model: "test-model",
          pronunciation,
        },
      },
      default: "test",
    };
  }
  speak(text: string): Promise<Speech> {
    this.spoken.push(text);
    const chars = Array.from(text);
    return Promise.resolve({
      audio: new Uint8Array([1, 2, 3]),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  }
}

async function session(tts: Recorder | null): Promise<Session> {
  const id = `say${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts,
      ...(tts === null ? {} : { voices: tts.voices }),
      root,
    }),
  );
}

const SAY = 'It is an old sign; its word was <say ipa="ɑːn" as="ahn">an</say>.';
const CAPTION = "It is an old sign; its word was an.";
const BEAT = {
  script: [
    { say: SAY },
    { add: { id: "sky", use: "Dot", props: { at: [0, 0] } }, at: "an#2" },
  ],
};

void suite("a line with <say> markup in a session", () => {
  void test("the record keeps the caption, the voice is sent quoted IPA, and an#2 starts with it", async () => {
    const tts = new Recorder("ipa");
    const s = await session(tts);
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true, JSON.stringify(r));
    await s.speech("b1");
    const sent = 'It is an old sign; its word was "/ɑːn/".';
    assert.deepEqual(tts.spoken, [sent]);
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.text, CAPTION);
    assert.equal(line.say, SAY);
    assert.equal(line.alignment!.chars.join(""), CAPTION);
    // The step at the caption's second "an" starts when the voice
    // reaches the opening quote of what it was sent.
    const folded = foldBeat(EMPTY_SCENE, BEAT);
    const timed = schedule(
      folded,
      new Map([[line.id, timingFromAlignment(line.text, line.alignment!)]]),
    );
    assert.equal(timed.changes.length, 1);
    const at = timed.lines[0]!.start + sent.indexOf('"/ɑːn/"') / 10;
    assert.ok(Math.abs(timed.changes[0]!.start - at) < 1e-9);
    assert.ok(at > timed.lines[0]!.start + sent.indexOf("an old") / 10);
  });

  void test("a voice that reads no IPA is sent the respelling", async () => {
    const tts = new Recorder("respelling");
    const s = await session(tts);
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    assert.deepEqual(tts.spoken, ["It is an old sign; its word was ahn."]);
  });

  void test("a new pronunciation is spoken again though the caption is the same", async () => {
    const tts = new Recorder("ipa");
    const s = await session(tts);
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    const first = s.record.beats[0]!.lines[0]!.audio;
    // The same line again keeps its speech.
    assert.equal((await s.submit({ ...BEAT, replace: "b1" })).ok, true);
    await s.speech("b1");
    assert.equal(tts.spoken.length, 1);
    assert.equal(s.record.beats[0]!.lines[0]!.audio, first);
    // Another IPA for it is new speech.
    const changed = {
      replace: "b1",
      script: [{ say: SAY.replace("ɑːn", "æn") }, BEAT.script[1]],
    };
    assert.equal((await s.submit(changed)).ok, true);
    await s.speech("b1");
    assert.deepEqual(
      tts.spoken.at(-1),
      'It is an old sign; its word was "/æn/".',
    );
    assert.notEqual(s.record.beats[0]!.lines[0]!.audio, first);
  });

  void test("a draft shows the line as the voice will be sent it", async () => {
    const s = await session(new Recorder("ipa"));
    const r = await s.draft({ ...BEAT, draft: true });
    assert.equal(r.ok, true);
    assert.ok(r.ok);
    assert.deepEqual(r.spoken, [
      'l1: "It is an old sign; its word was "/ɑːn/"."',
    ]);
  });

  void test("a host with no voice captions the text inside and sends nothing", async () => {
    const s = await session(null);
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.text, CAPTION);
    assert.equal(line.audio, undefined);
  });

  void test("a beat whose markup can't be read is refused, naming the beat and line", async () => {
    const s = await session(null);
    assert.equal((await s.submit(BEAT)).ok, true);
    const r = await s.submit({
      script: [{ say: 'Next, <say ipa="AHN">an</say>.', id: "next" }],
    });
    assert.equal(r.ok, false);
    assert.ok(!r.ok);
    assert.match(
      r.errors.join("\n"),
      /^script\[0\]\.say \(b2, line next\): <say ipa="AHN"> "ipa" holds "A", "H", "N"/,
    );
    assert.equal(s.record.beats.length, 1);
  });
});
