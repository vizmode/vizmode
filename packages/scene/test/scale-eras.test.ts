/**
 * Scale on a continuous value (#207): stages running either way, rows
 * of them (eras over periods), labels inside the bands or set clear,
 * and a marker whose label reads its value. And every Scale drawn
 * before them, drawn exactly as it was.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "test", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

const EGGS = [
  { label: "runny", to: 3 },
  { label: "glossy", to: 5.5, color: "yellow" },
  { label: "just set", to: 7 },
  { label: "dry", to: 10, name: "dry" },
];

/**
 * Scales as they were drawn before #207, with the digest of each frame:
 * its marks, the node's box and its anchors.
 */
const BEFORE: [Record<string, unknown>, string][] = [
  [{ stages: EGGS, width: 10 }, "94908cbcf4d192ab"],
  [{ stages: EGGS, width: 10, value: 6.4, label: "now" }, "c6680e8e1a02a519"],
  [{ stages: EGGS, width: 10, value: 4, lit: "reached" }, "21a4e0831d8d32cf"],
  [{ stages: EGGS, value: 5.5, numbers: true, unit: "°" }, "5f4105edd2df2012"],
  [
    { stages: ["a", "b", "c", "d"], value: 2.5, width: 8, from: 0 },
    "9b670855eda331c5",
  ],
  [
    {
      stages: [
        { label: "germination", to: 1 },
        { label: "first roots", to: 2 },
        { label: "shoot", to: 12 },
      ],
      width: 6,
      value: 1.5,
    },
    "56acc7980c39beb6",
  ],
  [
    {
      stages: [
        { label: "", to: 0.25 },
        { label: "shell gland", to: 24.5 },
        { label: "", to: 25 },
      ],
      width: 6,
      color: "orange",
      marker: "red",
      thickness: 0.5,
      size: 0.26,
    },
    "5b6936a9a9ee1fc8",
  ],
  [{ stages: EGGS, from: -2, value: -1, label: "cold" }, "08a592415c21335f"],
];

function digest(props: Record<string, unknown>): string {
  const f = run({ id: "s", use: "Scale", props });
  const node = f.nodes.get("s")!;
  return drawingDigest({
    marks: f.marks,
    box: node.box,
    anchors: node.anchors,
    issues: f.issues,
  });
}

void suite("Scale before #207", () => {
  void test("every Scale drawn before spans and rows draws as it did", () => {
    for (const [props, hash] of BEFORE) {
      assert.equal(digest(props), hash, JSON.stringify(props));
    }
  });
});
