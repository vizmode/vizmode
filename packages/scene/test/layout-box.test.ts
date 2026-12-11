/**
 * One layout box (#194): every relation, a size, a fit, a layout's room
 * for its items and a Connector's route go by a node's layout box, its
 * bounds() when its component declares them, else the box of what it
 * draws. "width" makes that box exactly as wide, centered where it is
 * placed, and says so when a fit around it shrinks it. "rotate" turns a
 * node about the center of its layout box, or about the point "origin"
 * or "on" puts, and a width sizes the node itself, not the box around
 * it turned. Light that spills past a drawing, a sun's corona, is drawn
 * but in no box: the Sun's layout box is its disc.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { boxHeight, boxWidth } from "../src/geometry.ts";
import { inkBoxes } from "../src/lint.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, group, line, rect } from "../src/std.ts";

const shaper = await testShaper();

/**
 * A truss, as "bridge truss" drew one: a deck 10 wide whose load arrow,
 * above it, shows only when "load" is 1, and a pin below its left end.
 * Without bounds, its box holds the arrow while it is unseen.
 */
const Truss = component({
  props: z.object({ load: z.number().default(0) }),
  render: (p) => [
    line([-5, 0], [5, 0], { key: "deck", width: 0.08 }),
    line([-5, 1.6], [5, 1.6], { key: "chord", width: 0.08 }),
    group({ key: "load", opacity: p.load }, [
      line([1, 2.8], [1, 1.7], { width: 0.06 }),
    ]),
    circle(0.15, { key: "pin", at: [-5, -0.15] }),
  ],
}) as Component;

/** A drawing 2 wide inside bounds() 4 wide, off its own 0,0. */
const Framed = component({
  props: z.object({}),
  render: () => rect(2, 1, { key: "body", at: [1, 0] }),
  anchors: () => ({ tip: [2, 0] }),
  bounds: () => [-1, -1, 3, 1],
}) as Component;

/** A drawing with a glow of its own past it, and no bounds(). */
const Lamp = component({
  props: z.object({}),
  render: () => [
    circle(2, { key: "pool", fill: "yellow", stroke: null, spill: true }),
    circle(0.5, { key: "bulb", fill: "white" }),
  ],
}) as Component;

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Truss", Truss],
  ["Framed", Framed],
  ["Lamp", Lamp],
]);

function run(nodes: SceneNode[], params = {}): Frame {
  return evaluateScene(
    { name: "s", nodes, params, camera: {} },
    library,
    shaper,
  );
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function near(a: number, b: number, eps = 1e-6): void {
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
}

const middle = (b: Box): [number, number] => [
  (b.x0 + b.x1) / 2,
  (b.y0 + b.y1) / 2,
];

void suite("one layout box", () => {
  void test("bounds() place, size and fit a node, wherever its drawing lies inside them", () => {
    const f = run([
      {
        id: "a",
        use: "Framed",
        place: [{ center: [-2, 1] }, { width: 6 }],
      },
      { id: "b", use: "Dot", place: { beside: "a", gap: 0 } },
      {
        id: "c",
        use: "Framed",
        place: [{ at: "bottom", margin: 0 }, { fit: true }],
      },
    ]);
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    near(boxWidth(a), 6);
    near(middle(a)[0], -2);
    near(middle(a)[1], 1);
    // Beside goes by the box, not by the drawing 1.5 inside its edge.
    near(f.nodes.get("b")!.box.x0, a.x1);
    const ink = inkBoxes(f.marks).get("a")!;
    near(boxWidth(ink), 3);
  });

  void test("a Row makes room for an item's layout box", () => {
    const f = run([
      { id: "a", use: "Framed" },
      { id: "b", use: "Framed" },
      {
        id: "row",
        use: "Row",
        props: { items: ["a", "b"], gap: 0 },
        place: { center: [0, 0] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    near(f.nodes.get("row")!.box.x1 - f.nodes.get("row")!.box.x0, 8);
    near(f.nodes.get("a")!.box.x1, f.nodes.get("b")!.box.x0);
  });

  void test('"width": 13 makes the layout box 13 wide, centered where it is placed, its unseen load held in it', () => {
    const f = run([
      { id: "t", use: "Truss", place: [{ center: [0, 0] }, { width: 13 }] },
    ]);
    assert.deepEqual(errors(f), []);
    const box = f.nodes.get("t")!.box;
    near(boxWidth(box), 13, 1e-9);
    near(middle(box)[0], 0, 1e-9);
    near(middle(box)[1], 0, 1e-9);
    // What shows lies off center, below, for the room the load holds.
    const ink = inkBoxes(f.marks).get("t")!;
    assert.ok(middle(ink)[1] < -0.5, `${middle(ink)[1]}`);
    assert.deepEqual(warnings(f), []);
  });

  void test("a fit on the layout that shrinks an item with a width says so, naming the layout", () => {
    const sized = (row: SceneNode["place"]) =>
      run([
        { id: "t", use: "Truss", place: { width: 13 } },
        { id: "tag", use: "Box", props: { label: "span" } },
        {
          id: "row",
          use: "Row",
          props: { items: ["t", "tag"], gap: 2 },
          ...(row === undefined ? {} : { place: row }),
        },
      ]);
    const fitted = sized([{ at: "center" }, { fit: true }]);
    const said = warnings(fitted).find((w) => w.includes('"width": 13'));
    assert.ok(said !== undefined, warnings(fitted).join("\n"));
    assert.match(
      said,
      /^node "t": its \{"width": 13\} comes out 1[12]\.\d+ wide: \{"fit": true\} on "row", which arranges it, shrinks "row" and all it holds to 0\.\d+ of its size/,
    );
    near(
      boxWidth(fitted.nodes.get("t")!.box),
      13 * fitted.nodes.get("row")!.scale,
      1e-6,
    );
    // A size the author gave the layout shrinks it as the guide says.
    const scaled = sized([{ at: "center" }, { scale: 0.5 }]);
    assert.ok(
      !warnings(scaled).some((w) => w.includes("comes out")),
      warnings(scaled).join("\n"),
    );
    near(boxWidth(scaled.nodes.get("t")!.box), 6.5);
  });
});

void suite("rotate", () => {
  void test("turns a node about the center of its layout box, its anchors with it", () => {
    const at = (rotate: number) =>
      run([
        { id: "a", use: "Framed", place: { center: [2, -1] }, rotate },
      ]).nodes.get("a")!;
    const flat = at(0);
    const turned = at(90);
    // The center of its bounds stays; its drawing, right of it, swings up.
    assert.deepEqual(middle(turned.box), middle(flat.box));
    near(boxWidth(turned.box), 2);
    near(boxHeight(turned.box), 4);
    const [cx, cy] = middle(flat.box);
    const [rx, ry] = turned.anchors.tip!;
    const [fx, fy] = flat.anchors.tip!;
    near(rx, cx - (fy - cy));
    near(ry, cy + (fx - cx));
    near(ry - cy, 1);
  });

  void test("turns a node placed by its origin about that point, which stays put", () => {
    const f = run([
      { id: "a", use: "Framed", place: { origin: [1, 1] }, rotate: 90 },
    ]);
    // Its 0,0 is the left of its bounds' middle row, 1 left of center.
    const [cx, cy] = middle(f.nodes.get("a")!.box);
    near(cx, 1);
    near(cy, 2);
  });

  void test("a width sizes the node itself, so it keeps its size as it turns", () => {
    const sized = (a: number) =>
      run(
        [
          {
            id: "b",
            use: "Box",
            props: { label: "turned", width: 3, height: 1 },
            place: [{ center: [0, 0] }, { width: 4 }],
            rotate: { $: "a" },
          },
        ],
        { a: { value: a } },
      ).nodes.get("b")!.scale;
    const flat = sized(0);
    for (const a of [15, 45, 90, 200]) {
      near(sized(a), flat);
    }
  });

  void test("a Row makes room for an item's turned drawing", () => {
    const f = run([
      { id: "a", use: "Framed", rotate: 90 },
      { id: "b", use: "Framed" },
      {
        id: "row",
        use: "Row",
        props: { items: ["a", "b"], gap: 0 },
        place: { center: [0, 0] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    near(boxWidth(f.nodes.get("a")!.box), 2);
    near(f.nodes.get("a")!.box.x1, f.nodes.get("b")!.box.x0);
  });
});

void suite("standard bounds", () => {
  void test("a standing Rodent's box holds its tail and whiskers, either way it faces", () => {
    for (const kind of ["mouse", "rat"]) {
      for (const facing of ["right", "left"]) {
        const f = run([
          {
            id: "r",
            use: "Rodent",
            props: { kind, facing },
            place: { center: [0, 0] },
          },
        ]);
        const box = f.nodes.get("r")!.box;
        const ink = inkBoxes(f.marks).get("r")!;
        // As far as a fit leaves a node short of the edges, for strokes.
        const slack = 0.08;
        assert.ok(
          ink.x0 >= box.x0 - slack &&
            ink.x1 <= box.x1 + slack &&
            ink.y0 >= box.y0 - slack &&
            ink.y1 <= box.y1 + slack,
          `${kind} facing ${facing}: drawn ${JSON.stringify(ink)} past ${JSON.stringify(box)}`,
        );
      }
    }
  });
});

void test("a standing Quadruped's box holds its tail and whiskers, short legs or long", () => {
  for (const legs of ["short", "long"]) {
    for (const tail of ["brush", "thin", "tuft", "hair", "stub"]) {
      for (const whiskers of [false, true]) {
        const f = run([
          {
            id: "q",
            use: "Quadruped",
            props: { legs, tail, whiskers },
            place: { center: [0, 0] },
          },
        ]);
        const box = f.nodes.get("q")!.box;
        const ink = inkBoxes(f.marks).get("q")!;
        const slack = 0.08;
        assert.ok(
          ink.x0 >= box.x0 - slack &&
            ink.x1 <= box.x1 + slack &&
            ink.y0 >= box.y0 - slack &&
            ink.y1 <= box.y1 + slack,
          `${legs} ${tail} whiskers ${whiskers}: drawn ${JSON.stringify(ink)} past ${JSON.stringify(box)}`,
        );
      }
    }
  }
});

void suite("light that spills", () => {
  void test("a Sun's layout box is its disc, and its corona off the frame is no warning", () => {
    const f = run([
      {
        id: "sun",
        use: "Sun",
        props: { r: 1.2 },
        place: { at: "left", margin: 0.6 },
      },
    ]);
    const box = f.nodes.get("sun")!.box;
    near(boxWidth(box), 2.4);
    assert.deepEqual(inkBoxes(f.marks).get("sun"), box);
    assert.deepEqual(warnings(f), []);
    // Its disc past the edge is still warned of.
    const over = run([
      {
        id: "sun",
        use: "Sun",
        props: { r: 1.2 },
        place: { center: [-7.5, 0] },
      },
    ]);
    assert.match(warnings(over).join("\n"), /node "sun": .*left edge/);
  });

  void test("spill leaves a drawing's light out of its box, though it is drawn", () => {
    const f = run([{ id: "l", use: "Lamp", place: { center: [-7, 0] } }]);
    near(boxWidth(f.nodes.get("l")!.box), 1);
    assert.ok(f.marks.some((m) => m.key === "l/pool" && m.spill === true));
    assert.deepEqual(warnings(f), []);
  });

  void test("a Connector to a sun meets its disc, not its corona", () => {
    const f = run([
      { id: "sun", use: "Sun", props: { r: 1 }, place: { center: [-4, 0] } },
      { id: "dot", use: "Dot", place: { center: [3, 0] } },
      { id: "ray", use: "Connector", props: { from: "sun", to: "dot" } },
    ]);
    assert.deepEqual(errors(f), []);
    // The disc's edge is at -3; the corona reaches to -1.5.
    const ray = inkBoxes(f.marks.filter((m) => m.node === "ray")).get("ray")!;
    near(ray.x0, -3, 0.15);
  });
});
