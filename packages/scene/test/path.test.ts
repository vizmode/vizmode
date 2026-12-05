import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  circle,
  parseSvgPath,
  pathBounds,
  pathLength,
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
