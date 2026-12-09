/**
 * What a link to a page unfurls as: the Open Graph and Twitter tags
 * every page sends (social.ts), read back with the tests' own parser
 * (meta.ts), and a story's card, which falls back to its poster and
 * then to the site's card, never to a broken picture (story-page.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  MediaOf,
  MediaPart,
  StoryView,
} from "../src/contract/contract.ts";
import type { Env } from "../src/env.ts";
import {
  CARD_SIZE,
  SITE_CARD,
  SITE_CARD_ALT,
  socialTags,
  storyCardAlt,
  storyCardPath,
} from "../src/social.ts";
import type { SocialTag } from "../src/social.ts";
import { serveStoryCard } from "../src/story-page.ts";
import { metaOf, metaTags, pngSize } from "./meta.ts";

/** The tags as Layout.astro writes them, escaped as Astro escapes. */
function html(tags: readonly SocialTag[]): string {
  const esc = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;");
  return `<html><head>${tags
    .map((t) =>
      "property" in t
        ? `<meta property="${esc(t.property)}" content="${esc(t.content)}">`
        : `<meta name="${esc(t.name)}" content="${esc(t.content)}">`,
    )
    .join("")}</head><body><meta name="ignored" content="body"></body></html>`;
}

const STORY = {
  type: "video.other",
  title: 'Gödel, "incompleteness" & you',
  description: "Why some true things can't be proved.",
  url: "https://vizmode.ai/story/Qd3vK8mTz1",
  image: {
    url: "https://vizmode.ai/story/Qd3vK8mTz1/card.png",
    alt: storyCardAlt('Gödel, "incompleteness" & you'),
  },
  seconds: 136.4,
} as const;

void suite("social tags", () => {
  void test("a story's page: a video, its card, its length, a large summary card", () => {
    const tags = metaTags(html(socialTags(STORY)));
    assert.deepEqual(
      tags.map((t) => t.key),
      [
        "og:type",
        "og:site_name",
        "og:title",
        "og:description",
        "og:url",
        "og:image",
        "og:image:type",
        "og:image:width",
        "og:image:height",
        "og:image:alt",
        "video:duration",
        "twitter:card",
        "twitter:title",
        "twitter:description",
        "twitter:image",
        "twitter:image:alt",
      ],
    );
    assert.equal(metaOf(tags, "og:type"), "video.other");
    assert.equal(metaOf(tags, "og:title"), 'Gödel, "incompleteness" & you');
    assert.equal(metaOf(tags, "og:image"), STORY.image.url);
    assert.equal(metaOf(tags, "twitter:image"), STORY.image.url);
    assert.equal(metaOf(tags, "og:image:width"), "1200");
    assert.equal(metaOf(tags, "og:image:height"), "630");
    assert.equal(
      metaOf(tags, "og:image:alt"),
      'Gödel, "incompleteness" & you: a narrated, animated VizMode story',
    );
    assert.equal(
      metaOf(tags, "twitter:image:alt"),
      metaOf(tags, "og:image:alt"),
    );
    assert.equal(metaOf(tags, "video:duration"), "136");
    // No player card: X refuses one without an account and approval.
    assert.equal(metaOf(tags, "twitter:card"), "summary_large_image");
    assert.ok(!tags.some((t) => t.key.startsWith("twitter:player")));
    assert.ok(!tags.some((t) => t.key === "ignored"), "read only the head");
  });

  void test("a story whose length isn't known says none", () => {
    const { seconds: _, ...shared } = STORY;
    const tags = socialTags(shared);
    assert.ok(
      !tags.some((t) => "property" in t && t.property === "video:duration"),
    );
  });

  void test("any other page: a website, with the site's card and its size", () => {
    const tags = metaTags(
      html(
        socialTags({
          type: "website",
          title: "Gallery",
          description: "Stories made with VizMode.",
          url: "https://vizmode.ai/gallery",
          image: { url: `https://vizmode.ai${SITE_CARD}`, alt: SITE_CARD_ALT },
          seconds: 60,
        }),
      ),
    );
    assert.equal(metaOf(tags, "og:type"), "website");
    assert.equal(
      metaOf(tags, "og:image"),
      "https://vizmode.ai/social-card.png",
    );
    assert.equal(metaOf(tags, "og:image:width"), String(CARD_SIZE.width));
    assert.equal(metaOf(tags, "og:image:height"), String(CARD_SIZE.height));
    assert.equal(metaOf(tags, "og:image:alt"), SITE_CARD_ALT);
    // A length belongs to a video only.
    assert.ok(!tags.some((t) => t.key === "video:duration"));
  });

  void test("a story's card is beneath its page", () => {
    assert.equal(storyCardPath("Qd3vK8mTz1"), "/story/Qd3vK8mTz1/card.png");
  });
});

void suite("the tests' meta parser", () => {
  void test("reads either quote, any order, and decodes entities", () => {
    const tags = metaTags(
      `<head><meta content='A &amp; B &#233; &#x2014;' property="og:title" />` +
        `<meta name=twitter:card content=summary_large_image>` +
        `<meta charset="utf-8"></head>`,
    );
    assert.deepEqual(tags, [
      { key: "og:title", content: "A & B é —" },
      { key: "twitter:card", content: "summary_large_image" },
    ]);
  });

  void test("a PNG's size from its header", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png.set([0x49, 0x48, 0x44, 0x52], 12);
    new DataView(png.buffer).setUint32(16, 1200);
    new DataView(png.buffer).setUint32(20, 630);
    assert.deepEqual(pngSize(png), { width: 1200, height: 630 });
    assert.equal(pngSize(new Uint8Array(24)), null);
  });
});

const PAGE = "Qd3vK8mTz1";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

/** A story service answering `story` and `media` as told, and nothing else. */
function envWith(
  view: StoryView | null,
  media: (of: MediaOf, part: MediaPart) => Promise<Response | null>,
  asked: string[] = [],
): Env {
  return {
    VIZMODE_STORIES: "service",
    VIZMODE_ORIGIN: "https://vizmode.ai",
    STORIES: {
      story: () => Promise.resolve(view),
      media: (of: MediaOf, part: MediaPart) => {
        asked.push(part);
        return media(of, part);
      },
    },
  } as unknown as Env;
}

const SHARED: StoryView = {
  access: "shared",
  story: {
    shareId: PAGE,
    title: "Three dots",
    description: null,
    audience: "general",
    sources: [],
    galleryId: null,
    madeFrom: null,
  },
  revision: "r1",
  by: null,
  vote: null,
};

const png = () =>
  Promise.resolve(
    new Response(PNG, { headers: { "content-type": "image/png" } }),
  );

void suite("a story's card, as a crawler fetches it", () => {
  const request = new Request(`https://vizmode.ai/story/${PAGE}/card.png`);

  void test("is the card the service drew, as anyone sees the story", async () => {
    const asked: string[] = [];
    const r = await serveStoryCard(
      envWith(
        SHARED,
        (of, part) => {
          assert.deepEqual(of, { share: PAGE });
          return part === "card" ? png() : Promise.resolve(null);
        },
        asked,
      ),
      request,
      PAGE,
      "anyone",
    );
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.deepEqual(asked, ["card"]);
    // Unshared, it must stop showing at once: kept by no cache.
    assert.equal(r.headers.get("cache-control"), "no-store");
  });

  void test("falls back to the poster when the card can't be drawn", async () => {
    for (const card of [
      () => Promise.resolve(null),
      () => Promise.reject(new Error("the card isolate failed")),
    ]) {
      const asked: string[] = [];
      const r = await serveStoryCard(
        envWith(
          SHARED,
          (_of, part) => (part === "card" ? card() : png()),
          asked,
        ),
        request,
        PAGE,
        "anyone",
      );
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("content-type"), "image/png");
      assert.deepEqual(asked, ["card", "poster"]);
    }
  });

  void test("falls back to the site's card when there is no poster either", async () => {
    const r = await serveStoryCard(
      envWith(SHARED, () => Promise.resolve(null)),
      request,
      PAGE,
      "anyone",
    );
    assert.equal(r.status, 302);
    assert.equal(r.headers.get("location"), SITE_CARD);
  });

  void test("of a private story, or none, is not found, and nothing is asked", async () => {
    const asked: string[] = [];
    const r = await serveStoryCard(
      envWith(null, png, asked),
      request,
      PAGE,
      "anyone",
    );
    assert.equal(r.status, 404);
    assert.deepEqual(asked, []);
  });
});
