/**
 * The gallery contract: its categories, how search matches and ranks,
 * and the rules the fixtures keep as the service must (sharing and
 * publishing apart, what publishing asks).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import {
  CATEGORIES,
  categoryOf,
  isCategoryId,
  parseCategory,
} from "../src/contract/categories.ts";
import type { GalleryEntry } from "../src/contract/contract.ts";
import { GALLERY_PAGE_LIMIT } from "../src/contract/contract.ts";
import {
  GALLERY_NEEDS_NAME,
  STORY_TITLE_LIMIT,
} from "../src/contract/naming.ts";
import {
  fold,
  indexEntry,
  queryTerms,
  score,
  searchGallery,
  words,
} from "../src/contract/search.ts";
import { FIXTURE_STORIES } from "../src/fixtures/catalog.ts";
import { FixtureStories } from "../src/fixtures/service.ts";
import { LIGHT_REVISION, lightPoster } from "../src/poster.ts";

/** What publishing asks of the author: a license and a name to credit. */
const LICENSED = { license: "by", credit: "Ada" } as const;

function entry(over: Partial<GalleryEntry> & { id: string }): GalleryEntry {
  return {
    page: `page-${over.id}`,
    revision: `revision-${over.id}`,
    title: "A story",
    description: "",
    category: "science",
    audience: "general",
    beats: 3,
    durationSeconds: 60,
    sources: [],
    publishedAt: "2026-12-05T00:00:00Z",
    views: 0,
    license: null,
    forkedFrom: null,
    narration: [],
    ...over,
  };
}

const CELL = entry({
  id: "cell",
  title: "Anatomy of a cell",
  description: "A walk through an animal cell: the membrane and the nucleus.",
  narration: ["Mitochondria supply the power."],
  publishedAt: "2026-12-05T18:00:00Z",
});
const SEWING = entry({
  id: "sewing",
  title: "How a sewing machine works",
  description: "One turn of the handwheel, one lockstitch.",
  category: "how-things-work",
  narration: ["The needle carries the thread down through the cell of fabric."],
  publishedAt: "2026-12-05T19:00:00Z",
});
const PROOF = entry({
  id: "proof",
  title: "Reading the Lean proof",
  description: "What the formalization by Levent Alpöge proves.",
  category: "math",
  sources: [{ title: "Mathlib", by: "The Lean community" }],
  publishedAt: "2026-12-05T20:00:00Z",
});
const EGGS = entry({
  id: "eggs",
  title: "Soft scrambled eggs",
  description: "Whisk, low heat, gentle pushing.",
  category: "food-home-and-craft",
  publishedAt: "2026-12-05T17:00:00Z",
});
const ALL = [CELL, SEWING, PROOF, EGGS].map(indexEntry);

function ids(q: string, category?: (typeof CATEGORIES)[number]["id"]) {
  return searchGallery(ALL, {
    q,
    ...(category === undefined ? {} : { category }),
  }).stories.map((s) => s.id);
}

void suite("categories", () => {
  void test("are eleven, with unique ids that never change shape", () => {
    assert.equal(CATEGORIES.length, 11);
    const set = new Set(CATEGORIES.map((c) => c.id));
    assert.equal(set.size, CATEGORIES.length);
    for (const c of CATEGORIES) {
      assert.match(c.id, /^[a-z]+(?:-[a-z]+)*$/, c.id);
      assert.ok(c.label.length > 0 && c.blurb.endsWith("."), c.id);
    }
  });

  void test("parse a query parameter, and list everything for an unknown one", () => {
    assert.equal(parseCategory("math"), "math");
    assert.equal(parseCategory("Math"), undefined);
    assert.equal(parseCategory(""), undefined);
    assert.equal(parseCategory(null), undefined);
    assert.equal(parseCategory("toString"), undefined);
    assert.ok(isCategoryId("how-things-work"));
    assert.equal(categoryOf("music-and-art")?.label, "Music and art");
  });
});

void suite("search: how words are read", () => {
  void test("folds accents, case and apostrophes", () => {
    assert.equal(fold("Alpöge’s ÉCOLE"), "alpoges ecole");
    assert.deepEqual(words("The 6502's memory-map, v2!"), [
      "the",
      "6502s",
      "memory",
      "map",
      "v2",
    ]);
  });

  void test("drops common words, and caps the terms", () => {
    assert.deepEqual(queryTerms("how does a sewing machine work"), [
      "sewing",
      "machine",
    ]);
    // Nothing left to search for: the gallery lists everything.
    assert.deepEqual(queryTerms("how"), []);
    assert.deepEqual(queryTerms('"*() NEAR AND'), ["near"]);
    assert.deepEqual(queryTerms("cell cell CELL"), ["cell"]);
    assert.deepEqual(queryTerms("   "), []);
    assert.equal(queryTerms("a b c d e f g h i j k l").length, 8);
  });
});

void suite("search: what matches", () => {
  void test("lists everything, newest first, without a query", () => {
    assert.deepEqual(ids(""), ["proof", "sewing", "cell", "eggs"]);
  });

  void test("matches a term at the start of any word, as one types", () => {
    assert.deepEqual(ids("mito"), ["cell"]);
    assert.deepEqual(ids("scram"), ["eggs"]);
    assert.deepEqual(ids("itochondria"), [], "not inside a word");
  });

  void test("matches a plural term to its singular", () => {
    assert.deepEqual(ids("machines"), ["sewing"]);
    assert.deepEqual(ids("membranes"), ["cell"]);
  });

  void test("matches without accents, and sources by title and author", () => {
    assert.deepEqual(ids("alpoge"), ["proof"]);
    assert.deepEqual(ids("ALPÖGE"), ["proof"]);
    assert.deepEqual(ids("mathlib"), ["proof"]);
    assert.deepEqual(ids("lean community"), ["proof"]);
  });

  void test("needs every term to match somewhere", () => {
    assert.deepEqual(ids("cell membrane"), ["cell"]);
    assert.deepEqual(ids("cell whisk"), []);
    // The sewing story says "cell" in its narration and "lockstitch" in
    // its description: two fields, one story.
    assert.deepEqual(ids("cell lockstitch"), ["sewing"]);
  });

  void test("finds a category by its name", () => {
    assert.deepEqual(ids("math"), ["proof"]);
    assert.deepEqual(ids("how things work"), ["sewing"]);
  });

  void test("ranks a title above a description above the narration", () => {
    // "cell" is the cell story's title and only the sewing story's
    // narration, so the cell story comes first though it is older.
    assert.deepEqual(ids("cell"), ["cell", "sewing"]);
    const t = score(indexEntry(CELL), ["cell"])!;
    const n = score(indexEntry(SEWING), ["cell"])!;
    assert.ok(t > n, `${t} > ${n}`);
  });

  void test("filters by category, and counts every category under the query", () => {
    const page = searchGallery(ALL, { q: "cell", category: "how-things-work" });
    assert.deepEqual(
      page.stories.map((s) => s.id),
      ["sewing"],
    );
    assert.equal(page.total, 1);
    assert.deepEqual(page.counts, { science: 1, "how-things-work": 1 });
  });

  void test("never sends the narration with a card", () => {
    const [first] = searchGallery(ALL, { q: "cell" }).stories;
    assert.ok(first !== undefined);
    assert.equal("narration" in first, false);
  });

  void test("pages with an opaque cursor, and ignores a bad one", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      indexEntry(
        entry({
          id: `s${String(i).padStart(2, "0")}`,
          publishedAt: `2026-12-05T00:${String(i).padStart(2, "0")}:00Z`,
        }),
      ),
    );
    const one = searchGallery(many, { limit: 100 });
    assert.equal(one.stories.length, GALLERY_PAGE_LIMIT);
    assert.equal(one.total, 30);
    assert.ok(one.next !== null);
    const two = searchGallery(many, { cursor: one.next });
    assert.equal(two.stories.length, 6);
    assert.equal(two.next, null);
    assert.equal(two.stories.at(-1)?.id, "s00");
    const bad = searchGallery(many, { cursor: "../../etc" });
    assert.equal(bad.stories[0]?.id, "s29");
  });

  void test("pages by a keyset that holds still as stories are published", () => {
    const at = (i: number) => `2026-12-05T00:${String(i).padStart(2, "0")}:00Z`;
    const many = Array.from({ length: 10 }, (_, i) =>
      indexEntry(entry({ id: `s${i}`, title: "Cell", publishedAt: at(i) })),
    );
    const one = searchGallery(many, { q: "cell", limit: 4 });
    // Newer, and a better match, than everything shown.
    const later = [
      ...many,
      indexEntry(entry({ id: "new", title: "Cell cell", publishedAt: at(30) })),
    ];
    const two = searchGallery(later, {
      q: "cell",
      limit: 4,
      cursor: one.next!,
    });
    const three = searchGallery(later, {
      q: "cell",
      limit: 4,
      cursor: two.next!,
    });
    assert.deepEqual(
      [...one.stories, ...two.stories, ...three.stories].map((s) => s.id),
      ["s9", "s8", "s7", "s6", "s5", "s4", "s3", "s2", "s1", "s0"],
    );
    assert.equal(two.total, 10, "counted as the first page found them");
    assert.equal(searchGallery(later, { q: "cell" }).stories[0]?.id, "new");
    // A cursor carried to another search starts it from the top.
    assert.equal(
      searchGallery(later, { q: "cel", cursor: one.next! }).stories[0]?.id,
      "new",
    );
  });
});

void suite("the fixtures keep the contract's rules", () => {
  const PERSON = "0123456789abcdef0123456789abcdef";

  void test("the gallery holds published stories only", async () => {
    const s = new FixtureStories();
    const page = await s.listGallery({});
    const mine = await s.myStories(PERSON);
    const published = mine.stories
      .filter((m) => m.publication?.state === "published")
      .map((m) => m.id)
      .sort();
    assert.deepEqual(page.stories.map((g) => g.id).sort(), published);
    assert.equal(
      await s.galleryStory("soft-scrambled-eggs"),
      null,
      "in review",
    );
    assert.ok((await s.galleryStory("anatomy-of-a-cell")) !== null);
  });

  void test("finds a story by a word only its narration says", async () => {
    const page = await new FixtureStories().listGallery({ q: "lysosomes" });
    assert.deepEqual(
      page.stories.map((g) => g.id),
      ["anatomy-of-a-cell"],
    );
  });

  void test("sharing and publishing are apart: undoing one leaves the other", async () => {
    const s = new FixtureStories();
    const id = "how-a-sewing-machine-works";
    const shared = await s.share(PERSON, id);
    assert.ok(shared.ok);
    const link = shared.story.share!.shareId;
    assert.equal((await s.share(PERSON, id)).ok, true);
    assert.equal(
      (await s.myStory(PERSON, id))!.share!.shareId,
      link,
      "sharing twice keeps the link",
    );
    const unpublished = await s.unpublish(PERSON, id);
    assert.ok(unpublished.ok);
    assert.equal(unpublished.story.publication, null);
    assert.equal(unpublished.story.share?.shareId, link, "still shared");
    assert.equal(await s.galleryStory(id), null);
    assert.ok((await s.sharedStory(link)) !== null);
    const unshared = await s.unshare(PERSON, id);
    assert.ok(unshared.ok);
    assert.equal(await s.sharedStory(link), null, "the link stops working");
    const again = await s.share(PERSON, id);
    assert.ok(again.ok);
    assert.equal(again.story.share?.shareId, link, "the same link, back on");
    assert.equal(link, again.story.page, "the link is the story's page");
  });

  void test("one page per story: its owner sees it always, anyone else only while it is shared or published", async () => {
    const s = new FixtureStories();
    const mine = await s.myStories(PERSON);
    const pages = new Set(mine.stories.map((m) => m.page));
    assert.equal(pages.size, mine.stories.length, "a page each");
    for (const m of mine.stories) {
      assert.match(m.page, /^[\w-]{10,64}$/);
      const own = await s.story(m.page, PERSON);
      assert.equal(own?.access, "owner", m.id);
      const seen = await s.story(m.page, null);
      const published = m.publication?.state === "published";
      assert.equal(
        seen?.access ?? null,
        published ? "published" : m.share !== null ? "shared" : null,
        m.id,
      );
    }
    // A private story, to anyone else, is an id that names nothing.
    const draft = mine.stories.find((m) => m.id === "untitled-draft")!;
    assert.equal(draft.share, null);
    assert.equal(await s.story(draft.page, null), null);
    assert.equal(await s.story("no-such-page", null), null);
    // Shared and published: what review approved, to anyone else.
    const both = mine.stories.find(
      (m) => m.share !== null && m.publication?.state === "published",
    )!;
    assert.equal((await s.story(both.page, null))?.access, "published");
    await s.unpublish(PERSON, both.id);
    assert.equal((await s.story(both.page, null))?.access, "shared");
    await s.unshare(PERSON, both.id);
    assert.equal(await s.story(both.page, null), null);
  });

  void test("deleting a story ends its page for everyone", async () => {
    const s = new FixtureStories();
    const story = (await s.myStory(PERSON, "anatomy-of-a-cell"))!;
    assert.deepEqual(await s.deleteStory(PERSON, story.id), { ok: true });
    assert.equal(await s.story(story.page, PERSON), null);
    assert.equal(await s.story(story.page, null), null);
    assert.equal(await s.myStory(PERSON, story.id), null);
    assert.equal((await s.deleteStory(PERSON, story.id)).ok, false);
  });

  void test("publishing asks for a title, a description and a voice, and goes to review", async () => {
    const s = new FixtureStories();
    const refused = await s.publish(PERSON, "untitled-draft", {
      category: "science",
      ...LICENSED,
    });
    assert.equal(refused.ok, false);
    if (!refused.ok) {
      assert.equal(refused.problems.length, 3);
      assert.ok(refused.problems.some((p) => p.includes("title")));
      assert.ok(refused.problems.some((p) => p.includes("voiced")));
    }
    const shared = await s.share(PERSON, "untitled-draft");
    assert.ok(shared.ok, "an unvoiced story can still be shared");

    await s.unpublish(PERSON, "anatomy-of-a-cell");
    const sent = await s.publish(PERSON, "anatomy-of-a-cell", {
      category: "science",
      ...LICENSED,
    });
    assert.ok(sent.ok);
    assert.equal(sent.story.publication?.state, "in-review");
    assert.equal(sent.story.publication?.galleryId, null);
    assert.equal(await s.galleryStory("anatomy-of-a-cell"), null);
  });

  void test("a story comes with its category, publishes in it unasked, and the person's choice is kept", async () => {
    const s = new FixtureStories();
    const before = await s.myStory(PERSON, "anatomy-of-a-cell");
    assert.equal(before?.category, "science", "set as the model would");
    assert.equal(before?.categoryChosen, false);
    await s.unpublish(PERSON, "anatomy-of-a-cell");
    const sent = await s.publish(PERSON, "anatomy-of-a-cell", LICENSED);
    assert.ok(sent.ok);
    assert.equal(sent.story.publication?.category, "science");

    const chosen = await s.setCategory(PERSON, "anatomy-of-a-cell", "history");
    assert.ok(chosen.ok);
    assert.equal(chosen.story.category, "history");
    assert.equal(chosen.story.categoryChosen, true);
    const bad = await s.setCategory(
      PERSON,
      "anatomy-of-a-cell",
      "physics" as never,
    );
    assert.equal(bad.ok, false);

    // A draft with no category is asked for one.
    const draft = await s.publish(PERSON, "untitled-draft", LICENSED);
    assert.equal(draft.ok, false);
    if (!draft.ok) {
      assert.ok(draft.problems.includes("Choose a category for the gallery."));
    }
  });

  void test("renaming: the owner's name shows to them, the gallery keeps the approved one until review", async () => {
    const s = new FixtureStories();
    const before = await s.galleryStory("anatomy-of-a-cell");
    assert.ok(before !== null);
    const done = await s.rename(PERSON, "anatomy-of-a-cell", {
      title: "  Inside a cell  ",
    });
    assert.ok(done.ok, JSON.stringify(done));
    assert.deepEqual(done.unsent, []);
    assert.equal(done.story.title, "Inside a cell");
    assert.equal(done.story.description, before.description, "left as it was");
    assert.equal(done.story.publication?.state, "published");
    assert.equal(done.story.publication?.change?.state, "in-review");
    assert.deepEqual(await s.galleryStory("anatomy-of-a-cell"), before);
    const page = done.story.page;
    const seen = await s.story(page, null);
    assert.equal(seen?.access, "published");
    assert.equal(seen?.story.title, before.title);

    // A story in the gallery keeps both.
    const emptied = await s.rename(PERSON, "anatomy-of-a-cell", {
      description: "",
    });
    assert.deepEqual(emptied, { ok: false, problems: [GALLERY_NEEDS_NAME] });
    // The model's limits.
    const long = await s.rename(PERSON, "untitled-draft", {
      title: "x".repeat(STORY_TITLE_LIMIT + 1),
    });
    assert.equal(long.ok, false);
    // A draft may be named, and emptied back to its first line.
    const named = await s.rename(PERSON, "untitled-draft", { title: "Bread" });
    assert.ok(named.ok);
    assert.equal(named.story.title, "Bread");
    const unnamed = await s.rename(PERSON, "untitled-draft", { title: "" });
    assert.ok(unnamed.ok);
    assert.equal(unnamed.story.title, null);
    assert.equal(
      unnamed.story.opening,
      "Bread rises because yeast breathes out gas",
    );
    assert.deepEqual(await s.rename(PERSON, "no-such-story", { title: "X" }), {
      ok: false,
      problems: ["There is no such story among yours."],
    });
  });

  void test("deleting a story takes its link and gallery page with it, once", async () => {
    const s = new FixtureStories();
    const id = "anatomy-of-a-cell";
    const shared = await s.share(PERSON, id);
    assert.ok(shared.ok);
    const link = shared.story.share!.shareId;
    assert.ok((await s.galleryStory(id)) !== null, "published to begin with");

    assert.deepEqual(await s.deleteStory(PERSON, id), { ok: true });
    assert.equal(await s.myStory(PERSON, id), null);
    assert.ok(!(await s.myStories(PERSON)).stories.some((m) => m.id === id));
    assert.equal(await s.sharedStory(link), null, "the link stops working");
    assert.equal(await s.galleryStory(id), null);
    assert.ok(!(await s.listGallery({})).stories.some((g) => g.id === id));
    assert.equal(await s.media({ share: link }, "story"), null);
    assert.equal(await s.media({ gallery: id }, "poster"), null);

    const again = await s.deleteStory(PERSON, id);
    assert.deepEqual(again, {
      ok: false,
      problems: ["There is no such story among yours."],
    });
    assert.deepEqual(await s.deleteStory(PERSON, "nope"), again);
  });

  void test("answers a story that is not there as not found", async () => {
    const s = new FixtureStories();
    assert.equal(await s.myStory(PERSON, "nope"), null);
    const r = await s.share(PERSON, "nope");
    assert.equal(r.ok, false);
    assert.equal(
      await s.media({ gallery: "soft-scrambled-eggs" }, "story"),
      null,
    );
    assert.equal(
      await s.asset({ gallery: "soft-scrambled-eggs" }, "audio/x"),
      null,
    );
    const poster = await s.media({ gallery: "anatomy-of-a-cell" }, "poster");
    assert.equal(poster?.headers.get("location"), "/stories/cell.png");
    const story = await s.media({ gallery: "anatomy-of-a-cell" }, "story");
    assert.equal(
      story?.headers.get("location"),
      "/__fixtures/play/anatomy-of-a-cell/story.json",
    );
    const voice = await s.asset({ gallery: "anatomy-of-a-cell" }, "audio/x");
    assert.equal(
      voice?.headers.get("location"),
      "/__fixtures/play/anatomy-of-a-cell/assets/audio/x",
    );
    for (const bad of ["../x", "a/../b", ""]) {
      assert.equal(await s.asset({ gallery: "anatomy-of-a-cell" }, bad), null);
    }
    const light = await s.media(
      { gallery: "anatomy-of-a-cell" },
      "poster-light",
    );
    assert.equal(light?.headers.get("location"), "/stories/cell-light.png");
  });

  void test("every fixture has a light poster of its own to copy", async () => {
    const posters = new URL("../fixtures/posters/", import.meta.url);
    for (const f of FIXTURE_STORIES) {
      await fs.access(new URL(`${f.slug}-light.png`, posters));
    }
  });
});

void suite("posters for a light page", () => {
  void test("sit beside the dark ones, named -light", () => {
    assert.equal(
      lightPoster("/shared/x/poster.png"),
      "/shared/x/poster-light.png",
    );
    assert.equal(
      lightPoster("/stories/conversation-b1.png"),
      "/stories/conversation-b1-light.png",
    );
  });

  void test("a revision's carries LIGHT_REVISION, so a browser that kept a dark one standing in asks afresh", () => {
    assert.equal(
      lightPoster("/story/abc/r/0123abcd/poster.png"),
      `/story/abc/r/0123abcd/poster-light.png?${LIGHT_REVISION}`,
    );
    assert.equal(
      lightPoster("/story/abc/poster.png"),
      "/story/abc/poster-light.png",
    );
  });
});
