import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { tileLabel } from "../src/film.ts";

void suite("a film's labels", () => {
  void test("name the moment, the word, and what sounds", () => {
    const caption = { line: "l2", text: "Here is a fifth.", word: 3 };
    assert.equal(tileLabel(1.234, { caption }), "1.23 s · l2 · fifth");
    assert.equal(
      tileLabel(2, {
        caption,
        notes: ["C4", "G4"],
        tones: [
          { node: "low", freq: 264, partials: [1], gain: 0.2 },
          { node: "high", freq: 373.296, partials: [1], gain: 0.2 },
        ],
      }),
      "2.00 s · l2 · fifth · notes C4 G4 · tones 264 373.3 Hz",
    );
    assert.equal(tileLabel(0, { caption: null }), "0.00 s");
    assert.equal(
      tileLabel(0, { caption: null, notes: ["264 Hz", "396 Hz", "C4"] }),
      "0.00 s · notes 264 396 Hz C4",
    );
  });
});
