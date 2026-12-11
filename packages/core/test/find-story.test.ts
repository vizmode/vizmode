import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { StoryListing } from "../src/find-story.ts";
import {
  OPEN_LIST_MAX,
  OPEN_RECENT,
  changedWords,
  findStories,
  noneFound,
  openAsk,
  severalFound,
} from "../src/find-story.ts";

const SITE = "https://vizmode.ai";
const NOW = Date.UTC(2026, 11, 11, 12);
const DAY = 24 * 60 * 60 * 1000;

function story(
  id: string,
  title: string | null,
  daysAgo: number,
  more: Partial<StoryListing> = {},
): StoryListing {
  return {
    id,
    title,
    description: null,
    opening: null,
    changedAt: NOW - daysAgo * DAY,
    ...more,
  };
}

void suite("scene_open's argument", () => {
  void test("a bare token is a name first", () => {
    assert.deepEqual(openAsk("20261211-120000-ab12cd34", [SITE]), {
      kind: "name",
      name: "20261211-120000-ab12cd34",
    });
    assert.deepEqual(openAsk("  gears ", [SITE]), {
      kind: "name",
      name: "gears",
    });
  });

  void test("words with spaces or marks are words", () => {
    assert.deepEqual(openAsk("how gears mesh", [SITE]), {
      kind: "words",
      text: "how gears mesh",
    });
    assert.deepEqual(openAsk("Ada's clock", [SITE]), {
      kind: "words",
      text: "Ada's clock",
    });
  });

  void test("every link form of the site names its story, page or gallery id", () => {
    const cases: [string, string, string][] = [
      [`${SITE}/s/abc-1`, "story", "abc-1"],
      [`${SITE}/s/abc-1?beat=b3`, "story", "abc-1"],
      [`${SITE}/mine/abc-1`, "story", "abc-1"],
      [`${SITE}/mine/abc-1?share#top`, "story", "abc-1"],
      [`${SITE}/api/sessions/abc-1/export.html`, "story", "abc-1"],
      [`${SITE}/story/Pg_9`, "page", "Pg_9"],
      [`${SITE}/story/Pg_9/r/3/poster.png`, "page", "Pg_9"],
      [`https://www.vizmode.ai/story/Pg_9?x=1#y`, "page", "Pg_9"],
      [`vizmode.ai/story/Pg_9`, "page", "Pg_9"],
      [`${SITE}/shared/Pg_9`, "page", "Pg_9"],
      [`${SITE}/embed/Pg_9`, "page", "Pg_9"],
      [`${SITE}/gallery/G1`, "gallery", "G1"],
    ];
    for (const [link, by, id] of cases) {
      assert.deepEqual(
        openAsk(link, [SITE]),
        { kind: "link", link: { by, id } },
        link,
      );
    }
  });

  void test("a link to no story, or elsewhere, says so", () => {
    assert.deepEqual(openAsk(`${SITE}/docs`, [SITE]), {
      kind: "link",
      link: { by: "none" },
    });
    assert.deepEqual(openAsk(`${SITE}/story/a%2Fb`, [SITE]), {
      kind: "link",
      link: { by: "none" },
    });
    assert.deepEqual(openAsk("https://example.com/s/abc", [SITE]), {
      kind: "elsewhere",
      url: "https://example.com",
    });
  });

  void test("a local server's links are its own at any port", () => {
    const here = "http://127.0.0.1:7777";
    assert.deepEqual(openAsk("http://localhost:5555/s/abc?beat=b2", [here]), {
      kind: "link",
      link: { by: "story", id: "abc" },
    });
    assert.deepEqual(openAsk("localhost:8787/s/abc", [here]), {
      kind: "link",
      link: { by: "story", id: "abc" },
    });
    assert.deepEqual(openAsk(`${SITE}/story/P`, [here]), {
      kind: "elsewhere",
      url: SITE,
    });
  });
});

void suite("finding a story by its title", () => {
  const stories = [
    story("a", "How a Clock Keeps Time", 3),
    story("b", "Gears in a clock", 1),
    story("c", "Café économie", 10),
    story("d", null, 2, { opening: "Two dots meet in the middle" }),
    story("e", "Sorting", 5, { description: "Why quicksort is quick" }),
  ];

  void test("one match opens", () => {
    assert.deepEqual(findStories(stories, "gears"), {
      kind: "one",
      story: stories[1],
    });
  });

  void test("case and accents never matter, and a word's beginning or singular matches", () => {
    assert.equal(findStories(stories, "CAFE ECONOMIE").kind, "one");
    assert.equal(findStories(stories, "écon").kind, "one");
    assert.equal(findStories(stories, "clocks keeps").kind, "one");
  });

  void test("every word must be in it", () => {
    assert.equal(findStories(stories, "clock sorting").kind, "none");
  });

  void test("an untitled story is found by what it says first", () => {
    const found = findStories(stories, "two dots");
    assert.equal(found.kind === "one" && found.story.id, "d");
  });

  void test("the description is searched only when no title matches", () => {
    const found = findStories(stories, "quicksort");
    assert.equal(found.kind === "one" && found.story.id, "e");
  });

  void test("several are listed, the latest to change first, and counted past the list", () => {
    const found = findStories(stories, "clock");
    assert.equal(found.kind, "several");
    assert.deepEqual(
      found.kind === "several" && found.stories.map((s) => s.id),
      ["b", "a"],
    );
    const many = Array.from({ length: OPEN_LIST_MAX + 3 }, (_, i) =>
      story(`s${i}`, `Clock ${i}`, i),
    );
    const listed = findStories(many, "clock");
    assert.equal(listed.kind, "several");
    if (listed.kind === "several") {
      assert.equal(listed.stories.length, OPEN_LIST_MAX);
      assert.equal(listed.more, 3);
      assert.equal(listed.stories[0]!.id, "s0");
      const text = severalFound(listed, NOW);
      assert.match(
        text,
        /^session: 13 of the user's stories match, so none was opened/,
      );
      assert.match(text, /- "Clock 0" · changed just now · session s0/);
      assert.match(text, /- "Clock 2" · changed 2 days ago · session s2/);
      assert.match(text, /and 3 more/);
    }
  });

  void test("none lists the latest few, and never repeats what was asked", () => {
    const found = findStories(stories, "volcano");
    assert.equal(found.kind, "none");
    if (found.kind === "none") {
      assert.equal(found.recent.length, OPEN_RECENT);
      assert.equal(found.recent[0]!.id, "b");
      const text = noneFound(found, NOW);
      assert.doesNotMatch(text, /volcano/);
      assert.match(text, /scene_series/);
      assert.match(text, /untitled, beginning "Two dots meet in the middle"/);
      const other = findStories(stories, "x9 y8");
      assert.ok(other.kind === "none");
      assert.equal(text, noneFound(other, NOW));
    }
    assert.equal(findStories(stories, "the how of it").kind, "none");
    assert.match(
      noneFound({ kind: "none", recent: [] }, NOW),
      /they have none yet/,
    );
  });
});

void test("when a story changed, in words", () => {
  assert.equal(changedWords(NOW - 30_000, NOW), "just now");
  assert.equal(changedWords(NOW - 5 * 60_000, NOW), "5 minutes ago");
  assert.equal(changedWords(NOW - 60 * 60_000, NOW), "1 hour ago");
  assert.equal(changedWords(NOW - DAY, NOW), "yesterday");
  assert.equal(changedWords(NOW - 9 * DAY, NOW), "9 days ago");
  assert.equal(changedWords(NOW - 21 * DAY, NOW), "3 weeks ago");
  assert.equal(changedWords(NOW - 90 * DAY, NOW), "3 months ago");
  assert.equal(changedWords(NOW - 800 * DAY, NOW), "2 years ago");
});
