import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { foldBeat } from "../src/beat.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import {
  DEFAULT_DURATION,
  LINE_GAP,
  estimateDuration,
  schedule,
  timingFromAlignment,
} from "../src/schedule.ts";

const folded = foldBeat(EMPTY_SCENE, {
  params: { lr: { value: 0.1 } },
  script: [
    { add: { id: "title", use: "Text", props: { text: "GD" } } },
    { say: "Here is a bowl." },
    { add: { id: "bowl", use: "Plot" }, at: "bowl" },
    { say: "A ball rolls into the gap." },
    { add: { id: "ball", use: "Dot" }, at: "ball", over: "gap" },
    { animate: "lr", to: 1 },
    { set: "ball", props: { r: 0.2 }, at: "after" },
  ],
});

function near(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("schedule", () => {
  void test("plays lines in order with a breath between, after the opening changes", () => {
    const s = schedule(folded, new Map());
    const [l1, l2] = s.lines;
    near(l1!.start, DEFAULT_DURATION);
    near(l1!.end - l1!.start, estimateDuration("Here is a bowl."));
    near(l2!.start, l1!.end + LINE_GAP);
    assert.equal(l1!.spoken, false);
  });

  void test("anchors changes to words, spans and the change before", () => {
    const s = schedule(folded, new Map());
    const [title, bowl, ball, lr, grow] = s.changes;
    near(title!.start, 0);
    const l1 = s.lines[0]!;
    const l2 = s.lines[1]!;
    near(bowl!.start, l1.words[3]!);
    near(ball!.start, l2.words[1]!);
    // over "gap" ends with that word: the next word's start, or the line's end.
    near(ball!.end, l2.end);
    near(lr!.start, l2.start);
    near(lr!.end, l2.end);
    near(grow!.start, lr!.end);
    assert.ok(s.duration >= grow!.end);
  });

  void test("uses real audio timing once it arrives, moving the words", () => {
    const text = "A ball rolls into the gap.";
    const starts = [...text].map((_, i) => i * 0.1);
    const s = schedule(
      folded,
      new Map([
        [
          "l2",
          timingFromAlignment(text, {
            chars: [...text],
            starts,
            ends: starts.map((t) => t + 0.1),
          }),
        ],
      ]),
    );
    const l2 = s.lines[1]!;
    assert.equal(l2.spoken, true);
    near(l2.end - l2.start, text.length * 0.1);
    // "ball" starts at character 2.
    near(l2.words[1]! - l2.start, 0.2);
  });
});
