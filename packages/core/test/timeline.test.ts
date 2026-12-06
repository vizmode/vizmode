import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  boundaries,
  locate,
  snap,
  step,
  storyTime,
  ticks,
  timeline,
} from "../src/timeline.ts";

/**
 * Three turns: 4 s, then 6 s that open a new scene behind a 1 s cut
 * (7 s in sequence), then 2 s more of the same scene. The story is
 * 13 s, its turns starting at 0, 4 and 11.
 */
const STORY = timeline([
  { duration: 4, cut: 0 },
  { duration: 7, cut: 1 },
  { duration: 2, cut: 0 },
]);

void suite("the story's timeline", () => {
  void test("lays the turns end to end, each counting its cut", () => {
    assert.equal(STORY.total, 13);
    assert.deepEqual(
      STORY.spans.map((s) => [s.start, s.end, s.cut, s.scene]),
      [
        [0, 4, 0, false],
        [4, 11, 1, true],
        [11, 13, 0, false],
      ],
    );
  });

  void test("finds the turn playing at a moment, and how far into it", () => {
    assert.deepEqual(locate(STORY, 0), { index: 0, offset: 0 });
    assert.deepEqual(locate(STORY, 3.5), { index: 0, offset: 3.5 });
    // A boundary belongs to the turn that starts there.
    assert.deepEqual(locate(STORY, 4), { index: 1, offset: 0 });
    // Inside the cut: the offset counts it, as the turn plays in sequence.
    assert.deepEqual(locate(STORY, 4.5), { index: 1, offset: 0.5 });
    assert.deepEqual(locate(STORY, 12), { index: 2, offset: 1 });
    // The end belongs to the last turn, at its end; beyond is clamped.
    assert.deepEqual(locate(STORY, 13), { index: 2, offset: 2 });
    assert.deepEqual(locate(STORY, 99), { index: 2, offset: 2 });
    assert.deepEqual(locate(STORY, -1), { index: 0, offset: 0 });
    assert.deepEqual(locate(timeline([]), 1), { index: -1, offset: 0 });
  });

  void test("maps a moment of a turn back to story time, alone or in sequence", () => {
    assert.equal(storyTime(STORY, 1, 0, "sequence"), 4);
    // Played alone, a turn skips its cut, so its start is after it.
    assert.equal(storyTime(STORY, 1, 0, "alone"), 5);
    assert.equal(storyTime(STORY, 1, 2, "alone"), 7);
    assert.equal(storyTime(STORY, 2, 1, "alone"), 12);
    // Never past the turn's end, as while a run waits for the next voice.
    assert.equal(storyTime(STORY, 0, 10, "sequence"), 4);
    // The round trip holds anywhere.
    for (const t of [0, 1.25, 4, 4.5, 6, 11, 12.9, 13]) {
      const { index, offset } = locate(STORY, t);
      assert.equal(storyTime(STORY, index, offset, "sequence"), t);
    }
  });

  void test("snaps only near a turn boundary or the story's ends", () => {
    assert.deepEqual(boundaries(STORY), [0, 4, 11, 13]);
    // Near a boundary, the nearest one pulls.
    assert.equal(snap(STORY, 0.3, 0.5), 0);
    assert.equal(snap(STORY, 3.6, 0.5), 4);
    assert.equal(snap(STORY, 11.4, 0.5), 11);
    assert.equal(snap(STORY, 12.7, 0.5), 13);
    // Anywhere else, the scrub goes where the pointer is.
    assert.equal(snap(STORY, 2.1, 0.5), 2.1);
    assert.equal(snap(STORY, 7, 0.5), 7);
    assert.equal(snap(STORY, 50, 0.5), 13);
  });

  void test("steps by turns, and by scenes", () => {
    assert.equal(step(STORY, 0, 1), 4);
    assert.equal(step(STORY, 4, 1), 11);
    assert.equal(step(STORY, 11.5, 1), 13);
    assert.equal(step(STORY, 13, 1), 13);
    // Back: to the start of the turn playing, unless it has only just
    // begun, when it goes to the one before, as "previous track" does.
    assert.equal(step(STORY, 9, -1), 4);
    assert.equal(step(STORY, 4.5, -1), 0);
    assert.equal(step(STORY, 4, -1), 0);
    assert.equal(step(STORY, 0.5, -1), 0);
    // By scenes: only the story's ends and where a scene opens.
    assert.equal(step(STORY, 0, 1, true), 4);
    assert.equal(step(STORY, 4, 1, true), 13);
    assert.equal(step(STORY, 12, -1, true), 4);
  });

  void test("marks each turn's start, stronger where a scene opens", () => {
    assert.deepEqual(ticks(STORY), [
      { at: 4 / 13, scene: true },
      { at: 11 / 13, scene: false },
    ]);
    // One turn has no divisions; an empty story has none either.
    assert.deepEqual(ticks(timeline([{ duration: 3, cut: 0 }])), []);
    assert.deepEqual(ticks(timeline([])), []);
  });

  void test("a turn of no length shares its mark, and the stronger one wins", () => {
    const tl = timeline([
      { duration: 2, cut: 0 },
      { duration: 0, cut: 0 },
      { duration: 3, cut: 1 },
      { duration: 0, cut: 0 },
    ]);
    assert.deepEqual(ticks(tl), [{ at: 2 / 5, scene: true }]);
    assert.deepEqual(boundaries(tl), [0, 2, 5]);
    // The moment both start belongs to the one with something to play.
    assert.deepEqual(locate(tl, 2), { index: 2, offset: 0 });
  });
});
