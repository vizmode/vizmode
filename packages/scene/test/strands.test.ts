import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { route } from "../src/belt.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { formatIssue, stopColor } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import type { Stroke } from "../src/strands.ts";
import { crossings, cut, intersect } from "../src/strands.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], lint = false): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, { lint });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function issues(f: Frame): string[] {
  return f.issues.map(formatIssue);
}

function mark(f: Frame, key: string): Mark {
  return f.marks.find((m) => m.key === key)!;
}

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const near = (a: Vec, b: Vec) =>
  Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/** The length of a path of straight segments, as a mark holds it. */
function lengthOf(path: Path): number {
  let total = 0;
  for (const s of path) {
    for (let i = 2; i + 5 < s.pts.length; i += 6) {
      total += Math.hypot(
        s.pts[i + 4]! - s.pts[i - 2]!,
        s.pts[i + 5]! - s.pts[i - 1]!,
      );
    }
  }
  return total;
}

const line = (a: Vec, b: Vec, h = 0, width = 0.1): Stroke => ({
  points: [a, b],
  heights: [h, h],
  width,
  closed: false,
});
// The bowline report's crossing: the end passes over the standing
// part at (0, 2.75), control point 2 of the one and point 32 of the
// other, which the strict test between points missed.
const standing: Stroke = {
  points: [
    [0, 4],
    [0, 3.5],
    [0, 2.75],
    [0, 2],
    [0, 1.5],
  ],
  heights: [0, 0, 0, 0, 0],
  width: 0.1,
  closed: false,
};
const leading: Vec[] = Array.from({ length: 31 }, (_, i) => [
  -3 + i * 0.07,
  1 + i * 0.05,
]);
const ret: Stroke = {
  points: [...leading, [-0.75, 2.5], [0, 2.75], [0.75, 3], [1.5, 3.25]],
  heights: [...leading.map(() => 0), 1, 1, 1, 1],
  width: 0.1,
  closed: false,
};

void suite("crossings", () => {
  void test("finds where two segments meet, their ends included", () => {
    const hit = intersect([-1, 0], [1, 0], [0, -1], [0, 1])!;
    assert.deepEqual(hit.at, [0, 0]);
    assert.equal(hit.t, 0.5);
    assert.equal(Math.abs(hit.sin), 1);
    assert.equal(intersect([-1, 0], [1, 0], [2, -1], [2, 1]), null);
    assert.equal(intersect([0, 0], [1, 0], [0, 1], [1, 1]), null);
    // Touching at an end, the end itself, exactly.
    const end = intersect([0, 2], [0, 2.75], [-0.75, 2.5], [0.75, 3])!;
    assert.deepEqual([end.at, end.t, end.u], [[0, 2.75], 1, 0.5]);
  });
  void test("a crossing on a point of both strokes is found once, and the lower is cut", () => {
    assert.deepEqual(ret.points[32], [0, 2.75]);
    const { gaps, crossings: found, meets } = crossings([standing, ret], 0.1);
    assert.deepEqual(found, [{ at: [0, 2.75], over: 1, under: 0 }]);
    assert.deepEqual(meets, []);
    assert.deepEqual(gaps[1], []);
    // Around 1.25 along the standing part, where (0, 2.75) lies.
    assert.equal(gaps[0]!.length, 1);
    const g = gaps[0]![0]!;
    assert.ok(Math.abs((g.from + g.to) / 2 - 1.25) < 1e-9);
  });

  void test("a crossing along vertical segments: a point of one on the middle of the other, and a point of one on a point of the other", () => {
    const upright = (h: number): Stroke => ({
      points: [
        [0, -1],
        [0, 0],
        [0, 1],
      ],
      heights: [h, h, h],
      width: 0.1,
      closed: false,
    });
    const bent: Stroke = {
      points: [
        [-1, -0.5],
        [0, 0.5],
        [1, 1.5],
      ],
      heights: [1, 1, 1],
      width: 0.1,
      closed: false,
    };
    const mid = crossings([upright(0), bent], 0.05);
    assert.deepEqual(mid.crossings, [{ at: [0, 0.5], over: 1, under: 0 }]);
    assert.equal(mid.gaps[0]!.length, 1);
    // Both turn at the same point, and the second passes across.
    const zig: Stroke = {
      points: [
        [-1, -1],
        [0, 0],
        [1, 0.2],
      ],
      heights: [0, 0, 0],
      width: 0.1,
      closed: false,
    };
    const both = crossings([upright(1), zig], 0.05);
    assert.deepEqual(both.crossings, [{ at: [0, 0], over: 0, under: 1 }]);
    assert.equal(both.gaps[1]!.length, 1);
  });

  void test("strokes that touch and turn back, or where one ends on the other, meet with no gap", () => {
    const flat = line([-1, 0], [1, 0]);
    const vee: Stroke = {
      points: [
        [-1, 1],
        [0, 0],
        [1, 1],
      ],
      heights: [1, 1, 1],
      width: 0.1,
      closed: false,
    };
    const touch = crossings([flat, vee], 0.05);
    assert.deepEqual(touch.crossings, []);
    assert.deepEqual(touch.gaps, [[], []]);
    assert.deepEqual(
      touch.meets.map((m) => [m.at, m.a, m.b]),
      [[[0, 0], 0, 1]],
    );
    const tee = crossings([flat, line([0, 0], [0, 1])], 0.05);
    assert.deepEqual(tee.crossings, []);
    assert.deepEqual(
      tee.meets.map((m) => m.at),
      [[0, 0]],
    );
    const along = crossings([flat, line([0.5, 0], [2, 0])], 0.05);
    assert.deepEqual(
      along.meets.map((m) => m.at),
      [[0.5, 0]],
    );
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

  void test("the bowline's crossing on shared points is cut, with no warning", () => {
    const f = run(
      [
        {
          id: "b",
          use: "Strands",
          props: {
            strands: [
              {
                key: "rope",
                points: standing.points.map((q) => [q[0], q[1], 0]),
              },
              {
                key: "end",
                points: ret.points.map((q, i) => [q[0], q[1], ret.heights[i]!]),
              },
            ],
          },
        },
      ],
      true,
    );
    assert.deepEqual(issues(f), []);
    assert.equal(mark(f, "b/rope").path.length, 2);
    assert.equal(mark(f, "b/end").path.length, 1);
  });

  void test("strands that touch with no crossing are warned of, naming both and the point", () => {
    const f = run(
      [
        {
          id: "s",
          use: "Strands",
          props: {
            strands: [
              {
                key: "rope",
                points: [
                  [-1, 0],
                  [1, 0],
                ],
              },
              {
                key: "end",
                points: [
                  [0, 2],
                  [0, 0],
                ],
              },
            ],
          },
        },
      ],
      true,
    );
    assert.match(
      issues(f).join("\n"),
      /prop "strands": strands "rope" and "end" meet at \(0, 0\) with no crossing resolved/,
    );
    // A strand left open that comes back to its start is told to close.
    const loop = run(
      [
        {
          id: "s",
          use: "Strands",
          props: {
            strands: [
              {
                key: "square",
                points: [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                  [0, 1],
                  [0, 0],
                ],
              },
            ],
          },
        },
      ],
      true,
    );
    assert.match(
      issues(loop).join("\n"),
      /strand "square" ends where it starts, at \(0, 0\) \(give it "closed": true/,
    );
  });

  // A strand from (0, 0) right 3, then up 1: 4 long.
  const ell = (progress: unknown, extra: object = {}) =>
    run([
      {
        id: "k",
        use: "Strands",
        props: {
          strands: [
            {
              key: "rope",
              points: [
                [0, 0],
                [3, 0],
                [3, 1],
              ],
              progress,
              ...extra,
            },
          ],
        },
      },
    ]);

  void test("progress draws a strand from its start by its length, with its tip and heading as anchors", () => {
    const whole = ell(1).nodes.get("k")!.anchors;
    // The middle, 2 along, is where half the strand ends.
    const half = ell(0.5).nodes.get("k")!.anchors;
    assert.ok(near(half.rope_tip!, whole.rope!));
    assert.ok(near(sub(half.rope_ahead!, half.rope_tip!), [1, 0]));
    // A length, in the strand's own units: 3.5 along is up the bend.
    const up = ell({ length: 3.5 }).nodes.get("k")!.anchors;
    assert.ok(near(sub(up.rope_tip!, whole.rope!), [1, 0.5]));
    assert.ok(near(sub(up.rope_ahead!, up.rope_tip!), [0, 1]));
    assert.equal(whole.rope_tip !== undefined, true);
    assert.equal(ell(undefined).nodes.get("k")!.anchors.rope_tip, undefined);
    // Drawn by length, smoothly round the bend.
    for (const p of [0.1, 0.5, 0.75, 0.9, 1]) {
      const drawn = mark(ell(p), "k/rope").path;
      assert.ok(Math.abs(lengthOf(drawn) - 4 * p) < 1e-9, `progress ${p}`);
    }
    // At 0 nothing is drawn, but the part is still there, in its place.
    const none = ell(0);
    assert.deepEqual(errors(none), []);
    assert.equal(mark(none, "k/rope").path.length, 0);
    assert.deepEqual(none.nodes.get("k")!.box, ell(1).nodes.get("k")!.box);
  });

  void test("a crossing past a strand's tip is not drawn until the strand reaches it", () => {
    const pieces = (progress: number) => {
      const f = run([
        {
          id: "s",
          use: "Strands",
          props: {
            strands: [
              {
                key: "under",
                points: [
                  [0, -1, 0],
                  [0, 1, 0],
                ],
              },
              {
                key: "over",
                points: [
                  [-2, 0, 1],
                  [2, 0, 1],
                ],
                progress,
              },
            ],
          },
        },
      ]);
      assert.equal(f.nodes.get("s")!.anchors.x0 !== undefined, true);
      return mark(f, "s/under").path.length;
    };
    assert.equal(pieces(0.3), 1);
    assert.equal(pieces(0.7), 2);
  });

  void test("colors paint stretches of a strand by share of its length, sharply", () => {
    const f = run([
      {
        id: "k",
        use: "Strands",
        props: {
          strands: [
            {
              key: "rope",
              points: [
                [0, 0],
                [4, 0],
              ],
              colors: [{ from: 0.75, to: 1, color: "yellow" }],
            },
            {
              key: "plain",
              points: [
                [0, 1],
                [4, 1],
              ],
            },
            {
              key: "gold",
              points: [
                [0, 2],
                [4, 2],
              ],
              color: "yellow",
            },
          ],
        },
      },
    ]);
    const rope = mark(f, "k/rope");
    const g = rope.strokeGradient!;
    assert.equal(g.kind, "along");
    const ink = mark(f, "k/plain").stroke!;
    const yellow = mark(f, "k/gold").stroke!;
    assert.deepEqual(stopColor(g.stops, 0.5), ink);
    assert.deepEqual(stopColor(g.stops, 0.7499), ink);
    assert.deepEqual(stopColor(g.stops, 0.7501), yellow);
    assert.deepEqual(stopColor(g.stops, 1), yellow);
    // Drawn partway, the stretch keeps to its place on the strand.
    const half = ell(0.875, { colors: [{ from: 0.75, to: 1, color: "red" }] });
    const h = mark(half, "k/rope").strokeGradient!;
    // 3 of the 3.5 drawn is before the stretch begins.
    assert.notDeepEqual(stopColor(h.stops, 0.85), stopColor(h.stops, 0.87));
    assert.deepEqual(stopColor(h.stops, 0.85), stopColor(h.stops, 0));
  });

  void test("a stretch that runs backward is refused, naming it", () => {
    const f = ell(1, { colors: [{ from: 0.5, to: 0.2, color: "red" }] });
    assert.match(
      errors(f).join("\n"),
      /strands\.0\.colors\.0.*runs from 0\.5 to 0\.2/,
    );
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
