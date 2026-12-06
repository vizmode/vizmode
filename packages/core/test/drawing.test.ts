import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Scene, SceneNode } from "@vizmode/scene";
import { EMPTY_SCENE } from "@vizmode/scene";
import { wordsOnly } from "../src/drawing.ts";

const scene = (...uses: string[]): Scene => ({
  ...EMPTY_SCENE,
  nodes: uses.map((use, i): SceneNode => ({ id: `n${i}`, use })),
});

void suite("wordsOnly", () => {
  void test("warns of a scene of words and boxes with nothing drawn", () => {
    const w = wordsOnly(scene("Text", "Math", "Box", "Row", "Arrow"));
    assert.match(w ?? "", /^the beat ends on words alone \(3 nodes/);
    assert.match(w ?? "", /write one in the beat's "library"/);
  });

  void test("leaves alone a scene that draws, or has few words", () => {
    // A component of the session's own, a shape, a figure, a plot.
    for (const drawn of ["Thing", "Shape", "Blob", "Person", "Plot", "Mesh"]) {
      assert.equal(wordsOnly(scene("Text", "Text", "Box", drawn)), undefined);
    }
    assert.equal(wordsOnly(scene("Text", "Math", "Connector")), undefined);
    assert.equal(wordsOnly(scene()), undefined);
  });

  void test("counts source code and a page of writing as the thing drawn", () => {
    assert.equal(wordsOnly(scene("Code", "Text", "Text", "Box")), undefined);
    assert.equal(wordsOnly(scene("Page", "Text", "Text", "Box")), undefined);
  });
});
