/**
 * Inline pronunciation markup on its way to the voice: what each model
 * is sent for `<say ipa="ɑːn">an</say>`, how it overrides the story's
 * lexicon there, how the timing of what was sent, markup included, lands
 * on the caption's words, and the errors a beat is refused with.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { timingFromAlignment, wordsOf } from "@vizmode/scene";
import { checkBeatShape } from "../src/beat-shape.ts";
import {
  DEFAULT_MODEL,
  ElevenLabs,
  pronunciationOn,
} from "../src/elevenlabs.ts";
import type { Alignment, Speech, TTSProvider } from "../src/host.ts";
import {
  captionAlignment,
  lexiconErrors,
  sayProblems,
  spokenForm,
} from "../src/pronounce.ts";
import { SpeechQueue, queuedSpeech, speechCharacters } from "../src/speech.ts";

const LINE =
  'It is an old sign, and its Sumerian word was <say ipa="ɑːn" as="ahn">an</say>.';
const CAPTION = "It is an old sign, and its Sumerian word was an.";

/**
 * Speech of `text` as ElevenLabs times it: the alignment is the text
 * sent, markup included, and markup's characters take almost no time,
 * bunched at the word they say (notebooks/foundations.md, 2026-12-10).
 */
function timed(text: string): Alignment {
  const chars = Array.from(text);
  const starts: number[] = [];
  const ends: number[] = [];
  let t = 0;
  for (const c of chars) {
    const d = /["/]/.test(c) ? 0.001 : 0.06;
    starts.push(t);
    ends.push(t + d);
    t += d;
  }
  return { chars, starts, ends };
}

void suite("what the voice is sent for markup", () => {
  void test("IPA in slashes inside double quotes where the model reads IPA", () => {
    const said = spokenForm(LINE, {}, "ipa");
    assert.equal(said.caption, CAPTION);
    assert.equal(
      said.text,
      'It is an old sign, and its Sumerian word was "/ɑːn/".',
    );
  });

  void test("the respelling where the model reads none, or no IPA is given", () => {
    assert.equal(
      spokenForm(LINE, {}, "respelling").text,
      "It is an old sign, and its Sumerian word was ahn.",
    );
    assert.equal(
      spokenForm('Its word was <say as="ahn">an</say>.', {}, "ipa").text,
      "Its word was ahn.",
    );
  });

  void test("the word as written where the model takes neither", () => {
    assert.equal(spokenForm(LINE, {}, "none").text, CAPTION);
    assert.equal(
      spokenForm('Its word was <say ipa="ɑːn">an</say>.', {}, "respelling")
        .text,
      "Its word was an.",
    );
  });

  void test("markup overrides the lexicon on its occurrence, which says every other", () => {
    const lexicon = { an: "AN" };
    assert.equal(
      spokenForm(LINE, lexicon, "ipa").text,
      'It is AN old sign, and its Sumerian word was "/ɑːn/".',
    );
  });

  void test("a lexicon form written in slashes is IPA, sent as markup's is", () => {
    const lexicon = { nginx: "/ˈɛndʒɪnˈɛks/" };
    assert.equal(
      spokenForm("Serve it with nginx.", lexicon, "ipa").text,
      'Serve it with "/ˈɛndʒɪnˈɛks/".',
    );
    assert.equal(
      spokenForm("Serve it with nginx.", lexicon, "respelling").text,
      "Serve it with nginx.",
    );
    assert.deepEqual(lexiconErrors(lexicon), []);
    assert.deepEqual(lexiconErrors({ nginx: "/EN-jin-X/" }), [
      'story.pronounce["nginx"]: a form in slashes is IPA, and this one holds "E", "N", "-", "X", which IPA does not write; give the sounds in IPA\'s own letters, as in "ɑːn" or "ˈdɑːtə" (IPA is lower case)',
    ]);
  });

  void test("code beside quoted IPA is read as code, and the IPA's slashes are not a path", () => {
    const line = 'Open src/tools.ts and say <say ipa="ɑːn">an</say>/b there.';
    assert.deepEqual(sayProblems(line), []);
    assert.equal(
      spokenForm(line, {}, "ipa").text,
      'Open src slash tools dot T S and say "/ɑːn/"/b there.',
    );
    // A path that ends in a marked word is not read twice.
    assert.equal(
      spokenForm('Run ~/<say ipa="ɑːn">an</say> now.', {}, "ipa").text.includes(
        "tilde",
      ),
      false,
    );
  });
});

void suite("timing what was sent onto the caption", () => {
  void test("the caption's second an starts as the voice begins the quoted IPA", () => {
    const said = spokenForm(LINE, {}, "ipa");
    const speech = timed(said.text);
    const mapped = captionAlignment(said.caption, said, speech);
    assert.equal(mapped.chars.join(""), CAPTION);
    const timing = timingFromAlignment(CAPTION, mapped);
    const words = wordsOf(CAPTION).filter((w) => w.text === "an");
    assert.equal(words.length, 2);
    // The first, an article, is said where it is written.
    assert.equal(
      timing.starts[words[0]!.start],
      speech.starts[said.text.indexOf("an")],
    );
    // The second starts with the opening quote and ends with the last.
    const from = said.text.indexOf('"/ɑːn/"');
    assert.equal(timing.starts[words[1]!.start], speech.starts[from]);
    assert.equal(
      mapped.ends[words[1]!.end - 1],
      speech.ends[from + '"/ɑːn/"'.length - 1],
    );
    // The full stop after it keeps its own time.
    assert.equal(mapped.starts.at(-1), speech.starts.at(-1));
    assert.equal(timing.duration, speech.ends.at(-1));
  });
});

void suite("the model choice", () => {
  void test("v4 and v4 Turbo take IPA; every other model a respelling", () => {
    assert.equal(DEFAULT_MODEL, "eleven_v4_turbo");
    assert.equal(pronunciationOn("eleven_v4_turbo"), "ipa");
    assert.equal(pronunciationOn("eleven_v4"), "ipa");
    for (const model of [
      "eleven_flash_v2",
      "eleven_flash_v2_5",
      "eleven_multilingual_v2",
      "eleven_v3",
    ]) {
      assert.equal(pronunciationOn(model), "respelling", model);
    }
    const voice = new ElevenLabs({
      apiKey: "k",
      voice: "v",
      model: "eleven_v4",
    });
    assert.equal(voice.pronunciation, "ipa");
  });

  void test("the voice is sent exactly the text made for it, and a queue keeps its choice", async () => {
    const sent: string[] = [];
    const fetcher = ((_url: string, init: RequestInit) => {
      sent.push((JSON.parse(init.body as string) as { text: string }).text);
      const line = JSON.stringify({ audio_base64: btoa("x"), alignment: null });
      return Promise.resolve(new Response(`${line}\n`));
    }) as typeof fetch;
    const voice = new ElevenLabs({
      apiKey: "k",
      voice: "v",
      model: DEFAULT_MODEL,
      fetch: fetcher,
    });
    const said = spokenForm(LINE, {}, voice.pronunciation);
    await voice.speak(said.text, {});
    assert.deepEqual(sent, [
      'It is an old sign, and its Sumerian word was "/ɑːn/".',
    ]);
    const queued = queuedSpeech(voice, new SpeechQueue(1));
    assert.equal(queued.pronunciation, "ipa");
    const plain: TTSProvider = {
      voiceKey: "plain",
      speak: () => Promise.resolve({} as Speech),
    };
    assert.equal(
      queuedSpeech(plain, new SpeechQueue(1)).pronunciation,
      undefined,
    );
  });

  void test("a line costs every character sent, the pronunciation's included", () => {
    const said = spokenForm(LINE, {}, "ipa");
    assert.equal(speechCharacters(said.text), Array.from(said.text).length);
    assert.equal(
      speechCharacters(said.text) - speechCharacters(CAPTION),
      '"/ɑːn/"'.length - "an".length,
    );
  });
});

void suite("markup a beat is refused for", () => {
  const errors = (script: unknown[], id?: string): string[] => {
    const result = checkBeatShape({ script }, id);
    return "errors" in result ? result.errors : [];
  };

  void test("each error names the beat, the line and the markup", () => {
    assert.deepEqual(
      errors(
        [
          { say: "Fine." },
          { say: 'The sign was <say ipa="AHN">an</say>.', id: "sign" },
          { say: 'And <say as="ahn">an</say> again, <say ipa="ɑːn">an.' },
        ],
        "b3",
      ),
      [
        'script[1].say (b3, line sign): <say ipa="AHN"> "ipa" holds "A", "H", "N", which IPA does not write; give the sounds in IPA\'s own letters, as in "ɑːn" or "ˈdɑːtə" (IPA is lower case), or give a respelling with "as"',
        'script[2].say (b3, line l3): <say ipa="ɑːn">an. is never closed: end it with </say>, as in <say ipa="ɑːn">an</say>',
      ],
    );
  });

  void test("markup inside code the voice reads aloud", () => {
    assert.deepEqual(
      errors([{ say: 'Open src/<say ipa="ɑːn">an</say>.ts now.' }], "b1"),
      [
        'script[0].say (b1, line l1): <say ipa="ɑːn">an</say> is inside code the voice reads aloud ("src/an.ts"), and markup can\'t change how code is read: move the <say> out of the code, or give story.pronounce an entry for "src/an.ts" as written',
      ],
    );
    assert.equal(
      errors([{ say: 'Run `<say as="dee">d</say>` here.' }]).length,
      1,
    );
    // Beside code, not in it, is fine.
    assert.deepEqual(
      errors([{ say: 'Run --model, then <say ipa="ɑːn">an</say>.' }]),
      [],
    );
  });

  void test("nesting, unknown attributes and empty text, named likewise", () => {
    const found = errors([
      { say: '<say as="a"><say as="b">x</say></say>' },
      { say: '<say ipa="ɑːn" lang="sux">an</say>' },
      { say: '<say ipa="ɑːn"></say> is empty' },
    ]);
    assert.equal(found.length, 3, found.join("\n"));
    assert.match(found[0]!, /^script\[0\]\.say \(line l1\): .* does not nest/);
    assert.match(
      found[1]!,
      /^script\[1\]\.say \(line l2\): .*unknown attribute "lang"/,
    );
    assert.match(
      found[2]!,
      /^script\[2\]\.say \(line l3\): .*has no text inside/,
    );
  });
});
