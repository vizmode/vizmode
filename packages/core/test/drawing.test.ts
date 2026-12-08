import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Scene, SceneNode } from "@vizmode/scene";
import { EMPTY_SCENE } from "@vizmode/scene";
import { wordsOnly } from "../src/drawing.ts";

type Node = string | Omit<SceneNode, "id">;

/** A scene of these nodes, ids n0, n1, …; a Box named alone is labeled. */
const scene = (...nodes: Node[]): Scene => ({
  ...EMPTY_SCENE,
  nodes: nodes.map((n, i): SceneNode =>
    n === "Box"
      ? { id: `n${i}`, use: n, props: { label: `box ${i}` } }
      : typeof n === "string"
        ? { id: `n${i}`, use: n }
        : { id: `n${i}`, ...n },
  ),
});

const WORDS_ALONE = /^the beat ends on words alone/;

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

  void test("counts boxes joined by Connectors as a diagram", () => {
    const joined = scene(
      "Box",
      "Box",
      "Box",
      "Row",
      { use: "Connector", props: { from: "n0", to: "n1" } },
      { use: "Connector", props: { from: "n1", to: "n2.right" } },
    );
    assert.equal(wordsOnly(joined), undefined);
  });

  void test("counts an Arrow between two nodes as joining them, but not one in open space", () => {
    const between: Node = {
      use: "Arrow",
      props: { from: { $: "@n0.right" }, to: { $: "@n1.left + [-0.1, 0]" } },
    };
    assert.equal(wordsOnly(scene("Box", "Box", "Text", between)), undefined);
    const loose: Node = { use: "Arrow", props: { from: [0, 0], to: [2, 0] } };
    assert.match(
      wordsOnly(scene("Box", "Box", "Text", loose)) ?? "",
      WORDS_ALONE,
    );
    // Both ends on one node is a pointer within it, joining nothing.
    const within: Node = {
      use: "Arrow",
      props: { from: { $: "@n0.left" }, to: { $: "@n0.right" } },
    };
    assert.match(
      wordsOnly(scene("Box", "Box", "Text", within)) ?? "",
      WORDS_ALONE,
    );
  });

  void test("counts the diagram forms as drawn", () => {
    for (const form of [
      "Staircase",
      "Graph",
      "Tiers",
      "Cycle",
      "Funnel",
      "Quadrant",
      "Bands",
      "Timeline",
      "Scale",
    ]) {
      assert.equal(
        wordsOnly(scene("Box", "Box", "Box", "Text", form)),
        undefined,
        form,
      );
    }
  });

  void test("counts a Table of rows and columns as a structure, but not a single column", () => {
    const grid: Node = {
      use: "Table",
      props: {
        columns: ["a", "b"],
        rows: [
          ["1", "2"],
          ["3", "4"],
        ],
      },
    };
    assert.equal(wordsOnly(scene("Text", "Text", grid)), undefined);
    const list: Node = {
      use: "Table",
      props: { columns: ["a"], rows: [["1"], ["2"], ["3"]] },
    };
    assert.match(wordsOnly(scene("Text", "Text", list)) ?? "", WORDS_ALONE);
  });

  void test("counts a Box with no words, a bar, as no words", () => {
    const bar: Node = { use: "Box", props: { width: 6, height: 0.4 } };
    assert.equal(wordsOnly(scene("Text", "Text", bar, bar)), undefined);
    const labeled: Node = { use: "Box", props: { label: "x" } };
    assert.match(wordsOnly(scene("Text", "Text", labeled)) ?? "", WORDS_ALONE);
  });

  void test("still warns of words a Group or a Checklist holds with nothing relating them", () => {
    assert.match(
      wordsOnly(scene("Text", "Text", "Text", "Group")) ?? "",
      WORDS_ALONE,
    );
    assert.match(
      wordsOnly(scene("Text", "Checklist", "Box")) ?? "",
      WORDS_ALONE,
    );
  });
});
