/**
 * A host that meters speech (the hosted service's SpeechMeter): a
 * beat's new lines are admitted once, voiced in order up to what was
 * admitted and silent after, never breaking; speech made before always
 * plays; the characters of each line voiced are told to the meter, and
 * it hears when the beat's speech is over; and the readout answering
 * the commit carries the meter's reason, once its admission is in.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import type {
  SpeechGrant,
  SpeechMeter,
  Speech,
  TTSProvider,
  VoiceMinutes,
} from "@vizmode/core";
import { Session, speechCharacters } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-meter-"));
let counter = 0;

/** A voice that records each line it was asked to speak. */
class Recorder implements TTSProvider {
  readonly voiceKey = "test:meter-voice";
  readonly spoken: string[] = [];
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

/** A meter that admits what `allow` says, and records what it is told. */
class TestMeter implements SpeechMeter {
  readonly asked: number[] = [];
  readonly voiced: number[] = [];
  done = 0;
  reason: string | undefined;
  readonly allow: (asked: number) => number;
  readonly delay: number;
  readonly fail: boolean;
  constructor(allow: (asked: number) => number, delay = 0, fail = false) {
    this.allow = allow;
    this.delay = delay;
    this.fail = fail;
  }
  async admit(characters: number): Promise<SpeechGrant> {
    this.asked.push(characters);
    if (this.delay > 0) {
      await new Promise((r) => setTimeout(r, this.delay));
    }
    if (this.fail) {
      throw new Error("the ledger is unreachable");
    }
    const granted = this.allow(characters);
    this.reason =
      granted < characters
        ? "paused: the test's allowance is used."
        : undefined;
    return {
      characters: granted,
      voiced: (n) => this.voiced.push(n),
      done: () => {
        this.done++;
      },
    };
  }
  note(): string | undefined {
    return this.reason;
  }
  paused(): boolean {
    return this.reason !== undefined;
  }
}

async function session(tts: TTSProvider, meter?: SpeechMeter) {
  const id = `meter${++counter}`;
  const host = localHost({
    session: id,
    shaper,
    channel: new NullChannel(),
    tts,
    root,
  });
  return Session.open(id, meter === undefined ? host : { ...host, meter });
}

const LINES = ["One two three.", "Four five six.", "Seven eight nine."];
const BEAT = { script: LINES.map((say) => ({ say })) };

void suite("metered speech", () => {
  void test("a beat is admitted once, voiced in order up to the grant, and silent after", async () => {
    const tts = new Recorder();
    const meter = new TestMeter(() => 30);
    const s = await session(tts, meter);
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true);
    await s.speech("b1");
    const total = LINES.reduce((n, l) => n + speechCharacters(l), 0);
    assert.deepEqual(meter.asked, [total]);
    // 14 + 14 fit in 30; the third line, 17 more, does not.
    assert.deepEqual(tts.spoken, [LINES[0], LINES[1]]);
    assert.deepEqual(meter.voiced, [14, 14]);
    assert.equal(meter.done, 1);
    const lines = s.record.beats[0]!.lines;
    assert.notEqual(lines[0]!.audio, undefined);
    assert.notEqual(lines[1]!.audio, undefined);
    assert.equal(lines[2]!.audio, undefined);
    // The readout answering the commit already says why.
    assert.ok(
      r.ok &&
        r.snapshot.includes("\nvoice: paused: the test's allowance is used.\n"),
    );
  });

  void test("nothing admitted: every new line plays with captions, and nothing breaks", async () => {
    const tts = new Recorder();
    const meter = new TestMeter(() => 0);
    const s = await session(tts, meter);
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true);
    await s.speech("b1");
    assert.deepEqual(tts.spoken, []);
    assert.deepEqual(meter.voiced, []);
    assert.equal(meter.done, 1);
    assert.ok(s.record.beats[0]!.lines.every((l) => l.audio === undefined));
    // The next beat still commits, and the readout still says why.
    const next = await s.submit({ script: [{ say: "Ten eleven." }] });
    assert.equal(next.ok, true);
    await s.speech("b2");
    const readout = await s.snapshot();
    assert.match(readout, /\nvoice: paused/);
    // It names the lines waiting for voice, as scene_get reads it.
    assert.ok(
      readout.includes(
        "\nvoice: not voiced yet: b1 l1, l2, l3; b2 l1 (voice is paused). They play with captions until then, and are voiced on their own once voice resumes, when the pause's own voice line says. Nothing needs to be sent or committed again.\n",
      ),
      readout,
    );
  });

  void test("speech made before plays whatever the meter says, and costs nothing", async () => {
    const tts = new Recorder();
    const open = new TestMeter((n) => n);
    const s = await session(tts, open);
    await s.submit(BEAT);
    await s.speech("b1");
    assert.equal(tts.spoken.length, 3);
    // The same lines again, now with nothing admitted: found by their
    // keys, voiced from what was made, and nothing new is spoken.
    const removed = await s.remove("b1");
    assert.equal(removed.ok, true);
    const closed = new TestMeter(() => 0);
    const again = await Session.open(s.record.id, {
      ...localHost({ session: s.record.id, shaper, tts, root }),
      meter: closed,
    });
    await again.submit(BEAT);
    await again.speech("b1");
    assert.equal(tts.spoken.length, 3);
    assert.deepEqual(closed.voiced, []);
    assert.ok(again.record.beats[0]!.lines.every((l) => l.audio !== undefined));
  });

  void test("the readout waits for the admission, however long it takes", async () => {
    const tts = new Recorder();
    const meter = new TestMeter(() => 0, 200);
    const s = await session(tts, meter);
    const r = await s.submit(BEAT);
    assert.ok(r.ok && /\nvoice: paused/.test(r.snapshot));
  });

  void test("a meter that cannot be asked voices nothing new, says so, and breaks nothing", async () => {
    const tts = new Recorder();
    const meter = new TestMeter(() => 1000, 0, true);
    const s = await session(tts, meter);
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true);
    await s.speech("b1");
    assert.deepEqual(tts.spoken, []);
    // Said in the very readout that answers the commit, as a failure
    // that may pass, so the lines are voiced again later.
    assert.ok(r.ok);
    assert.ok(
      r.snapshot.includes(
        "\nvoice: not voiced yet: b1 l1, l2, l3 (checking the voice allowance failed: the ledger is unreachable). That may pass, so VizMode is voicing them again on its own, and they play with captions until then. Nothing needs to be sent again.\n",
      ),
      r.snapshot,
    );
  });

  void test("only speech to be made is asked for, so lines made before never pause the voice", async () => {
    const tts = new Recorder();
    const s = await session(tts, new TestMeter((n) => n));
    await s.submit(BEAT);
    await s.speech("b1");
    await s.remove("b1");
    const meter = new TestMeter(() => 0);
    const again = await Session.open(s.record.id, {
      ...localHost({ session: s.record.id, shaper, tts, root }),
      meter,
    });
    const r = await again.submit(BEAT);
    await again.speech("b1");
    assert.deepEqual(meter.asked, []);
    assert.ok(r.ok && !r.snapshot.includes("\nvoice:"));
  });

  void test("the owner's voice state: lines held while out, voiced as the story opens once minutes come, then nothing", async () => {
    const tts = new Recorder();
    // A ledger of characters, which the meter spends and a grant fills.
    let left = 28;
    const meter = new TestMeter((asked) => {
      const granted = Math.min(asked, left);
      left -= granted;
      return granted;
    });
    const state = (): VoiceMinutes => ({
      state: left <= 0 ? "out" : "low",
      left,
      free: left,
      allowance: 860,
      perMinute: 860,
      refillsAt: "2027-01-01T00:00:00.000Z",
      buy: true,
      stories: 0,
      account: "https://vizmode.ai/account#minutes",
    });
    const channel = new NullChannel();
    const id = `meter${++counter}`;
    const s = await Session.open(id, {
      ...localHost({ session: id, shaper, channel, tts, root }),
      meter: Object.assign(meter, {
        minutes: state,
        refresh: () => {
          // Minutes came: the pause no longer stands.
          meter.reason = left > 0 ? undefined : meter.reason;
          return Promise.resolve();
        },
      }),
    });
    await s.submit(BEAT);
    await s.speech("b1");
    // Out, with the beat's third line showing captions.
    assert.deepEqual(
      {
        state: s.voice()?.state,
        held: s.voice()?.held,
        voicing: s.voice()?.voicing,
      },
      { state: "out", held: 1, voicing: 0 },
    );
    const told = () =>
      channel.sent.filter((m) => m.type === "voice").map((m) => m.voice);
    assert.equal(told().at(-1)?.state, "out");
    // Minutes come, and the story opens: the held line is being voiced,
    // then voiced, and nothing is held.
    left = 860;
    const opening = await s.opened();
    assert.equal(opening?.state, "low");
    await s.speech("b1");
    assert.deepEqual(tts.spoken.at(-1), LINES[2]);
    assert.ok(
      told().some((v) => v?.voicing === 1),
      "said while being voiced",
    );
    assert.deepEqual(
      { held: s.voice()?.held, voicing: s.voice()?.voicing },
      { held: 0, voicing: 0 },
    );
  });

  void test("without a meter every line is voiced, and the readout has no voice line", async () => {
    const tts = new Recorder();
    const s = await session(tts);
    const r = await s.submit(BEAT);
    await s.speech("b1");
    assert.equal(tts.spoken.length, 3);
    assert.ok(r.ok && !r.snapshot.includes("\nvoice:"));
  });

  void test("a pronunciation costs every character the voice is sent, and is voiced as sent", async () => {
    const tts = new (class extends Recorder {
      readonly pronunciation = "ipa" as const;
    })();
    const meter = new TestMeter((asked) => asked);
    const s = await session(tts, meter);
    const r = await s.submit({
      script: [{ say: 'The star was <say ipa="ɑːn" as="ahn">an</say>.' }],
    });
    assert.equal(r.ok, true);
    await s.speech("b1");
    const sent = 'The star was "/ɑːn/".';
    assert.deepEqual(tts.spoken, [sent]);
    // ElevenLabs bills the text sent, quotes, slashes and IPA included.
    assert.deepEqual(meter.asked, [speechCharacters(sent)]);
    assert.deepEqual(meter.voiced, [speechCharacters(sent)]);
    assert.equal(s.record.beats[0]!.lines[0]!.text, "The star was an.");
  });
});
