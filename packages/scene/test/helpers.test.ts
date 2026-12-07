import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { Element, GroupElement, Rendered } from "../src/element.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { EMPTY_BOX, union } from "../src/geometry.ts";
import { between } from "../src/kit.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { describeNames, listParts } from "../src/parts.ts";
import { polyline, tangentAt, transformPath } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  VIZMODE_MODULE,
  arrow,
  circle,
  labelAlong,
  line,
  rect,
  text,
} from "../src/std.ts";
import { sweep } from "../src/sweep.ts";

const shaper = await testShaper();

function draw(render: () => Rendered): Frame {
  const library = new Map<string, Component>([
    ...STANDARD_COMPONENTS,
    ["Drawing", component({ props: z.object({}), render })],
  ]);
  const node: SceneNode = { id: "d", use: "Drawing" };
  return evaluateScene(
    { name: "t", nodes: [node], params: {}, camera: {} },
    library,
    shaper,
  );
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

/** The box of a keyed text's letters, in the node's own space. */
function inkOf(f: Frame, key: string): Box {
  const marks = f.marks.filter(
    (m) => m.key.startsWith(`d/${key}/`) && m.glyph !== undefined,
  );
  assert.ok(marks.length > 0, `no letters keyed d/${key}`);
  return marks.reduce((b, m: Mark) => union(b, markBox(m)), EMPTY_BOX);
}

/** The signed distance of a point from the line through a and b, left positive. */
function leftOf(a: Vec, b: Vec, p: Vec): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return (dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / Math.hypot(dx, dy);
}

const corners = (b: Box): Vec[] => [
  [b.x0, b.y0],
  [b.x1, b.y0],
  [b.x0, b.y1],
  [b.x1, b.y1],
];

function near(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("between", () => {
  void test("is 1 inside a phase and 0 outside it, and half at each end", () => {
    assert.equal(between(0.5, 0.2, 0.8), 1);
    assert.equal(between(0.1, 0.2, 0.8), 0);
    assert.equal(between(0.9, 0.2, 0.8), 0);
    near(between(0.2, 0.2, 0.8), 0.5);
    near(between(0.8, 0.2, 0.8), 0.5);
  });

  void test("phases that share an end add up to 1 across it", () => {
    for (let s = 0.3; s <= 0.7; s += 0.005) {
      const sum =
        between(s, -Infinity, 0.5, 0.1) +
        between(s, 0.5, 0.6, 0.1) +
        between(s, 0.6, Infinity, 0.1);
      near(sum, 1, 1e-12);
    }
  });

  void test("an open end holds whole", () => {
    assert.equal(between(0, -Infinity, 0.4), 1);
    assert.equal(between(10, 0.4, Infinity), 1);
  });

  void test("with no fade it is a step, and an empty phase never shows", () => {
    assert.equal(between(0.2, 0.2, 0.4, 0), 1);
    assert.equal(between(0.4, 0.2, 0.4, 0), 0);
    assert.equal(between(0.3, 0.4, 0.4), 0);
    assert.equal(between(0.3, 0.5, 0.2), 0);
  });
});

void suite("sweep", () => {
  const lanes: Vec[] = [
    [-2, 1],
    [2, 1],
    [2, 0],
    [-2, 0],
  ];

  void test("puts the tool along its route by length, heading the way it runs", () => {
    // Lengths 4 + 1 + 4: 0.5 of the way is 4.5 in, halfway down the turn.
    const s = sweep(0.5, lanes, 1);
    near(s.at[0], 2);
    near(s.at[1], 0.5);
    near(s.angle, -90);
    near(s.distance, 4.5);
    const back = sweep(0.75, lanes, 1);
    near(back.at[0], 0.25);
    near(Math.abs(back.angle), 180);
  });

  void test("covers what the blade passed, and ends exactly under it", () => {
    const s = sweep(0.25, lanes, 1);
    // 2.25 along the first lane: x = 0.25.
    near(s.at[0], 0.25);
    const covered = (p: Vec) => winding(s.passed.d as never, p) !== 0;
    assert.ok(covered([0.24, 1]), "just behind the blade");
    assert.ok(!covered([0.26, 1]), "just ahead of the blade");
    assert.ok(
      covered([-1.9, 1.49]) && !covered([-1.9, 1.51]),
      "the band is the blade's width",
    );
    assert.ok(!covered([0, 0]), "the next lane is untouched");
  });

  void test("fills the outside of a corner without reaching past the blade", () => {
    // Just round the first corner, heading down.
    const s = sweep(4.1 / 9, lanes, 1);
    const covered = (p: Vec) => winding(s.passed.d as never, p) !== 0;
    assert.ok(covered([2.45, 1.45]), "the corner's outside");
    assert.ok(!covered([2.45, 0.85]), "ahead of the blade, below the corner");
  });

  void test("covers nothing before it starts, and follows a curve", () => {
    assert.equal(sweep(0, lanes, 1).passed.d.length, 0);
    const arcLike = sweep(
      1,
      VIZMODE_MODULE.curve([
        [0, 0],
        [1, 1],
        [2, 0],
      ]),
      0.2,
    );
    near(arcLike.at[0], 2, 1e-6);
    near(arcLike.at[1], 0, 1e-6);
  });

  void test("says what it needs when given something else", () => {
    assert.throws(() => sweep(0.5, [[0, 0]], 1), /fewer than 2 points/);
    assert.throws(() => sweep(0.5, "lanes", 1), /a list of \[x, y\] points/);
    assert.throws(() => sweep(0.5, lanes, 0), /how wide the blade is/);
    assert.throws(() => sweep(Number.NaN, lanes, 1), /how far along the route/);
  });

  void test("its passed area clips a drawing in a component", () => {
    const f = draw(() => {
      const s = sweep(
        0.5,
        [
          [-2, 0],
          [2, 0],
        ],
        1,
      );
      return [
        VIZMODE_MODULE.group({ key: "coat", clip: s.passed }, [
          rect(4, 1, { key: "paint", fill: "red", stroke: null }),
        ]),
        VIZMODE_MODULE.group(
          {
            key: "empty",
            clip: sweep(
              0,
              [
                [-2, 0],
                [2, 0],
              ],
              1,
            ).passed,
          },
          [rect(4, 1, { key: "paint", fill: "blue", stroke: null })],
        ),
      ];
    });
    assert.deepEqual(errors(f), []);
  });
});

/** The winding number of a path's flattened outline around a point. */
function winding(d: readonly { pts: readonly number[] }[], p: Vec): number {
  let w = 0;
  for (const sub of d) {
    const pts = sub.pts;
    const ring: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 2; i + 5 < pts.length; i += 6) {
      ring.push([pts[i + 4]!, pts[i + 5]!]);
    }
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i]!;
      const [bx, by] = ring[(i + 1) % ring.length]!;
      const cross = (bx - ax) * (p[1] - ay) - (p[0] - ax) * (by - ay);
      if (ay <= p[1] && by > p[1] && cross > 0) {
        w++;
      } else if (ay > p[1] && by <= p[1] && cross < 0) {
        w--;
      }
    }
  }
  return w;
}

void suite("labelAlong", () => {
  void test("sets a label beside a line at any angle, its letters clear of it", () => {
    for (const degrees of [0, 30, 75, 90, 135, 200, 290]) {
      const a = (degrees * Math.PI) / 180;
      const tip: Vec = [3 * Math.cos(a), 3 * Math.sin(a)];
      for (const side of ["left", "right"] as const) {
        const f = draw(() => {
          const v = line([0, 0], tip, { key: "v" });
          return [v, labelAlong(v, 0.5, "label", { side })];
        });
        assert.deepEqual(errors(f), []);
        const ink = inkOf(f, "vLabel");
        const d = corners(ink).map((c) => leftOf([0, 0], tip, c));
        const nearest = side === "left" ? Math.min(...d) : -Math.max(...d);
        assert.ok(nearest > 0.03, `${degrees}° ${side}: ${nearest}`);
        assert.ok(nearest < 0.35, `${degrees}° ${side} sits close: ${nearest}`);
      }
    }
  });

  void test("left to choose, takes the side clear of the rest of the drawing", () => {
    // A block just above a level line: the label goes below.
    const f = draw(() => {
      const v = line([-2, 0], [2, 0], { key: "v" });
      return [
        rect(1.5, 0.8, { key: "block", at: [0, 0.5], fill: "gray" }),
        v,
        labelAlong(v, 0.5, "v"),
      ];
    });
    assert.ok(inkOf(f, "vLabel").y1 < 0);
    // With nothing in the way, above a level line.
    const g = draw(() => {
      const v = line([-2, 0], [2, 0], { key: "v" });
      return [v, labelAlong(v, 0.5, "v")];
    });
    assert.ok(inkOf(g, "vLabel").y0 > 0);
  });

  void test("keeps its place among the marks, so what is drawn after covers it", () => {
    const f = draw(() => {
      const v = line([-2, 0], [2, 0], { key: "v" });
      return [v, labelAlong(v, 0.5, "v"), circle(0.2, { key: "after" })];
    });
    const keys = f.marks.map((m) => m.key);
    const label = keys.findIndex((k) => k.startsWith("d/vLabel/"));
    assert.ok(label > keys.indexOf("d/v") && label < keys.indexOf("d/after"));
  });

  void test("takes a list of points, and an arrow, and is keyed after its line", () => {
    const f = draw(() => {
      const a = arrow([0, 0], [2, 2], { key: "w" });
      return [
        a,
        labelAlong(a, 0.5, "w"),
        labelAlong(
          [
            [-3, 0],
            [-1, 0],
          ],
          0,
          "start",
          { side: "left", key: "s" },
        ),
      ];
    });
    assert.deepEqual(errors(f), []);
    assert.ok(inkOf(f, "wLabel").x1 > inkOf(f, "wLabel").x0);
    const s = inkOf(f, "s");
    near((s.x0 + s.x1) / 2, -3, 1e-6);
  });

  void test("follows a line turned by its own placement", () => {
    const f = draw(() => {
      const v = line([0, 0], [2, 0], { key: "v", rotate: 90 });
      return [v, labelAlong(v, 0.5, "v", { side: "right" })];
    });
    const ink = inkOf(f, "vLabel");
    // Turned upright, the line runs up the y axis; right of travel is +x.
    assert.ok(ink.x0 > 0 && ink.y0 < 1 && ink.y1 > 1);
  });

  void test("says what it needs when given something else", () => {
    const f = draw(() => [labelAlong(circle(1), 0.5, "x"), text("ok")]);
    assert.equal(errors(f).length, 0, errors(f).join("; "));
    const g = draw(() => [labelAlong({ kind: "text" }, 0.5, "x")]);
    assert.match(
      errors(g).join("\n"),
      /labelAlong\(line, t, text\): the line is a list of \[x, y\] points/,
    );
    const h = draw(() => [
      labelAlong(
        [
          [0, 0],
          [1, 0],
        ],
        0.5,
        "x",
        { side: "up" as never },
      ),
    ]);
    assert.match(errors(h).join("\n"), /"left" or "right"/);
  });
});

void suite("arrow labels", () => {
  void test("sit outside a bend, and on a side asked for", () => {
    for (const bend of [0.3, -0.3]) {
      const f = draw(() =>
        arrow([-2, 0], [2, 0], { key: "a", bend, label: "flow" }),
      );
      assert.deepEqual(errors(f), []);
      const ink = inkOf(f, "a/label");
      // The bend bows the middle 1.2 off the line, to the left for a positive one.
      if (bend > 0) {
        assert.ok(ink.y0 > 1.2, `outside the bend above: ${ink.y0}`);
      } else {
        assert.ok(ink.y1 < -1.2, `outside the bend below: ${ink.y1}`);
      }
    }
    const right = draw(() =>
      arrow([-2, 0], [2, 0], { key: "a", label: "flow", labelSide: "right" }),
    );
    assert.ok(inkOf(right, "a/label").y1 < 0);
  });

  void test("on a straight arrow, take the side clear of the drawing", () => {
    const f = draw(() => [
      arrow([-2, 0], [2, 0], { key: "a", label: "flow" }),
      rect(2, 0.8, { key: "block", at: [0, 0.6], fill: "gray" }),
    ]);
    assert.ok(inkOf(f, "a/label").y1 < 0);
  });
});

void suite("arrows of no length", () => {
  // A param that holds an arrow at zero length, as a force that is
  // momentarily nothing, must leave it a part all the same.
  const drawn = (opacity: number) =>
    draw(() => [
      circle(0.3, { key: "body", fill: "gray" }),
      arrow([1, 1], [1, 1], { key: "lift", opacity, double: true }),
    ]);

  void test("keep their keyed pieces, at their point and of no size", () => {
    const f = drawn(1);
    const lift = f.marks.filter((m) => m.key.startsWith("d/lift/"));
    assert.deepEqual(
      lift.map((m) => m.key),
      ["d/lift/shaft", "d/lift/head", "d/lift/tail"],
    );
    const [shaft, head] = lift;
    // A flat-ended shaft and heads with no area paint nothing, where a
    // round end would paint a dot.
    assert.equal(shaft!.cap, "butt");
    for (const m of lift) {
      const b = markBox(m);
      assert.equal(b.x1 - b.x0, 0);
      assert.equal(b.y1 - b.y0, 0);
    }
    assert.equal(head!.stroke, null);
    const parts = listParts(f, ["d"]);
    assert.match(parts, /\n {2}lift {2}at [\d.-]+,[\d.-]+ size 0×0\n/);
  });

  void test("are parts whatever their opacity: named, pulsed and focused", () => {
    for (const opacity of [0, 1]) {
      const f = drawn(opacity);
      const info = f.nodes.get("d")!;
      const found = partMarks("d", "lift", info, f.marks);
      assert.ok(
        Array.isArray(found) && found.length === 3,
        JSON.stringify(found),
      );
      assert.match(describeNames(info, f.marks), /keyed elements body, lift/);
    }
    assert.match(listParts(drawn(0), ["d"]), /lift .*\(hidden: opacity 0\)/);
  });
});

void suite("text halos in components", () => {
  void test("text() takes a halo, drawn beneath its letters", () => {
    const f = draw(() => [
      line([-1, 0], [1, 0], { key: "rule" }),
      text("over", { key: "t", halo: true, align: "center" }),
    ]);
    assert.deepEqual(errors(f), []);
    const halos = f.marks.filter(
      (m) => m.key.startsWith("d/t/") && m.halo === true,
    );
    assert.ok(halos.length > 0);
    const first = f.marks.findIndex((m) => m.key.startsWith("d/t/"));
    assert.equal(f.marks[first]!.halo, true, "every halo before every letter");
  });
});

void suite("tangentAt", () => {
  void test("gives the point and direction a length along a path", () => {
    const p = polyline([
      [0, 0],
      [2, 0],
      [2, 2],
    ]);
    const mid = tangentAt(p, 0.5)!;
    near(mid.at[0], 2);
    near(mid.at[1], 0);
    const later = tangentAt(p, 0.75)!;
    near(later.at[1], 1);
    near(later.dir[1], 1);
    const start = tangentAt(p, 0)!;
    near(start.dir[0], 1);
    assert.equal(tangentAt([], 0.5), null);
    const turned = transformPath(p, [0, 1, -1, 0, 0, 0]);
    near(tangentAt(turned, 0)!.dir[1], 1);
  });
});

void suite("the helpers are what component code imports", () => {
  void test("labelAlong, between and sweep come from vizmode", () => {
    for (const name of ["labelAlong", "between", "sweep"]) {
      assert.equal(
        typeof (VIZMODE_MODULE as Record<string, unknown>)[name],
        "function",
        name,
      );
    }
    const g: GroupElement = arrow([0, 0], [1, 0], { label: "x" });
    assert.ok(g.children.some((c: Element) => c.key === "label"));
  });
});
