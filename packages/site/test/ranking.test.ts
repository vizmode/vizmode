/**
 * How the gallery ranks (ranking.ts): the Wilson bounds against values
 * worked by hand, what Popular and Top reward and what they don't, that
 * views count beneath votes, that age decays Popular without ever
 * reordering two stories by itself, and that every order is total.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Ranked, Tally } from "../src/contract/ranking.ts";
import {
  FLOOR,
  HALF_LIFE_MS,
  VIEW_WEIGHT,
  compareRanked,
  isGallerySort,
  parseSort,
  popularScore,
  quality,
  rank,
  viewCredit,
  wilson,
} from "../src/contract/ranking.ts";

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse("2026-12-01T00:00:00Z");

function tally(up: number, down: number, views = 0): Tally {
  return { up, down, views };
}

function story(
  id: string,
  t: Tally,
  publishedAt = T0,
  seq = publishedAt,
): Ranked {
  return { id, tally: t, publishedAt, seq };
}

function order(sort: "popular" | "top" | "newest", stories: Ranked[]) {
  return [...stories].sort(compareRanked(sort)).map((s) => s.id);
}

void suite("the Wilson score interval", () => {
  void test("matches the bounds worked by hand", () => {
    // One vote up: (1 + z²/2 − z·√(z²/4)) / (1 + z²) = 1 / (1 + z²).
    assert.ok(Math.abs(wilson(1, 0).lower - 1 / (1 + 1.96 ** 2)) < 1e-12);
    assert.ok(Math.abs(wilson(3, 0).lower - 0.43849) < 1e-4);
    assert.ok(Math.abs(wilson(99, 1).lower - 0.94551) < 1e-4);
    assert.ok(Math.abs(wilson(5, 5).lower - 0.23659) < 1e-4);
    assert.equal(wilson(0, 4).lower, 0);
    assert.equal(wilson(4, 0).upper, 1);
  });

  void test("with no votes knows nothing: from 0 to 1", () => {
    assert.deepEqual(wilson(0, 0), { lower: 0, upper: 1 });
  });

  void test("reads a count that is no count as none", () => {
    assert.deepEqual(wilson(-3, Number.NaN), { lower: 0, upper: 1 });
    assert.deepEqual(wilson(2.9, 0), wilson(2, 0));
  });

  void test("ranks many votes, mostly up, above one vote up", () => {
    assert.ok(wilson(99, 1).lower > wilson(1, 0).lower);
    assert.ok(wilson(30, 10).lower > wilson(3, 0).lower);
  });

  void test("rises with every vote up, and falls with every vote down", () => {
    for (let up = 0; up < 50; up++) {
      for (const down of [0, 1, 5, 20]) {
        assert.ok(wilson(up + 1, down).lower > wilson(up, down).lower);
        if (up > 0) {
          assert.ok(wilson(up, down + 1).lower < wilson(up, down).lower);
        }
      }
    }
  });
});

void suite("views count beneath votes", () => {
  void test("their credit is log-scaled, from 0 to 1", () => {
    assert.equal(viewCredit(0), 0);
    assert.ok(viewCredit(1) < 0.02, "one view is next to nothing");
    assert.ok(Math.abs(viewCredit(10_000) - 1) < 1e-12);
    assert.equal(viewCredit(1e9), 1, "saturates");
    assert.ok(viewCredit(100) > viewCredit(10));
  });

  void test("ten thousand views add at most a little over one vote up", () => {
    const most = quality(tally(0, 0, 1e9)) - quality(tally(0, 0, 0));
    assert.ok(Math.abs(most - VIEW_WEIGHT) < 1e-12);
    assert.ok(quality(tally(1, 0, 0)) > quality(tally(0, 0, 1000)));
  });

  void test("a story voted down sinks below one nobody voted on, views and all", () => {
    assert.ok(quality(tally(0, 3, 0)) < quality(tally(0, 0, 0)));
    assert.ok(quality(tally(0, 10, 500)) < quality(tally(0, 0, 500)));
    assert.equal(quality(tally(0, 0, 0)), FLOOR);
  });
});

void suite("Popular", () => {
  void test("is newest first while nobody has voted or watched", () => {
    const stories = [0, 1, 2, 3].map((d) =>
      story(`s${d}`, tally(0, 0), T0 + d * DAY),
    );
    assert.deepEqual(order("popular", stories), ["s3", "s2", "s1", "s0"]);
  });

  void test("decays by age: one vote up is worth about eleven days", () => {
    const voted = story("voted", tally(1, 0), T0);
    const days = Math.log2(quality(tally(1, 0)) / FLOOR) * 7;
    assert.ok(days > 10 && days < 12, `${days}`);
    const sooner = story("sooner", tally(0, 0), T0 + 10 * DAY);
    const later = story("later", tally(0, 0), T0 + 12 * DAY);
    assert.deepEqual(order("popular", [voted, sooner]), ["voted", "sooner"]);
    assert.deepEqual(order("popular", [voted, later]), ["later", "voted"]);
  });

  void test("no story holds off one nobody voted on for more than four weeks", () => {
    const best = story("best", tally(1e6, 0, 1e9), T0);
    const fresh = story("fresh", tally(0, 0), T0 + 27 * DAY);
    assert.deepEqual(order("popular", [best, fresh]), ["fresh", "best"]);
  });

  void test("age alone never reorders two stories: the score has no now", () => {
    const a = story("a", tally(7, 2, 300), T0);
    const b = story("b", tally(1, 0, 20), T0 + 5 * DAY);
    const gap =
      popularScore(a.tally, a.publishedAt) -
      popularScore(b.tally, b.publishedAt);
    // Q × 2^(−age/H) at any moment: the ratio of two is fixed.
    for (const now of [T0 + 6 * DAY, T0 + 60 * DAY, T0 + 600 * DAY]) {
      const at = (s: Ranked) =>
        quality(s.tally) * 2 ** (-(now - s.publishedAt) / HALF_LIFE_MS);
      assert.ok(Math.abs(Math.log2(at(a) / at(b)) - gap) < 1e-9);
    }
  });

  void test("never underflows, however old", () => {
    assert.ok(Number.isFinite(popularScore(tally(0, 50), 0)));
    assert.ok(Number.isFinite(popularScore(tally(0, 0), 8.64e15)));
  });
});

void suite("Top", () => {
  void test("ranks by the Wilson lower bound, of all time", () => {
    const stories = [
      story("one-up", tally(1, 0), T0 + 30 * DAY),
      story("many", tally(99, 1), T0),
      story("mixed", tally(5, 5), T0 + DAY),
      story("none", tally(0, 0), T0 + 40 * DAY),
    ];
    assert.deepEqual(order("top", stories), [
      "many",
      "mixed",
      "one-up",
      "none",
    ]);
  });

  void test("keeps a story nobody voted on above one only voted down", () => {
    assert.deepEqual(
      order("top", [
        story("down", tally(0, 4), T0 + DAY),
        story("none", tally(0, 0), T0),
      ]),
      ["none", "down"],
    );
  });

  void test("breaks ties by views, then the newer", () => {
    assert.deepEqual(
      order("top", [
        story("old", tally(0, 0, 5), T0),
        story("watched", tally(0, 0, 50), T0),
        story("new", tally(0, 0, 5), T0 + DAY),
      ]),
      ["watched", "new", "old"],
    );
  });
});

void suite("every order", () => {
  void test("is total: equal stories still have one place each", () => {
    const twins = ["b", "a", "c"].map((id) => story(id, tally(2, 1, 9), T0));
    for (const sort of ["popular", "top", "newest"] as const) {
      assert.deepEqual(order(sort, twins), ["a", "b", "c"], sort);
      const places = rank(twins, sort);
      assert.deepEqual(
        [...places.values()].sort((a, b) => a - b),
        [1, 2, 3],
      );
    }
  });

  void test("are named by the URL, and nothing else is", () => {
    assert.equal(parseSort("top"), "top");
    assert.equal(parseSort("Top"), undefined);
    assert.equal(parseSort(null), undefined);
    assert.equal(parseSort("toString"), undefined);
    assert.ok(isGallerySort("newest"));
    assert.ok(!isGallerySort("hot"));
  });
});
