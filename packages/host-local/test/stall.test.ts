/**
 * A speech request that hangs has failed: once nothing has arrived for
 * the stall deadline (SPEECH_STALL_MS, short here), the request is given
 * up, the line is no longer on its way, and the readout says why, so the
 * player stops waiting and plays it with captions. The deadline measures
 * silence: a line still streaming, however slowly, is never given up.
 * The fake voice stalls on this computer, before its headers or after.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import {
  DEFAULT_MODEL,
  DEFAULT_VOICE,
  ElevenLabs,
  Session,
  SpeechStalled,
  whenToRetry,
} from "@vizmode/core";
import { FAKE_KEY, fakeVoice } from "../e2e/fake-voice.ts";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-stall-"));
const voice = await fakeVoice();
after(() => voice.close());
let counter = 0;

/** The client, giving up after `stall` ms with nothing arriving. */
function client(stall: number): ElevenLabs {
  return new ElevenLabs({
    apiKey: FAKE_KEY,
    voice: DEFAULT_VOICE,
    model: DEFAULT_MODEL,
    url: voice.url,
    stall,
  });
}

void suite("a speech request with nothing arriving", () => {
  for (const how of ["silent", "headers"] as const) {
    void test(`has failed: ${how === "silent" ? "no answer at all" : "headers, then nothing"}`, async () => {
      voice.stalling = how;
      try {
        const started = Date.now();
        await assert.rejects(
          client(300).speak("A line that never comes.", {}),
          (err: unknown) => {
            assert.ok(err instanceof SpeechStalled, String(err));
            assert.match(err.message, /sent nothing for 0\.3 s/);
            return true;
          },
        );
        const took = Date.now() - started;
        assert.ok(took >= 300, `gave up after ${took} ms`);
        // Not tried again at once, which would hold the line as long
        // again; voiced again later, as a failure that may pass.
        assert.equal(whenToRetry(new SpeechStalled(300)), "later");
      } finally {
        voice.stalling = false;
      }
    });
  }

  void test("never trips while the answer keeps arriving, however long it takes", async () => {
    // Three pieces 200 ms apart: longer than the deadline in all, with
    // each piece sooner than it.
    voice.pace = 200;
    try {
      const started = Date.now();
      const speech = await client(300).speak("A line that streams slowly.", {});
      assert.ok(speech.audio.length > 0);
      const took = Date.now() - started;
      assert.ok(took >= 400, `streamed for ${took} ms`);
    } finally {
      voice.pace = 0;
    }
  });

  for (const how of ["silent", "headers"] as const) {
    void test(`lets go of the line, and the readout says it failed (${how})`, async () => {
      voice.stalling = how;
      try {
        const channel = new NullChannel();
        const id = `stall${++counter}`;
        const s = await Session.open(
          id,
          localHost({ session: id, shaper, channel, tts: client(300), root }),
        );
        const r = await s.submit({ script: [{ say: "Never voiced." }] });
        assert.equal(r.ok, true);
        assert.deepEqual(s.speaking(), ["b1/l1"]);
        await s.speech("b1");
        assert.deepEqual(s.speaking(), [], "no longer on its way");
        assert.equal(s.record.beats[0]!.lines[0]!.audio, undefined);
        assert.deepEqual(
          channel.sent.flatMap((m) =>
            m.type === "speaking" ? [m.lines.join(",")] : [],
          ),
          ["b1/l1", ""],
          "views told it is on its way, then that it is not",
        );
        const readout = await s.snapshot();
        assert.match(
          readout,
          /\nvoice: not voiced yet: b1 l1 \(making the speech failed: ElevenLabs sent nothing for 0\.3 s, so the request was given up\)/,
        );
      } finally {
        voice.stalling = false;
      }
    });
  }
});
