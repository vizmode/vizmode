import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** The corners of a connector's drawn shaft, in scene space. */
function shaft(f: Frame, id: string): Vec[] {
  const m = f.marks.find((x) => x.key === `${id}/arrow/shaft`)!;
  const pts = m.path[0]!.pts;
  const out: Vec[] = [[pts[0]!, pts[1]!]];
  for (let i = 2; i + 5 < pts.length; i += 6) {
    out.push([pts[i + 4]!, pts[i + 5]!]);
  }
  return out;
}

function through(points: readonly Vec[], b: Box): boolean {
  for (let i = 1; i < points.length; i++) {
    const [a, c] = [points[i - 1]!, points[i]!];
    for (let k = 0; k <= 200; k++) {
      const x = a[0] + ((c[0] - a[0]) * k) / 200;
      const y = a[1] + ((c[1] - a[1]) * k) / 200;
      if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) {
        return true;
      }
    }
  }
  return false;
}

const row: SceneNode[] = [
  { id: "vfs", use: "Box", props: { label: "VFS", width: 2 } },
  { id: "net", use: "Box", props: { label: "network", width: 2 } },
  { id: "drv", use: "Box", props: { label: "drivers", width: 2 } },
  {
    id: "row",
    use: "Row",
    props: { items: ["vfs", "net", "drv"], gap: 1 },
    place: { at: "center" },
  },
];

void suite("automatic Connector routes go around what is in the way", () => {
  void test("a connector along a row goes around the box between its ends", () => {
    const f = run([
      ...row,
      { id: "c", use: "Connector", props: { from: "vfs", to: "drv" } },
      { id: "d", use: "Connector", props: { from: "vfs", to: "net" } },
    ]);
    assert.deepEqual(errors(f), []);
    const net = f.nodes.get("net")!.box;
    assert.ok(!through(shaft(f, "c"), net), JSON.stringify(shaft(f, "c")));
    // Above the row: out of the top of one end and into the other's.
    assert.ok(shaft(f, "c").every(([, y]) => y >= net.y1 - 1e-6));
    // Neighbors joined straight stay straight.
    assert.equal(shaft(f, "d").length, 2);
    assert.deepEqual(
      f.issues.filter((i) => i.node === "c" || i.node === "d"),
      [],
    );
  });

  void test("a route asked for by name is kept, and the crossing is warned of", () => {
    const f = run([
      ...row,
      {
        id: "c",
        use: "Connector",
        props: { from: "vfs", to: "drv", route: "straight" },
      },
    ]);
    const net = f.nodes.get("net")!.box;
    assert.ok(through(shaft(f, "c"), net));
    assert.ok(
      f.issues.some(
        (i) =>
          i.node === "c" &&
          i.message ===
            'its line runs through "net", which it does not join; route it around ("route": "above", "below", "left" or "right", with "around": ["net"]), or move one of them',
      ),
      f.issues.map(formatIssue).join("\n"),
    );
  });

  void test("a shape that holds both ends is not in the way", () => {
    const f = run([
      ...row,
      {
        id: "frame",
        use: "Box",
        props: { width: 11, height: 3 },
        place: { center: [0, 0] },
        z: -1,
      },
      { id: "c", use: "Connector", props: { from: "vfs", to: "net" } },
    ]);
    assert.equal(shaft(f, "c").length, 2);
    assert.deepEqual(
      f.issues.filter((i) => i.node === "c").map(formatIssue),
      [],
    );
  });
});

void suite("a route that holds while nothing comes across it (#232)", () => {
  const box = (
    id: string,
    center: Vec,
    extra: Record<string, unknown> = {},
  ): SceneNode => ({
    id,
    use: "Box",
    props: { label: id, width: 2, ...extra },
    place: { center },
  });
  /** Client and server level, a tall queue above, a store below. */
  const scene = (queue: Vec, more: SceneNode[] = []): SceneNode[] => [
    box("client", [-5, -1.5]),
    box("server", [5, -1.5]),
    box("queue", queue, { width: 2.2, height: 3.4 }),
    box("store", [0, -3.4]),
    ...more,
    { id: "push", use: "Connector", props: { from: "client", to: "server" } },
  ];
  const length = (points: readonly Vec[]) =>
    points
      .slice(1)
      .reduce(
        (sum, q, i) =>
          sum + Math.hypot(q[0] - points[i]![0], q[1] - points[i]![1]),
        0,
      );

  void test("a box moved onto a straight run sends it the short way round, not over the top of the frame", () => {
    const clear = run(scene([0, 1.6]));
    assert.deepEqual(errors(clear), []);
    assert.equal(shaft(clear, "push").length, 2, "straight at first");
    const moved = run(scene([0, 0]));
    const r = shaft(moved, "push");
    // Under the queue and over the store, not round the queue's top.
    assert.ok(
      r.every(([, y]) => y <= -0.9),
      JSON.stringify(r),
    );
    assert.ok(length(r) < 12, `${length(r)} long`);
    assert.ok(!through(r, { x0: -1.1, y0: -1.7, x1: 1.1, y1: 1.7 }));
    assert.ok(!through(r, { x0: -1, y0: -3.9, x1: 1, y1: -2.9 }));
    assert.deepEqual(
      moved.issues.filter((i) => i.node === "push").map(formatIssue),
      [],
    );
  });

  void test("a box that moves or goes without crossing the route leaves it as it is", () => {
    const base = shaft(run(scene([0, 0], [box("far", [-4, 2.8])])), "push");
    const moved = shaft(run(scene([0, 0], [box("far", [4, 2.8])])), "push");
    const gone = shaft(run(scene([0, 0])), "push");
    assert.deepEqual(moved, base);
    assert.deepEqual(gone, base);
  });

  void test("no way round that runs long is taken: the straight run stays, and the check says what is in the way", () => {
    // A wide box under the queue leaves only the way over its top, far
    // longer than the way between the ends.
    const f = run(
      scene([0, 0], [box("deep", [0, -2.6], { width: 9, height: 1.2 })]),
    );
    const r = shaft(f, "push");
    assert.equal(r.length, 2, JSON.stringify(r));
    assert.ok(
      f.issues.some(
        (i) => i.node === "push" && /runs through "queue"/.test(i.message),
      ),
    );
  });

  void test("the check warns of a route much longer than its ends' distance, naming the connector and its route", () => {
    const f = run([
      box("a", [-1.5, -1]),
      box("b", [1.5, -1]),
      box("wall", [0, 1], { width: 1, height: 3 }),
      {
        id: "k",
        use: "Connector",
        props: { from: "a", to: "b", route: "above", around: ["wall"] },
      },
    ]);
    const long = f.issues.filter((i) => i.node === "k" && i.prop === "route");
    assert.equal(long.length, 1, f.issues.map(formatIssue).join("\n"));
    assert.match(
      long[0]!.message,
      /^its route "above" runs [\d.]+ long to join ends [\d.]+ apart, round the far side of what lies between them; give "route" the nearer side, or move what is in its way$/,
    );
    assert.equal(long[0]!.severity, "warning");
  });

  void test("a route of ordinary length draws no such warning", () => {
    const f = run(scene([0, 0]));
    assert.ok(!f.issues.some((i) => i.prop === "route"));
  });
});
