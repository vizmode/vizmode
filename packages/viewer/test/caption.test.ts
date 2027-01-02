import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { captionPieces } from "../src/ui/caption.ts";

/** The pieces lit when narration reaches word `word`. */
function lit(text: string, word: number): string {
  return captionPieces(text)
    .filter((p) => !p.space && p.word <= word)
    .map((p) => p.text)
    .join(" ");
}

void suite("caption", () => {
  void test("lights words as anchors count them, not as spaces split them", () => {
    // "input/output" is two words; "the" is word 4, not 3.
    const text = "It reads input/output from the disk.";
    assert.equal(lit(text, 2), "It reads input/output");
    assert.equal(lit(text, 3), "It reads input/output");
    assert.equal(lit(text, 4), "It reads input/output from");
    assert.equal(lit(text, 5), "It reads input/output from the");
  });

  void test("a dash lights with the word after it", () => {
    const text = "Slow — then fast.";
    assert.equal(lit(text, 0), "Slow");
    assert.equal(lit(text, 1), "Slow — then");
  });

  void test("knows a number with a point or a comma, which is set apart", () => {
    assert.deepEqual(
      captionPieces("In 2,079 of them, 27.1 in 100. At 7. Then 11:30.")
        .filter((p) => p.number)
        .map((p) => p.text),
      ["2,079", "27.1"],
    );
  });

  void test("keeps the spaces, so the caption wraps as written", () => {
    assert.equal(
      captionPieces("a  b")
        .map((p) => p.text)
        .join(""),
      "a  b",
    );
  });
});
