import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Scrubbed } from "../src/timeline.ts";
import {
  boundaries,
  locate,
  reach,
  reaching,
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

void suite("a param that scrubs the story", () => {
  // Over STORY: still at 0 through the first turn, rising 1 a second
  // through the second, played alone, and 6 to 8 over the third.
  const rising = (index: number, t: number): number =>
    index === 0 ? 0 : index === 1 ? t : 6 + t;
  const everywhere: Scrubbed = { scrubs: () => true, value: rising };
  const near = (a: number, b: number) =>
    assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`);

  void test("lands on the moment it first holds a value, across turns and scenes", () => {
    const all = reach(STORY, 1, everywhere)!;
    assert.deepEqual(all, { from: 0, to: 13, first: 0, last: 2 });
    // 3 is 3 s into the second turn played alone: past its 1 s cut.
    near(reaching(STORY, everywhere, 3, all), 8);
    near(reaching(STORY, everywhere, 7, all), 12);
    // It holds 0 from the start, so 0 is the start; and a value it
    // never gets to is the end.
    assert.equal(reaching(STORY, everywhere, 0, all), 0);
    assert.equal(reaching(STORY, everywhere, -1, all), 0);
    assert.equal(reaching(STORY, everywhere, 9, all), 13);
  });

  void test("reaches only as far as its control stays on screen", () => {
    // Added 2 s into the second turn and carried into the third.
    const shown: Scrubbed = {
      ...everywhere,
      shown: (i) =>
        i === 1 ? { from: 2, to: 6 } : i === 2 ? { from: 0, to: 2 } : null,
    };
    const within = reach(STORY, 2, shown)!;
    assert.deepEqual(within, { from: 7, to: 13, first: 1, last: 2 });
    // Below where it stands when the control comes, it stays there.
    assert.equal(reaching(STORY, shown, 1, within), 7);
    near(reaching(STORY, shown, 4, within), 9);
    // Not carried on, it stops at the end of its turn, not the
    // start of the next.
    const kept: Scrubbed = {
      ...everywhere,
      shown: (i) => (i === 1 ? { from: 0, to: 6 } : null),
    };
    const one = reach(STORY, 1, kept)!;
    // Carried in from the start, the control reaches back to the cut.
    assert.deepEqual(one, { from: 4, to: 11, first: 1, last: 1 });
    assert.equal(reaching(STORY, kept, 7, one), 11);
    // Gone before the turn ends, it stops where it goes.
    const gone: Scrubbed = {
      ...everywhere,
      shown: (i) => (i === 1 ? { from: 0, to: 3 } : { from: 0, to: 4 }),
    };
    assert.deepEqual(reach(STORY, 1, gone), {
      from: 0,
      to: 8,
      first: 0,
      last: 1,
    });
  });

  void test("goes nowhere where the param does not scrub or the control is gone", () => {
    const later: Scrubbed = { ...everywhere, scrubs: (i) => i > 0 };
    assert.deepEqual(reach(STORY, 2, later), {
      from: 4,
      to: 13,
      first: 1,
      last: 2,
    });
    assert.equal(reach(STORY, 0, later), null);
    assert.equal(reach(STORY, 0, { ...everywhere, shown: () => null }), null);
  });
});
