/**
 * The voice catalog: keys of ours resolved to a provider's voice and
 * model, a key it lacks told in the default, the voice that made a
 * line's audio (Elise for audio from before lines said), the names
 * audio is cached under, the request ElevenLabs is sent, and a story's
 * voice carried in its public form.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { ElevenLabs } from "../src/elevenlabs.ts";
import { forkedRecord, publicStory, readPublicStory } from "../src/fork.ts";
import type { SessionRecord } from "../src/session.ts";
import type { Voice, VoiceCatalog } from "../src/voices.ts";
import {
  LEGACY_VOICE,
  VOICES,
  inVoice,
  isVoiceKeyShape,
  resolveVoice,
  voiceCacheName,
  voiceOfLine,
  withDefaultVoice,
} from "../src/voices.ts";

const OTHER: Voice = {
  key: "other",
  name: "Other",
  provider: "elevenlabs",
  id: "other-provider-id",
  model: "eleven_flash_v2_5",
  pronunciation: "respelling",
};

/** VizMode's catalog with a second voice, as a test's host gives one. */
const TWO: VoiceCatalog = {
  voices: { ...VOICES.voices, other: OTHER },
  default: VOICES.default,
};

void suite("the voice catalog", () => {
  void test("has Elise on v4 Turbo, today's voice, as its default", () => {
    const elise = resolveVoice(undefined);
    assert.equal(VOICES.default, "elise");
    assert.deepEqual(elise, {
      key: "elise",
      name: "Elise",
      provider: "elevenlabs",
      id: "EST9Ui6982FZPSi7gCHi",
      model: "eleven_v4_turbo",
      pronunciation: "ipa",
    });
    // Every key is shaped as a key of ours, never a provider's id.
    for (const [key, voice] of Object.entries(VOICES.voices)) {
      assert.equal(voice.key, key);
      assert.ok(isVoiceKeyShape(key), key);
    }
  });

  void test("resolves a key to its voice, and none to the default", () => {
    assert.equal(resolveVoice("other", TWO), OTHER);
    assert.equal(resolveVoice(undefined, TWO).key, "elise");
    assert.equal(resolveVoice("elise", TWO).key, "elise");
  });

  void test("tells a key it lacks in the default, with a note, never failing", () => {
    const notes: string[] = [];
    const voice = resolveVoice("retired", TWO, (line) => notes.push(line));
    assert.equal(voice.key, "elise");
    assert.deepEqual(notes, [
      'voice: "retired" is not in the voice catalog, so the story is told in the default voice, "elise"',
    ]);
    // A key that names something every object has is no voice either.
    assert.equal(resolveVoice("constructor", TWO).key, "elise");
  });

  void test("takes another default only where the catalog has it (VIZMODE_VOICE)", () => {
    assert.equal(withDefaultVoice(TWO, "other").default, "other");
    assert.equal(withDefaultVoice(TWO, undefined), TWO);
    assert.equal(withDefaultVoice(TWO, ""), TWO);
    const notes: string[] = [];
    assert.equal(
      withDefaultVoice(TWO, "EST9Ui6982FZPSi7gCHi", (l) => notes.push(l)),
      TWO,
    );
    assert.deepEqual(notes, [
      'VIZMODE_VOICE is "EST9Ui6982FZPSi7gCHi", which is not in the voice catalog (elise, other), so the default stays "elise"',
    ]);
  });
});

void suite("the voice that made a line's audio", () => {
  void test("is the one the line records", () => {
    const line = { audio: "audio/x", voice: "other", model: "m" };
    assert.deepEqual(voiceOfLine(line), { voice: "other", model: "m" });
    assert.ok(inVoice(line, OTHER));
    assert.ok(!inVoice(line, resolveVoice(undefined)));
  });

  void test("is Elise on v4 Turbo for audio from before lines said", () => {
    const old = { audio: "audio/x" };
    assert.deepEqual(voiceOfLine(old), {
      voice: "elise",
      model: "eleven_v4_turbo",
    });
    assert.deepEqual(LEGACY_VOICE, {
      voice: "elise",
      model: "eleven_v4_turbo",
    });
    assert.ok(inVoice(old, resolveVoice(undefined)));
    assert.ok(!inVoice(old, OTHER));
  });

  void test("is none for a line with no audio, which is in no voice", () => {
    assert.equal(voiceOfLine({ voice: "elise" }), undefined);
    assert.ok(!inVoice({}, resolveVoice(undefined)));
  });

  void test("is the same voice on another model: a model is not a voice", () => {
    const newer = { audio: "audio/x", voice: "elise", model: "eleven_v5" };
    assert.ok(inVoice(newer, resolveVoice(undefined)));
  });
});

void suite("the name a voice's audio is cached under", () => {
  void test("differs by voice and by model, and never holds a provider id but Elise's old one", () => {
    const elise = resolveVoice(undefined);
    // Elise on v4 Turbo keeps the name its audio was always cached
    // under, so audio made before voices had keys is found again.
    assert.equal(
      voiceCacheName(elise),
      "elevenlabs:EST9Ui6982FZPSi7gCHi:eleven_v4_turbo",
    );
    assert.equal(
      voiceCacheName({ key: "elise", model: "eleven_v4" }),
      "voice:elise:eleven_v4",
    );
    assert.equal(voiceCacheName(OTHER), "voice:other:eleven_flash_v2_5");
    assert.ok(!voiceCacheName(OTHER).includes(OTHER.id));
    // A new provider id for Elise would not change it.
    const moved: Voice = { ...elise, id: "another-id" };
    assert.equal(voiceCacheName(moved), voiceCacheName(elise));
  });
});

void suite("ElevenLabs, asked in a story's voice", () => {
  void test("is sent that voice's id and model, and no other", async () => {
    const asked: { url: string; model: string }[] = [];
    const eleven = new ElevenLabs({
      apiKey: "k",
      fetch: ((url: string, init: RequestInit) => {
        asked.push({
          url,
          model: (JSON.parse(init.body as string) as { model_id: string })
            .model_id,
        });
        const line = JSON.stringify({ audio_base64: btoa("x") });
        return Promise.resolve(new Response(`${line}\n`));
      }) as typeof fetch,
    });
    await eleven.speak("One.", { voice: resolveVoice(undefined) });
    await eleven.speak("Two.", { voice: OTHER });
    assert.deepEqual(
      asked.map((a) => [new URL(a.url).pathname, a.model]),
      [
        [
          "/v1/text-to-speech/EST9Ui6982FZPSi7gCHi/stream/with-timestamps",
          "eleven_v4_turbo",
        ],
        [
          "/v1/text-to-speech/other-provider-id/stream/with-timestamps",
          "eleven_flash_v2_5",
        ],
      ],
    );
  });
});

void suite("a story's voice in its public form", () => {
  const record: SessionRecord = {
    id: "s",
    created: "2026-12-11T00:00:00.000Z",
    beats: [
      {
        id: "b1",
        beat: { script: [] },
        library: 0,
        scene: "main",
        committed: "2026-12-11T00:00:00.000Z",
        lines: [
          { id: "l1", text: "Old.", audio: "audio/old" },
          {
            id: "l2",
            text: "New.",
            audio: "audio/new",
            voice: "other",
            model: "eleven_flash_v2_5",
          },
          // A voice with no audio says nothing, and does not travel.
          { id: "l3", text: "None.", voice: "other" },
        ],
      },
    ],
    libraries: [],
    eventsSeen: 0,
    voice: "other",
  };

  void test("travels with the story and each line's audio, and a copy keeps it", () => {
    const form = readPublicStory(
      JSON.parse(JSON.stringify(publicStory(record))),
    );
    assert.equal(form.voice, "other");
    assert.deepEqual(form.beats[0]!.lines, [
      { id: "l1", text: "Old.", audio: "audio/old" },
      {
        id: "l2",
        text: "New.",
        audio: "audio/new",
        voice: "other",
        model: "eleven_flash_v2_5",
      },
      { id: "l3", text: "None." },
    ]);
    const copy = forkedRecord(form, {
      id: "copy",
      created: "2026-12-11T01:00:00.000Z",
      from: null,
    });
    assert.equal(copy.voice, "other");
    assert.equal(copy.beats[0]!.lines[1]!.voice, "other");
  });

  void test("a form without one is told in the default; a voice not shaped as a key is dropped", () => {
    const { voice: _, ...rest } = record;
    assert.equal(publicStory(rest).voice, undefined);
    const odd = readPublicStory({
      ...JSON.parse(JSON.stringify(publicStory(record))),
      voice: "EST9Ui6982FZPSi7gCHi",
    });
    assert.equal(odd.voice, undefined);
  });
});
