import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { SeriesStory, StoryInSeries } from "../src/contract/series.ts";
import { upNextIn } from "../src/up-next.ts";

const story = (n: number, seconds: number | null = 125): SeriesStory => ({
  page: `page${n}`,
  title: `Lesson ${n}`,
  description: null,
  durationSeconds: seconds,
  galleryId: null,
  revision: `rev${n}`,
});

const series = (position: number, count: number): StoryInSeries => ({
  page: "series1",
  title: "A course",
  position,
  count,
  durationSeconds: 600,
  stories: Array.from({ length: count }, (_, i) => story(i + 1)),
});

void suite("Up next", () => {
  void test("offers the next and up to two after it, the next marked", () => {
    const got = upNextIn(series(1, 5));
    assert.deepEqual(
      got.map((s) => [s.page, s.label]),
      [
        ["page2", "Up next · 2 of 5"],
        ["page3", "3 of 5"],
        ["page4", "4 of 5"],
      ],
    );
    assert.equal(got[0]!.length, "2:05");
    assert.equal(got[0]!.poster, "/story/page2/r/rev2/poster.png");
  });

  void test("near the end, what is left; at the end and outside a series, none", () => {
    assert.deepEqual(
      upNextIn(series(4, 5)).map((s) => s.label),
      ["Up next · 5 of 5"],
    );
    assert.deepEqual(upNextIn(series(5, 5)), []);
    assert.deepEqual(upNextIn(null), []);
  });
});
