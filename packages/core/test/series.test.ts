/**
 * The series rules every host shares (series.ts), over a keeper in
 * memory: what a beat's "story": {"series"} weighs before it commits
 * and does after, what scene_series and scene_series_change do, and
 * when a series a story left is tidied away.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  SeriesBy,
  SeriesHeld,
  SeriesInfo,
  SeriesKeeper,
  SeriesReach,
} from "../src/series.ts";
import {
  applySeries,
  planSeries,
  seriesAsk,
  seriesLine,
  seriesShapeError,
  seriesChange,
  seriesRead,
} from "../src/series.ts";

interface Kept {
  id: string;
  title: string;
  description: string | null;
  titleBy: SeriesBy;
  descriptionBy: SeriesBy | null;
  reach: SeriesReach;
  stories: { session: string; placedBy: SeriesBy }[];
}

/** A keeper in memory, by the same rules as the hosts'. */
function memory(...start: Partial<Kept>[]): SeriesKeeper & { kept: Kept[] } {
  let n = 0;
  const id = () => `Series${String(++n).padStart(16, "0")}`;
  const kept: Kept[] = start.map((k) => ({
    id: id(),
    title: "Untitled",
    description: null,
    titleBy: "model",
    descriptionBy: null,
    reach: "private",
    stories: [],
    ...k,
  }));
  const info = (k: Kept): SeriesInfo => ({
    id: k.id,
    title: k.title,
    description: k.description,
    titleBy: k.titleBy,
    descriptionBy: k.descriptionBy,
    reach: k.reach,
    count: k.stories.length,
  });
  const held = (k: Kept): SeriesHeld => ({
    ...info(k),
    stories: k.stories.map((e) => ({ ...e, title: `Story ${e.session}` })),
  });
  const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });
  return {
    kept,
    list: () => Promise.resolve(kept.map(info)),
    find: (name) => {
      const k =
        kept.find((x) => x.id === name) ??
        kept.find((x) => x.title.toLowerCase() === name.trim().toLowerCase());
      return Promise.resolve(k === undefined ? null : held(k));
    },
    of: (story) => {
      for (const k of kept) {
        const at = k.stories.findIndex((e) => e.session === story);
        if (at >= 0) {
          return Promise.resolve({
            series: info(k),
            position: at + 1,
            placedBy: k.stories[at]!.placedBy,
          });
        }
      }
      return Promise.resolve(null);
    },
    create: (title, description) => {
      const k: Kept = {
        id: id(),
        title,
        description,
        titleBy: "model",
        descriptionBy: description === null ? null : "model",
        reach: "private",
        stories: [],
      };
      kept.push(k);
      return ok(info(k));
    },
    describe: (sid, change) => {
      const k = kept.find((x) => x.id === sid)!;
      if (change.title !== undefined) {
        k.title = change.title;
      }
      if (change.description !== undefined) {
        k.description = change.description === "" ? null : change.description;
        k.descriptionBy = k.description === null ? null : "model";
      }
      return ok(info(k));
    },
    order: (sid, stories) => {
      const k = kept.find((x) => x.id === sid)!;
      k.stories = stories.map((s) => k.stories.find((e) => e.session === s)!);
      return ok(null);
    },
    place: (story, sid) => {
      for (const k of kept) {
        k.stories = k.stories.filter((e) => e.session !== story);
      }
      kept
        .find((x) => x.id === sid)
        ?.stories.push({ session: story, placedBy: "model" });
      return ok(null);
    },
    remove: (sid) => {
      kept.splice(
        kept.findIndex((x) => x.id === sid),
        1,
      );
      return ok(null);
    },
  };
}

void suite("story.series", () => {
  void test("its forms, and what is wrong with any other", () => {
    for (const fine of ["A course", { title: "A course" }, null]) {
      assert.equal(seriesShapeError(fine), undefined);
    }
    assert.deepEqual(seriesAsk(null), { leave: true });
    assert.deepEqual(seriesAsk({ title: " A ", description: " d " }), {
      name: "A",
      description: "d",
    });
    for (const [bad, said] of [
      [3, /^story\.series: "a series' title or id"/],
      [[], /^story\.series: /],
      [{ title: 3 }, /^story\.series: /],
      [{ title: "x", order: [] }, /"order" is not one of its keys$/],
      ["", /this one is empty$/],
      ["x".repeat(81), /at most 80 characters; this one has 81$/],
      [
        { title: "x", description: 4 },
        /^story\.series\.description: a sentence or two/,
      ],
    ] as const) {
      assert.match(seriesShapeError(bad) ?? "", said, JSON.stringify(bad));
    }
  });

  void test("a beat makes, joins and leaves; a series made by mistake is tidied away", async () => {
    const k = memory();
    const made = await planSeries(k, "s1", { name: "Course" });
    assert.ok("plan" in made && made.plan !== null);
    const done = await applySeries(k, "s1", made.plan);
    assert.match(done.notes[0]!, /^made a new series, "Course", private/);
    const two = await planSeries(k, "s2", {
      name: "course",
      description: "Two parts.",
    });
    assert.ok("plan" in two && two.plan !== null);
    await applySeries(k, "s2", two.plan);
    assert.equal(k.kept[0]!.description, "Two parts.");
    const place = await k.of("s2");
    assert.equal(seriesLine(place!), 'series: "Course" · 2 of 2, private');
    // In it already, with nothing new: nothing to do.
    const same = await planSeries(k, "s2", { name: "Course" });
    assert.deepEqual(same, { plan: null, warnings: [] });

    // Leaving: the series stays while it holds a story.
    for (const s of ["s1", "s2"]) {
      const left = await planSeries(k, s, { leave: true });
      assert.ok("plan" in left && left.plan !== null);
      const r = await applySeries(k, s, left.plan);
      assert.equal(r.notes.length, s === "s1" ? 1 : 2);
    }
    assert.equal(k.kept.length, 0, "empty, the model's and private: gone");
  });

  void test("an empty series anyone chose to keep stays", async () => {
    for (const kept of [
      { reach: "shared" as const },
      { titleBy: "person" as const },
      { descriptionBy: "person" as const, description: "Theirs." },
    ]) {
      const k = memory({
        title: "Kept",
        ...kept,
        stories: [{ session: "s1", placedBy: "model" }],
      });
      const left = await planSeries(k, "s1", { leave: true });
      assert.ok("plan" in left && left.plan !== null);
      await applySeries(k, "s1", left.plan);
      assert.equal(k.kept.length, 1, JSON.stringify(kept));
    }
  });

  void test("a series named by an id or link that is no one's is refused, never made a title", async () => {
    const k = memory();
    for (const name of [
      "AbCdEfGhIjKlMnOpQrStUv",
      "https://vizmode.ai/series/AbCdEfGhIjKlMnOpQrStUv",
    ]) {
      const r = await planSeries(k, "s1", { name });
      assert.ok("errors" in r);
      assert.match(r.errors[0]!, /has the id "AbCdEfGhIjKlMnOpQrStUv"/);
    }
    // A pasted link to one of theirs finds it.
    const theirs = memory({ title: "Theirs" });
    const id = theirs.kept[0]!.id.padEnd(22, "x").slice(0, 22);
    theirs.kept[0]!.id = id;
    const linked = await planSeries(theirs, "s1", {
      name: `https://vizmode.ai/series/${id}`,
    });
    assert.ok("plan" in linked);
    assert.equal(linked.plan?.join?.title, "Theirs");
    assert.equal(
      await planSeries(undefined, "s1", { name: "x" }).then(
        (r) => "errors" in r,
      ),
      true,
    );
  });

  void test("scene_series_change reorders only as a whole", async () => {
    const k = memory({
      title: "Course",
      stories: [
        { session: "a", placedBy: "model" },
        { session: "b", placedBy: "model" },
        { session: "c", placedBy: "model" },
      ],
    });
    const story = { id: "c", beats: 2, title: "Part c" };
    const ordered = await seriesChange(k, story, {
      series: "Course",
      order: ["c", "a", "b"],
    });
    assert.equal(ordered.error, undefined, ordered.text);
    assert.match(ordered.text, /^ok: Put its stories in the order given\.$/m);
    const wrong = await seriesChange(k, story, {
      series: "Course",
      order: ["c", "a"],
    });
    assert.equal(wrong.error, true);
    assert.deepEqual(
      k.kept[0]!.stories.map((e) => e.session),
      ["c", "a", "b"],
    );
  });

  void test("scene_series reads and changes nothing; scene_series_change refuses a call that changes nothing", async () => {
    const k = memory({
      title: "Course",
      stories: [
        { session: "a", placedBy: "model" },
        { session: "b", placedBy: "model" },
      ],
    });
    const story = { id: "a", beats: 2, title: "Part a" };
    const before = JSON.stringify(k.kept);
    const all = await seriesRead(k, story, {});
    assert.match(
      all.text,
      /^- "Course" · 2 stories, private · id \S+ ← this story is 1 of 2$/m,
    );
    const one = await seriesRead(k, story, { series: "course" });
    assert.equal(one.error, undefined, one.text);
    assert.match(one.text, /^1\. "Part a" · session a ← this story$/m);
    // A host with a page for a series gives its link; one without, none.
    assert.doesNotMatch(one.text, /^link: /m);
    const linked = await seriesRead(
      k,
      story,
      { series: "course" },
      (id) => `https://example.test/series/${id}`,
    );
    assert.match(
      linked.text,
      /^link: https:\/\/example\.test\/series\/\S+ \(the whole series in order; anyone else sees the stories in it shared with them\)$/m,
    );
    const none = await seriesRead(k, story, { series: "Waves" });
    assert.equal(none.error, true);
    assert.match(
      none.text,
      /^error: series: the user has no series called "Waves"; scene_series with nothing lists theirs, and scene_beat's \{"story": \{"series": "a new title"\}\} makes one with this story$/,
    );
    assert.equal(JSON.stringify(k.kept), before);
    for (const ask of [{}, { series: "Course" }]) {
      const idle = await seriesChange(k, story, ask);
      assert.equal(idle.error, true, JSON.stringify(ask));
      assert.match(idle.text, /^error: nothing to change: /);
    }
    assert.equal(JSON.stringify(k.kept), before);
  });
});
