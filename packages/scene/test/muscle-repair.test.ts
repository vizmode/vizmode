/**
 * MuscleRepair (muscle-repair.ts): lengthening while it pulls overstretches
 * the weakest sarcomeres; the lactate is gone within the hour and the
 * soreness comes a day or two on; satellite cells fuse into the fibers as
 * new nuclei, and with training the fibers grow thicker, not more numerous.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  FIBERS,
  MuscleRepair,
  TRAIN_STEPS,
  damageAt,
  drawRepair,
  lactateAt,
  lengthsAt,
  radiusAt,
  repairAnchors,
  repairBuild,
  sorenessAt,
  stretchAt,
} from "../src/muscle-repair.ts";
import { THICK, THIN } from "../src/muscle.ts";
import type { Element } from "../src/draw.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = TRAIN_STEPS.length - 1;
const rb = (train: number) => repairBuild({ train });
const keys = (train: number) => drawnKeys(drawRepair(rb(train)));
const moments = Array.from({ length: 20 * LAST + 1 }, (_, i) => i / 20);

/** The first element keyed so, under a group keyed so. */
function find(els: readonly Element[], key: string): Element | undefined {
  for (const e of els) {
    if (e.key === key) {
      return e;
    }
    if (e.kind === "group") {
      const inner = find(e.children, key);
      if (inner !== undefined) {
        return inner;
      }
    }
  }
  return undefined;
}

/** How many circles a part's one path of dots draws. */
function circles(train: number, under: string, key: string): number {
  const g = find(drawRepair(rb(train)), under);
  assert.ok(g?.kind === "group");
  const p = find(g.children, key);
  assert.ok(p?.kind === "group");
  const d = p.children[0];
  assert.ok(d?.kind === "path" && typeof d.d !== "string");
  return d.d.length;
}

void suite("muscle repair", () => {
  void test("the damage comes only from lengthening, past where the filaments overlap", () => {
    const first = moments.find((t) => damageAt(t) > 0)!;
    assert.ok(
      stretchAt(first) > 0.5,
      `damaged at ${first} before it lengthened`,
    );
    // At its longest, a weak sarcomere's thin filaments no longer reach the thick.
    const L = lengthsAt(1);
    assert.ok(L.weak / 2 - THIN > THICK / 2, `${L.weak}`);
    assert.ok(L.others / 2 - THIN < THICK / 2, `${L.others}`);
    assert.ok(keys(1).has("damage") && keys(3).has("damage"));
    assert.ok(!keys(0).has("damage") && !keys(4).has("damage"));
  });

  void test("the lactate is gone within the hour, before anything is sore", () => {
    for (const t of moments) {
      assert.ok(lactateAt(t) < 0.02 || sorenessAt(t) < 0.02, `${t}`);
    }
    assert.ok(lactateAt(1) > 0.9);
    assert.ok(lactateAt(2) < 0.01 && sorenessAt(2) < 0.01 && damageAt(2) > 0.9);
    assert.ok(sorenessAt(3) > 0.9 && lactateAt(3) === 0);
    assert.ok(sorenessAt(4) < 0.01 && sorenessAt(LAST) === 0);
  });

  void test("the satellite cells give the fibers new nuclei", () => {
    const before = circles(0, "fascicle", "nuclei");
    assert.equal(before, 2 * FIBERS);
    assert.ok(circles(4, "fascicle", "nuclei") > before);
    assert.ok(keys(3).has("macrophages") && !keys(LAST).has("macrophages"));
  });

  void test("the fibers grow thicker, with more myofibrils, and no more of them", () => {
    assert.ok(radiusAt(LAST) > 1.2 * radiusAt(0));
    assert.equal(radiusAt(4), radiusAt(0));
    const fibers = (t: number) => circles(t, "fascicle", "fibers");
    assert.equal(fibers(0), FIBERS);
    assert.equal(fibers(LAST), FIBERS);
    assert.ok(
      circles(LAST, "fascicle", "myofibrils") >
        1.3 * circles(0, "fascicle", "myofibrils"),
    );
  });

  void test("every count is drawn, its anchors within its box, and refuses in words", () => {
    const box = MuscleRepair.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const t of moments) {
      for (const [k, p] of Object.entries(repairAnchors(rb(t)))) {
        assert.ok(
          p[0] > box[0]! && p[0] < box[2]! && p[1] > box[1]! && p[1] < box[3]!,
          `${k} at ${t}: ${p.join(" ")}`,
        );
      }
    }
    assert.throws(() => rb(LAST + 0.5), /"train" counts the steps/);
    assert.throws(() => rb(-1), /from 0 to 5/);
  });
});
