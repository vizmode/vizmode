/**
 * Where Connectors meet what they join (#180). An end touches ink: the
 * shapes a node paints, not the room its bounds hold around them, and a
 * keyed part's own shapes; a word by the line it stands on. A route
 * keeps clear of what is painted, so it may pass through a node's empty
 * room but never through its drawing. Connectors that leave or enter one
 * side of a node spread along it, in an order in which none crosses
 * another, and their labels keep an em clear of each other's lines; one
 * alone leaves where it always did.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { inkBoxes } from "../src/lint.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { slotsOn } from "../src/spread.ts";
import { STANDARD_COMPONENTS, circle, group, rect, text } from "../src/std.ts";

const shaper = await testShaper();

/** A disc of radius 0.45 high and right in bounds 3 across. */
const Lamp = component({
  props: z.object({}),
  render: () => [circle(0.45, { key: "bulb", at: [0.6, 0.7], fill: "gold" })],
  bounds: () => [-1.5, -1.5, 1.5, 1.5],
}) as Component;

/** A word low and left in bounds 3 across. */
const Tag = component({
  props: z.object({}),
  render: () => [
    text("tag", {
      key: "t",
      size: 0.4,
      at: [-0.6, -0.6],
      align: "center",
      valign: "middle",
    }),
  ],
  bounds: () => [-1.5, -1.5, 1.5, 1.5],
}) as Component;

/** A small disc at the bottom of bounds 3 tall. */
const Low = component({
  props: z.object({}),
  render: () => [circle(0.25, { key: "dot", at: [0, -1.2], fill: "teal" })],
  bounds: () => [-1.5, -1.5, 1.5, 1.5],
}) as Component;

/** A board with a chip on it, and a ring around the chip drawn unseen. */
const Board = component({
  props: z.object({}),
  render: () => [
    rect(6, 3, { key: "pcb", fill: "#1e3a2a", stroke: null }),
    group({ key: "cpu" }, [
      circle(0.4, { key: "die", at: [-1.6, 0.5], fill: "teal" }),
      circle(0.9, { key: "keepout", at: [-1.6, 0.5], opacity: 0 }),
    ]),
    rect(0.6, 0.6, { key: "io", at: [2.2, 0.9], fill: "orange" }),
  ],
  bounds: () => [-3.5, -2, 3.5, 2],
}) as Component;

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Lamp", Lamp],
  ["Tag", Tag],
  ["Low", Low],
  ["Board", Board],
]);

function run(nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "s", nodes, params: {}, camera: {} },
    library,
    shaper,
  );
}

function issues(f: Frame): string[] {
  return f.issues.map(formatIssue);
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

function anchor(f: Frame, id: string, name: string): Vec {
  return f.nodes.get(id)!.anchors[name]!;
}

function near(actual: number, expected: number, within = 0.01): void {
  assert.ok(
    Math.abs(actual - expected) <= within,
    `${actual} is not within ${within} of ${expected}`,
  );
}

function box(x: number, y: number, label: string): SceneNode {
  return {
    id: label,
    use: "Box",
    props: { label },
    place: { center: [x, y] },
  };
}

/** Whether two segments cross, at a point inside both. */
function cross(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const side = (p: Vec, q: Vec, r: Vec) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return (
    side(a, b, c) * side(a, b, d) < -1e-9 &&
    side(c, d, a) * side(c, d, b) < -1e-9
  );
}

function crossing(p: readonly Vec[], q: readonly Vec[]): boolean {
  for (let i = 1; i < p.length; i++) {
    for (let j = 1; j < q.length; j++) {
      if (cross(p[i - 1]!, p[i]!, q[j - 1]!, q[j]!)) {
        return true;
      }
    }
  }
  return false;
}

/** How near a polyline comes to a box, 0 when it enters it. */
function gapTo(route: readonly Vec[], b: Box): number {
  let best = Infinity;
  for (let i = 1; i < route.length; i++) {
    const [a, c] = [route[i - 1]!, route[i]!];
    for (let k = 0; k <= 400; k++) {
      const x = a[0] + ((c[0] - a[0]) * k) / 400;
      const y = a[1] + ((c[1] - a[1]) * k) / 400;
      const dx = Math.max(b.x0 - x, 0, x - b.x1);
      const dy = Math.max(b.y0 - y, 0, y - b.y1);
      best = Math.min(best, Math.hypot(dx, dy));
    }
  }
  return best;
}

void suite("a connector's end touches what is painted", () => {
  void test("a node padded by its bounds is met at its drawing, not its bounds", () => {
    const f = run([
      { id: "lamp", use: "Lamp", place: { center: [-5, 2] } },
      box(1, 2, "switch"),
      { id: "c", use: "Connector", props: { from: "switch", to: "lamp" } },
      { id: "d", use: "Connector", props: { from: "lamp", to: "switch" } },
    ]);
    assert.deepEqual(issues(f), []);
    // The disc's middle is at -4.4, 2.7, radius 0.45; its bounds' edge
    // at -3.5. The end lies on the disc, the gap of 0.1 off it.
    for (const [id, end] of [
      ["c", "to"],
      ["d", "from"],
    ] as const) {
      const [x, y] = anchor(f, id, end);
      near(Math.hypot(x + 4.4, y - 2.7), 0.45, 0.02);
    }
    const line = shaft(f, "c");
    const [x, y] = line.at(-1)!;
    // The drawn line stops its gap short of the disc.
    assert.ok(Math.hypot(x + 4.4, y - 2.7) < 0.45 + 0.1 + 0.25);
  });

  void test("a word is met by the line it stands on", () => {
    const f = run([
      { id: "tag", use: "Tag", place: { center: [5, 0] } },
      box(5, 3, "src"),
      { id: "c", use: "Connector", props: { from: "src", to: "tag" } },
    ]);
    assert.deepEqual(issues(f), []);
    const [x, y] = anchor(f, "c", "to");
    // The word stands at 4.4, -0.6, its line 0.4 tall: met at its top,
    // over the word, not at the top of its bounds, 1.5.
    assert.ok(x > 4.1 && x < 4.7, `${x}`);
    assert.ok(y > -0.5 && y < -0.25, `${y}`);
  });

  void test("light that spills and room held by bounds are never met", () => {
    const f = run([
      { id: "sun", use: "Sun", props: { r: 1 }, place: { center: [-4, 0] } },
      { id: "dot", use: "Dot", place: { center: [3, 0] } },
      { id: "ray", use: "Connector", props: { from: "sun", to: "dot" } },
    ]);
    near(anchor(f, "ray", "from")[0], -3, 0.02);
  });

  void test("a line of text is met at its line box, advances and all", () => {
    // Its letters' outlines stop short of their advances, a dot's most of
    // all; the line box is the text's layout box.
    const f = run([
      box(-4, 0, "a"),
      {
        id: "more",
        use: "Text",
        props: { text: "· · ·" },
        place: { center: [0, 0] },
      },
      box(4, 0, "b"),
      { id: "in", use: "Connector", props: { from: "a", to: "more" } },
      { id: "out", use: "Connector", props: { from: "more", to: "b" } },
    ]);
    const line = f.nodes.get("more")!.box;
    near(anchor(f, "in", "to")[0], line.x0, 1e-6);
    near(anchor(f, "out", "from")[0], line.x1, 1e-6);
  });

  void test("a keyed part is met at what it paints, not a part of it drawn unseen", () => {
    const f = run([
      { id: "m", use: "Board", place: { center: [0, 0] } },
      box(-1.6, 3.6, "disk"),
      { id: "c", use: "Connector", props: { from: "disk", to: "m.cpu" } },
    ]);
    assert.deepEqual(issues(f), []);
    const [x, y] = anchor(f, "c", "to");
    // The die's top, not the unseen keep-out ring's at 1.4.
    near(x, -1.6, 0.02);
    near(y, 0.9, 0.02);
  });

  void test("a part level with the other end's edge is met across it, with a head", () => {
    const f = run([
      { id: "m1", use: "Board", place: { center: [-3.6, 0.5] } },
      { id: "m2", use: "Board", place: { center: [3.8, 0.5] } },
      { id: "c", use: "Connector", props: { from: "m1.io", to: "m2.die" } },
    ]);
    assert.deepEqual(issues(f), []);
    // The chip's top is level with the middle of "io": the route runs
    // across in the band they share and ends on the die, not along the
    // top of its box with a last leg of no length.
    const line = shaft(f, "c");
    assert.equal(line.length, 2);
    const [x, y] = anchor(f, "c", "to");
    near(Math.hypot(x - 2.2, y - 1), 0.4, 0.02);
    // Its head is drawn, not folded to a point on a leg of no length.
    const head = inkBoxes(f.marks.filter((m) => m.key === "c/arrow/head")).get(
      "c",
    )!;
    assert.ok(head.x1 - head.x0 > 0.1, JSON.stringify(head));
  });
});

void suite("a route keeps clear of what is painted, not of room", () => {
  void test("a route runs through a node's empty room, but around its drawing", () => {
    const f = run([
      box(-5, 0.6, "a"),
      { id: "low", use: "Low", place: { center: [0, 0] } },
      box(5, 0.6, "b"),
      { id: "c", use: "Connector", props: { from: "a", to: "b" } },
      {
        id: "d",
        use: "Connector",
        props: { from: "a", to: "b", route: "above", around: ["low"] },
      },
    ]);
    assert.deepEqual(issues(f), []);
    // Straight across, through the room the bounds hold above the dot.
    assert.equal(shaft(f, "c").length, 2);
    // Around "low" and its ends: clear of the boxes' tops, near 1.1, by
    // the usual 0.45, not of its bounds' top at 1.5.
    const top = Math.max(...shaft(f, "d").map(([, y]) => y));
    assert.ok(top > 1.1 + 0.4 && top < 1.5 + 0.45 - 0.3, `${top}`);
  });
});

void suite("connectors that share a side spread along it", () => {
  const hub: SceneNode[] = [
    box(-5, 0.3, "hub"),
    box(-1, 2.8, "auth"),
    box(2.5, 3.2, "users"),
    box(0.5, -2.3, "orders"),
    box(4.5, -1.8, "billing"),
  ];
  const fan = (to: string, label: string): SceneNode => ({
    id: `to-${to}`,
    use: "Connector",
    props: { from: "hub", to, label },
  });
  const four = [
    fan("auth", "login"),
    fan("users", "profile"),
    fan("orders", "cart"),
    fan("billing", "charge"),
  ];

  void test("four out of one side leave from four places, cross none, and their labels keep clear", () => {
    const f = run([...hub, ...four]);
    assert.deepEqual(issues(f), []);
    const routes = four.map((c) => shaft(f, c.id));
    const hubBox = f.nodes.get("hub")!.box;
    // Each leaves the hub's right side at the middle of its quarter,
    // the one that turns up furthest out highest.
    const ys = routes.map((r) => r[0]![1]);
    const h = hubBox.y1 - hubBox.y0;
    const at = (i: number) => hubBox.y0 + ((i + 0.5) * h) / 4;
    near(ys[0]!, at(3));
    near(ys[1]!, at(2));
    near(ys[3]!, at(1));
    near(ys[2]!, at(0));
    for (const r of routes) {
      near(r[0]![0], hubBox.x1 + 0.1, 0.02);
    }
    for (let i = 0; i < routes.length; i++) {
      for (let j = i + 1; j < routes.length; j++) {
        assert.ok(!crossing(routes[i]!, routes[j]!), `${i} crosses ${j}`);
      }
    }
    // Each label is an em, its size, clear of every other line.
    const labels = inkBoxes(f.marks.filter((m) => m.key.includes("/label")));
    for (const [i, c] of four.entries()) {
      const label = labels.get(c.id)!;
      for (const [j, r] of routes.entries()) {
        if (j !== i) {
          assert.ok(
            gapTo(r, label) >= 0.3 - 0.02,
            `${c.id}'s label comes ${gapTo(r, label)} from ${four[j]!.id}`,
          );
        }
      }
    }
  });

  void test("on main they all left one point, in one channel", () => {
    // The same fan, each connector drawn alone: each leaves the middle
    // of the hub's right side, as all four did together before.
    const hubBox = run(hub).nodes.get("hub")!.box;
    for (const c of four) {
      const f = run([...hub, c]);
      near(shaft(f, c.id)[0]![1], (hubBox.y0 + hubBox.y1) / 2);
    }
  });

  void test("into one side too", () => {
    const into = four.map((c) => ({
      ...c,
      props: { from: (c.props as { to: string }).to, to: "hub" },
    }));
    // Mirrored: the hub on the right.
    const nodes = hub.map((n) => ({
      ...n,
      place: {
        center: [
          -(n.place as { center: Vec }).center[0],
          (n.place as { center: Vec }).center[1],
        ] as Vec,
      },
    }));
    const f = run([...nodes, ...into]);
    assert.deepEqual(issues(f), []);
    const routes = into.map((c) => shaft(f, c.id));
    const ends = routes.map((r) => r.at(-1)![1]);
    assert.equal(new Set(ends.map((y) => y.toFixed(3))).size, 4);
    for (let i = 0; i < routes.length; i++) {
      for (let j = i + 1; j < routes.length; j++) {
        assert.ok(!crossing(routes[i]!, routes[j]!), `${i} crosses ${j}`);
      }
    }
  });

  void test("connectors already apart on a side keep their places", () => {
    const nodes: SceneNode[] = [
      {
        id: "tall",
        use: "Box",
        props: { label: "tall", height: 2.4 },
        place: { center: [-4, 0] },
      },
      box(3, 0.8, "up"),
      box(3, -0.8, "down"),
    ];
    const cs = ["up", "down"].map((to): SceneNode => ({
      id: `c-${to}`,
      use: "Connector",
      props: { from: "tall", to },
    }));
    const both = run([...nodes, ...cs]);
    for (const c of cs) {
      const alone = run([...nodes, c]);
      assert.deepEqual(shaft(both, c.id), shaft(alone, c.id));
      assert.equal(shaft(both, c.id).length, 2);
    }
  });

  void test("a peer whose end is placed later is seen all the same", () => {
    const f = run([
      ...hub.slice(0, 2),
      {
        id: "late",
        use: "Box",
        props: { label: "late" },
        place: { beside: "auth", side: "right", gap: 2.5 },
      },
      fan("auth", "a"),
      fan("late", "b"),
    ]);
    assert.deepEqual(issues(f), []);
    const a = shaft(f, "to-auth");
    const b = shaft(f, "to-late");
    assert.ok(
      Math.abs(a[0]![1] - b[0]![1]) > 0.2 ||
        Math.abs(a[0]![0] - b[0]![0]) > 0.2,
    );
    assert.ok(!crossing(a, b));
  });

  void test("slanted lines into one point keep it, fanning out at their own angles", () => {
    const sources = [box(-5, 2.4, "p"), box(-5, 0.8, "q"), box(-5, -0.8, "r")];
    const rays = ["p", "q", "r"].map((from): SceneNode => ({
      id: `ray-${from}`,
      use: "Connector",
      props: { from, to: "dot", route: "straight" },
    }));
    const dot: SceneNode = {
      id: "dot",
      use: "Dot",
      place: { center: [0, 0.8] },
    };
    const all = run([...sources, dot, ...rays]);
    for (const r of rays) {
      assert.deepEqual(
        shaft(all, r.id),
        shaft(run([...sources, dot, r]), r.id),
      );
    }
  });

  void test("a request and its reply between the same two run side by side", () => {
    const f = run([
      box(-3, 0, "client"),
      box(3, 0, "server"),
      { id: "req", use: "Connector", props: { from: "client", to: "server" } },
      { id: "res", use: "Connector", props: { from: "server", to: "client" } },
    ]);
    assert.deepEqual(issues(f), []);
    const req = shaft(f, "req");
    const res = shaft(f, "res");
    // Each straight, level, and apart: before, one lay on the other.
    assert.equal(req.length, 2);
    assert.equal(res.length, 2);
    near(req[0]![1], req[1]![1]);
    near(res[0]![1], res[1]![1]);
    assert.ok(Math.abs(req[0]![1] - res[0]![1]) >= 0.3 - 1e-6);
  });
});

void suite("the order along a side", () => {
  const side: Box = { x0: 0, y0: 0, x1: 2, y1: 1 };
  void test("turning one way, the one turning further out goes nearer the far end", () => {
    // Out of the top, both turning right: the one going higher first.
    const slots = slotsOn(side, "top", [
      {
        id: "near",
        route: [
          [1, 1],
          [1, 2],
          [5, 2],
        ],
      },
      {
        id: "far",
        route: [
          [1, 1],
          [1, 4],
          [5, 4],
        ],
      },
      {
        id: "left",
        route: [
          [1, 1],
          [1, 3],
          [-4, 3],
        ],
      },
      {
        id: "up",
        route: [
          [1, 1],
          [1, 5],
        ],
      },
    ])!;
    const order = [...slots].sort((p, q) => p[1] - q[1]).map(([id]) => id);
    assert.deepEqual(order, ["left", "up", "far", "near"]);
    assert.deepEqual(
      [...slots.values()].sort((p, q) => p - q),
      [0.25, 0.75, 1.25, 1.75],
    );
  });

  void test("places already apart and in order are kept", () => {
    const slots = slotsOn(side, "top", [
      {
        id: "a",
        route: [
          [0.4, 1],
          [0.4, 3],
        ],
      },
      {
        id: "b",
        route: [
          [1.6, 1],
          [1.6, 3],
        ],
      },
    ])!;
    assert.equal(slots.get("a"), 0.4);
    assert.equal(slots.get("b"), 1.6);
  });

  void test("one alone is no spread", () => {
    assert.equal(
      slotsOn(side, "top", [
        {
          id: "a",
          route: [
            [1, 1],
            [1, 3],
          ],
        },
      ]),
      undefined,
    );
  });
});
