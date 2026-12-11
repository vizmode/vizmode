/**
 * A story's voice in a session: a story naming none is told in the
 * catalog's default, one naming a voice is told in it, each line's audio
 * says which voice made it and is cached apart from another voice's,
 * audio from before lines said so counts as Elise's, and a line in a
 * voice other than the story's waits for narration as a line with none
 * does, and is never voiced again on its own because the voice changed.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  Speech,
  SpeechContext,
  SpeechGrant,
  SpeechMeter,
  TTSProvider,
  Voice,
  VoiceCatalog,
  VoiceMinutes,
} from "@vizmode/core";
import { Session, VOICES, storyBundle } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { FileStore } from "../src/store.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-story-voice-");
let counter = 0;

const OTHER: Voice = {
  key: "other",
  name: "Other",
  provider: "elevenlabs",
  id: "other-provider-id",
  model: "other-model",
  pronunciation: "respelling",
};

/** VizMode's catalog with a second voice. */
const TWO: VoiceCatalog = {
  voices: { ...VOICES.voices, other: OTHER },
  default: VOICES.default,
};

/** A speech service that records each request, the voice it named included. */
class Recorder implements TTSProvider {
  readonly asked: { text: string; voice: string; id: string; model: string }[] =
    [];
  speak(text: string, context: SpeechContext): Promise<Speech> {
    this.asked.push({
      text,
      voice: context.voice.key,
      id: context.voice.id,
      model: context.voice.model,
    });
    const chars = Array.from(text);
    return Promise.resolve({
      audio: new TextEncoder().encode(`${context.voice.key}: ${text}`),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  }
}

/** A meter that admits everything and knows the owner's minutes. */
class Minutes implements SpeechMeter {
  admit(characters: number): Promise<SpeechGrant> {
    return Promise.resolve({
      characters,
      voiced: () => undefined,
      done: () => undefined,
    });
  }
  note(): string | undefined {
    return undefined;
  }
  minutes(): VoiceMinutes {
    return {
      state: "ok",
      left: 100_000,
      free: 100_000,
      allowance: 100_000,
      perMinute: 1000,
      refillsAt: "2027-01-01T00:00:00.000Z",
      buy: false,
      stories: 50,
      account: "https://vizmode.test/account",
    };
  }
}

async function session(
  tts: TTSProvider | null,
  o: {
    readonly id?: string;
    readonly voices?: VoiceCatalog;
    readonly meter?: SpeechMeter;
    readonly log?: string[];
  } = {},
): Promise<Session> {
  const id = o.id ?? `voice${++counter}`;
  const host = localHost({
    session: id,
    shaper,
    channel: new NullChannel(),
    tts,
    root,
    voices: o.voices ?? TWO,
    ...(o.log === undefined ? {} : { log: (line) => o.log!.push(line) }),
  });
  return Session.open(
    id,
    o.meter === undefined ? host : { ...host, meter: o.meter },
  );
}

const BEAT = { script: [{ say: "One." }, { say: "Two." }] };

void suite("a story's voice", () => {
  void test("a story that names none is told in the default, and each line says so", async () => {
    const tts = new Recorder();
    const s = await session(tts);
    assert.equal(s.record.voice, undefined);
    assert.equal(s.storyVoice().key, "elise");
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    assert.deepEqual(
      tts.asked.map((a) => [a.voice, a.id, a.model]),
      [
        ["elise", "EST9Ui6982FZPSi7gCHi", "eleven_v4_turbo"],
        ["elise", "EST9Ui6982FZPSi7gCHi", "eleven_v4_turbo"],
      ],
    );
    for (const line of s.record.beats[0]!.lines) {
      assert.equal(line.voice, "elise");
      assert.equal(line.model, "eleven_v4_turbo");
    }
    assert.deepEqual(s.otherVoiceLines(), []);
  });

  void test("a story with a voice sends that voice's id and model, and is kept so", async () => {
    const tts = new Recorder();
    const s = await session(tts);
    const set = await s.setStoryVoice("other");
    assert.deepEqual(set, { ok: true, changed: true });
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    assert.deepEqual(
      tts.asked.map((a) => [a.voice, a.id, a.model]),
      [
        ["other", "other-provider-id", "other-model"],
        ["other", "other-provider-id", "other-model"],
      ],
    );
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.voice, "other");
    assert.equal(line.model, "other-model");
    // The record on disk names the voice by our key, never the provider's.
    const stored = await new FileStore(s.record.id, root).load();
    assert.equal(stored?.voice, "other");
    assert.ok(!JSON.stringify(stored).includes("other-provider-id"));
    // Reopened, the story is told in it still.
    const again = await session(tts, { id: s.record.id });
    assert.equal(again.storyVoice().key, "other");
  });

  void test("a voice the catalog lacks is refused; null goes back to the default", async () => {
    const s = await session(new Recorder());
    const refused = await s.setStoryVoice("nobody");
    assert.deepEqual(refused, {
      ok: false,
      error:
        '"nobody" is not a voice VizMode has; the voices are "elise", "other"',
    });
    assert.equal(s.record.voice, undefined);
    assert.deepEqual(await s.setStoryVoice("other"), {
      ok: true,
      changed: true,
    });
    assert.deepEqual(await s.setStoryVoice("other"), {
      ok: true,
      changed: false,
    });
    assert.deepEqual(await s.setStoryVoice(null), { ok: true, changed: true });
    assert.equal(s.record.voice, undefined);
  });

  void test("a retired voice is told in the default, with a note on the log once", async () => {
    const tts = new Recorder();
    const log: string[] = [];
    const s = await session(tts, { log });
    await s.setStoryVoice("other");
    // The voice is retired: the catalog no longer has it.
    const later = await session(tts, { id: s.record.id, voices: VOICES, log });
    assert.equal(later.storyVoice().key, "elise");
    assert.equal((await later.submit(BEAT)).ok, true);
    await later.speech("b1");
    assert.deepEqual(
      tts.asked.map((a) => a.voice),
      ["elise", "elise"],
    );
    const notes = log.filter((l) => l.includes('"other" is not in'));
    assert.equal(notes.length, 1, log.join("\n"));
  });

  void test("the same line in two voices is cached apart, and in one voice alike", async () => {
    const a = await session(new Recorder());
    const b = await session(new Recorder());
    const c = await session(new Recorder());
    await b.setStoryVoice("other");
    for (const s of [a, b, c]) {
      assert.equal((await s.submit(BEAT)).ok, true);
      await s.speech("b1");
    }
    const keys = (s: Session) =>
      s.record.beats[0]!.lines.map((l) => l.audio ?? "");
    assert.deepEqual(keys(a), keys(c));
    for (const [i, key] of keys(a).entries()) {
      assert.notEqual(key, keys(b)[i]);
    }
    // The audio under each is the voice's own.
    const asset = await b.host.store.getAsset(keys(b)[0]!);
    assert.equal(new TextDecoder().decode(asset!.bytes), "other: One.");
  });

  void test("audio from before lines said their voice counts as Elise's", async () => {
    const tts = new Recorder();
    const s = await session(tts, { meter: new Minutes() });
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    // As a record from before: audio, and no voice or model.
    for (const line of s.record.beats[0]!.lines) {
      delete line.voice;
      delete line.model;
    }
    await s.host.store.save(s.record);
    const old = await session(tts, {
      id: s.record.id,
      meter: new Minutes(),
    });
    assert.deepEqual(old.otherVoiceLines(), []);
    assert.equal(old.voice().missing, 0);
    assert.equal(old.voice().otherVoice, undefined);
    await old.setStoryVoice("other");
    assert.deepEqual(old.otherVoiceLines(), [
      { beat: "b1", line: "l1" },
      { beat: "b1", line: "l2" },
    ]);
  });

  void test("a line in another voice waits for narration, and is never voiced again on its own", async () => {
    const tts = new Recorder();
    const s = await session(tts, { meter: new Minutes() });
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    const before = s.record.beats[0]!.lines.map((l) => l.audio);
    assert.equal(s.voice().otherVoice, undefined);
    tts.asked.length = 0;

    await s.setStoryVoice("other");
    // Waiting for narration in the story's voice, though they play.
    const state = s.voice();
    assert.equal(state.missing, 0);
    assert.equal(state.otherVoice, 2);
    assert.deepEqual(s.otherVoiceLines(), [
      { beat: "b1", line: "l1" },
      { beat: "b1", line: "l2" },
    ]);

    // Nothing voices them again on its own: not a view opening or a
    // play, not narrating the story, not a beat after them or one that
    // replaces theirs and keeps their words.
    await s.opened();
    await s.receive({ kind: "play", beat: "b1", at: new Date().toISOString() });
    await s.narrate();
    assert.equal((await s.submit({ script: [{ say: "Three." }] })).ok, true);
    await s.speech("b2");
    assert.equal(
      (
        await s.submit({
          replace: "b1",
          script: [{ say: "One." }, { say: "Two." }],
        })
      ).ok,
      true,
    );
    await s.speech("b1");
    assert.deepEqual(
      tts.asked.map((a) => [a.voice, a.text]),
      [["other", "Three."]],
    );
    const lines = s.record.beats[0]!.lines;
    assert.deepEqual(
      lines.map((l) => l.audio),
      before,
    );
    assert.deepEqual(
      lines.map((l) => l.voice),
      ["elise", "elise"],
    );
    // The new line is in the story's voice; the two kept ones are not.
    assert.equal(s.voice().otherVoice, 2);

    // The owner asks: they are narrated in the story's voice, and keep
    // their old audio, and play it, until the new lands.
    const asked = s.narrateStory();
    assert.deepEqual(
      s.record.beats[0]!.lines.map((l) => l.audio),
      before,
    );
    await asked.done;
    assert.deepEqual(
      tts.asked.slice(1).map((a) => [a.voice, a.text]),
      [
        ["other", "One."],
        ["other", "Two."],
      ],
    );
    assert.deepEqual(
      s.record.beats[0]!.lines.map((l) => l.voice),
      ["other", "other"],
    );
    assert.equal(s.voice().otherVoice, undefined);
  });

  void test("an exported story carries its voice, and each line the voice that made it", async () => {
    const s = await session(new Recorder());
    await s.setStoryVoice("other");
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    const bundle = await storyBundle(s);
    assert.equal(bundle.voice, "other");
    assert.deepEqual(
      bundle.beats[0]!.lines.map((l) => [l.voice, l.model]),
      [
        ["other", "other-model"],
        ["other", "other-model"],
      ],
    );
    for (const line of bundle.beats[0]!.lines) {
      assert.ok(line.audio !== undefined && line.audio in bundle.audio);
    }
  });

  void test("with no speech, nothing is voiced and a story still has its voice", async () => {
    const s = await session(null);
    await s.setStoryVoice("other");
    assert.equal((await s.submit(BEAT)).ok, true);
    await s.speech("b1");
    assert.equal(s.storyVoice().key, "other");
    assert.ok(s.record.beats[0]!.lines.every((l) => l.audio === undefined));
    assert.deepEqual(s.otherVoiceLines(), []);
  });
});
