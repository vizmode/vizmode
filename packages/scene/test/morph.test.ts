import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { alignPaths, lerpAligned } from "../src/morph.ts";
import type { Path } from "../src/path.ts";
import {
  circle,
  pathBounds,
  pointAt,
  polyline,
  segmentCount,
} from "../src/path.ts";

const triangle = polyline(
  [
    [0, 0],
    [2, 0],
    [1, 2],
  ],
  true,
);
const square = polyline(
  [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ],
  true,
);

function sameShape(a: Path, b: Path): void {
  // Subdivision and rotation must not change the outline itself.
  for (let t = 0; t <= 1; t += 0.125) {
    const p = pointAt(a, t)!;
    let nearest = Infinity;
    for (let u = 0; u <= 1; u += 0.002) {
      const q = pointAt(b, u)!;
      nearest = Math.min(nearest, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    assert.ok(
      nearest < 0.02,
      `point ${p.join(",")} is ${nearest} from the original outline`,
    );
  }
}

void suite("morph", () => {
  void test("gives both sides the same structure", () => {
    const { from, to } = alignPaths(triangle, square);
    assert.equal(from.length, to.length);
    assert.equal(segmentCount(from[0]!), segmentCount(to[0]!));
    assert.equal(from[0]!.pts.length, to[0]!.pts.length);
  });

  void test("keeps each outline's shape while aligning it", () => {
    const { from, to } = alignPaths(triangle, square);
    sameShape(from, triangle);
    sameShape(to, square);
  });

  void test("starts and ends exactly at the two outlines", () => {
    const aligned = alignPaths(triangle, circle(1, 1, 1));
    assert.equal(lerpAligned(aligned, 0), aligned.from);
    assert.equal(lerpAligned(aligned, 1), aligned.to);
    const mid = pathBounds(lerpAligned(aligned, 0.5));
    assert.ok(
      mid.x1 - mid.x0 > 1.5,
      "the midpoint is a real shape, not a collapse",
    );
  });

  void test("grows a missing subpath from a point", () => {
    const two = [...square, ...circle(5, 5, 1)];
    const { from, to } = alignPaths(square, two);
    assert.equal(from.length, 2);
    const grown = pathBounds([from[1]!]);
    assert.ok(grown.x1 - grown.x0 < 1e-9, "the added subpath starts collapsed");
    assert.ok(
      Math.abs((grown.x0 + grown.x1) / 2 - 5) < 0.1,
      "at the center of what it grows into",
    );
    assert.equal(to[1]!.pts.length, from[1]!.pts.length);
  });

  void test("rotates a closed outline's start to avoid twisting", () => {
    // The same square, but drawn starting from its opposite corner.
    const shifted = polyline(
      [
        [2, 2],
        [0, 2],
        [0, 0],
        [2, 0],
      ],
      true,
    );
    const { from, to } = alignPaths(shifted, square);
    // Aligned, the morph should barely move anything.
    for (let i = 0; i < from[0]!.pts.length; i++) {
      assert.ok(Math.abs(from[0]!.pts[i]! - to[0]!.pts[i]!) < 1e-9);
    }
  });
});
