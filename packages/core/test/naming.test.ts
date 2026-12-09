/**
 * Names without the characters that could make them read as others:
 * bidirectional controls and zero widths are taken out of every name a
 * person or the model gives (naming.ts's withoutControls), and text in
 * a right-to-left script is kept as it is.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { readPublicStory } from "../src/fork.ts";
import {
  STORY_TITLE_LIMIT,
  nameProblems,
  withoutControls,
} from "../src/naming.ts";
import { seriesAsk, seriesShapeError } from "../src/series.ts";

/** Every character taken out: U+200B–U+200F, U+202A–U+202E, U+2066–U+2069, U+FEFF. */
const CONTROLS = [
  ...[0x200b, 0x200c, 0x200d, 0x200e, 0x200f],
  ...[0x202a, 0x202b, 0x202c, 0x202d, 0x202e],
  ...[0x2066, 0x2067, 0x2068, 0x2069],
  0xfeff,
].map((c) => String.fromCodePoint(c));

void suite("names without controls", () => {
  void test("each bidirectional control and zero width is taken out, wherever it stands", () => {
    for (const c of CONTROLS) {
      assert.equal(
        withoutControls(`${c}Ad${c}a${c}`),
        "Ada",
        c.codePointAt(0)!.toString(16),
      );
    }
    assert.equal(withoutControls("gnp.\u202Eexe"), "gnp.exe");
  });

  void test("right-to-left text, other scripts, emoji and ordinary spaces are kept", () => {
    for (const text of [
      "שלום עולם",
      "مرحبا بالعالم",
      "Ratios: For Every…",
      "佐藤 花子 🎻",
      "Zoë Ångström",
      "tab\tand\nline",
    ]) {
      assert.equal(withoutControls(text), text);
    }
  });

  void test("a name's limits count what is kept", () => {
    const padded = `${"x".repeat(STORY_TITLE_LIMIT)}${"\u200B".repeat(10)}`;
    assert.deepEqual(nameProblems({ title: padded }), []);
  });

  void test("a public form's title and description are read without them", () => {
    const form = readPublicStory({
      format: 1,
      title: "Dots\u202E",
      description: "\u200BSome dots.",
      beats: [],
      libraries: [],
    });
    assert.equal(form.title, "Dots");
    assert.equal(form.description, "Some dots.");
  });

  void test("a series the model names is measured and taken without them", () => {
    const long = `${"x".repeat(80)}\u2066\u2069`;
    assert.equal(seriesShapeError(long), undefined);
    assert.deepEqual(
      seriesAsk({ title: "\u202ELessons", description: "In \u200Border." }),
      { name: "Lessons", description: "In order." },
    );
    assert.deepEqual(seriesAsk("Lessons\uFEFF"), { name: "Lessons" });
  });
});
