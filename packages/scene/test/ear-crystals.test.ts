/**
 * LooseCrystals (ear-crystals.ts): that the crystals go where down is,
 * that their fall bends the jelly while the head is still, each way in its
 * turn, and no harder than that many can, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { FASTEST, PEAK } from "../src/balance.ts";
import {
  CRYSTALS,
  CRYSTALS_BOUNDS,
  FEELS,
  LIE_STEPS,
  lieAt,
} from "../src/ear-crystals.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "c", use: "LooseCrystals", props, place: [{ center: [0, 0] }] },
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
/**
 * Where a part is on the page, as its marks' middle. A part is a whole
 * segment of a key: the view's own key, crystalsView, holds every part.
 */
const middle = (lie: number, key: string) => {
  const boxes = draw({ lie })
    .marks.filter((m) => m.key.split("/").includes(key))
    .map((m) => markBox(m));
  assert.ok(boxes.length > 0, key);
  return [
    (Math.min(...boxes.map((b) => b.x0)) +
      Math.max(...boxes.map((b) => b.x1))) /
      2,
    (Math.min(...boxes.map((b) => b.y0)) +
      Math.max(...boxes.map((b) => b.y1))) /
      2,
  ] as const;
};

void suite("loose crystals", () => {
  void test("rest at the lowest place, and are left high when the head lies back", () => {
    assert.equal(LIE_STEPS.length, 7);
    const bone = middle(0, "bone");
    const [sitting, lain, settled, up] = [0, 1, 3, 4].map((l) =>
      middle(l, "crystals"),
    ) as [
      readonly [number, number],
      readonly [number, number],
      readonly [number, number],
      readonly [number, number],
    ];
    // Lowest, then level with the canal's middle, in front; then lowest
    // again; then level, behind.
    assert.ok(sitting[1] < bone[1] - 1.5 && settled[1] < bone[1] - 1.5);
    assert.ok(lain[0] > bone[0] + 1.5 && Math.abs(lain[1] - bone[1]) < 0.5);
    assert.ok(up[0] < bone[0] - 1.5 && Math.abs(up[1] - bone[1]) < 0.5);
  });

  void test("bend the jelly with the head still, away from the vestibule and then toward it", () => {
    for (const still of [1, 2, 3, 4, 5, 6]) {
      assert.ok(lieAt(still).speed < 0.02, `${still}`);
    }
    assert.ok(Math.abs(lieAt(0).back) < 1e-9);
    assert.ok(Math.abs(lieAt(2).back - 90) < 1);
    assert.ok(Math.abs(lieAt(5).back) < 1);
    // The turn's own bend is over when the head stops.
    assert.ok(Math.abs(lieAt(1).lag) < 0.15 && Math.abs(lieAt(4).lag) < 0.15);
    assert.ok(lieAt(2).lag < -0.8 && lieAt(5).lag > 0.8);
    assert.ok(Math.abs(lieAt(3).lag) < 0.1 && Math.abs(lieAt(6).lag) < 0.1);
    // At 2 it is bent as far as the fall bends it, near enough, and never
    // farther than that many crystals can.
    const falling = Array.from({ length: 200 }, (_, i) => lieAt(1 + i / 100));
    const most = Math.max(...falling.map((m) => -m.lag));
    assert.ok(most + lieAt(2).lag < 0.03, `${most}`);
    assert.ok(most < (CRYSTALS * FEELS) / FASTEST / PEAK);
  });

  void test("has nothing wrong at any count, within its box", () => {
    const [x0, y0, x1, y1] = CRYSTALS_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    for (let lie = 0; lie <= 6; lie += 0.25) {
      const f = draw({ lie });
      assert.deepEqual(f.issues.map(formatIssue), [], `${lie}`);
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
          `${lie} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("refuses a count there is none of, in words", () => {
    for (const lie of [-1, 7]) {
      assert.match(
        draw({ lie }).issues.map(formatIssue).join(" "),
        /"lie" counts lying down and sitting up, from 0, sitting, to 6/,
      );
    }
  });
});
