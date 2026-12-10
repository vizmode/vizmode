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
import { featuredGone } from "../scripts/featured-gallery.ts";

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

  void test("each id's light poster is its own, never the dark one standing in", () => {
    for (const id of FEATURED) {
      const read = (p: string) => fs.readFileSync(`${site}${p.slice(1)}`);
      assert.ok(
        !read(featuredPoster(id)).equals(read(lightPoster(featuredPoster(id)))),
        `${id}: its light poster is the dark one; fetch them again (pnpm --filter @vizmode/site featured)`,
      );
    }
  });

  void test("a deploy finds a featured story no longer in the gallery, and says how to take it off", async () => {
    const story = (id: string, title: string) => ({
      kind: "story",
      id,
      page: `${id}-page`,
      title,
      durationSeconds: 60,
    });
    /** The gallery in two pages, as /gallery.json serves it. */
    let shelved = [
      [story("aaa", "A lever"), story("bbb", "A pulley")],
      [story("ccc", "A wedge")],
    ];
    const asked: string[] = [];
    /** Stories published but folded into a series' card. */
    let folded = new Set<string>();
    const get = (url: URL) => {
      asked.push(url.pathname + url.search);
      const one = /^\/gallery\/(.+)$/.exec(url.pathname);
      if (one !== null) {
        return Promise.resolve(
          new Response("", { status: folded.has(one[1]!) ? 200 : 404 }),
        );
      }
      const at = Number(url.searchParams.get("cursor") ?? "0");
      return Promise.resolve(
        Response.json({
          stories: shelved[at] ?? [],
          next: at + 1 < shelved.length ? String(at + 1) : null,
        }),
      );
    };
    const featured = [
      { id: "aaa", title: "A lever" },
      { id: "ccc", title: "A wedge" },
    ];
    assert.equal(await featuredGone("https://site.test", featured, get), null);
    assert.deepEqual(asked, ["/gallery.json", "/gallery.json?cursor=1"]);
    // "A wedge" joins a published series, so its card folds into the
    // series' card: still published, so still fine to feature.
    shelved = [[story("aaa", "A lever"), story("bbb", "A pulley")]];
    folded = new Set(["ccc"]);
    asked.length = 0;
    assert.equal(await featuredGone("https://site.test", featured, get), null);
    assert.deepEqual(asked, ["/gallery.json", "/gallery/ccc"]);
    // Its author takes "A wedge" out of the gallery.
    folded = new Set();
    assert.deepEqual(await featuredGone("https://site.test", featured, get), [
      "the home page features a story no longer in the gallery at https://site.test:",
      "  ccc  A wedge",
      "remove each from FEATURED in packages/site/src/featured.ts, run `pnpm --filter @vizmode/site featured`, commit, and deploy again",
    ]);
    // A gallery that can't answer stops the deploy too, rather than
    // letting it go out unchecked.
    await assert.rejects(
      featuredGone("https://site.test", featured, () =>
        Promise.resolve(new Response("", { status: 503 })),
      ),
      /answered 503/,
    );
  });
});
