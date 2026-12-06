import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { timingFromAlignment, wordsOf } from "@vizmode/scene";
import type { Alignment } from "../src/host.ts";
import {
  captionAlignment,
  lexiconErrors,
  spokenForm,
  withLexicon,
} from "../src/pronounce.ts";

/** Speech that takes a tenth of a second per character, as a fake voice. */
function evenly(text: string): Alignment {
  const chars = Array.from(text);
  return {
    chars,
    starts: chars.map((_, i) => i / 10),
    ends: chars.map((_, i) => (i + 1) / 10),
  };
}

void suite("Spoken forms", () => {
  void test("swaps whole words as written, and symbols wherever they stand", () => {
    const lexicon = { Gaul: "Gawl", π: "pi", "x²": "x squared" };
    assert.equal(
      spokenForm("Gaul and the Gauls, π r², and x² in Gaul.", lexicon).text,
      "Gawl and the Gauls, pi r², and x squared in Gawl.",
    );
    // Case counts: a lexicon entry is the word as the narration writes it.
    assert.equal(spokenForm("gaul", lexicon).text, "gaul");
  });

  void test("the longest entry wins where entries overlap", () => {
    const lexicon = { New: "Noo", "New York": "Noo Yawk" };
    assert.equal(
      spokenForm("New York is new.", lexicon).text,
      "Noo Yawk is new.",
    );
  });

  void test("a line the lexicon leaves alone keeps its timing as spoken", () => {
    const a = evenly("Plain words.");
    const said = spokenForm("Plain words.", { Gaul: "Gawl" });
    assert.equal(captionAlignment("Plain words.", said, a), a);
  });

  void test("each caption word starts when the voice starts saying it", () => {
    const caption = "Then Vercingetorix rallied Gaul.";
    const lexicon = { Vercingetorix: "Ver-sin-JET-or-ix", Gaul: "Gawl" };
    const said = spokenForm(caption, lexicon);
    const speech = evenly(said.text);
    const mapped = captionAlignment(caption, said, speech);
    assert.equal(mapped.chars.join(""), caption);
    const timing = timingFromAlignment(caption, mapped);
    const at = (text: string, word: string) =>
      wordsOf(text).find((w) => w.text === word)!.start;
    // "rallied" is where it is spoken, after the longer spoken name.
    assert.equal(
      timing.starts[at(caption, "rallied")],
      speech.starts[at(said.text, "rallied")],
    );
    // The name begins as its spoken form does, and ends as it ends.
    const name = at(caption, "vercingetorix");
    const spokenName = said.swaps[0]!;
    assert.equal(timing.starts[name], speech.starts[spokenName.spokenStart]);
    assert.equal(
      mapped.ends[name + "Vercingetorix".length - 1],
      speech.ends[spokenName.spokenEnd - 1],
    );
    // The last word, swapped too, ends the line where the voice does.
    assert.equal(timing.duration, speech.ends.at(-1));
  });

  void test("lexicon changes add, replace and drop entries", () => {
    assert.deepEqual(
      withLexicon(
        { Gaul: "Gawl", π: "pie" },
        { π: "pi", Gaul: null, SQL: "sequel" },
      ),
      { π: "pi", SQL: "sequel" },
    );
  });

  void test("refuses entries the voice cannot use, naming each", () => {
    assert.deepEqual(lexiconErrors({ Gaul: "Gawl", π: null }), []);
    assert.deepEqual(lexiconErrors(["Gaul"]), [
      'story.pronounce: {"Vercingetorix": "Ver-sin-JET-or-ix", "π": "pi"}, each word or phrase as the narration writes it, to how the voice should say it; null drops an entry',
    ]);
    assert.deepEqual(
      lexiconErrors({
        " Gaul": "Gawl",
        Alesia: "",
        SQL: '<phoneme ph="x">SQL</phoneme>',
      }),
      [
        'story.pronounce[" Gaul"]: give the word or phrase as the narration writes it, without spaces around it',
        'story.pronounce["Alesia"]: how the voice should say it, as plain words or a respelling such as "Ver-sin-JET-or-ix"; null drops the entry',
        'story.pronounce["SQL"]: plain words or a respelling, with no tags: the voice reads the text as given',
      ],
    );
  });
});
