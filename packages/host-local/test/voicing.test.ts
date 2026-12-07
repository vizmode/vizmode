/**
 * A line is never left silent for good by a failure that may pass: its
 * speech is tried again later, and when it is next needed (a later
 * commit, a play), until it lands; meanwhile it plays with captions
 * and the readout says so, telling the model not to resend the beat.
 * A failure that will not pass is said plainly and not retried on its
 * own. Voice is counted once, when the line's audio is stored, so a
 * failed try costs the person nothing, and speech made but not stored
 * is stored on the next try rather than asked for again.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import type {
  SessionStore,
  Speech,
  SpeechGrant,
  SpeechMeter,
  TTSProvider,
} from "@vizmode/core";
import { Session, SpeechError, speechCharacters } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { FileStore } from "../src/store.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-voicing-"));
let counter = 0;

/** What R2 threw in production on 2026-12-07, during an R2 incident. */
const UNAVAILABLE =
  "put: Please look at https://www.cloudflarestatus.com for issues or contact customer support. (10043)";

/** A voice that records each line it speaks, or fails as told. */
class Voice implements TTSProvider {
  readonly voiceKey = `test:voicing-voice-${++counter}`;
  readonly spoken: string[] = [];
  fail: (() => Error) | undefined;
  speak(text: string): Promise<Speech> {
    if (this.fail !== undefined) {
      return Promise.reject(this.fail());
    }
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

/** A meter that admits all, and records what it is asked and told. */
class Meter implements SpeechMeter {
  readonly asked: number[] = [];
  readonly voiced: number[] = [];
  done = 0;
  admit(characters: number): Promise<SpeechGrant> {
    this.asked.push(characters);
    return Promise.resolve({
      characters,
      voiced: (n) => this.voiced.push(n),
      done: () => {
        this.done++;
      },
    });
  }
  note(): string | undefined {
    return undefined;
  }
}

/** The session's own files, but a put of audio fails while `failing` says. */
function flaky(id: string): { store: SessionStore; failing: { puts: number } } {
  const inner = new FileStore(id, root);
  const failing = { puts: 0 };
  return {
    failing,
    store: {
      load: () => inner.load(),
      save: (r) => inner.save(r),
      putAsset: (key, bytes, type) => {
        if (failing.puts > 0) {
          failing.puts--;
          return Promise.reject(new Error(UNAVAILABLE));
        }
        return inner.putAsset(key, bytes, type);
      },
      getAsset: (key) => inner.getAsset(key),
      appendEvent: (e) => inner.appendEvent(e),
      readEvents: () => inner.readEvents(),
      clearEvents: () => inner.clearEvents(),
    },
  };
}

async function session(voice: Voice) {
  const id = `voicing${++counter}`;
  const { store, failing } = flaky(id);
  const meter = new Meter();
  const wakes = { n: 0 };
  const s = await Session.open(id, {
    ...localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: voice,
      root,
    }),
    store,
    meter,
    // The hosted service's alarm, counted: the test wakes the session.
    voiceLater: () => {
      wakes.n++;
    },
  });
  return { s, failing, meter, wakes };
}

/** Waits until `ok`, as speech voiced again lands in the background. */
async function until(ok: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.ok(ok(), "never happened");
}

const LINE = "A line whose audio could not be stored at first.";

void suite("narration that fails", () => {
  void test("a line R2 would not store is voiced once storage recovers, made once and counted once", async () => {
    const voice = new Voice();
    const { s, failing, meter, wakes } = await session(voice);
    failing.puts = 1000;
    const r = await s.submit({ script: [{ say: LINE }] });
    assert.equal(r.ok, true);
    await s.speech("b1");
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.audio, undefined, "silent, with captions");
    assert.equal(voice.spoken.length, 1);
    // Nothing counted for a line not stored, and its hold given back.
    assert.deepEqual(meter.voiced, []);
    assert.equal(meter.done, 1);
    assert.equal(wakes.n, 1, "the host is asked to wake it later");

    assert.ok(
      (await s.snapshot()).includes(
        `\nvoice: not voiced yet: b1 l1 (storing the audio failed: ${UNAVAILABLE}). That may pass, so VizMode is voicing it again on its own, and it plays with captions until then. Nothing needs to be sent again.\n`,
      ),
    );
    // Storage recovers; the host's alarm wakes the session.
    failing.puts = 0;
    await s.narrate();
    assert.notEqual(line.audio, undefined, "voiced");
    // Stored from the speech made the first time, never asked again.
    assert.deepEqual(voice.spoken, [LINE]);
    // Counted once, when stored, and every hold given back.
    assert.deepEqual(meter.voiced, [speechCharacters(LINE)]);
    assert.equal(meter.asked.length, 2);
    assert.equal(meter.done, 2);
    assert.doesNotMatch(await s.snapshot(), /\nvoice:/);
  });

  void test("a later commit's own readout says which lines are not voiced yet, and each is counted once when voiced", async () => {
    const voice = new Voice();
    const { s, failing, meter } = await session(voice);
    failing.puts = 1000;
    await s.submit({ script: [{ say: LINE }] });
    await s.speech("b1");
    // Of its own line too, once that has failed before the answer.
    const next = await s.submit({ script: [{ say: "A second line." }] });
    assert.ok(next.ok);
    assert.ok(
      next.snapshot.includes(
        `\nvoice: not voiced yet: b1 l1; b2 l1 (storing the audio failed: ${UNAVAILABLE}). That may pass, so VizMode is voicing them again on its own, and they play with captions until then. Nothing needs to be sent again.\n`,
      ),
      next.snapshot,
    );
    assert.doesNotMatch(next.snapshot, /speech for line/);
    await s.speech("b2");
    // Storage recovers, and the alarm voices both.
    failing.puts = 0;
    await s.narrate();
    assert.ok(
      s.record.beats.every((b) => b.lines.every((l) => l.audio !== undefined)),
    );
    // Each line counted once, whatever was tried before.
    assert.deepEqual(
      [...meter.voiced].sort((a, b) => a - b),
      [LINE, "A second line."].map(speechCharacters).sort((a, b) => a - b),
    );
    assert.equal(meter.done, meter.asked.length, "every hold given back");
  });

  void test("a later commit voices again lines a passing failure left silent", async () => {
    const voice = new Voice();
    const { s, failing, meter } = await session(voice);
    failing.puts = 1000;
    await s.submit({ script: [{ say: LINE }] });
    await s.speech("b1");
    failing.puts = 0;
    await s.submit({ script: [{ say: "Then the next." }] });
    await until(() => s.record.beats[0]!.lines[0]!.audio !== undefined);
    await s.narrate();
    assert.equal(
      meter.voiced.filter((n) => n === speechCharacters(LINE)).length,
      1,
    );
  });

  void test("the speech service failing for a moment is voiced later, the same way", async () => {
    const voice = new Voice();
    const { s, wakes } = await session(voice);
    voice.fail = () => new SpeechError("ElevenLabs answered 503: busy", 503);
    await s.submit({ script: [{ say: LINE }] });
    await s.speech("b1");
    assert.equal(wakes.n, 1);
    assert.match(
      await s.snapshot(),
      /\nvoice: not voiced yet: b1 l1 \(making the speech failed: ElevenLabs answered 503: busy\)\. That may pass/,
    );
    voice.fail = undefined;
    await s.narrate();
    assert.notEqual(s.record.beats[0]!.lines[0]!.audio, undefined);
  });

  void test("a refusal that will not pass is said plainly, and not retried on its own", async () => {
    const voice = new Voice();
    const { s, wakes } = await session(voice);
    voice.fail = () =>
      new SpeechError(
        'ElevenLabs answered 400: {"detail":"text too long"}',
        400,
      );
    await s.submit({ script: [{ say: LINE }] });
    await s.speech("b1");
    assert.equal(wakes.n, 0, "no wake for a failure that will not pass");
    const readout = await s.snapshot();
    assert.ok(
      readout.includes(
        '\nvoice: not voiced: b1 l1 (making the speech failed: ElevenLabs answered 400: {"detail":"text too long"}). Trying again would not change that, so VizMode does not retry; the line plays with captions.\n',
      ),
      readout,
    );
    // A play does not ask again for it either.
    voice.fail = undefined;
    await s.receive({ kind: "play", beat: "b1", at: new Date().toISOString() });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(voice.spoken, []);
  });

  void test("lines an earlier session left silent are voiced when the story is played", async () => {
    // Committed with storage down, then the process ended.
    const voice = new Voice();
    const first = await session(voice);
    first.failing.puts = 1000;
    await first.s.submit({ script: [{ say: LINE }] });
    await first.s.speech("b1");
    assert.equal(first.s.record.beats[0]!.lines[0]!.audio, undefined);
    // Opened again, as after a restart or a deploy: it knows nothing of
    // the failure, only that the line has no voice.
    const id = first.s.record.id;
    const again = await Session.open(id, {
      ...localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: voice,
        root,
      }),
    });
    await again.receive({
      kind: "play",
      beat: "b1",
      at: new Date().toISOString(),
    });
    await until(() => again.record.beats[0]!.lines[0]!.audio !== undefined);
  });

  void test("a line taking longer than usual is said to be still being voiced", async () => {
    const voice = new Voice();
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const slow: TTSProvider = {
      voiceKey: voice.voiceKey,
      speak: async (text) => {
        await held;
        return voice.speak(text);
      },
    };
    const id = `voicing${++counter}`;
    const s = await Session.open(id, {
      ...localHost({ session: id, shaper, tts: slow, root }),
    });
    const r = await s.submit({ script: [{ say: LINE }] });
    assert.ok(r.ok && !r.snapshot.includes("\nvoice:"), "not at first");
    await new Promise((done) => setTimeout(done, 3100));
    assert.ok(
      (await s.snapshot()).includes(
        "\nvoice: still being voiced: b1 l1. It is taking longer than usual, and it plays with captions until the voice lands. Nothing needs to be sent again.\n",
      ),
    );
    release();
    await s.speech("b1");
    assert.doesNotMatch(await s.snapshot(), /\nvoice:/);
  });
});
