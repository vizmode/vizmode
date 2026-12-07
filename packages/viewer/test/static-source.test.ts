/**
 * An exported page's source: the story it carries, none of it played.
 * A page showing one turn as a reply's view does (`#turn=`) counts
 * nothing as played either: it rests at its turn's start, under its
 * turn's end, as a video rests under its poster (viewer.ts's `whole`).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { StoryBundle } from "@vizmode/core/story";
import { StaticSource } from "../src/static-source.ts";

const story = {
  title: "A story",
  beats: [],
  libraries: [],
  audio: {},
} as unknown as StoryBundle;

void suite("StaticSource", () => {
  void test("a story has played nothing yet", async () => {
    const state = await new StaticSource(story).state();
    assert.deepEqual(state.played, []);
    assert.equal(state.title, "A story");
    assert.equal(state.speech, false);
  });
});
