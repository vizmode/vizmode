/**
 * Embedding a shared story in another site: the code a person copies,
 * what /oembed answers, which links it answers for, and that only a
 * story shared by link can be embedded at all.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  EMBED_SIZE,
  embedCode,
  embeddable,
  embedUrl,
  fitEmbed,
  oembed,
  pageIdOf,
} from "../src/embed.ts";
import { FixtureStories } from "../src/fixtures/service.ts";

const SITE = "https://vizmode.ai";

void suite("embed code", () => {
  void test("a responsive iframe at the embed's aspect, named by the story", () => {
    const code = embedCode(SITE, {
      shareId: "Qd3vK8mTz1",
      title: "Anatomy of a cell",
    });
    assert.equal(
      code,
      '<iframe src="https://vizmode.ai/embed/Qd3vK8mTz1" title="Anatomy of a cell" width="960" height="600" ' +
        'style="width: 100%; height: auto; aspect-ratio: 960 / 600; border: 0;" ' +
        'allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>',
    );
    assert.doesNotMatch(
      code,
      /sandbox=/,
      "the embed page sandboxes the story itself",
    );
  });

  void test("a title cannot break out of its attribute", () => {
    const code = embedCode(SITE, {
      shareId: "x1",
      title: `Tea & "milk" <script>alert('x')</script>`,
    });
    assert.match(
      code,
      / title="Tea &amp; &quot;milk&quot; &lt;script&gt;alert\(&#39;x&#39;\)&lt;\/script&gt;" /,
    );
    assert.doesNotMatch(code, /<script>/);
  });

  void test("an untitled story is still named", () => {
    assert.match(
      embedCode(SITE, { shareId: "x1", title: null }),
      / title="A VizMode story" /,
    );
  });

  void test("the embed page's address", () => {
    assert.equal(
      embedUrl(SITE, "Qd3vK8mTz1"),
      "https://vizmode.ai/embed/Qd3vK8mTz1",
    );
  });
});

void suite("oembed", () => {
  void test("a rich embed of the story", () => {
    const answer = oembed(SITE, {
      shareId: "Qd3vK8mTz1",
      title: "Anatomy of a cell",
    });
    assert.deepEqual(answer, {
      version: "1.0",
      type: "rich",
      provider_name: "VizMode",
      provider_url: "https://vizmode.ai/",
      title: "Anatomy of a cell",
      html: embedCode(SITE, {
        shareId: "Qd3vK8mTz1",
        title: "Anatomy of a cell",
      }),
      width: 960,
      height: 600,
      thumbnail_url: "https://vizmode.ai/shared/Qd3vK8mTz1/poster.png",
      thumbnail_width: 1280,
      thumbnail_height: 720,
    });
  });

  void test("smaller within a consumer's limits, its aspect kept, never larger", () => {
    assert.deepEqual(fitEmbed(480), { width: 480, height: 300 });
    assert.deepEqual(fitEmbed(undefined, 300), { width: 480, height: 300 });
    assert.deepEqual(fitEmbed(640, 300), { width: 480, height: 300 });
    assert.deepEqual(fitEmbed(4000, 4000), EMBED_SIZE);
    assert.deepEqual(fitEmbed(), EMBED_SIZE);
    const small = oembed(
      SITE,
      { shareId: "x1", title: null },
      { maxwidth: 480 },
    );
    assert.equal(small.width, 480);
    assert.equal(small.height, 300);
    assert.match(small.html, / width="480" height="300" /);
  });

  void test("answers only for this site's story, shared and embed pages", () => {
    assert.equal(pageIdOf(`${SITE}/story/Qd3vK8mTz1`, SITE), "Qd3vK8mTz1");
    assert.equal(pageIdOf(`${SITE}/shared/Qd3vK8mTz1`, SITE), "Qd3vK8mTz1");
    assert.equal(pageIdOf(`${SITE}/embed/Qd3vK8mTz1`, SITE), "Qd3vK8mTz1");
    assert.equal(pageIdOf(`${SITE}/shared/Qd3vK8mTz1/`, SITE), "Qd3vK8mTz1");
    for (const url of [
      null,
      "",
      "not a url",
      "https://evil.example/shared/Qd3vK8mTz1",
      "https://vizmode.ai.evil.example/shared/Qd3vK8mTz1",
      "http://vizmode.ai/shared/Qd3vK8mTz1",
      `${SITE}/gallery/anatomy-of-a-cell`,
      `${SITE}/mine/Qd3vK8mTz1`,
      `${SITE}/s/Qd3vK8mTz1`,
      `${SITE}/shared/Qd3vK8mTz1/play`,
      `${SITE}/story/Qd3vK8mTz1/play`,
      `${SITE}/shared/a.b`,
    ]) {
      assert.equal(pageIdOf(url, SITE), null, String(url));
    }
  });
});

void suite("what can be embedded", () => {
  void test("a story shared by link, or published", async () => {
    const stories = new FixtureStories();
    const story = await embeddable(stories, "Qd3vK8mTz1");
    assert.equal(story?.shareId, "Qd3vK8mTz1");
    const mine = await stories.myStories("fixture");
    const listed = mine.stories.find(
      (s) => s.share === null && s.publication?.state === "published",
    )!;
    assert.equal(
      (await embeddable(stories, listed.page))?.shareId,
      listed.page,
    );
  });

  void test("a private story is refused, by its id or anything else", async () => {
    const stories = new FixtureStories();
    const mine = await stories.myStories("fixture");
    const unshared = mine.stories.filter(
      (s) => s.share === null && s.publication?.state !== "published",
    );
    assert.ok(unshared.length > 0, "the fixtures keep a private story");
    for (const s of unshared) {
      assert.equal(await stories.sharedStory(s.page), null, s.id);
      assert.equal(await embeddable(stories, s.page), null, s.id);
      assert.equal(await embeddable(stories, s.id), null, s.id);
    }
    assert.equal(await embeddable(stories, "../Qd3vK8mTz1"), null);
    assert.equal(await embeddable(stories, ""), null);
  });

  void test("unsharing breaks the embed at once", async () => {
    const stories = new FixtureStories();
    const mine = await stories.myStories("fixture");
    const shared = mine.stories.find(
      (s) => s.share !== null && s.publication?.state !== "published",
    )!;
    const shareId = shared.share!.shareId;
    assert.ok(await embeddable(stories, shareId));
    const r = await stories.unshare("fixture", shared.id);
    assert.ok(r.ok);
    assert.equal(await embeddable(stories, shareId), null);
  });
});
