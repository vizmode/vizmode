/**
 * Code in narration, through the real speech client to the fake voice
 * on this computer (e2e/fake-voice.ts): the caption keeps "--model",
 * the voice is asked for "dash dash model", and a change at "--model"
 * comes as the voice begins saying it. No request leaves the machine.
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
} from "@vizmode/core";
import { FAKE_KEY, fakeVoice } from "../e2e/fake-voice.ts";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-test-"));
const voice = await fakeVoice();
after(() => voice.close());

void suite("Code in narration, spoken by the fake voice", () => {
  void test("is captioned as written, spoken as read aloud, and timed as spoken", async () => {
    const tts = new ElevenLabs({
      apiKey: FAKE_KEY,
      voice: DEFAULT_VOICE,
      model: DEFAULT_MODEL,
      url: voice.url,
    });
    const channel = new NullChannel();
    const s = await Session.open(
      "code",
      localHost({
        session: "code",
        shaper,
        channel,
        tts,
        root,
        inProcess: true,
      }),
    );
    const caption = "The model you start with --model stays.";
    const checked = await s.check({
      script: [
        { say: caption },
        { add: { id: "flag", use: "Dot" }, at: "--model" },
      ],
    });
    assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
    // The check shows the line as it will be said.
    assert.deepEqual(checked.spoken, [
      'l1: "The model you start with dash dash model stays."',
    ]);
    const r = await s.submit({
      script: [
        { say: caption },
        { add: { id: "flag", use: "Dot" }, at: "--model" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    await s.speech("b1");

    const said = "The model you start with dash dash model stays.";
    assert.deepEqual(
      voice.spoken.map((l) => l.text),
      [said],
    );
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.text, caption);
    assert.equal(line.alignment!.chars.join(""), caption);

    // The fake voice takes 0.062 s a character from 0.05 s, so it
    // begins "dash" 25 characters in.
    const dash = 0.05 + said.indexOf("dash") * 0.062;
    const played = s.player().schedule(0);
    const spoken = played.lines[0]!;
    assert.ok(spoken.spoken, "the line is timed by its audio");
    const add = played.changes.find((c) => c.cue.step === 1)!;
    assert.ok(
      Math.abs(add.start - (spoken.start + dash)) < 0.002,
      `the dot comes at ${add.start - spoken.start} s into the line, as the voice begins "dash dash model" at ${dash} s`,
    );
    // Not at the bare "model" said first.
    const first = 0.05 + said.indexOf("model") * 0.062;
    assert.ok(add.start - spoken.start > first + 1);
  });
});
