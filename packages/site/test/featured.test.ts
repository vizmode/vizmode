/**
 * The home page's featured stories: each listed id has its card and
 * its posters committed, since the build copies them and never asks
 * the gallery (scripts/featured.ts fetches them).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { FEATURED, featuredPoster, featuredStories } from "../src/featured.ts";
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
