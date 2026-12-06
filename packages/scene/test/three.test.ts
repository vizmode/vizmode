import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { luminance } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { apply, transformBox, union } from "../src/geometry.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame, Issue, Mark } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, camera3d } from "../src/std.ts";

const shaper = await testShaper();

function run(
  nodes: SceneNode[],
  params: Record<string, ParamDef> = {},
  values: Record<string, number> = {},
): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, { params: values });
}

function errors(f: Frame): Issue[] {
  return f.issues.filter((i) => i.severity === "error");
}

function marksOf(f: Frame, node: string): Mark[] {
  return f.marks.filter((m) => m.node === node);
}

/** A dot's center in scene space. */
function center(m: Mark): [number, number] {
  const b = transformBox(m.matrix, pathBounds(m.path));
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("Surface", () => {
  void test("draws each grid line in runs keyed by row or column and first index", () => {
    const f = run([
      { id: "s", use: "Surface", props: { f: "x * y", grid: 4 } },
    ]);
    assert.deepEqual(errors(f), []);
    // A 4 by 4 grid is short enough that every run is one segment.
    const expected = new Set<string>();
    for (let a = 0; a <= 4; a++) {
      for (let b = 0; b < 4; b++) {
        expected.add(`s/r${a}c${b}`);
        expected.add(`s/c${a}r${b}`);
      }
    }
    assert.deepEqual(new Set(marksOf(f, "s").map((m) => m.key)), expected);
  });

  void test("groups a 32 by 32 grid into runs of three segments", () => {
    const f = run([
      { id: "s", use: "Surface", props: { f: "x * y", grid: 32 } },
    ]);
    const keys = marksOf(f, "s").map((m) => m.key);
    // 33 rows and 33 columns, each in 11 runs starting at 0, 3, ..., 30.
    assert.equal(keys.length, 33 * 11 * 2);
    assert.ok(keys.includes("s/r0c30") && keys.includes("s/c32r30"));
    assert.ok(!keys.includes("s/r0c1"));
  });

  void test("colors follow height", () => {
    // A plane rising along x: along a row, each run is lighter than the last.
    const f = run([
      { id: "s", use: "Surface", props: { f: "x", grid: 4, color: "blue" } },
    ]);
    const row = [0, 1, 2, 3].map(
      (i) => marksOf(f, "s").find((m) => m.key === `s/r2c${i}`)!.stroke!,
    );
    for (let i = 1; i < row.length; i++) {
      assert.ok(
        luminance(row[i]!) > luminance(row[i - 1]!),
        `run ${i} should be lighter than run ${i - 1}`,
      );
    }
    // Diverging: blue below zero, red above.
    const d = run([
      {
        id: "s",
        use: "Surface",
        props: { f: "x", grid: 4, colormap: "diverging" },
      },
    ]);
    const low = marksOf(d, "s").find((m) => m.key === "s/r2c0")!.stroke!;
    const high = marksOf(d, "s").find((m) => m.key === "s/r2c3")!.stroke!;
    assert.ok(low[2] > low[0], "the lowest run is blue");
    assert.ok(high[0] > high[2], "the highest run is red");
  });

  void test("a formula's problem is reported on the node and prop, in its terms", () => {
    const cases: [string, RegExp][] = [
      ["sin(x", /formula "sin\(x" at column 6: expected "\)" before the end/],
      [
        "k * x",
        /formula "k \* x" reads "k", which is neither x or y nor a param/,
      ],
      ["x > 0", /formula "x > 0" gives (true|false), not a number/],
      [
        "@a.b + x",
        /formula "@a\.b \+ x" reads @a; a formula reads only x or y and params/,
      ],
      [
        "log(-1 - x^2)",
        /formula "log\(-1 - x\^2\)" is not a finite number anywhere on the grid/,
      ],
    ];
    for (const [src, message] of cases) {
      const f = run([{ id: "s", use: "Surface", props: { f: src } }]);
      const e = errors(f);
      assert.equal(e.length, 1, `one error for ${src}`);
      assert.equal(e[0]!.node, "s");
      assert.equal(e[0]!.prop, "f");
      assert.match(formatIssue(e[0]!), message);
    }
  });

  void test("a param it reads moves it, and the evaluator knows it reads the param", () => {
    const nodes: SceneNode[] = [
      { id: "s", use: "Surface", props: { f: "amp * x", grid: 4 } },
    ];
    const params = { amp: { value: 1 } };
    const one = run(nodes, params, { amp: 1 });
    const two = run(nodes, params, { amp: 2 });
    assert.ok(one.paramsRead.has("amp"));
    const corner = (f: Frame) =>
      marksOf(f, "s").find((m) => m.key === "s/r0c3")!.path[0]!.pts;
    assert.notDeepEqual(corner(one), corner(two));
  });

  void test("skips points where the formula is undefined, keeping the rest", () => {
    const f = run([
      { id: "s", use: "Surface", props: { f: "sqrt(x)", x: [-1, 1], grid: 4 } },
    ]);
    assert.deepEqual(errors(f), []);
    const keys = marksOf(f, "s").map((m) => m.key);
    // Columns at x < 0 have no point to draw; x = 0 onward do.
    assert.ok(!keys.includes("s/c0r0") && !keys.includes("s/c1r0"));
    assert.ok(keys.includes("s/c2r0") && keys.includes("s/r0c2"));
    assert.ok(!keys.includes("s/r0c0"));
  });
});

void suite("Points", () => {
  void test("places n points where the camera projects them, keyed by index", () => {
    const props = {
      n: 7,
      x: "i - 3",
      y: "0.5 * i",
      z: "sin(i)",
      yaw: 40,
      pitch: 20,
      scale: 0.8,
    };
    const f = run([{ id: "p", use: "Points", props }]);
    assert.deepEqual(errors(f), []);
    const marks = marksOf(f, "p");
    assert.deepEqual(
      new Set(marks.map((m) => m.key)),
      new Set([0, 1, 2, 3, 4, 5, 6].map((i) => `p/p${i}`)),
    );
    const cam = camera3d(props);
    const origin = f.nodes.get("p")!.anchors.p0!;
    const first = cam.point([-3, 0, 0]);
    for (let i = 0; i < 7; i++) {
      const at = cam.point([i - 3, 0.5 * i, Math.sin(i)]);
      const c = center(marks.find((m) => m.key === `p/p${i}`)!);
      near(c[0] - origin[0], at[0] - first[0]);
      near(c[1] - origin[1], at[1] - first[1]);
    }
  });

  void test("draws the farthest point first", () => {
    // Along y, which runs away from a camera at yaw 0 and pitch 0.
    const f = run([
      {
        id: "p",
        use: "Points",
        props: { n: 5, x: "0.3 * i", y: "i - 2", z: "0", yaw: 0, pitch: 0 },
      },
    ]);
    assert.deepEqual(
      marksOf(f, "p").map((m) => m.key),
      ["p/p4", "p/p3", "p/p2", "p/p1", "p/p0"],
    );
  });

  void test("names the formula prop that fails", () => {
    const f = run([{ id: "p", use: "Points", props: { z: "i +" } }]);
    const [e] = errors(f);
    assert.ok(e !== undefined);
    assert.equal(e.prop, "z");
    assert.match(formatIssue(e), /node "p": prop "z": formula "i \+"/);
  });

  void test("colors by a formula through a colormap", () => {
    const f = run([
      {
        id: "p",
        use: "Points",
        props: { n: 3, colorBy: "i - 1", colormap: "diverging", fog: 0 },
      },
    ]);
    const fill = (i: number) =>
      marksOf(f, "p").find((m) => m.key === `p/p${i}`)!.fill!;
    assert.ok(fill(0)[2] > fill(0)[0], "below zero is blue");
    assert.ok(fill(2)[0] > fill(2)[2], "above zero is red");
  });
});

void suite("3D drawings together", () => {
  void test("Points on a Surface with the same camera sit on its vertices", () => {
    const view = { yaw: 25, pitch: 35, scale: 0.7 };
    const f = run([
      {
        id: "s",
        use: "Surface",
        props: { f: "x^2 - y", x: [-2, 2], y: [-1, 3], grid: 4, ...view },
        place: { center: [1, -0.5] },
      },
      {
        id: "p",
        use: "Points",
        // The grid's vertices along its first row, y = -1.
        props: { n: 5, x: "i - 2", y: "-1", z: "(i - 2)^2 + 1", ...view },
        place: { center: [1, -0.5] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const row = marksOf(f, "s").filter((m) => /^s\/r0c\d$/.test(m.key));
    const vertices = row.flatMap((m) => {
      const pts = m.path[0]!.pts;
      return [
        apply(m.matrix, pts[0]!, pts[1]!),
        apply(m.matrix, pts.at(-2)!, pts.at(-1)!),
      ];
    });
    for (const m of marksOf(f, "p")) {
      const c = center(m);
      assert.ok(
        vertices.some((v) => Math.hypot(v[0] - c[0], v[1] - c[1]) < 1e-6),
        `${m.key} sits on a vertex`,
      );
    }
  });

  void test("each box holds the drawing at every yaw, and turning does not change it", () => {
    const boxes: Box[] = [];
    for (const yaw of [0, 37, 90, 151, 220, 300]) {
      const view = { yaw, pitch: 30, scale: 0.6 };
      const f = run([
        {
          id: "s",
          use: "Surface",
          props: { f: "x * y / 2", x: [0, 3], ...view },
        },
        { id: "a", use: "Axes3D", props: { negative: true, ...view } },
        {
          id: "p",
          use: "Points",
          props: { n: 40, z: "cos(3 * i) + 1", ...view },
        },
      ]);
      assert.deepEqual(errors(f), []);
      for (const id of ["s", "a", "p"]) {
        const box = f.nodes.get(id)!.box;
        const drawn = marksOf(f, id).reduce(
          (b, m) => union(b, transformBox(m.matrix, pathBounds(m.path))),
          { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity },
        );
        assert.ok(
          drawn.x0 >= box.x0 - 1e-6 &&
            drawn.x1 <= box.x1 + 1e-6 &&
            drawn.y0 >= box.y0 - 1e-6 &&
            drawn.y1 <= box.y1 + 1e-6,
          `${id} at yaw ${yaw} stays in its box`,
        );
        if (id === "s") {
          boxes.push(box);
        }
      }
    }
    for (const b of boxes) {
      assert.deepEqual(b, boxes[0]);
    }
  });
});

void suite("Axes3D", () => {
  void test("draws three labeled arrows whose tips are its anchors", () => {
    const view = { yaw: 30, pitch: 25 };
    const f = run([
      { id: "a", use: "Axes3D", props: { length: [1, 2, 3], ...view } },
    ]);
    assert.deepEqual(errors(f), []);
    const keys = new Set(marksOf(f, "a").map((m) => m.key.split("/")[1]));
    assert.deepEqual(
      keys,
      new Set(["x", "y", "z", "xLabel", "yLabel", "zLabel"]),
    );
    const info = f.nodes.get("a")!;
    const cam = camera3d(view);
    const tips: [string, [number, number, number]][] = [
      ["x", [1, 0, 0]],
      ["y", [0, 2, 0]],
      ["z", [0, 0, 3]],
    ];
    for (const [name, tip] of tips) {
      const at = cam.point(tip);
      near(info.anchors[name]![0] - info.anchors.origin![0], at[0]);
      near(info.anchors[name]![1] - info.anchors.origin![1], at[1]);
    }
  });
});
