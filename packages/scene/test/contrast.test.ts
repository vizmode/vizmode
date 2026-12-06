import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, ellipse, rect } from "../src/std.ts";

const shaper = await testShaper();

/** A stomach's lining, pink, as the owl session drew it. */
const Lining = component({
  props: z.object({}),
  render: () => [
    ellipse(3, 2, {
      key: "lining",
      fill: "#eab2a6",
      stroke: "#8a3030",
      width: 0.2,
    }),
  ],
});

/** A bone, its fill and its outline as given. */
const Bone = component({
  props: z.object({
    fill: z.string(),
    edge: z.string().nullable().default(null),
    width: z.number().default(0.025),
    opacity: z.number().default(1),
  }),
  render: (p) => [
    rect(1.4, 0.3, {
      key: "bone",
      fill: p.fill,
      stroke: p.edge,
      width: p.width,
      opacity: p.opacity,
      radius: 0.1,
    }),
  ],
});

/** Two parts of one drawing, the second over the first, close in color. */
const Shaded = component({
  props: z.object({}),
  render: () => [
    circle(1.5, { key: "back", fill: "#a87a4c", stroke: null }),
    circle(0.7, { key: "front", fill: "#b08a5c", stroke: null }),
  ],
});

const LIBRARY = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Lining", Lining],
  ["Bone", Bone],
  ["Shaded", Shaded],
]);

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "t", nodes, params: {}, camera: {} };
  return evaluateScene(s, LIBRARY, shaper);
}

function faint(f: Frame): string[] {
  return f.issues
    .filter((i) => i.measure?.subject.startsWith("contrast ") === true)
    .map((i) => `${i.node}: ${i.message}`);
}

const lining: SceneNode = { id: "gut", use: "Lining" };
const bone = (
  props: Record<string, unknown>,
  place?: SceneNode["place"],
): SceneNode => ({
  id: "meal",
  use: "Bone",
  props,
  ...(place === undefined ? {} : { place }),
});

void suite("the contrast check", () => {
  void test("warns of cream bones on pink lining, naming both and the colors", () => {
    const f = run([lining, bone({ fill: "#efe6d2", edge: "#a89878" })]);
    assert.deepEqual(faint(f), [
      'meal: "meal.bone" is drawn over "gut.lining" in a color too close to it to be seen apart (#a89878 on #eab2a6, a contrast of 1.5:1); make the part or what it lies on lighter or darker, to 3:1 or more, or give the part an outline of a color that stands out from both',
    ]);
  });

  void test("passes a part whose outline, or whose hue, stands out", () => {
    // A dark outline on the cream bone carries it.
    assert.deepEqual(
      faint(run([lining, bone({ fill: "#efe6d2", edge: "#4a3d30" })])),
      [],
    );
    // Yellow-green juice is no lighter than the lining, but its hue differs.
    assert.deepEqual(faint(run([lining, bone({ fill: "#d4e157" })])), []);
  });

  void test("leaves alone a part faint by design, and one on the bare background", () => {
    assert.deepEqual(
      faint(
        run([lining, bone({ fill: "#efe6d2", edge: "#a89878", opacity: 0.4 })]),
      ),
      [],
    );
    assert.deepEqual(
      faint(run([lining, bone({ fill: "#2a2a2a" }, { center: [6, 3] })])),
      [],
      "dark on the dark background is the palette's concern",
    );
  });

  void test("judges a part only where it shows, not under a later fill", () => {
    const f = run([
      lining,
      bone({ fill: "#efe6d2", edge: "#a89878" }),
      {
        id: "flesh",
        use: "Shape",
        props: {
          points: [
            [-1, -0.5],
            [1, -0.5],
            [1, 0.5],
            [-1, 0.5],
          ],
          closed: true,
          fill: "#c96f6f",
        },
      },
    ]);
    assert.deepEqual(faint(f), []);
  });

  void test("leaves a drawing's own shading to its author", () => {
    assert.deepEqual(faint(run([{ id: "s", use: "Shaded" }])), []);
  });
});
