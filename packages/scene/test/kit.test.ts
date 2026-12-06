import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  clamp,
  cycle,
  lerp,
  polar,
  remap,
  smoothstep,
  square,
  triangle,
  window,
  wrap,
} from "../src/kit.ts";
import { VIZMODE_MODULE } from "../src/std.ts";

function near(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("the timing kit", () => {
  void test("clamps, mixes and eases between 0 and 1", () => {
    assert.equal(clamp(1.5), 1);
    assert.equal(clamp(-2), 0);
    assert.equal(clamp(5, 0, 3), 3);
    assert.equal(lerp(2, 4, 0.25), 2.5);
    assert.equal(lerp(2, 4, 1.5), 5, "lerp is not clamped");
    assert.equal(smoothstep(-1), 0);
    assert.equal(smoothstep(0.5), 0.5);
    assert.equal(smoothstep(2), 1);
    // No speed at either end: a small step from 0 moves it far less.
    assert.ok(smoothstep(0.01) < 0.001);
  });

  void test("remaps a range onto another, held at the ends", () => {
    near(remap(0.35, 0.2, 0.5, 0, 90), 45);
    assert.equal(remap(0.1, 0.2, 0.5, 0, 90), 0);
    assert.equal(remap(0.9, 0.2, 0.5, 0, 90), 90);
    assert.equal(remap(0.5, 0.5, 0.5), 1, "an empty range is a step");
  });

  void test("opens a window of the cycle, eased as beats ease", () => {
    assert.equal(window(0.1, 0.2, 0.4), 0);
    near(window(0.3, 0.2, 0.4), 0.5);
    assert.equal(window(0.5, 0.2, 0.4), 1);
    near(window(0.25, 0.2, 0.4, "linear"), 0.25);
    // A snap opens at once where its window starts, as a beat's snap
    // changes on its word.
    assert.equal(window(0.2, 0.2, 0.4, "snap"), 0);
    assert.equal(window(0.21, 0.2, 0.4, "snap"), 1);
    assert.equal(window(0.3, 0.3, 0.3), 1, "a window of no width is a step");
  });

  void test("wraps a count of cycles into its phase, and counts whole ones", () => {
    near(wrap(3.25), 0.25);
    near(wrap(-0.25), 0.75);
    near(wrap(370, 360), 10);
    // A sum of steps that lands a hair short of 4 reads as 4.
    const almost = 0.1 * 3 + 3.7 - 1e-12;
    assert.equal(wrap(almost), 0);
    assert.deepEqual(cycle(almost), { n: 4, phase: 0 });
    const c = cycle(3.25);
    assert.equal(c.n, 3);
    near(c.phase, 0.25);
    assert.equal(cycle(-0.25).n, -1);
  });

  void test("gives triangle and square waves of a phase", () => {
    assert.equal(triangle(0), 0);
    assert.equal(triangle(0.5), 1);
    near(triangle(0.25), 0.5);
    near(triangle(1.75), 0.5);
    assert.equal(square(0.2), 1);
    assert.equal(square(0.7), 0);
    assert.equal(square(0.7, 0.8), 1);
  });

  void test("places a point by angle, around a center if given", () => {
    const [x, y] = polar(2, 90);
    near(x, 0);
    near(y, 2);
    const [cx, cy] = polar(1, 180, [3, 1]);
    near(cx, 2);
    near(cy, 1);
  });

  void test("is what component code imports from vizmode", () => {
    for (const name of [
      "clamp",
      "lerp",
      "smoothstep",
      "remap",
      "window",
      "ease",
      "wrap",
      "cycle",
      "triangle",
      "square",
      "polar",
      "blob",
      "blobOutline",
      "scatter",
    ]) {
      assert.equal(
        typeof (VIZMODE_MODULE as Record<string, unknown>)[name],
        "function",
        name,
      );
    }
  });
});
