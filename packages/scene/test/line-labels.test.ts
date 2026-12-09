/**
 * A label beside a diagonal: an Arrow's, a Connector's and arrow()'s
 * stand level with the line's middle or over it, clear of the line,
 * and a Connector that turns labels the leg its middle lies on.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { besideLine, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, arrow } from "../src/std.ts";

const shaper = await testShaper();

const Diagonal = component({
  props: z.object({}),
  render: () =>
    arrow([-1.5, -1.5], [1.5, 1.5], { key: "a", label: "a long label here" }),
});

const LIBRARY = new Map([...STANDARD_COMPONENTS, ["Diagonal", Diagonal]]);

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    LIBRARY,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function drawn(f: Frame, prefix: string): Box {
  const marks: Mark[] = f.marks.filter((m) => m.key.startsWith(prefix));
  assert.ok(marks.length > 0, `nothing drawn under ${prefix}`);
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/** How far a point lies from the line through a and b, signed to its left. */
function leftOf(p: Vec, a: Vec, b: Vec): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return ((p[0] - a[0]) * -dy + (p[1] - a[1]) * dx) / Math.hypot(dx, dy);
}

/** The corners of a box. */
function corners(b: Box): Vec[] {
  return [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x0, b.y1],
    [b.x1, b.y1],
  ];
}

/**
 * Whether a label beside the line from a to b reads at the point m on
 * it: level with m, centered on its height, or over or under it,
 * centered on it, rather than set out along the normal, which left a
 * long label beside a diagonal level with one end; and clear of the
 * line, every corner on one side.
 */
function besideAt(label: Box, a: Vec, b: Vec, m: Vec): void {
  const level = Math.abs((label.y0 + label.y1) / 2 - m[1]) < 0.06;
  const over = Math.abs((label.x0 + label.x1) / 2 - m[0]) < 0.06;
  assert.ok(
    level || over,
    `${JSON.stringify(label)} is not beside ${m.join(", ")}`,
  );
  const sides = corners(label).map((c) => Math.sign(leftOf(c, a, b)));
  assert.ok(
    sides.every((s) => s === sides[0]),
    "the line runs through the label",
  );
}

void suite("labels beside a diagonal", () => {
  void test("besideLine moves a label straight across or straight up, whichever is nearer", () => {
    const r = Math.SQRT1_2;
    // Beside a level line, up; beside an upright one, across.
    assert.deepEqual(besideLine(2, 0.3, [0, 1], 0.1), [0, 0.25]);
    assert.deepEqual(besideLine(2, 0.3, [-1, 0], 0.1), [-1.1, 0]);
    // Beside a diagonal, a long label goes across, level with the point.
    const [x, y] = besideLine(3, 0.3, [r, -r], 0.1);
    assert.equal(y, 0);
    // Its near corner is the gap clear of the line.
    assert.ok(Math.abs((x - 1.5) * r - 0.15 * r - 0.1) < 1e-9);
  });

  void test("an Arrow's long label sits level with its middle, not its tail", () => {
    for (const [from, to] of [
      [
        [-2, -2],
        [0, 0],
      ],
      [
        [-2, 0],
        [0, -2],
      ],
      [
        [0, 0],
        [3, 1.2],
      ],
    ] as [Vec, Vec][]) {
      for (const labelSide of ["left", "right"]) {
        const f = run({
          id: "a",
          use: "Arrow",
          props: { from, to, label: "a much longer label", labelSide },
        });
        assert.deepEqual(errors(f), []);
        const m: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
        besideAt(drawn(f, "a/label/"), from, to, m);
      }
    }
  });

  void test("arrow()'s label in a drawing sits beside its middle too", () => {
    const f = run({ id: "d", use: "Diagonal", props: {} });
    assert.deepEqual(errors(f), []);
    besideAt(drawn(f, "d/a/label/"), [-1.5, -1.5], [1.5, 1.5], [0, 0]);
  });

  void test("a straight Connector's label clears its diagonal", () => {
    const f = run(
      {
        id: "p",
        use: "Box",
        props: { label: "client" },
        place: { at: "center", offset: [-3, 2] },
      },
      {
        id: "q",
        use: "Box",
        props: { label: "server" },
        place: { at: "center", offset: [2, -1.5] },
      },
      {
        id: "c",
        use: "Connector",
        props: { from: "p", to: "q", route: "straight", label: "request" },
      },
    );
    assert.deepEqual(errors(f), []);
    const { from, to } = f.nodes.get("c")!.anchors as { from: Vec; to: Vec };
    const m: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    besideAt(drawn(f, "c/label/"), from, to, m);
  });

  void test("a Connector that turns once labels its longer run, not the short leg by its head", () => {
    const f = run(
      {
        id: "p",
        use: "Box",
        props: { label: "cache" },
        place: { at: "center", offset: [-3, -2.5] },
      },
      {
        id: "q",
        use: "Box",
        props: { label: "server" },
        place: { at: "center", offset: [3, 0] },
      },
      {
        id: "c",
        use: "Connector",
        props: { from: "p", to: "q", label: "fill" },
      },
    );
    assert.deepEqual(errors(f), []);
    const label = drawn(f, "c/label/");
    const p = f.nodes.get("p")!.box;
    const q = f.nodes.get("q")!.box;
    // Over the run from the cache across, below the server, not up
    // beside the short leg that rises into it.
    assert.ok(label.x0 > p.x1 && label.x1 < q.x0, JSON.stringify(label));
    assert.ok(label.y1 < q.y0);
    const mid = f.nodes.get("c")!.anchors.mid!;
    assert.ok(mid[0] > p.x1 && mid[0] < q.x0, `mid at ${mid.join(", ")}`);
  });
});
