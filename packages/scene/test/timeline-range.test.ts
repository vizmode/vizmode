/**
 * Timeline over a range (#207): dates laid on its whole width between
 * two given values, either way, so it lines up with a Scale of eras
 * above it. And every Timeline drawn before, drawn exactly as it was.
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

const CLOCKS = [
  { date: -1500, label: "water clocks" },
  { date: 1283, label: "tower clocks" },
  { date: 1656, label: "pendulum" },
  { date: 1761, label: "chronometer" },
  { date: 1927, label: "quartz" },
];

/**
 * Timelines as they were drawn before "range", with the digest of each
 * frame: its marks, the node's box, its anchors and its issues.
 */
const BEFORE: [Record<string, unknown>, string][] = [
  [{ events: CLOCKS, breaks: [[-1400, 1200]] }, "2a2f95a4dcd744cf"],
  [{ events: CLOCKS, breaks: [[-1400, 1200]], current: 3 }, "280af9b40aaf8557"],
  [
    { events: CLOCKS, breaks: [[-1400, 1200]], current: 2.5, upcoming: "show" },
    "3e9f4b783a9591ac",
  ],
  [
    { events: CLOCKS, spacing: "even", color: "teal", width: 11 },
    "3ff356f760e6d93b",
  ],
  [{ events: CLOCKS }, "40084d3fb18e634a"],
  [
    {
      events: [
        { date: 1900, label: "one", side: "above" },
        { date: 1901, label: "two", side: "above", name: "two" },
        { date: 2000, label: "three", when: "the year 2000" },
      ],
      width: 10,
      size: 0.26,
      labelWidth: 2,
    },
    "52a070c208658e4f",
  ],
];

function digest(props: Record<string, unknown>): string {
  const f = run({ id: "t", use: "Timeline", props });
  const node = f.nodes.get("t")!;
  return drawingDigest({
    marks: f.marks,
    box: node.box,
    anchors: node.anchors,
    issues: f.issues,
  });
}

void suite("Timeline before range", () => {
  void test("every Timeline drawn before a range draws as it did", () => {
    for (const [props, hash] of BEFORE) {
      assert.equal(digest(props), hash, JSON.stringify(props));
    }
  });
});
