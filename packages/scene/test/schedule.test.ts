import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import {
  DEFAULT_DURATION,
  LINE_GAP,
  REST,
  STAGGER,
  TAIL,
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
    const chars = Array.from(text);
    const starts = chars.map((_, i) => i * 0.1);
    const s = schedule(
      folded,
      new Map([
        [
          "l2",
          timingFromAlignment(text, {
            chars,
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

  void test("times words after a character past the BMP where the voice says them", () => {
    // The service times 𝔽 as one character; the text holds it as two
    // UTF-16 units, as word offsets count.
    const text = "𝔽 is a field.";
    const chars = Array.from(text);
    const starts = chars.map((_, i) => i * 0.1);
    const ends = starts.map((t) => t + 0.1);
    const at = (word: string) => text.indexOf(word);
    const exact = timingFromAlignment(text, { chars, starts, ends });
    assert.equal(exact.starts.length, text.length);
    near(exact.starts[at("field")]!, 0.7);
    // Spoken differently, the times spread over every unit of the text.
    const spread = timingFromAlignment(text, {
      chars: ["F", ...chars.slice(1)],
      starts,
      ends,
    });
    assert.equal(spread.starts.length, text.length);
  });

  void test("staggers a list evenly, each item its own share of the time", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Four things arrive, one after another, over this line." },
        {
          add: ["a", "b", "c", "d"].map((id) => ({ id, use: "Dot" })),
          stagger: true,
        },
        {
          add: ["e", "f", "g"].map((id) => ({ id, use: "Dot" })),
          stagger: true,
          over: "line",
        },
      ],
    });
    const s = schedule(f, new Map());
    const [loose, spread] = s.changes;
    // With no span, each takes the usual time, starting part way into
    // the one before.
    const starts = loose!.items!.map((i) => i.start - loose!.start);
    starts.forEach((t, i) => near(t, i * STAGGER * DEFAULT_DURATION));
    for (const item of loose!.items!) {
      near(item.end - item.start, DEFAULT_DURATION);
    }
    near(loose!.end, loose!.items!.at(-1)!.end);
    // Over a span, they share it and the last ends with it.
    const line = s.lines[0]!;
    near(spread!.start, line.start);
    near(spread!.items!.at(-1)!.end, line.end);
    near(spread!.end, line.end);
    assert.deepEqual(
      spread!.items!.map((i) => i.names),
      [["e"], ["f"], ["g"]],
    );
  });

  void test("starts each item of a list on its own word", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Dread, then the body, then home." },
        {
          add: ["a", "b", "c"].map((id) => ({ id, use: "Dot" })),
          at: ["dread", "body", "home"],
        },
        { add: { id: "z", use: "Dot" }, at: "after" },
      ],
    });
    const s = schedule(f, new Map());
    const [list, after] = s.changes;
    const words = s.lines[0]!.words;
    assert.deepEqual(
      list!.items!.map((i) => i.start),
      [words[0], words[3], words[5]],
    );
    for (const item of list!.items!) {
      near(item.end - item.start, DEFAULT_DURATION);
    }
    // What follows the list follows its last item.
    near(after!.start, list!.items!.at(-1)!.end);
  });

  void test("a change run to the line's end from late in it still runs long enough to see", () => {
    const text = "Then the value climbs.";
    const f = foldBeat(EMPTY_SCENE, {
      params: { v: { value: 0 } },
      script: [
        { say: text },
        // An animate runs over its line unless told otherwise.
        { animate: "v", to: 1, at: "climbs" },
        { animate: "v", to: 2, at: "climbs", over: "line" },
        // "over" the line's last word ends where the line does.
        { animate: "v", to: 3, at: "climbs", over: "climbs" },
        { animate: "v", to: 4, at: "end" },
        { animate: "v", to: [5, 6], at: ["value", "climbs"] },
        // Over a word inside the line ends where the author said.
        { animate: "v", to: 7, at: "the", over: "the" },
        { add: { id: "d", use: "Dot" }, at: "climbs", over: "line" },
      ],
    });
    // Resolved against the real audio, a character every 0.05 s: the
    // last word starts 0.35 s before the line ends.
    const chars = Array.from(text);
    const starts = chars.map((_, i) => i * 0.05);
    const s = schedule(
      f,
      new Map([
        [
          "l1",
          timingFromAlignment(text, {
            chars,
            starts,
            ends: starts.map((t) => t + 0.05),
          }),
        ],
      ]),
    );
    const line = s.lines[0]!;
    assert.ok(line.end - line.words[3]! < 0.5);
    const [plain, toLine, toWord, atEnd, stages, inside, dot] = s.changes;
    for (const c of [plain, toLine, toWord, atEnd, dot]) {
      near(c!.end - c!.start, DEFAULT_DURATION);
      assert.ok(c!.end > line.end);
    }
    near(plain!.start, line.words[3]!);
    near(atEnd!.start, line.end);
    near(stages!.stages![1]!.end - stages!.stages![1]!.start, DEFAULT_DURATION);
    near(inside!.start, line.words[1]!);
    assert.ok(inside!.end - inside!.start < 0.5);
    assert.ok(inside!.end < line.end);
    // Early in a long line, the span is the rest of the line, as ever.
    const early = schedule(
      foldBeat(EMPTY_SCENE, {
        params: { v: { value: 0 } },
        script: [{ say: text }, { animate: "v", to: 1, at: "Then" }],
      }),
      new Map(),
    );
    near(early.changes[0]!.end, early.lines[0]!.end);
  });
});

void suite("an audience's pace", () => {
  const two = foldBeat(EMPTY_SCENE, {
    script: [{ say: "A line long enough to time." }, { say: "Another." }],
  });

  void test("a child's lines are estimated slower and rest longer between them", () => {
    const general = schedule(two, new Map()).lines;
    const child = schedule(two, new Map(), "child").lines;
    const length = (l: { start: number; end: number }) => l.end - l.start;
    assert.ok(Math.abs(length(child[0]!) - length(general[0]!) / 0.85) < 1e-9);
    assert.ok(Math.abs(child[1]!.start - child[0]!.end - 0.9) < 1e-9);
    assert.ok(Math.abs(general[1]!.start - general[0]!.end - LINE_GAP) < 1e-9);
  });

  void test("a general audience is timed as every story was before audiences", () => {
    assert.deepEqual(
      schedule(two, new Map(), "general"),
      schedule(two, new Map()),
    );
    assert.equal(estimateDuration("x".repeat(31)), 2);
  });
});

void suite("a rest after a line (#219)", () => {
  /** A slider brought in on a line that invites a drag, rested after or not. */
  const beat = (rest: boolean): Beat => ({
    params: { k: { value: 1, min: 0, max: 4 } },
    script: [
      { say: "Drag the size, and watch the dot grow.", rest },
      { add: { id: "s", use: "Slider", props: { param: "k" } }, at: "Drag" },
      { add: { id: "ring", use: "Dot" }, at: "end" },
      { pulse: "s", at: "after" },
      { say: "It grows as the square of the size." },
      { add: { id: "d", use: "Dot" }, at: "grows" },
    ],
  });
  const rested = foldBeat(EMPTY_SCENE, beat(true));
  const plain = foldBeat(EMPTY_SCENE, beat(false));

  void test("the line marked rest is followed by REST of quiet, the next line and what is timed to it moving with it", () => {
    const a = schedule(rested, new Map());
    const b = schedule(plain, new Map());
    near(a.lines[1]!.start - a.lines[0]!.end, REST);
    near(b.lines[1]!.start - b.lines[0]!.end, LINE_GAP);
    assert.equal(a.lines[0]!.rest, true);
    assert.equal(a.lines[1]!.rest, undefined);
    // The line itself, and what is timed within it, stay where they were.
    near(a.lines[0]!.end, b.lines[0]!.end);
    near(a.changes[0]!.start, b.changes[0]!.start);
    // What comes at its end and after starts in the rest, as before.
    near(a.changes[1]!.start, a.lines[0]!.end);
    near(a.changes[2]!.start, b.changes[2]!.start);
    // What is timed to the next line moves with it.
    near(a.changes[3]!.start - b.changes[3]!.start, REST - LINE_GAP);
    near(a.duration - b.duration, REST - LINE_GAP);
  });

  void test("it follows the line's real audio, as every timing does", () => {
    const timing = new Map([["l1", { starts: [], duration: 7 }]]);
    const a = schedule(rested, timing);
    near(a.lines[0]!.end - a.lines[0]!.start, 7);
    near(a.lines[1]!.start, a.lines[0]!.end + REST);
  });

  void test("one length for every audience: a child's rest is no longer", () => {
    const a = schedule(rested, new Map(), "child");
    near(a.lines[1]!.start - a.lines[0]!.end, REST);
  });

  void test("on a beat's last line, the beat ends once it has rested", () => {
    const last = foldBeat(EMPTY_SCENE, {
      script: [{ say: "Now you try it.", rest: true }],
    });
    const a = schedule(last, new Map());
    near(a.duration, a.lines[0]!.end + REST);
    const without = schedule(
      foldBeat(EMPTY_SCENE, { script: [{ say: "Now you try it." }] }),
      new Map(),
    );
    near(without.duration, without.lines[0]!.end + TAIL);
  });

  void test("false is no rest", () => {
    const off = foldBeat(EMPTY_SCENE, {
      script: [{ say: "A line.", rest: false }, { say: "Another." }],
    });
    assert.equal(off.lines[0]!.rest, undefined);
    const a = schedule(off, new Map());
    near(a.lines[1]!.start - a.lines[0]!.end, LINE_GAP);
  });
});
