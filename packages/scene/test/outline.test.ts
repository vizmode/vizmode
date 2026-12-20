import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { InkMark } from "../src/component.ts";
import type { Frame } from "../src/mark.ts";
import { START_EDGE, encloses, holdsStart } from "../src/outline.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  circle,
  ellipse,
  group,
  polygon,
  rect,
  text,
} from "../src/std.ts";

const shaper = await testShaper();

/**
 * A body with a keyed core off its middle, and a leaf drawn turned
 * about a pivot inside a scaled group, as session components draw
 * their parts.
 */
const Organ = component({
  props: z.object({ r: z.number().default(1) }),
  render: (p) => [
    circle(p.r, { key: "body", fill: "#335", stroke: "#99f" }),
    circle(p.r * 0.3, {
      key: "core",
      at: [p.r * 0.4, -p.r * 0.3],
      fill: "#64c",
      stroke: null,
    }),
  ],
});

const Plant = component({
  props: z.object({ k: z.number().default(2) }),
  render: (p) =>
    group({ key: "body", scale: p.k }, [
      ellipse(0.1, 0.4, {
        key: "leaf",
        at: [0, 0.4],
        rotate: -60,
        pivot: [0, -0.4],
        fill: "#4a4",
        stroke: null,
      }),
    ]),
});

/** A keyed blade, a right triangle whose long side faces right. */
const Wedge = component({
  props: z.object({}),
  render: () =>
    polygon(
      [
        [-1, -1],
        [1, -1],
        [-1, 1],
      ],
      { key: "blade", fill: "#64c", stroke: null },
    ),
});

/**
 * Shapes drawn unseen for lines to meet, as a session component draws
 * a halo round its ring: a circle with neither fill nor stroke at
 * opacity 0, and the Wedge's blade at opacity 0.
 */
const Engine = component({
  props: z.object({}),
  render: () => [
    circle(1.75, { key: "halo", fill: null, stroke: null, opacity: 0 }),
    circle(1.1, { key: "ring", fill: null, stroke: "#999", width: 0.05 }),
    polygon(
      [
        [-1, -1],
        [1, -1],
        [-1, 1],
      ],
      { key: "blade", at: [0, -4], fill: "#64c", stroke: null, opacity: 0 },
    ),
  ],
});

const LIBRARY = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Organ", Organ],
  ["Plant", Plant],
  ["Wedge", Wedge],
  ["Engine", Engine],
]);

function scene(nodes: SceneNode[], extra: Partial<Scene> = {}): Scene {
  return { name: "test", nodes, params: {}, camera: {}, ...extra };
}

function run(s: Scene, params?: Record<string, number>): Frame {
  return evaluateScene(
    s,
    LIBRARY,
    shaper,
    params === undefined ? {} : { params },
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function anchor(f: Frame, id: string, name: string): Vec {
  const p = f.nodes.get(id)?.anchors[name];
  assert.ok(p !== undefined, `no anchor ${id}.${name}`);
  return p;
}

/** How far a point lies off an ellipse, along the ray from its middle. */
function offEllipse(p: Vec, c: Vec, rx: number, ry: number): number {
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  const k = Math.hypot(dx / rx, dy / ry);
  return Math.hypot(dx, dy) * Math.abs(1 - 1 / k);
}

function near(actual: number, expected: number, tolerance: number): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

/** A Blob with no wobble is its ellipse, so its outline is known. */
const shell = (rx: number | { $: string }): SceneNode => ({
  id: "shell",
  use: "Blob",
  props: { rx, ry: 1.2, wobble: 0 },
  place: { origin: [-3, 0] },
});

const label = (id: string, y: number): SceneNode => ({
  id,
  use: "Box",
  props: { label: id },
  place: { center: [4, y] },
});

void suite("Connectors end on a shape's outline", () => {
  void test("a Connector to a Blob ends on the blob, not its box", () => {
    const f = run(
      scene([
        shell(2),
        label("praise", 1),
        { id: "c", use: "Connector", props: { from: "praise", to: "shell" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const end = anchor(f, "c", "to");
    // The route runs level, and at its height the blob's box ends at
    // x = -1, well off the ellipse, which it meets further in.
    assert.ok(offEllipse(end, [-3, 0], 2, 1.2) < 0.01, JSON.stringify(end));
    near(end[1], anchor(f, "c", "from")[1], 1e-9);
    assert.ok(end[0] < -1.3, JSON.stringify(end));
  });

  void test("the end follows the outline as a param shrinks it", () => {
    const s = scene(
      [
        shell({ $: "1 + supply" }),
        label("praise", 0.8),
        { id: "c", use: "Connector", props: { from: "praise", to: "shell" } },
      ],
      { params: { supply: { value: 1, min: 0, max: 1 } } },
    );
    for (const supply of [0, 0.5, 1]) {
      const end = anchor(run(s, { supply }), "c", "to");
      assert.ok(
        offEllipse(end, [-3, 0], 1 + supply, 1.2) < 0.01,
        `at supply ${supply}: ${JSON.stringify(end)}`,
      );
    }
  });

  void test("an end naming a keyed element ends on that element", () => {
    const f = run(
      scene([
        { id: "wedge", use: "Wedge", place: { origin: [-3, 0] } },
        { id: "p", use: "Dot", props: { at: [2, 0] } },
        { id: "c", use: "Connector", props: { from: "p", to: "wedge.blade" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    // The route leaves the part sideways, level with its middle, where
    // the blade's box ends at x = -2 and its long side at x = -3.
    const end = anchor(f, "c", "to");
    near(end[0], -3, 0.01);
    near(end[1], 0, 1e-6);
  });

  void test("an end naming a keyed element drawn unseen ends on its outline all the same", () => {
    // The blade at opacity 0 is meant: named for itself, it is there to
    // meet, as the visible one is.
    const f = run(
      scene([
        { id: "engine", use: "Engine", place: { origin: [-3, 4] } },
        { id: "p", use: "Dot", props: { at: [2, 0] } },
        { id: "c", use: "Connector", props: { from: "p", to: "engine.blade" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const end = anchor(f, "c", "to");
    near(end[0], -3, 0.01);
    near(end[1], 0, 1e-6);
  });

  void test("a Box keeps its box end, and the arrow's gap still applies", () => {
    const f = run(
      scene([
        label("a", 0),
        {
          id: "b",
          use: "Box",
          props: { label: "b" },
          place: { center: [-3, 0] },
        },
        { id: "c", use: "Connector", props: { from: "a", to: "b" } },
      ]),
    );
    const box = f.nodes.get("b")!.box;
    const end = anchor(f, "c", "to");
    near(end[0], box.x1, 1e-6);
    near(end[1], 0, 1e-6);
  });

  void test("an end that starts inside the other's outline keeps its box", () => {
    // The box sits inside the blob: there is no outline to reach from
    // it, so the connector runs as it did, middle to middle.
    const f = run(
      scene([
        shell(3),
        {
          id: "inner",
          use: "Box",
          props: { label: "in" },
          place: { center: [-3.5, 0] },
        },
        { id: "c", use: "Connector", props: { from: "inner", to: "shell" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(anchor(f, "c", "to"), [-3, 0]);
  });
});

/**
 * A bar 13.6 wide of six segments side by side, each keyed and with its
 * name written in it, as a wide custom drawing keys its parts.
 */
const Strip = component({
  props: z.object({}),
  render: () => {
    const widths = [1.6, 2.2, 3.6, 3.0, 1.8, 1.4];
    let x = -6.8;
    return widths.map((w, i) => {
      const g = group({ key: `s${i}`, at: [x + w / 2, 0] }, [
        rect(w, 0.9, { fill: "#1d3a3a", color: "teal" }),
        text(`s${i}`, { size: 0.24 }),
      ]);
      x += w;
      return g;
    });
  },
});

void suite("Connectors come into a part by the side that faces them", () => {
  const library = new Map<string, Component>([...LIBRARY, ["Strip", Strip]]);
  const sources = ["a", "b", "c", "d", "e", "f"];
  const wide = (extra: Partial<SceneNode["props"]> = {}): Scene =>
    scene([
      ...sources.map((id): SceneNode => ({
        id,
        use: "Box",
        props: { label: id },
      })),
      {
        id: "row",
        use: "Row",
        props: { items: sources, gap: 0.35 },
        place: { at: "top", margin: 1.1 },
      },
      { id: "bar", use: "Strip", place: { center: [0, -1.4] } },
      ...sources.map((id, i): SceneNode => ({
        id: `k${i}`,
        use: "Connector",
        props: { from: id, to: `bar.s${i}`, ...extra },
      })),
    ]);

  void test("a row above a wide bar meets each segment at its top, crossing nothing", () => {
    const f = evaluateScene(wide(), library, shaper);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "warning").map(formatIssue),
      [],
    );
    for (const [i] of sources.entries()) {
      const seg = f.nodes.get("bar")!.parts[`s${i}`]!;
      const end = anchor(f, `k${i}`, "to");
      near(end[1], seg.y1, 0.12);
      assert.ok(
        end[0] > seg.x0 && end[0] < seg.x1,
        `k${i} ends in its segment`,
      );
    }
  });

  void test('"enter" sets the side it comes in by', () => {
    const f = evaluateScene(
      scene([
        {
          id: "a",
          use: "Box",
          props: { label: "a" },
          place: { center: [-4, 2] },
        },
        {
          id: "b",
          use: "Box",
          props: { label: "b" },
          place: { center: [3, -1] },
        },
        {
          id: "k",
          use: "Connector",
          props: { from: "a", to: "b", enter: "left" },
        },
        {
          id: "j",
          use: "Connector",
          props: { from: "a", to: "b", enter: "bottom" },
        },
      ]),
      library,
      shaper,
    );
    const b = f.nodes.get("b")!.box;
    const left = anchor(f, "k", "to");
    near(left[0], b.x0, 0.12);
    near(left[1], (b.y0 + b.y1) / 2, 1e-6);
    const bottom = anchor(f, "j", "to");
    near(bottom[1], b.y0, 0.12);
    near(bottom[0], (b.x0 + b.x1) / 2, 1e-6);
  });

  void test("a line of code, with lines above it, is still met from the side", () => {
    const f = evaluateScene(
      scene([
        {
          id: "code",
          use: "Code",
          props: { source: "let a = 1;\nlet b = 2;\nlet c = a + b;" },
          place: { center: [0, -1] },
        },
        {
          id: "n",
          use: "Box",
          props: { label: "n" },
          place: { center: [-4, 2.5] },
        },
        { id: "k", use: "Connector", props: { from: "n", to: "code.l3" } },
      ]),
      library,
      shaper,
    );
    const line = f.nodes.get("code")!.parts.l3!;
    const end = anchor(f, "k", "to");
    near(end[1], (line.y0 + line.y1) / 2, 1e-6);
  });

  void test("a Connector from a ring of arrows leaves from the ring, not the empty corner of its box", () => {
    const items = ["p", "q", "r", "s"];
    const f = evaluateScene(
      scene([
        ...items.map((id): SceneNode => ({
          id,
          use: "Box",
          props: { label: id },
        })),
        {
          id: "loop",
          use: "Cycle",
          props: { items, radius: 1.7 },
          place: { center: [-3, 1.2] },
        },
        {
          id: "out",
          use: "Box",
          props: { label: "out" },
          place: { beside: "loop", side: "below", gap: 1.4, align: "end" },
        },
        { id: "k", use: "Connector", props: { from: "loop", to: "out" } },
      ]),
      library,
      shaper,
    );
    assert.deepEqual(errors(f), []);
    const start = anchor(f, "k", "from");
    const ring = f.marks.filter((m) => m.node === "loop");
    const box = f.nodes.get("loop")!.box;
    assert.ok(
      start[1] > box.y0 + 0.2,
      `it starts at ${start.join(", ")}, on the box's edge`,
    );
    // On what the ring paints: within a stroke's reach of one of its arcs.
    const onRing = ring.some((m) =>
      m.path.some((sub) => {
        for (let i = 0; i + 1 < sub.pts.length; i += 2) {
          const x =
            m.matrix[0] * sub.pts[i]! +
            m.matrix[2] * sub.pts[i + 1]! +
            m.matrix[4];
          const y =
            m.matrix[1] * sub.pts[i]! +
            m.matrix[3] * sub.pts[i + 1]! +
            m.matrix[5];
          if (Math.hypot(x - start[0], y - start[1]) < 0.25) {
            return true;
          }
        }
        return false;
      }),
    );
    assert.ok(onRing, `it starts at ${start.join(", ")}, off the ring`);
  });
});

void suite("edge(): a point on a drawn outline", () => {
  const dot = (at: string): SceneNode => ({
    id: "d",
    use: "Dot",
    props: { at: { $: at } },
  });

  void test("meets the outline on the line toward a point", () => {
    const f = run(
      scene([shell(2), label("praise", 1), dot("edge(@shell, @praise.left)")]),
    );
    assert.deepEqual(errors(f), []);
    const p = anchor(f, "d", "center");
    assert.ok(offEllipse(p, [-3, 0], 2, 1.2) < 0.01, JSON.stringify(p));
    // On the side facing the point, along the line from the middle.
    const toward = anchor(f, "praise", "left");
    const cross = (p[0] + 3) * (toward[1] - 0) - (p[1] - 0) * (toward[0] + 3);
    near(cross, 0, 1e-6);
    assert.ok(p[0] > -3);
  });

  void test("meets a part drawn unseen, with neither fill nor stroke, on its outline", () => {
    // The halo is drawn only for lines to meet: named for itself, its
    // circle is the outline, not the box round it.
    const f = run(
      scene([
        { id: "engine", use: "Engine", place: { origin: [0, 0] } },
        dot("edge(@engine.halo, 45)"),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const p = anchor(f, "d", "center");
    near(Math.hypot(p[0], p[1]), 1.75, 0.01);
    near(p[0], p[1], 1e-6);
  });

  void test("takes a direction in degrees", () => {
    const f = run(scene([shell(2), dot("edge(@shell, 90)")]));
    const p = anchor(f, "d", "center");
    near(p[0], -3, 1e-6);
    near(p[1], 1.2, 0.01);
  });

  void test("follows a param", () => {
    const s = scene([shell({ $: "1 + supply" }), dot("edge(@shell, 0)")], {
      params: { supply: { value: 1, min: 0, max: 1 } },
    });
    near(anchor(run(s, { supply: 0 }), "d", "center")[0], -2, 0.01);
    near(anchor(run(s, { supply: 1 }), "d", "center")[0], -1, 0.01);
  });

  void test("reads a keyed element of a node", () => {
    const f = run(
      scene([
        { id: "organ", use: "Organ", place: { origin: [0, 0] } },
        dot("edge(@organ.core, 0)"),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const p = anchor(f, "d", "center");
    near(p[0], 0.7, 0.01);
    near(p[1], -0.3, 1e-6);
  });

  void test("a node with no closed shape has its box for an outline", () => {
    const f = run(
      scene([
        {
          id: "t",
          use: "Text",
          props: { text: "hello" },
          place: { center: [0, 0] },
        },
        dot("edge(@t, 0)"),
      ]),
    );
    near(anchor(f, "d", "center")[0], f.nodes.get("t")!.box.x1, 1e-6);
  });

  void test("errors name what is wrong with the call", () => {
    const message = (expr: string) =>
      errors(run(scene([shell(2), label("praise", 1), dot(expr)])));
    assert.match(
      message("edge(@shell.top, 0)")[0]!,
      /prop "at".*"top" is an anchor, a point with no outline; name a part or keyed element, or the whole node, @shell/,
    );
    assert.match(
      message("edge([0, 0], 30)")[0]!,
      /edge\(\) takes a node or a part of one first, such as @shell or @cell\.nucleus/,
    );
    assert.match(
      message("edge(@shell)")[0]!,
      /edge\(\) takes a node and a point or a direction in degrees.*got 1 argument/,
    );
    assert.match(
      message('edge(@shell, "left")')[0]!,
      /edge\(\) takes a point such as @label\.left, or a direction in degrees, after the node; got "left"/,
    );
    assert.match(
      message("edge(@shell.top.x, 0)")[0]!,
      /takes a node or a part of one first/,
    );
  });
});

void suite("keyed elements are points under any transform", () => {
  void test("@node.element.top is the top of the element as drawn, turned and scaled", () => {
    // The leaf is an ellipse 0.1 by 0.4 standing on (0, 0), turned 60°
    // clockwise about its foot: its middle goes to (0.4 sin 60°, 0.2),
    // and it reaches sqrt(0.1² sin² 60° + 0.4² cos² 60°) above that and
    // sqrt(0.1² cos² 60° + 0.4² sin² 60°) = 0.35 to either side. The
    // group doubles it. The leaf's own box, turned with it, would reach
    // a third again as high.
    const f = run(
      scene([
        { id: "plant", use: "Plant", place: { origin: [1, 1] } },
        { id: "d", use: "Dot", props: { at: { $: "@plant.leaf.top" } } },
        { id: "e", use: "Dot", props: { at: { $: "@plant.leaf.right" } } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const s = Math.sin(Math.PI / 3);
    const c = Math.cos(Math.PI / 3);
    const up = Math.sqrt(0.01 * s * s + 0.16 * c * c);
    const top = anchor(f, "d", "center");
    near(top[0], 1 + 2 * 0.4 * s, 1e-3);
    near(top[1], 1 + 2 * (0.2 + up), 1e-3);
    const right = anchor(f, "e", "center");
    near(right[0], 1 + 2 * (0.4 * s + 0.35), 1e-3);
    near(right[1], 1 + 2 * 0.2, 1e-3);
  });
});

void suite("a shape holds a leader's start only clear of its edge", () => {
  // A unit square, as a part's filled outline.
  const square: InkMark = {
    key: "part",
    box: { x0: 0, y0: 0, x1: 1, y1: 1 },
    lines: [Float64Array.of(0, 0, 1, 0, 1, 1, 0, 1, 0, 0)],
    area: true,
    filled: true,
    width: 0,
    text: false,
  };

  void test("a start well inside is held", () => {
    assert.ok(holdsStart(square, [0.5, 0.5]));
  });

  void test("a start on the edge, or a hair inside it, is not", () => {
    // The disk between the first two thoracic vertebrae starts its
    // leader on the second's edge: inside it as the layout's copy of the
    // outline has it, outside as the check's had it.
    const hair = START_EDGE / 2;
    assert.ok(encloses(square, 0.5, hair));
    assert.ok(!holdsStart(square, [0.5, hair]));
    assert.ok(!holdsStart(square, [1 - hair, 0.5]));
    assert.ok(!holdsStart(square, [0.5, 0]));
    assert.ok(holdsStart(square, [0.5, START_EDGE * 2]));
  });

  void test("nor is a start outside, or a shape that encloses nothing", () => {
    assert.ok(!holdsStart(square, [0.5, -0.1]));
    assert.ok(!holdsStart({ ...square, area: false }, [0.5, 0.5]));
  });
});
