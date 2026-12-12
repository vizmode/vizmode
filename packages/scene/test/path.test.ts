import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  circle,
  parseSvgPath,
  pathBounds,
  pathLength,
  plot,
  pointAt,
  polyline,
  rect,
  smooth,
  toSvgPath,
  trimPath,
} from "../src/path.ts";

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("paths", () => {
  void test("bounds a circle by its curve, not its control points", () => {
    const b = pathBounds(circle(1, 2, 3));
    near(b.x0, -2, 1e-9);
    near(b.x1, 4, 1e-9);
    near(b.y0, -1, 1e-9);
    near(b.y1, 5, 1e-9);
  });

  void test("approximates a circle's circumference", () => {
    near(pathLength(circle(0, 0, 1)), 2 * Math.PI, 1e-3);
  });

  void test("parses absolute and relative commands, lines and curves", () => {
    const p = parseSvgPath(
      "M0 0 h2 v2 H0 Z m5 5 c1 0 1 1 0 1 s-1 -1 0 -1 q1 1 2 0 t2 0 l1 1",
    );
    assert.equal(p.length, 2);
    assert.equal(p[0]!.closed, true);
    const b = pathBounds([p[0]!]);
    assert.deepEqual([b.x0, b.y0, b.x1, b.y1], [0, 0, 2, 2]);
  });

  void test("converts arcs to cubics that end where the arc ends", () => {
    const p = parseSvgPath("M0 0 A1 1 0 0 1 2 0");
    const pts = p[0]!.pts;
    near(pts[pts.length - 2]!, 2, 1e-9);
    near(pts[pts.length - 1]!, 0, 1e-9);
    const b = pathBounds(p);
    near(b.y1 - b.y0, 1, 1e-6);
  });

  void test("flips y for glyph outlines written y-down", () => {
    const b = pathBounds(parseSvgPath("M0 0 L0 3", true));
    near(b.y0, -3);
  });

  void test("serializes to path data that parses back to the same points", () => {
    const original = rect(0, 0, 2, 1, 0.25);
    const again = parseSvgPath(toSvgPath(original, 6));
    assert.equal(again.length, original.length);
    original[0]!.pts.forEach((v, i) => near(again[0]!.pts[i]!, v, 1e-6));
  });

  void test("writes a point a float's last bit either side of a rounding edge the same", () => {
    // 829.285 and 1/8 sit on the edge between two hundredths. Computed
    // through a sine, either can come out a bit below or above it, as
    // V8's do on arm64 and x86-64 (#168): both sides write alike.
    const below = (v: number) => v - Math.abs(v) * Number.EPSILON;
    const above = (v: number) => v + Math.abs(v) * Number.EPSILON;
    for (const v of [829.285, 0.125, -0.125]) {
      const at = (x: number) =>
        toSvgPath(
          polyline([
            [x, 0],
            [1, 0],
          ]),
          2,
        );
      assert.notEqual(below(v), above(v));
      assert.equal(at(below(v)), at(v), `${v}`);
      assert.equal(at(above(v)), at(v), `${v}`);
    }
  });

  void test("trims a path by arc length", () => {
    const line = polyline([
      [0, 0],
      [4, 0],
    ]);
    const half = trimPath(line, 0.5);
    const end = half[0]!.pts.slice(-2);
    near(end[0]!, 2, 1e-6);
    assert.deepEqual(trimPath(line, 0), []);
    assert.equal(trimPath(line, 1), line);
    const p = pointAt(line, 0.25)!;
    near(p[0], 1, 1e-6);
  });

  void test("passes a smooth curve through every point", () => {
    const pts = [
      [0, 0],
      [1, 2],
      [3, 1],
      [4, 3],
    ] as const;
    const c = smooth(pts);
    const raw = c[0]!.pts;
    pts.forEach(([x, y], i) => {
      near(raw[i * 6]!, x, 1e-9);
      near(raw[i * 6 + 1]!, y, 1e-9);
    });
  });
});

void suite("plot", () => {
  /** The on-curve points of each piece of a graph. */
  const points = (path: ReturnType<typeof plot>) =>
    path.map((sub) => {
      const out: [number, number][] = [];
      for (let i = 0; i < sub.pts.length; i += 6) {
        out.push([sub.pts[i]!, sub.pts[i + 1]!]);
      }
      return out;
    });

  void test("samples part of a graph on the whole graph's grid", () => {
    // Steps of 0.4 across [0, 4]; drawn to 1.3, the samples stay on
    // that grid and the last is the end itself.
    const xs = points(plot((x) => x, 0, 1.3, 10, { grid: [0, 4] }))[0]!.map(
      ([x]) => x,
    );
    assert.equal(xs.length, 5);
    [0, 0.4, 0.8, 1.2, 1.3].forEach((x, i) => near(xs[i]!, x, 1e-9));
  });

  void test("clips to a y range, ending each piece on the edge it crosses", () => {
    // y = x leaves through the top at x = 1 and stops there; y = -x,
    // coming down from above, enters through the top at x = -1.
    const up = points(plot((x) => x, 0, 2, 7, { y: [-1, 1] }));
    assert.equal(up.length, 1);
    const end = up[0]!.at(-1)!;
    near(end[0], 1, 1e-6);
    near(end[1], 1, 1e-12);
    const down = points(plot((x) => -x, -2, 0, 7, { y: [-1, 1] }));
    const start = down[0]![0]!;
    near(start[0], -1, 1e-6);
    near(start[1], 1, 1e-12);
    // Without a range it draws the whole graph, as before.
    assert.equal(points(plot((x) => x, 0, 2, 7))[0]!.at(-1)![0], 2);
  });

  void test("draws nothing over an empty x range", () => {
    assert.deepEqual(
      plot((x) => x, 1, 1),
      [],
    );
    assert.deepEqual(
      plot((x) => x, 2, 1),
      [],
    );
  });

  void test("reads numbers with exponents, as JavaScript writes them near zero", () => {
    const p = parseSvgPath(`M ${-2.220446049250313e-16} 1e-7 L 2 3`);
    assert.equal(p.length, 1);
    assert.ok(Math.abs(p[0]!.pts[0]!) < 1e-15);
  });
});
