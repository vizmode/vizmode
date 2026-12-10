/**
 * The changelog counts everything it says from its entries: each day's
 * number, in Pacific time; ten changes to a page, newest first; and the
 * lede's totals.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import {
  PAGE_SIZE,
  START,
  anchorOf,
  dateOf,
  dayLabel,
  dayNumber,
  dayOf,
  daysOnPage,
  ledeOf,
  newestFirst,
  pageCount,
  pageHref,
  timeOf,
  weekdayOf,
} from "../src/changelog.ts";

/** `n` changes on a Pacific day, a minute apart from 9 PM back. */
function day(date: string, n: number, title = date) {
  const nine = new Date(`${date}T21:00:00-08:00`).getTime();
  return Array.from({ length: n }, (_, i) => ({
    date: new Date(nine - i * 60_000),
    title: `${title} ${i + 1}`,
  }));
}

void suite("the changelog", () => {
  void test("tells days and times in Pacific time, from the first commit's day", () => {
    assert.equal(dayOf(START), "2026-12-05");
    assert.equal(timeOf(START), "2:08 PM");
    // 11 PM in Los Angeles is the next morning in UTC.
    const late = new Date("2026-12-07T23:30:00-08:00");
    assert.equal(dayOf(late), "2026-12-07");
    assert.equal(timeOf(late), "11:30 PM");
    assert.equal(timeOf(new Date("2026-12-10T09:41:00-08:00")), "9:41 AM");
    assert.equal(dayNumber("2026-12-05"), 1);
    assert.equal(dayNumber("2026-12-07"), 3);
    assert.equal(weekdayOf("2026-12-07"), "Monday");
    assert.equal(dateOf("2026-12-07"), "December 7");
    assert.equal(dayLabel("2026-12-07"), "Day 3");
    assert.equal(dayLabel("2026-12-10"), "Day 6");
  });

  void test("anchors each entry by its day and title, and refuses two alike", () => {
    assert.equal(
      anchorOf({
        date: new Date("2026-12-08T12:53:00-08:00"),
        title: "Series",
      }),
      "2026-12-08-series",
    );
    assert.equal(
      anchorOf({
        date: new Date("2026-12-09T06:57:00-08:00"),
        title: "Replay at the end, Play when the next beat comes",
      }),
      "2026-12-09-replay-at-the-end-play-when-the-next-beat-comes",
    );
    const twice = [
      { date: new Date("2026-12-08T10:00:00-08:00"), title: "Series" },
      { date: new Date("2026-12-08T11:00:00-08:00"), title: "Series" },
    ];
    assert.throws(() => newestFirst(twice), /titled "Series"/);
  });

  void test("orders the newest first, within a day too", () => {
    const sorted = newestFirst([
      ...day("2026-12-06", 2),
      ...day("2026-12-07", 2),
    ]);
    assert.deepEqual(
      sorted.map((e) => e.title),
      ["2026-12-07 1", "2026-12-07 2", "2026-12-06 1", "2026-12-06 2"],
    );
  });

  void test("pages ten changes at a time, grouped by day as they fall", () => {
    // 1 + 2 + 2 + 5 on page 1, 9 and 1 on page 2, and 5 on page 3: a page
    // boundary may fall inside a day.
    const all = newestFirst([
      ...day("2026-12-10", 1),
      ...day("2026-12-09", 2),
      ...day("2026-12-08", 2),
      ...day("2026-12-07", 5),
      ...day("2026-12-06", 9),
      ...day("2026-12-05", 6),
    ]);
    assert.equal(PAGE_SIZE, 10);
    assert.equal(pageCount(all.length), 3);
    const shape = (page: number) =>
      daysOnPage(all, page).map((d) => [d.day, d.entries.length]);
    assert.deepEqual(shape(1), [
      ["2026-12-10", 1],
      ["2026-12-09", 2],
      ["2026-12-08", 2],
      ["2026-12-07", 5],
    ]);
    assert.deepEqual(shape(2), [
      ["2026-12-06", 9],
      ["2026-12-05", 1],
    ]);
    assert.deepEqual(shape(3), [["2026-12-05", 5]]);
    assert.deepEqual(
      [1, 2, 3].flatMap((n) => daysOnPage(all, n).flatMap((d) => d.entries)),
      all,
      "every change once, in order",
    );
  });

  void test("states the totals on page 1 and the span on the others", () => {
    const all = newestFirst([
      ...day("2026-12-10", 1),
      ...day("2026-12-09", 2),
      ...day("2026-12-08", 2),
      ...day("2026-12-07", 5),
      ...day("2026-12-06", 9),
      ...day("2026-12-05", 6),
    ]);
    assert.equal(
      ledeOf(all, 1),
      "New in VizMode, newest first: 25 changes in the 6 days since work began on December 5, 2026. Times are Pacific.",
    );
    assert.equal(ledeOf(all, 2), "Page 2 of 3: December 5–6.");
    assert.equal(ledeOf(all, 3), "Page 3 of 3: December 5.");
    const one = newestFirst(day("2026-12-05", 1));
    assert.equal(
      ledeOf(one, 1),
      "New in VizMode, newest first: 1 change in the 1 day since work began on December 5, 2026. Times are Pacific.",
    );
  });

  void test("spans months on a later page", () => {
    const all = newestFirst([
      ...day("2027-01-02", 10),
      ...day("2027-01-01", 3),
      ...day("2026-12-31", 7),
    ]);
    assert.equal(ledeOf(all, 2), "Page 2 of 2: December 31 – January 1.");
  });

  void test("addresses page 1 as /changelog and the rest by number", () => {
    assert.equal(pageHref(1), "/changelog");
    assert.equal(pageHref(2), "/changelog/2");
  });

  void test("renders the page from that module, with no number of its own", () => {
    const page = fs.readFileSync(
      new URL("../src/pages/changelog/[...page].astro", import.meta.url),
      "utf8",
    );
    for (const used of ["ledeOf(", "dayLabel(", "daysOnPage(", "paginate("]) {
      assert.ok(page.includes(used), used);
    }
    assert.doesNotMatch(page, /Day \d|\d+ changes?|December \d/);
  });
});
