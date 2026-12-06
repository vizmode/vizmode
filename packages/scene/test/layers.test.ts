import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Record<string, number> = {}): Frame {
  const scene: Scene = {
    name: "t",
    nodes,
    params: {
      grow: { value: 0, min: 0, max: 1 },
      x: { value: 0, min: -3, max: 3 },
    },
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no mark ${key}`);
  return m;
}

function boxOf(m: Mark) {
  return transformBox(m.matrix, pathBounds(m.path));
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

const earth = (white: unknown = 0.3): SceneNode => ({
  id: "earth",
  use: "Layers",
  props: {
    layers: [
      { name: "core", thickness: 1, color: "gold" },
      { name: "mantle", thickness: white, color: "orange" },
      { name: "crust", thickness: 0.1, color: "gray" },
    ],
  },
});

void suite("Layers", () => {
  void test("stacks each layer outside the last, as thick as it is given", () => {
    const f = run([earth()]);
    assert.deepEqual(errors(f), []);
    // The core is filled out to its radius.
    near(boxOf(mark(f, "earth/core")).x1, 1, 1e-3);
    // A layer is a filled band from the last one out to its own edge.
    const mantle = mark(f, "earth/mantle");
    assert.equal(mantle.stroke, null);
    near(boxOf(mantle).x1, 1.3, 1e-3);
    near(boxOf(mark(f, "earth/crust")).x1, 1.4, 1e-3);
  });

  void test("a layer with no thickness yet is drawn clear, keyed, and grows with its param", () => {
    const f = run([earth({ $: "0.3 * grow" })]);
    assert.equal(mark(f, "earth/mantle").opacity, 0);
    // The crust sits on the core until the mantle grows.
    near(boxOf(mark(f, "earth/crust")).x1, 1.1, 1e-3);
    const g = run([earth({ $: "0.3 * grow" })], { grow: 1 });
    assert.equal(mark(g, "earth/mantle").opacity, 1);
    near(boxOf(mark(g, "earth/crust")).x1, 1.4, 1e-3);
  });

  void test("keeps its proportions when its node is scaled", () => {
    const f = run([
      { ...earth(), place: [{ origin: [0, 0] }, { scale: 0.5 }] },
    ]);
    const mantle = boxOf(mark(f, "earth/mantle"));
    const core = boxOf(mark(f, "earth/core"));
    near(mantle.x1 / core.x1, 1.3, 1e-3);
  });

  void test("size holds the box still while layers grow", () => {
    const sized = (grow: number) =>
      run(
        [
          {
            ...earth({ $: "0.3 * grow" }),
            props: { ...earth().props, size: 2 },
          },
        ],
        { grow },
      ).nodes.get("earth")!.box;
    assert.deepEqual(sized(0), sized(1));
    near(sized(0).x1 - sized(0).x0, 4, 1e-3);
  });

  void test("a leader to the core crosses the bands around it without a warning", () => {
    // Each band goes round the core, as a cell's wall goes round its
    // nucleus, so a leader out from the core must cross them.
    const f = run([
      earth(),
      {
        id: "labels",
        use: "Callouts",
        props: { labels: [{ to: "earth.core", text: "core", side: "right" }] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(
      f.issues.filter((i) => i.node === "labels").map(formatIssue),
      [],
    );
  });

  void test("two layers named alike are refused, naming the second", () => {
    const f = run([
      {
        id: "egg",
        use: "Layers",
        props: {
          layers: [
            { name: "yolk", thickness: 1 },
            { name: "yolk", thickness: 0.2 },
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), [
      'node "egg": prop "layers[1].name": two layers are named "yolk"; each layer\'s name keys it, so give each its own',
    ]);
  });
});

void suite("Magnifier", () => {
  // A small disc with a dot on it, and a lens showing it 4 times larger.
  const disc = (at: unknown = [0, 0]): SceneNode => ({
    id: "disc",
    use: "Layers",
    props: {
      layers: [
        { name: "inner", thickness: 0.1, color: "gold" },
        { name: "outer", thickness: 0.05, color: "blue" },
      ],
    },
    place: { origin: at as [number, number] },
  });
  const lens = (props: Record<string, unknown> = {}): SceneNode => ({
    id: "lens",
    use: "Magnifier",
    props: { of: "disc", at: [4, 0], zoom: 4, radius: 1, ...props },
    z: 1,
  });

  void test("shows what lies under its ring enlarged, in the lens, cut to it", () => {
    const f = run([disc(), lens()]);
    assert.deepEqual(errors(f), []);
    const copy = mark(f, "lens/view/disc/inner");
    const b = boxOf(copy);
    // The disc of radius 0.1 at the origin, four times larger at [4, 0].
    near(b.x0, 3.6, 1e-3);
    near(b.x1, 4.4, 1e-3);
    // Its outer band grows with it, out to 0.15 four times over.
    near(boxOf(mark(f, "lens/view/disc/outer")).x1, 4.6, 1e-3);
    assert.equal(copy.clip?.at(-1)?.key, "lens/lens");
    // Drawn over the lens's face and under its rim.
    const keys = f.marks.map((m) => m.key);
    assert.ok(keys.indexOf("lens/face") < keys.indexOf("lens/view/disc/inner"));
    assert.ok(keys.indexOf("lens/view/disc/outer") < keys.indexOf("lens/rim"));
  });

  void test("follows what it shows as a param moves it, and leaves text out", () => {
    const f = run(
      [
        disc({ $: "[x, 0]" }),
        {
          id: "note",
          use: "Text",
          props: { text: "here", size: 0.1 },
          place: { origin: { $: "[x, 0]" } },
        },
        lens(),
      ],
      { x: -2 },
    );
    near(boxOf(mark(f, "lens/ring")).x0, -2 - 0.25, 1e-3);
    near(boxOf(mark(f, "lens/view/disc/inner")).x0, 3.6, 1e-3);
    assert.ok(!f.marks.some((m) => m.key.startsWith("lens/view/note")));
  });

  void test("what it shows are its parts, for a label to name", () => {
    const f = run([
      disc(),
      lens(),
      {
        id: "labels",
        use: "Callouts",
        props: {
          around: "lens.rim",
          labels: [{ to: "lens.outer", text: "outer" }],
        },
        z: 2,
      },
    ]);
    assert.deepEqual(errors(f), []);
    const part = f.nodes.get("lens")!.parts.outer!;
    near(part.x1, 4 + 0.15 * 4, 1e-2);
  });
});
