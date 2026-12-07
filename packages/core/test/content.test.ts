import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { publicContent, publicStory } from "../src/fork.ts";
import type { BeatEntry, SessionRecord } from "../src/session.ts";
import type { StoryBundle } from "../src/story.ts";
import {
  contentKeys,
  contentOfPage,
  storyContent,
  storyPage,
} from "../src/story.ts";

function beat(
  id: string,
  library: number,
  text: string,
  audio?: string,
): BeatEntry {
  return {
    id,
    beat: { script: [{ say: text }] },
    library,
    scene: "main",
    committed: "2026-12-06T10:11:00.000Z",
    lines: [{ id: "l1", text, ...(audio === undefined ? {} : { audio }) }],
  };
}

/** A story as its author's record keeps it. */
function record(): SessionRecord {
  return {
    id: "20261206-101010-aabbccdd",
    created: "2026-12-06T10:10:10.000Z",
    eventsSeen: 0,
    edits: [],
    title: "Gears",
    description: "How two gears turn each other.",
    poster: { beat: "b2" },
    libraries: [
      { version: 1, sources: { Gear: "// v1" }, compiled: { Gear: "v1" } },
      { version: 2, sources: { Gear: "// v2" }, compiled: { Gear: "v2" } },
      { version: 3, sources: { Gear: "// v3" }, compiled: { Gear: "v3" } },
    ],
    beats: [
      beat("b1", 1, "Two gears mesh.", "audio/aaa"),
      {
        ...beat("b2", 3, "Their teeth push.", "audio/bbb"),
        images: { gear: { key: "image-0123.png", width: 10, height: 10 } },
      },
    ],
  };
}

void suite("a story's content, as the site's player plays it", () => {
  void test("carries the beats and the compiled code they render with, no sources", () => {
    const content = storyContent(record(), { beat: "b2", at: "end" });
    assert.equal(content.title, "Gears");
    assert.equal(content.description, "How two gears turn each other.");
    assert.deepEqual(content.poster, { beat: "b2", at: "end" });
    assert.deepEqual(
      content.beats.map((b) => b.id),
      ["b1", "b2"],
    );
    assert.deepEqual(content.libraries, [
      { version: 1, sources: {}, compiled: { Gear: "v1" } },
      { version: 3, sources: {}, compiled: { Gear: "v3" } },
    ]);
  });

  void test("names every narration and picture its beats use, and only those", () => {
    const keys = contentKeys(storyContent(record(), undefined));
    assert.deepEqual([...keys].sort(), [
      "audio/aaa",
      "audio/bbb",
      "image-0123.png",
    ]);
  });

  void test("from a public form, is the same as from the record it was made of", () => {
    const form = publicStory(record());
    assert.deepEqual(
      publicContent(form),
      storyContent(record(), { beat: "b2", at: "end" }),
    );
  });

  void test("from a public form whose poster names no beat of it, has none", () => {
    const form = { ...publicStory(record()), poster: { beat: "b9" } };
    assert.equal(publicContent(form).poster, undefined);
  });

  void test("read back from an exported page, is the content the page carries", () => {
    const content = storyContent(record(), { beat: "b2", at: "end" });
    const bundle: StoryBundle = {
      ...content,
      audio: { "audio/aaa": { type: "audio/mpeg", data: "AAEC" } },
    };
    const template = [
      "<!doctype html><html><head><!--vizmode:head-->",
      // The viewer's own code may name the element; only the filled one counts.
      `<script>const el = '<script type="application/json" id="vizmode-story">';</script>`,
      "</head><body>",
      '<script type="application/json" id="vizmode-story"></script>',
      "</body></html>",
    ].join("\n");
    const page = storyPage(template, bundle, {
      "sans-regular": new Uint8Array([1, 2, 3]),
    });
    assert.deepEqual(contentOfPage(page), content);
    assert.equal(contentOfPage(template), null);
  });
});
