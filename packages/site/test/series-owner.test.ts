/**
 * How the site words a person's own series and the small steps of
 * ordering one (series-owner.ts): where a series stands, what deleting
 * it ends, what the gallery asks of it, the room left in it, and where
 * a dragged row lands.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  MySeries,
  PublishingStory,
  SeriesPublication,
  SeriesStory,
  SeriesView,
} from "../src/contract/series.ts";
import {
  REACH_BADGE,
  deleteWords,
  dropIndex,
  keptWords,
  moved,
  nearestWords,
  needsWords,
  overLimit,
  pickerLine,
  placeIn,
  publishPlan,
  reachOf,
  sendingWords,
  seriesRequirements,
  seriesSummary,
  statusLine,
  unpublishCount,
  waitingLine,
} from "../src/series-owner.ts";

function story(n: number, o: Partial<SeriesStory> = {}): SeriesStory {
  return {
    page: `page-${n}`,
    id: `story-${n}`,
    title: `Lesson ${n}`,
    description: null,
    durationSeconds: 60,
    galleryId: null,
    narrower: null,
    ...o,
  };
}

function publication(state: SeriesPublication["state"]): SeriesPublication {
  return {
    state,
    submittedAt: "2026-12-08T00:00:00Z",
    reason: null,
    change: null,
  };
}

function view(
  stories: readonly SeriesStory[],
  own: {
    shared?: boolean;
    publication?: SeriesPublication | null;
    reviewsPerDay?: number | null;
  } = {},
): SeriesView {
  return {
    access: "owner",
    page: "series-page",
    title: "A short course",
    description: "Four lessons.",
    category: "science",
    by: null,
    stories,
    durationSeconds: 60 * stories.length,
    cover: stories[0] ?? null,
    updatedAt: null,
    sources: [],
    own: {
      createdAt: "2026-12-08T10:00:00Z",
      shared: own.shared ?? false,
      publication: own.publication ?? null,
      reviewsPerDay: own.reviewsPerDay === undefined ? 20 : own.reviewsPerDay,
    },
  };
}

/** A story as the publish sheet weighs it: one to submit, unless said. */
function weighed(n: number, o: Partial<PublishingStory> = {}): PublishingStory {
  return {
    id: `story-${n}`,
    page: `page-${n}`,
    title: `Lesson ${n}`,
    opening: null,
    description: "A lesson.",
    category: "science",
    standing: "submit",
    needs: [],
    reason: null,
    licenses: ["by", "by-sa", "by-nc", "by-nc-sa", "cc0"],
    madeFrom: null,
    pictures: [],
    publication: null,
    ...o,
  };
}

void suite("a person's own series, as the site words it", () => {
  void test("where a series stands, most public first", () => {
    assert.equal(reachOf({ shared: false, publication: null }), "private");
    assert.equal(reachOf({ shared: true, publication: null }), "shared");
    assert.equal(
      reachOf({ shared: false, publication: publication("published") }),
      "published",
    );
    assert.equal(
      reachOf({ shared: true, publication: publication("in-review") }),
      "in-review",
    );
    assert.equal(
      reachOf({ shared: true, publication: publication("declined") }),
      "declined",
    );
    assert.deepEqual(REACH_BADGE.private, { label: "Private" });
    assert.deepEqual(REACH_BADGE.published, {
      label: "Published",
      tone: "success",
    });
  });

  void test("the owner's line says who sees which stories", () => {
    const four = [1, 2, 3, 4].map((n) => story(n));
    assert.equal(statusLine(view(four)), "Only you can see this series.");
    assert.equal(
      statusLine(view(four, { shared: true })),
      "Anyone with the link sees every story in it.",
    );
    const skipping = [
      story(1),
      story(2, { narrower: "private" }),
      story(3),
      story(4),
    ];
    assert.equal(
      statusLine(view(skipping, { shared: true })),
      "People with the link see 3 of its 4 stories: not those marked below, which are private.",
    );
    assert.equal(
      statusLine(view(skipping, { publication: publication("published") })),
      "The gallery shows 3 of its 4 stories: it skips those marked below, which aren’t published.",
    );
  });

  void test("a series headed for the gallery says where its stories stand in review, and those waiting their turn", () => {
    const reviewing = [
      story(1, { galleryId: "g1" }),
      story(2, { narrower: "in-review" }),
      story(3, { narrower: "waiting" }),
      story(4, { narrower: "waiting" }),
    ];
    assert.equal(
      statusLine(view(reviewing, { publication: publication("in-review") })),
      "Review reads its title and description, and each story as itself. It shows in the gallery once those and 2 of its stories are approved. 2 stories wait for review: review takes up to 20 of your stories a day, and they go on their own as it has room.",
    );
    // Its words approved before two of its stories: not in the gallery yet.
    assert.equal(
      statusLine(view(reviewing, { publication: publication("published") })),
      "It shows in the gallery once 2 of its stories are approved; 1 is so far. 2 stories wait for review: review takes up to 20 of your stories a day, and they go on their own as it has room.",
    );
    assert.equal(
      waitingLine(
        view([story(1, { narrower: "waiting" })], { reviewsPerDay: null }),
      ),
      "1 story waits to be sent to review: it goes on its own in a moment.",
    );
    assert.equal(waitingLine(view([story(1)])), null);
  });

  void test("the Series tab and the picker's lines", () => {
    const s: MySeries = {
      page: "p",
      title: "A short course",
      description: null,
      category: null,
      stories: 1,
      cover: null,
      createdAt: "2026-12-08T10:00:00Z",
      updatedAt: "2026-12-08T10:00:00Z",
      shared: false,
      publication: publication("published"),
    };
    assert.equal(seriesSummary(s), "1 story · Made December 8, 2026");
    assert.equal(pickerLine(s), "1 story · Published");
    assert.equal(
      pickerLine({ ...s, stories: 8, publication: null, shared: true }),
      "8 stories · Shared",
    );
  });

  void test("deleting says what else it ends", () => {
    assert.equal(deleteWords(view([]).own), "");
    assert.equal(
      deleteWords(view([], { shared: true }).own),
      " Its link stops working.",
    );
    assert.equal(
      deleteWords(
        view([], { shared: true, publication: publication("published") }).own,
      ),
      " Its link stops working, and it leaves the gallery.",
    );
    assert.equal(
      deleteWords(view([], { publication: publication("in-review") }).own),
      " Its review is withdrawn.",
    );
  });

  void test("what the gallery asks: a description, a category, two stories, published or not", () => {
    // None published: its stories go to review with it.
    const met = seriesRequirements(view([story(1), story(2)]), "science");
    assert.deepEqual(
      met.map((r) => [r.key, r.met]),
      [
        ["title", true],
        ["description", true],
        ["category", true],
        ["stories", true],
      ],
    );
    const unmet = seriesRequirements(
      { ...view([story(1, { galleryId: "g1" })]), description: null },
      null,
    );
    assert.deepEqual(
      unmet.map((r) => r.met),
      [true, false, false, false],
    );
    assert.match(
      unmet.find((r) => r.key === "stories")!.help!,
      /^It has 1\. Add another/,
    );
  });

  void test("publishing a series: one license for its stories, the nearest each may take, and what each is left as", () => {
    const plan = publishPlan(
      {
        credit: "ada",
        stories: [
          weighed(1, { standing: "published" }),
          weighed(2),
          // A copy of a ShareAlike story: its original's license carries.
          weighed(3, {
            licenses: ["by-sa"],
            madeFrom: {
              title: "Ratios",
              id: "g9",
              license: { id: "by-sa", version: "4.0", credit: "Bea" },
            },
          }),
          weighed(4, {
            category: null,
            pictures: [{ name: "map.png", from: "https://example.org" }],
          }),
          weighed(5, {
            standing: "needs",
            needs: ["description"],
            description: null,
          }),
          weighed(6, { standing: "blocked", reason: "It has nothing yet." }),
          weighed(7, { standing: "declined", reason: "Not for the gallery." }),
          weighed(8, { standing: "waiting" }),
        ],
      },
      "by",
    );
    assert.deepEqual(
      plan.sending.map((s) => [s.story.id, s.license, s.nearest, s.shelf]),
      [
        ["story-2", "by", false, false],
        ["story-3", "by-sa", true, false],
        ["story-4", "by", false, true],
      ],
    );
    assert.equal(
      nearestWords(plan.sending[1]!),
      "“Lesson 3” is a copy of a story under CC BY-SA 4.0, so it goes under CC BY-SA 4.0.",
    );
    assert.deepEqual(
      plan.pictures.map((s) => s.id),
      ["story-4"],
    );
    assert.deepEqual(
      [plan.needs, plan.blocked, plan.declined, plan.kept].map((l) =>
        l.map((s) => s.id),
      ),
      [["story-5"], ["story-6"], ["story-7"], ["story-1", "story-8"]],
    );
    assert.equal(
      sendingWords(plan),
      "Its 3 stories not yet published go to review with it, each as itself.",
    );
    assert.equal(
      keptWords(plan),
      "1 is published already and 1 is waiting for review: they stay as they are.",
    );
    assert.equal(needsWords(plan.needs), "a description");
    assert.equal(
      needsWords([{ needs: ["title"] }, { needs: ["description"] }]),
      "a title and a description",
    );
    // Under CC0, a copy of a NonCommercial story takes CC BY-NC.
    const cc0 = publishPlan(
      {
        credit: null,
        stories: [weighed(1, { licenses: ["by-nc", "by-nc-sa"] })],
      },
      "cc0",
    );
    assert.equal(cc0.sending[0]!.license, "by-nc");
    assert.equal(
      sendingWords(cc0),
      "Its 1 story not yet published goes to review with it, as itself.",
    );
  });

  void test("unpublishing asks about the stories in the gallery or on their way", () => {
    assert.equal(
      unpublishCount(
        view([
          story(1, { galleryId: "g1" }),
          story(2, { narrower: "in-review" }),
          story(3, { narrower: "held" }),
          story(4, { narrower: "waiting" }),
          story(5, { narrower: "declined" }),
          story(6, { narrower: "private" }),
        ]),
      ),
      3,
    );
  });

  void test("a series' room: 100 stories at most", () => {
    assert.equal(overLimit(97, 3), null);
    assert.equal(
      overLimit(97, 4),
      "A series holds at most 100 stories: this one has room for 3 more.",
    );
    assert.equal(
      overLimit(100, 1),
      "A series holds at most 100 stories, and this one is full.",
    );
  });

  void test("ordering: a move, and where a dragged row lands", () => {
    assert.deepEqual(moved(["a", "b", "c", "d"], 3, 0), ["d", "a", "b", "c"]);
    assert.deepEqual(moved(["a", "b", "c", "d"], 0, 2), ["b", "c", "a", "d"]);
    assert.deepEqual(moved(["a", "b"], 5, 0), ["a", "b"]);
    // Rows' middles at 100, 200, 300, 400; the last dragged up past the first.
    const middles = [100, 200, 300, 400];
    assert.equal(dropIndex(middles, 3, 50), 0);
    assert.equal(dropIndex(middles, 3, 250), 2);
    assert.equal(dropIndex(middles, 3, 390), 3);
    assert.equal(dropIndex(middles, 0, 210), 1);
    assert.equal(dropIndex(middles, 0, 450), 3);
    assert.equal(dropIndex(middles, 1, 200), 1);
  });

  void test("where a story stands in the series an operation answered", () => {
    const v = view([story(1), story(2), story(3)]);
    assert.deepEqual(placeIn(v, "story-2"), {
      page: "series-page",
      title: "A short course",
      position: 2,
      count: 3,
    });
    assert.equal(placeIn(v, "story-9"), null);
  });
});
