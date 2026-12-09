/**
 * The home page's featured stories: each listed id has its card and
 * its posters committed, since the build copies them and never asks
 * the gallery (scripts/featured.ts fetches them).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { GalleryStory } from "../src/contract/contract.ts";
import type { SeriesView } from "../src/contract/series.ts";
import type { GalleryLookup } from "../src/featured.ts";
import {
  FEATURED,
  FeaturedCheck,
  featuredPoster,
  featuredStories,
} from "../src/featured.ts";
import cards from "../src/featured.json" with { type: "json" };
import { lightPoster } from "../src/poster.ts";

const site = fileURLToPath(new URL("../", import.meta.url));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

void suite("featured stories", () => {
  void test("each id is listed once", () => {
    assert.equal(new Set(FEATURED).size, FEATURED.length);
  });

  void test("each id has its committed card, in the list's order", () => {
    const row = featuredStories();
    assert.deepEqual(
      row.map((f) => f.story.id),
      FEATURED,
    );
    for (const { story } of row) {
      assert.ok(story.title.trim() !== "", `${story.id}: a title`);
      if ("kind" in story && story.kind === "series") {
        assert.ok(story.stories >= 2, `${story.id}: stories`);
        assert.match(story.cover.page, /^[\w-]{1,64}$/, `${story.id}: a cover`);
      } else {
        const s = story as { page: string; durationSeconds: number };
        assert.match(s.page, /^[\w-]{1,64}$/, `${story.id}: a page id`);
        assert.ok(s.durationSeconds > 0, `${story.id}: a length`);
      }
    }
  });

  void test("no card is kept for a story no longer listed", () => {
    assert.deepEqual(
      cards.map((c) => c.id),
      FEATURED,
    );
  });

  void test("the row shows only what is still in the gallery, asked at most once a minute", async () => {
    let asked = 0;
    let gone = new Set<string>();
    const service: GalleryLookup = {
      galleryStory: (id) => {
        asked++;
        return Promise.resolve(
          gone.has(id) ? null : ({ id } as unknown as GalleryStory),
        );
      },
      series: (page) => {
        asked++;
        return Promise.resolve(
          gone.has(page)
            ? null
            : ({ access: "published" } as unknown as SeriesView),
        );
      },
    };
    const check = new FeaturedCheck(60_000);
    const ids = (row: readonly { story: { id: string } }[]) =>
      row.map((f) => f.story.id);
    assert.deepEqual(ids(await check.row(service, 0)), FEATURED);
    assert.equal(asked, FEATURED.length);
    // Its author takes the first out of the gallery: within the minute,
    // the row is as it was, asked nothing; after it, the story is gone.
    gone = new Set([FEATURED[0]!]);
    assert.deepEqual(ids(await check.row(service, 59_999)), FEATURED);
    assert.equal(asked, FEATURED.length);
    assert.deepEqual(ids(await check.row(service, 60_000)), FEATURED.slice(1));
    // A service that can't say shows none, rather than one maybe gone.
    const down: GalleryLookup = {
      galleryStory: () => Promise.reject(new Error("unavailable")),
      series: () => Promise.reject(new Error("unavailable")),
    };
    assert.deepEqual(await new FeaturedCheck().row(down, 0), []);
  });

  void test("the prerendered home page names no featured story; its row is asked for", (t) => {
    const page = `${site}dist/client/index.html`;
    if (!fs.existsSync(page)) {
      t.skip("run pnpm build first");
      return;
    }
    const html = fs.readFileSync(page, "utf8");
    for (const { story } of featuredStories()) {
      assert.ok(!html.includes(story.title), `${story.id}: ${story.title}`);
      assert.ok(!html.includes(featuredPoster(story.id)), story.id);
    }
  });

  void test("each id has its posters, dark and light, committed as PNGs", () => {
    for (const id of FEATURED) {
      for (const poster of [
        featuredPoster(id),
        lightPoster(featuredPoster(id)),
      ]) {
        const file = `${site}${poster.slice(1)}`;
        assert.ok(fs.existsSync(file), `${id}: ${poster} is committed`);
        const head = fs.readFileSync(file).subarray(0, PNG.length);
        assert.ok(head.equals(PNG), `${id}: ${poster} is a PNG`);
      }
    }
  });
});
