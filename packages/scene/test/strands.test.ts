import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { route } from "../src/belt.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import type { Stroke } from "../src/strands.ts";
import { crossings, cut, intersect } from "../src/strands.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, { lint: false });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function mark(f: Frame, key: string): Mark {
  return f.marks.find((m) => m.key === key)!;
}

const line = (a: Vec, b: Vec, h = 0, width = 0.1): Stroke => ({
  points: [a, b],
  heights: [h, h],
  width,
  closed: false,
});

void suite("crossings", () => {
  void test("finds where two segments cross, strictly inside both", () => {
    const hit = intersect([-1, 0], [1, 0], [0, -1], [0, 1])!;
    assert.deepEqual(hit.at, [0, 0]);
    assert.equal(hit.t, 0.5);
    assert.equal(Math.abs(hit.sin), 1);
    assert.equal(intersect([-1, 0], [1, 0], [2, -1], [2, 1]), null);
    assert.equal(intersect([0, 0], [1, 0], [0, 1], [1, 1]), null);
  });

  void test("cuts the lower stroke either side of the upper one, by its width and the clearance", () => {
    const { gaps, crossings: found } = crossings(
      [line([-2, 0], [2, 0], 1), line([0, -2], [0, 2], 0)],
      0.05,
    );
    assert.deepEqual(gaps[0], []);
    // Half the upper's width, the clearance, and the lower's own round
    // cap, either side of the crossing 2 along it.
    const half = 0.05 + 0.05 + 0.05;
    assert.equal(gaps[1]!.length, 1);
    assert.ok(Math.abs(gaps[1]![0]!.from - (2 - half)) < 1e-9);
    assert.ok(Math.abs(gaps[1]![0]!.to - (2 + half)) < 1e-9);
    assert.deepEqual(found, [{ at: [0, 0], over: 0, under: 1 }]);
  });

  void test("strokes of equal height: the later one passes over", () => {
    const { gaps } = crossings(
      [line([-2, 0], [2, 0]), line([0, -2], [0, 2])],
      0.05,
    );
    assert.equal(gaps[0]!.length, 1);
    assert.deepEqual(gaps[1], []);
  });

  void test("a gap is wider where the strokes cross at a slant", () => {
    const at = (dx: number) =>
      crossings([line([-2, 0], [2, 0], 0), line([-dx, -1], [dx, 1], 1)], 0)
        .gaps[0]![0]!;
    const square = at(0);
    const slant = at(1);
    assert.ok(slant.to - slant.from > square.to - square.from);
  });

  void test("an open stroke cut in two keeps its own ends", () => {
    const runs = cut(
      [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
      false,
      [{ from: 0.9, to: 1.1 }],
    );
    assert.deepEqual(runs, [
      [
        [0, 0],
        [0.9, 0],
      ],
      [
        [1.1, 0],
        [2, 0],
      ],
    ]);
  });

  void test("a closed stroke's gap can wrap past its start, and the runs left join up across it", () => {
    // A unit square loop starting at (0, 0), crossed near its start.
    const loop: Stroke = {
      points: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      heights: [0, 0, 0, 0],
      width: 0.02,
      closed: true,
    };
    const over = line([0.05, -1], [0.05, 2], 1, 0.02);
    const { gaps } = crossings([loop, over], 0.01);
    // It crosses the bottom near the start and the top near the end.
    assert.equal(gaps[0]!.length, 2);
    const runs = cut(loop.points, true, gaps[0]!);
    assert.equal(runs.length, 2);
    for (const r of runs) {
      assert.ok(r.length >= 2);
    }
  });
});

void suite("Strands", () => {
  void test("a trefoil drawn flat has three crossings, each with one strand broken", () => {
    const f = run([
      {
        id: "k",
        use: "Strands",
        props: {
          strands: [
            {
              key: "knot",
              x: "sin(t) + 2 * sin(2 * t)",
              y: "cos(t) - 2 * cos(2 * t)",
              z: "-sin(3 * t)",
              t: [0, 6.2832],
              closed: true,
            },
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("k")!;
    assert.ok(info.anchors.x2 !== undefined && info.anchors.x3 === undefined);
    // One closed loop broken at three places runs in three pieces.
    assert.equal(mark(f, "k/knot").path.length, 3);
  });

  void test("in 3D the nearer strand passes over, so turning the view swaps a crossing", () => {
    // a runs level at z = 1, half a unit back; b climbs from near and
    // high to far and low, passing z = 1 at y = 0. On screen they cross
    // there: from the front b is nearer and a is cut, from behind a is
    // nearer and b is.
    const strands = [
      {
        key: "a",
        points: [
          [-1, 0.5, 1],
          [1, 0.5, 1],
        ],
      },
      {
        key: "b",
        points: [
          [0, -1, 2],
          [0, 1, 0],
        ],
      },
    ];
    const pieces = (yaw: number) => {
      const f = run([
        { id: "s", use: "Strands", props: { strands, yaw, pitch: 0 } },
      ]);
      return [mark(f, "s/a").path.length, mark(f, "s/b").path.length];
    };
    assert.deepEqual(pieces(0), [2, 1]);
    assert.deepEqual(pieces(180), [1, 2]);
  });

  void test("problems name the strand and the prop", () => {
    const f = run([
      {
        id: "s",
        use: "Strands",
        props: {
          strands: [
            { x: "t" },
            {
              points: [
                [0, 0],
                [1, 1],
              ],
              key: "a",
            },
          ],
        },
      },
    ]);
    assert.match(errors(f).join("\n"), /needs both "x" and "y" in t/);
  });
});

void suite("Belt", () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

  void test("an open belt runs on lines tangent to both pulleys", () => {
    const pulleys = [
      { at: [0, 0] as Vec, r: 1 },
      { at: [4, 1] as Vec, r: 0.5 },
    ];
    const r = route(pulleys, false);
    assert.deepEqual(r.senses, [1, 1]);
    for (const [a, b] of r.spans) {
      const dir = [b[0] - a[0], b[1] - a[1]];
      for (const [p, q] of [
        [
          a,
          pulleys.find((x) =>
            near(Math.hypot(a[0] - x.at[0], a[1] - x.at[1]), x.r),
          )!,
        ],
        [
          b,
          pulleys.find((x) =>
            near(Math.hypot(b[0] - x.at[0], b[1] - x.at[1]), x.r),
          )!,
        ],
      ] as const) {
        // On the rim, and the span square to the radius there.
        const radius = [p[0] - q.at[0], p[1] - q.at[1]];
        assert.ok(near(radius[0]! * dir[0]! + radius[1]! * dir[1]!, 0));
      }
    }
  });

  void test("a crossed belt turns the second pulley the other way and passes over itself", () => {
    const f = run([
      {
        id: "b",
        use: "Belt",
        props: {
          pulleys: [
            { at: [-1.5, 0], r: 0.8 },
            { at: [1.5, 0], r: 0.4 },
          ],
          crossed: true,
          turn: 0.25,
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(
      route(
        [
          { at: [-1.5, 0], r: 0.8 },
          { at: [1.5, 0], r: 0.4 },
        ],
        true,
      ).senses,
      [1, -1],
    );
    // The loop is broken once, where its lower stretch passes beneath,
    // so it is drawn as one run with its ends apart.
    const belt = mark(f, "b/belt").path;
    assert.equal(belt.length, 1);
    const pts = belt[0]!.pts;
    assert.ok(Math.hypot(pts[0]! - pts.at(-2)!, pts[1]! - pts.at(-1)!) > 0.05);
  });

  void test("pulleys turn as far as the belt moves across their rims", () => {
    const spokes = (turn: number) => {
      const f = run([
        {
          id: "b",
          use: "Belt",
          props: {
            pulleys: [
              { at: [-1.5, 0], r: 1, key: "big" },
              { at: [1.5, 0], r: 0.5, key: "small" },
            ],
            turn,
            spokes: 1,
          },
        },
      ]);
      const end = (key: string) => {
        const sub = mark(f, key).path[0]!.pts;
        return Math.atan2(sub.at(-1)!, sub.at(-2)!);
      };
      return [end("b/big/spokes"), end("b/small/spokes")];
    };
    const [big, small] = spokes(1 / 8);
    // An eighth of a turn on the big pulley is a quarter on the small.
    assert.ok(near(big!, Math.PI / 4));
    assert.ok(near(small!, Math.PI / 2));
  });

  void test("pulleys too close for the belt are refused, naming them", () => {
    const f = run([
      {
        id: "b",
        use: "Belt",
        props: {
          pulleys: [
            { at: [0, 0], r: 1 },
            { at: [1.2, 0], r: 0.5 },
          ],
          crossed: true,
        },
      },
    ]);
    assert.match(
      errors(f).join("\n"),
      /pulleys 0 and 1 are too close for the belt to run between them/,
    );
  });
});
