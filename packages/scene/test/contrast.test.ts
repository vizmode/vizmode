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

  /** A slate wall, mid-dark, behind figures. */
  const wall: SceneNode = {
    id: "room",
    use: "Shape",
    props: {
      points: [
        [-7, -4],
        [7, -4],
        [7, 4],
        [-7, 4],
      ],
      closed: true,
      fill: "#3b4256",
      color: "#3b4256",
    },
  };

  void test("judges a figure's limbs by their fill, with no rim drawn under them", () => {
    // Light clothes read on the slate wall. Figures once drew a darker
    // rim under each limb, warned of as "ann.thighLEdge" and the rest;
    // flat, they draw none. Its shoes, as dark as the wall, may be
    // named; its clothes and limbs are not.
    const light = run([
      wall,
      {
        id: "ann",
        use: "Person",
        // Hair darker than the wall's own slate would be judged by its
        // fill, as it should; blonde keeps this to the limbs.
        props: {
          color: "#e8d9b0",
          pants: "#c9b98a",
          hairColor: "blonde",
          pose: "walk",
        },
      },
    ]);
    assert.deepEqual(
      faint(light).filter(
        (w) => !/^ann: "ann\.footL" and "ann\.footR"/.test(w),
      ),
      [],
    );
    assert.ok(!light.marks.some((m) => /Edge|silhouette/.test(m.key)));
    assert.deepEqual(
      faint(run([wall, { id: "rex", use: "Quadruped", props: {} }])).filter(
        (w) => /Edge|tailFill|legFrontFill|legBackFill/.test(w),
      ),
      [],
    );
  });

  void test("names the outline that sets a dark figure off a dark ground, and the outline does", () => {
    const kit = (props: Record<string, unknown>) =>
      faint(
        run([
          wall,
          {
            id: "kit",
            use: "Person",
            props: { color: "#3a4458", pants: "#333a4c", ...props },
          },
        ]),
      );
    const lost = kit({});
    assert.equal(lost.length, 1);
    // Named by the parts one sees, the fills, not the rims beneath them.
    assert.match(lost[0]!, /^kit: "kit\.thighL", "kit\.shinL" and /);
    assert.doesNotMatch(lost[0]!, /Edge/);
    assert.match(
      lost[0]!,
      /or give "kit" an "outline" that stands out from both, such as "#f4efe6"$/,
    );
    assert.deepEqual(kit({ outline: "#f4efe6" }), []);
    // Every figure takes one.
    const warned: string[] = [];
    for (const use of ["Quadruped", "Avian", "Rig"]) {
      const dark = (props: Record<string, unknown>) =>
        faint(
          run([
            wall,
            {
              id: "it",
              use,
              props: {
                color: "#2f3446",
                ...(use === "Rig" ? { plan: "quadruped" } : {}),
                ...props,
              },
            },
          ]),
        );
      // Where a part is lost, the warning names the outline, and the
      // outline it suggests finds it.
      const plain = dark({});
      if (plain.length > 0) {
        warned.push(use);
        assert.match(plain.join("\n"), /give "it" an "outline"/, use);
      }
      assert.deepEqual(dark({ outline: "#f4efe6" }), [], use);
    }
    assert.ok(warned.length > 0);
  });
});
