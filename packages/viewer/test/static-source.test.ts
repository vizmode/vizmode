/**
 * An exported page's source: the story it carries, and, for a page
 * showing one turn as a reply's view does (`#turn=`), which turns count
 * as played already, so that view rests on its turn rather than
 * starting it by itself.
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
  void test("a whole story has played nothing yet", async () => {
    const state = await new StaticSource(story).state();
    assert.deepEqual(state.played, []);
    assert.equal(state.title, "A story");
    assert.equal(state.speech, false);
  });

  void test("a turn shown in a conversation counts its turns as played", async () => {
    const state = await new StaticSource(story, ["b1", "b2"]).state();
    assert.deepEqual(state.played, ["b1", "b2"]);
  });
});
