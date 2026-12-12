import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { elementMarks } from "../src/parts.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { mergeByDepth } from "../src/space.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(
  nodes: SceneNode[],
  params: Record<string, ParamDef> = {},
  values: Record<string, number> = {},
): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, {
    params: values,
    lint: false,
  });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, node: string): Mark[] {
  return f.marks.filter((m) => m.node === node);
}

const CUBE = {
  points: [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ],
  faces: [
    { v: [3, 2, 1, 0], key: "bottom" },
    { v: [4, 5, 6, 7], key: "top" },
    { v: [0, 1, 5, 4], key: "front" },
    { v: [1, 2, 6, 5], key: "right" },
    { v: [2, 3, 7, 6], key: "back" },
    { v: [3, 0, 4, 7], key: "left" },
  ],
};

/** Two squares crossing through each other, an X seen end on. */
const CROSS = {
  faces: [
    {
      key: "flat",
      points: [
        [-1, -1, 0],
        [1, -1, 0],
        [1, 1, 0],
        [-1, 1, 0],
      ],
    },
    {
      key: "tilted",
      points: [
        [-1, -1, -0.8],
        [1, -1, -0.8],
        [1, 1, 0.8],
        [-1, 1, 0.8],
      ],
      color: "red",
    },
  ],
};

void suite("Mesh", () => {
  void test("a closed solid draws only the faces turned toward the viewer, keyed by face", () => {
    const f = run([
      { id: "cube", use: "Mesh", props: { ...CUBE, yaw: 30, pitch: 25 } },
    ]);
    assert.deepEqual(errors(f), []);
    // Turned 30 degrees and seen from above: the top, the front and
    // the left show.
    assert.deepEqual(
      marksOf(f, "cube")
        .map((m) => m.key)
        .sort(),
      ["cube/front", "cube/left", "cube/top"],
    );
  });

  void test("a face cut by another keeps its key, its other pieces keyed beneath it, the same at every angle", () => {
    const keysAt = (yaw: number, pitch: number) =>
      marksOf(
        run([
          {
            id: "x",
            use: "Mesh",
            props: { ...CROSS, yaw, pitch, edges: null },
          },
        ]),
        "x",
      )
        .map((m) => m.key)
        .sort();
    const first = keysAt(0, 20);
    assert.deepEqual(first, ["x/flat", "x/tilted", "x/tilted/~1"]);
    for (const [yaw, pitch] of [
      [90, 10],
      [200, -30],
      [300, 70],
    ] as const) {
      assert.deepEqual(keysAt(yaw, pitch), first);
    }
    // The face's name reaches every piece of it.
    const f = run([{ id: "x", use: "Mesh", props: { ...CROSS, edges: null } }]);
    assert.equal(elementMarks(f.marks, "x", "tilted").length, 2);
  });

  void test("each side of a face has its own color, lit from the side that shows", () => {
    const sheet = {
      faces: [
        {
          points: [
            [-1, 0, -1],
            [1, 0, -1],
            [1, 0, 1],
            [-1, 0, 1],
          ],
        },
      ],
      color: "#ff0000",
      back: "#0000ff",
      edges: null,
      shading: "none",
    };
    // The points run counter-clockwise seen from -y, the viewer's side
    // at yaw 0, so the front shows; turned half round, the back does.
    const front = run([
      { id: "s", use: "Mesh", props: { ...sheet, yaw: 0, pitch: 0 } },
    ]);
    const back = run([
      { id: "s", use: "Mesh", props: { ...sheet, yaw: 180, pitch: 0 } },
    ]);
    assert.deepEqual(marksOf(front, "s")[0]!.fill, [1, 0, 0, 1]);
    assert.deepEqual(marksOf(back, "s")[0]!.fill, [0, 0, 1, 1]);
    // Lit, a face square to the light is brighter than one at a slant.
    const lit = (light: number[]) =>
      marksOf(
        run([
          {
            id: "s",
            use: "Mesh",
            props: { ...sheet, shading: "flat", light, yaw: 0, pitch: 0 },
          },
        ]),
        "s",
      )[0]!.fill![0];
    assert.ok(lit([0, -1, 0]) > lit([2, -1, 0]));
    // Faces keep their colors in the light theme, as an object does.
    assert.equal(marksOf(front, "s")[0]!.trueColor, true);
  });

  void test("depths never rise along the drawing order", () => {
    const f = run([
      {
        id: "ring",
        use: "Mesh",
        props: {
          x: "(1.5 + 0.5 * cos(v)) * cos(u)",
          y: "(1.5 + 0.5 * cos(v)) * sin(u)",
          z: "0.5 * sin(v)",
          u: [0, 6.2832],
          v: [0, 6.2832],
          grid: [24, 8],
          yaw: 20,
          pitch: 40,
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const depths = marksOf(f, "ring").map((m) => m.depth!);
    assert.ok(depths.length > 0);
    for (let i = 1; i < depths.length; i++) {
      assert.ok(depths[i]! <= depths[i - 1]! + 1e-12);
    }
  });

  void test("surfaces by formula are keyed by surface, then cell, and anchored by surface", () => {
    const f = run([
      {
        id: "m",
        use: "Mesh",
        props: {
          surfaces: [
            { key: "a", x: "u", y: "v", z: "0", grid: 2 },
            { key: "b", x: "u", y: "v", z: "1", grid: 2, color: "red" },
          ],
          pitch: 60,
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const keys = new Set(marksOf(f, "m").map((m) => m.key));
    assert.ok(keys.has("m/a/u0v0") && keys.has("m/b/u1v1"));
    const info = f.nodes.get("m")!;
    assert.ok(info.anchors.a !== undefined && info.anchors.b !== undefined);
    assert.equal(info.anchors.a0, undefined);
  });

  void test("crease lines lying on a face draw just after it", () => {
    const f = run([
      {
        id: "m",
        use: "Mesh",
        props: {
          ...CROSS,
          faces: [CROSS.faces[0]],
          lines: [
            {
              key: "crease",
              points: [
                [-1, 0, 0],
                [1, 0, 0],
              ],
            },
          ],
          pitch: 50,
        },
      },
    ]);
    const keys = marksOf(f, "m").map((m) => m.key);
    assert.equal(keys.indexOf("m/crease"), keys.indexOf("m/flat") + 1);
  });

  void test("problems name the face and the prop", () => {
    const bad = (props: Record<string, unknown>) =>
      errors(run([{ id: "m", use: "Mesh", props }])).join("\n");
    assert.match(
      bad({ points: [[0, 0, 0]], faces: [[0, 1, 2]] }),
      /prop "faces.0".*face 0 names point 1, but "points" has 1 \(0 to 0\)/,
    );
    assert.match(
      bad({
        faces: [
          {
            points: [
              [0, 0, 0],
              [1, 0, 0],
            ],
          },
        ],
      }),
      /face 0 has 2 points; a face needs at least 3/,
    );
    assert.match(
      bad({
        ...CUBE,
        faces: [
          { v: [0, 1, 2], key: "a" },
          { v: [0, 2, 3], key: "a" },
        ],
      }),
      /two faces or lines share the key "a"/,
    );
    assert.match(
      bad({ x: "u", y: "v" }),
      /needs all three of "x", "y" and "z"/,
    );
    assert.match(bad({}), /a Mesh needs "faces"/);
    assert.match(bad({ x: "u", y: "v", z: "w" }), /reads "w"/);
  });
});

void suite("space", () => {
  /** A ball and a dot behind it, both drawn about the same origin. */
  const nodes = (space: string | undefined): SceneNode[] => [
    {
      id: "ball",
      use: "Mesh",
      ...(space === undefined ? {} : { space }),
      props: {
        x: "sin(v) * cos(u)",
        y: "sin(v) * sin(u)",
        z: "cos(v)",
        u: [0, 6.2832],
        v: [0, 3.1416],
        grid: [12, 6],
        yaw: 0,
        pitch: 0,
      },
    },
    {
      id: "dots",
      use: "Points",
      ...(space === undefined ? {} : { space }),
      props: { n: 2, x: "0", y: "i == 0 ? 3 : -3", z: "0", yaw: 0, pitch: 0 },
    },
  ];

  void test("nodes of one space are drawn by depth together: the dot behind the ball goes beneath it, the one in front over it", () => {
    const f = run(nodes("world"));
    assert.deepEqual(errors(f), []);
    const at = (key: string) => f.marks.findIndex((m) => m.key === key);
    const ball = f.marks
      .map((m, i) => (m.node === "ball" ? i : -1))
      .filter((i) => i >= 0);
    // p0 is at y = 3, behind the ball; p1 at y = -3, in front.
    assert.ok(at("dots/p0") < Math.min(...ball));
    assert.ok(at("dots/p1") > Math.max(...ball));
  });

  void test("without a space, a later node draws over an earlier one", () => {
    const f = run(nodes(undefined));
    const lastBall = Math.max(
      ...f.marks.map((m, i) => (m.node === "ball" ? i : -1)),
    );
    assert.ok(f.marks.findIndex((m) => m.key === "dots/p0") > lastBall);
  });

  void test("merging keeps each node's own order, and puts what has no depth on top", () => {
    const mark = (key: string, depth?: number) =>
      ({ key, ...(depth === undefined ? {} : { depth }) }) as unknown as Mark;
    const merged = mergeByDepth([
      [mark("a1", 5), mark("a2", 1), mark("label")],
      [mark("b1", 3), mark("b2", 4)],
    ]).map((m) => m.key);
    // b2 is farther than b1 but stays after it.
    assert.deepEqual(merged, ["a1", "b1", "b2", "a2", "label"]);
  });

  void test("merging ties depths equal but for a float's last bit to the earlier list", () => {
    const mark = (key: string, depth: number) =>
      ({ key, depth }) as unknown as Mark;
    // 0.1 + 0.2 is a bit above 0.3, by a bit a machine's Math.sin can
    // turn either way (#168): a tie, which the earlier list wins.
    const keys = (lists: Mark[][]) => mergeByDepth(lists).map((m) => m.key);
    assert.deepEqual(keys([[mark("a", 0.3)], [mark("b", 0.1 + 0.2)]]), [
      "a",
      "b",
    ]);
    assert.deepEqual(keys([[mark("b", 0.1 + 0.2)], [mark("a", 0.3)]]), [
      "b",
      "a",
    ]);
  });
});
