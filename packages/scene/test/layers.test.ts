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

  /** A line mark's two ends, in scene space. */
  const ends = (m: Mark): [[number, number], [number, number]] => {
    const pts = m.path[0]!.pts;
    const at = (i: number): [number, number] => [
      m.matrix[0] * pts[i]! + m.matrix[2] * pts[i + 1]! + m.matrix[4],
      m.matrix[1] * pts[i]! + m.matrix[3] * pts[i + 1]! + m.matrix[5],
    ];
    return [at(0), at(pts.length - 2)];
  };

  void test("its lines join ring and lens, run a stub's length toward it, or are left out", () => {
    const full = run([disc(), lens()]);
    const stub = run([disc(), lens({ lines: "stub" })]);
    const none = run([disc(), lens({ lines: "none" })]);
    for (const key of ["lens/line1", "lens/line2"]) {
      const [a, b] = ends(mark(full, key));
      const [c, d] = ends(mark(stub, key));
      // The stub leaves the ring where the full line does, the same way.
      near(c[0], a[0], 1e-6);
      near(c[1], a[1], 1e-6);
      const length = Math.hypot(d[0] - c[0], d[1] - c[1]);
      near(length, 0.5, 1e-6);
      const along =
        ((d[0] - c[0]) * (b[0] - a[0]) + (d[1] - c[1]) * (b[1] - a[1])) /
        (length * Math.hypot(b[0] - a[0], b[1] - a[1]));
      near(along, 1, 1e-6);
      assert.ok(!none.marks.some((m) => m.key === key), `no ${key}`);
    }
    // Ring and lens stay without the lines.
    mark(none, "lens/ring");
    mark(none, "lens/rim");
  });

  // The egg report's shape: an egg moving down a tract, a lens far from
  // it at zoom 6, and labels on the tract and in the lens. The enlarged
  // wall fills the lens around the egg.
  const egg = (lines: string): string[] => {
    const f = evaluateScene(
      {
        name: "t",
        nodes: [
          {
            id: "tract",
            use: "Duct",
            props: {
              sections: [
                {
                  name: "magnum",
                  points: [
                    [-6, 1.5],
                    [-3.5, 2],
                    [-1.5, 1.6],
                  ],
                  width: 0.5,
                },
                {
                  name: "isthmus",
                  points: [
                    [-1, 1],
                    [-2.5, 0],
                  ],
                  width: 0.36,
                },
                {
                  name: "gland",
                  points: [
                    [-3, -0.8],
                    [-5, -1.6],
                    [-6, -2.2],
                  ],
                  width: 0.7,
                },
              ],
            },
          },
          {
            id: "egg",
            use: "Dot",
            props: { r: 0.12, color: "gold" },
            place: { origin: { $: "@tract.at(s)" } },
            z: 1,
          },
          {
            id: "zoom",
            use: "Magnifier",
            props: {
              of: "egg",
              at: [4.5, 0.6],
              zoom: 6,
              radius: 1.9,
              lines,
            },
            z: 2,
          },
          {
            id: "names",
            use: "Callouts",
            props: {
              around: "tract",
              labels: [
                { to: "tract.magnum", text: "magnum" },
                { to: "tract.isthmus", text: "isthmus" },
                { to: "tract.gland", text: "shell gland" },
              ],
            },
            z: 3,
          },
          {
            id: "inLens",
            use: "Callouts",
            props: {
              around: "zoom.rim",
              labels: [{ to: "zoom.egg", text: "egg" }],
            },
            z: 3,
          },
        ],
        params: { s: { value: 2.6, min: 0, max: 3 } },
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.deepEqual(errors(f), []);
    return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
  };

  void test("labels on what it shows may cross the rest of what it shows", () => {
    const said = egg("none");
    assert.deepEqual(
      said.filter((w) => w.includes("zoom")),
      [],
      said.join("\n"),
    );
  });

  void test("lines swinging through labels are named, with the prop that cuts them", () => {
    const said = egg("full").filter((w) => w.startsWith('node "zoom"'));
    assert.ok(said.length > 0);
    for (const w of said) {
      assert.match(
        w,
        /a line joining its ring to its lens runs through the text of "(names|inLens)"; give it "lines": "stub"/,
      );
    }
    assert.deepEqual(
      egg("stub").filter((w) => w.includes("zoom")),
      [],
    );
  });
});
