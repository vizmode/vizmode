import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Item, Vec3 } from "../src/bsp.ts";
import { normalOf, order, partition, relax } from "../src/bsp.ts";
import { monotoneDepths } from "../src/mesh.ts";

/** A square in the plane z = h, counter-clockwise seen from above. */
function square(h: number, size = 1, dx = 0): Item {
  return {
    points: [
      [dx - size, -size, h],
      [dx + size, -size, h],
      [dx + size, size, h],
      [dx - size, size, h],
    ],
  };
}

const ABOVE: Vec3 = [0.3, 0.2, 10];
const BELOW: Vec3 = [0.3, 0.2, -10];

void suite("partition", () => {
  void test("stacked sheets draw the far one first, from either side", () => {
    // Layers of folded paper a hair apart, the larger one beneath, as a
    // sort by their centers' depth gets wrong once the view tilts.
    const items = [square(0, 2), square(0.02, 1, 0.8), square(0.04, 0.5)];
    const p = partition(items);
    assert.deepEqual(
      order(p, ABOVE).map((q) => q.item),
      [0, 1, 2],
    );
    assert.deepEqual(
      order(p, BELOW).map((q) => q.item),
      [2, 1, 0],
    );
    // Seen at a slant from far to one side, still the same layering.
    assert.deepEqual(
      order(p, [40, 0, 3]).map((q) => q.item),
      [0, 1, 2],
    );
  });

  void test("faces that pass through each other are cut where they cross, and each piece keeps its number as the view turns", () => {
    const flat = square(0, 1);
    const upright: Item = {
      points: [
        [0, -1, -1],
        [0, 1, -1],
        [0, 1, 1],
        [0, -1, 1],
      ],
    };
    const p = partition([flat, upright]);
    assert.equal(p.pieces, 3);
    const views: Vec3[] = [ABOVE, BELOW, [10, 1, 1], [-10, 1, 1]];
    const keys = views.map((eye) =>
      order(p, eye)
        .map((q) => `${q.item}.${q.piece}`)
        .sort(),
    );
    for (const k of keys) {
      assert.deepEqual(k, keys[0]);
    }
    // The flat's plane cuts the upright in two: seen from above, the
    // half below the flat draws before it and the half above after.
    const seq = order(p, [3, 0.5, 6]);
    const at = (item: number, z: number) =>
      seq.findIndex(
        (q) =>
          q.item === item &&
          q.points.every((v) => (z > 0 ? v[2] >= -1e-9 : v[2] <= 1e-9)),
      );
    assert.ok(at(1, -1) < seq.findIndex((q) => q.item === 0));
    assert.ok(at(1, 1) > seq.findIndex((q) => q.item === 0));
  });

  void test("a cut piece knows which of its edges are the face's own outline", () => {
    const p = partition([
      square(0, 1),
      {
        points: [
          [0, -2, -1],
          [0, 2, -1],
          [0, 2, 1],
          [0, -2, 1],
        ],
      },
    ]);
    const pieces = order(p, ABOVE).filter((q) => q.item === 1);
    assert.equal(pieces.length, 2);
    for (const q of pieces) {
      // Three of each half's four edges are the upright's own; the one
      // along the flat's plane is the cut.
      assert.equal(q.rim!.filter(Boolean).length, 3);
      const k = q.rim!.indexOf(false);
      const a = q.points[k]!;
      const b = q.points[(k + 1) % q.points.length]!;
      assert.ok(Math.abs(a[2]) < 1e-9 && Math.abs(b[2]) < 1e-9);
    }
  });

  void test("a line lying on a face draws just after it, and one through it is cut", () => {
    const crease: Item = {
      line: true,
      points: [
        [-1, 0, 0],
        [1, 0, 0],
      ],
    };
    const pole: Item = {
      line: true,
      points: [
        [0.5, 0.5, -1],
        [0.5, 0.5, 1],
      ],
    };
    const p = partition([square(0, 1), crease, pole]);
    const seq = order(p, ABOVE).map((q) => `${q.item}.${q.piece}`);
    assert.ok(seq.indexOf("1.0") === seq.indexOf("0.0") + 1);
    // The pole's half below the sheet first, then the sheet, then the
    // half above.
    const poles = seq.filter((k) => k.startsWith("2."));
    assert.equal(poles.length, 2);
    assert.ok(seq.indexOf(poles[0]!) < seq.indexOf("0.0"));
    assert.ok(seq.indexOf(poles[1]!) > seq.indexOf("0.0"));
  });

  void test("faces with no area are left out", () => {
    const p = partition([
      {
        points: [
          [0, 0, 0],
          [1, 1, 1],
          [2, 2, 2],
        ],
      },
      square(0),
    ]);
    assert.deepEqual(
      order(p, ABOVE).map((q) => q.item),
      [1],
    );
    assert.equal(
      normalOf([
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ]),
      null,
    );
  });
});

void suite("relax", () => {
  void test("keeps the order of pieces that overlap, and otherwise draws the farthest first", () => {
    // 0 must come before 1 (they overlap); 2 overlaps neither and is
    // the farthest, so it moves to the front.
    const boxes: [number, number, number, number][] = [
      [0, 0, 1, 1],
      [0.5, 0.5, 1.5, 1.5],
      [5, 5, 6, 6],
    ];
    assert.deepEqual(relax(boxes, [1, 5, 9]), [2, 0, 1]);
    // Overlapping pieces keep the partition's order even when depth
    // would say otherwise.
    assert.deepEqual(relax(boxes.slice(0, 2), [1, 5]), [0, 1]);
  });
});

void suite("monotoneDepths", () => {
  void test("leaves depths that already fall alone, and pools those that rise", () => {
    assert.deepEqual(monotoneDepths([5, 3, 1]), [5, 3, 1]);
    assert.deepEqual(monotoneDepths([5, 1, 3, 0]), [5, 2, 2, 0]);
    const d = monotoneDepths([1, 4, 2, 8, 0, 3]);
    for (let i = 1; i < d.length; i++) {
      assert.ok(d[i]! <= d[i - 1]!);
    }
  });
});
