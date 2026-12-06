import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

/**
 * Two straight sections of unequal length, end to end along y = 0: the
 * first 1 long, the second 3, so a point a share of the way along each
 * is easy to say.
 */
const duct = (sections?: unknown): SceneNode => ({
  id: "duct",
  use: "Duct",
  props: {
    sections: sections ?? [
      {
        name: "short",
        points: [
          [-2, 0],
          [-1, 0],
        ],
        width: 0.2,
      },
      { name: "long", points: [[2, 0]], width: 0.4, color: "orange" },
    ],
  },
});

function run(nodes: SceneNode[], s = 0): Frame {
  const scene: Scene = {
    name: "t",
    nodes,
    params: { s: { value: 0, min: -1, max: 3 } },
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params: { s } });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** Where a dot placed at @duct.at(s) lands. */
function rider(s: number): [number, number] {
  const f = run(
    [
      duct(),
      {
        id: "dot",
        use: "Dot",
        props: { r: 0.05 },
        place: { origin: { $: "@duct.at(s)" } },
      },
    ],
    s,
  );
  assert.deepEqual(errors(f), []);
  const b = f.nodes.get("dot")!.box;
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("Duct", () => {
  void test("@duct.at(s) counts sections, each by its own length", () => {
    near(rider(0)[0], -2);
    near(rider(0.5)[0], -1.5);
    near(rider(1)[0], -1);
    // Halfway along the second, three times as long as the first.
    near(rider(1.5)[0], 0.5);
    near(rider(1.75)[0], 1.25);
    near(rider(2)[0], 2);
    near(rider(1.5)[1], 0);
  });

  void test("holds at its ends before the first section and past the last", () => {
    near(rider(-0.5)[0], -2);
    near(rider(2.7)[0], 2);
  });

  void test("each section is a part by its name, drawn its own width and color", () => {
    const f = run([
      duct(),
      {
        id: "labels",
        use: "Callouts",
        props: { labels: [{ to: "duct.long", text: "long" }] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const long = f.nodes.get("duct")!.parts.long!;
    near(long.x0, -1);
    near(long.x1, 2);
    assert.ok(f.marks.some((m) => m.key.startsWith("labels/long/text")));
    const walls = f.marks.filter((m) => m.key.endsWith("/wall"));
    assert.deepEqual(
      walls.map((m) => [m.key, m.width]),
      [
        ["duct/short/wall", 0.2],
        ["duct/long/wall", 0.4],
      ],
    );
    assert.notDeepEqual(walls[0]!.stroke, walls[1]!.stroke);
  });

  void test("bends smoothly through a join, not at a corner", () => {
    // A right angle at the join: the curve rounds it, so the point a
    // little before the join lies off the straight leg into it.
    const f = run([
      duct([
        {
          name: "a",
          points: [
            [-2, 0],
            [0, 0],
          ],
        },
        { name: "b", points: [[0, 2]] },
      ]),
    ]);
    const a = f.nodes.get("duct")!.anchors;
    assert.ok(Math.abs(a.at12![1]) > 1e-3, "the first leg bows into the turn");
  });

  void test("two sections named alike are refused, naming the second", () => {
    const f = run([
      duct([
        {
          name: "a",
          points: [
            [-1, 0],
            [0, 0],
          ],
        },
        { name: "a", points: [[1, 0]] },
      ]),
    ]);
    assert.deepEqual(errors(f), [
      'node "duct": prop "sections[1].name": two sections are named "a"; each section\'s name keys it, so give each its own',
    ]);
  });
});
