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
    // Case does not count, so a name that starts a sentence is said
    // as it is anywhere else.
    assert.equal(spokenForm("gaul. GAUL", lexicon).text, "Gawl. Gawl");
  });

  void test("an acronym in capitals matches only as written, and an entry in the line's own case wins", () => {
    const lexicon = { US: "you ess", IT: "eye tee", sql: "es queue el" };
    assert.equal(
      spokenForm("Tell us how IT runs it in the US.", lexicon).text,
      "Tell us how eye tee runs it in the you ess.",
    );
    assert.equal(spokenForm("SQL", lexicon).text, "es queue el");
    const both = { Mercury: "the planet", mercury: "the metal" };
    assert.equal(
      spokenForm("Mercury holds no mercury; MERCURY.", both).text,
      "the planet holds no the metal; the planet.",
    );
  });

  void test("the longest entry wins where entries overlap", () => {
    const lexicon = { New: "Noo", "New York": "Noo Yawk" };
    assert.equal(
      spokenForm("New York is new.", lexicon).text,
      "Noo Yawk is Noo.",
    );
  });

  void test("a line the lexicon leaves alone keeps its timing as spoken", () => {
    const a = evenly("Plain words.");
    const said = spokenForm("Plain words.", { Gaul: "Gawl" });
    assert.equal(captionAlignment("Plain words.", said, a), a);
  });

  void test("each caption word starts when the voice starts saying it", () => {
    const caption = "Then Vercingetorix rallied Gaul.";
    const lexicon = { Vercingetorix: "ver-sin-jet-or-ix", Gaul: "Gawl" };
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
      'story.pronounce: {"Vercingetorix": "ver-sin-jet-or-ix", "π": "pi"}, each word or phrase as the narration writes it, to how the voice should say it; null drops an entry',
    ]);
    assert.deepEqual(
      lexiconErrors({
        " Gaul": "Gawl",
        Alesia: "",
        SQL: '<phoneme ph="x">SQL</phoneme>',
      }),
      [
        'story.pronounce[" Gaul"]: give the word or phrase as the narration writes it, without spaces around it',
        'story.pronounce["Alesia"]: how the voice should say it, as plain words or a respelling such as "ver-sin-jet-or-ix"; null drops the entry',
        'story.pronounce["SQL"]: plain words or a respelling, with no tags: the voice reads the text as given',
      ],
    );
  });
});

void suite("the spoken form of a long line", () => {
  // Each of these took time quadratic in the line: a line with tens of
  // thousands of ticked words, or as many entries in the lexicon, held
  // a hosted story's object for seconds of CPU per check or beat.
  void test("is found in time about linear in the line and the lexicon", () => {
    const ticked = "`a_b` ".repeat(40_000);
    const lexicon = Object.fromEntries(
      Array.from({ length: 20_000 }, (_, i) => [`w${i}q`, "z"]),
    );
    // The CPU time of this thread, which other processes on a busy
    // machine don't stretch as they do the time on the clock (#210):
    // about 0.1 s here, where the quadratic forms took seconds.
    const started = process.threadCpuUsage();
    const said = spokenForm(ticked, { a_b: "ab" });
    spokenForm("hello there ".repeat(20_000), lexicon);
    const used = process.threadCpuUsage(started);
    const took = (used.user + used.system) / 1000;
    // Said as one of them alone is, every time.
    const one = spokenForm("`a_b` ", { a_b: "ab" }).text;
    assert.equal(said.text, one.repeat(40_000));
    assert.ok(took < 1500, `took ${Math.round(took)} ms`);
  });

  void test("a beat's lexicon is a few hundred entries at most", () => {
    const many = Object.fromEntries(
      Array.from({ length: 301 }, (_, i) => [`w${i}`, "z"]),
    );
    assert.deepEqual(lexiconErrors(many), [
      "story.pronounce: at most 300 entries in one beat, and this gives 301; give the words the narration says otherwise than it writes, not a dictionary",
    ]);
    delete many["w300"];
    assert.deepEqual(lexiconErrors(many), []);
  });
});
