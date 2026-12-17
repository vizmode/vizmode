/**
 * A region of many rings answers whether it holds a point through an
 * index of the rings' boxes; it must answer exactly as walking every
 * edge of every ring does.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Region } from "../src/region.ts";
import { contains } from "../src/region.ts";

/** The nonzero rule over every edge of every ring, the index's measure. */
function walked(rings: readonly Float64Array[], x: number, y: number): boolean {
  let winding = 0;
  for (const r of rings) {
    const n = r.length;
    for (let i = 0; i < n; i += 2) {
      const ax = r[i]!;
      const ay = r[i + 1]!;
      const bx = r[(i + 2) % n]!;
      const by = r[(i + 3) % n]!;
      if (ay <= y) {
        if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) {
          winding++;
        }
      } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) {
        winding--;
      }
    }
  }
  return winding !== 0;
}

/** A seeded stream in [0, 1). */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

void test("a region of many rings holds a point exactly as walking every edge does", () => {
  const next = stream(7);
  const rings: Float64Array[] = [];
  for (let k = 0; k < 400; k++) {
    // Small rings, some crossing themselves, some wound the other way,
    // some a ring and its reverse, which cancel; and a few long thin ones.
    const cx = next() * 100;
    const cy = next() * 100;
    const w = k % 37 === 0 ? 60 : 0.5 + next() * 4;
    const h = k % 41 === 0 ? 1e-7 : 0.5 + next() * 4;
    const pts: number[] = [];
    const n = 3 + Math.floor(next() * 6);
    for (let i = 0; i < n; i++) {
      pts.push(cx + (next() - 0.5) * w, cy + (next() - 0.5) * h);
    }
    rings.push(Float64Array.from(pts));
    if (k % 5 === 0) {
      const back: number[] = [];
      for (let i = pts.length - 2; i >= 0; i -= 2) {
        back.push(pts[i]!, pts[i + 1]!);
      }
      rings.push(Float64Array.from(back));
    }
  }
  const region: Region = {
    rings,
    box: { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity },
  };
  const points: [number, number][] = [];
  for (let i = 0; i < 20000; i++) {
    points.push([next() * 110 - 5, next() * 110 - 5]);
  }
  // Points on and just beside each ring's corners and box edges.
  for (const r of rings.slice(0, 120)) {
    let x0 = Infinity;
    let x1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]!);
      x1 = Math.max(x1, r[i]!);
      points.push([r[i]!, r[i + 1]!]);
    }
    const y = (r[1]! + r[3]!) / 2;
    for (const x of [x0, x1]) {
      for (const d of [0, 1e-300, 1e-15, 1e-12, 1e-9, 1e-6]) {
        points.push([x - d * Math.max(1, Math.abs(x)), y]);
        points.push([x + d * Math.max(1, Math.abs(x)), y]);
      }
    }
  }
  points.push([NaN, 50], [50, NaN], [Infinity, 50], [-Infinity, 50]);
  let held = 0;
  for (const [x, y] of points) {
    const want = walked(rings, x, y);
    held += want ? 1 : 0;
    assert.equal(contains(region, x, y), want, `at ${x}, ${y}`);
  }
  // The test means something only if the region holds some points.
  assert.ok(held > 500, `held ${held}`);
});
