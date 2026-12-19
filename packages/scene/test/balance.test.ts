/**
 * Balance (balance.ts): that its sizes are those measured, that the fluid
 * lags as the head turns, comes along and runs on as it stops, that the
 * jelly goes with the fluid that pushes it, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  BALANCE_BOUNDS,
  BEND,
  Balance,
  DUCT,
  MM,
  SPIN_STEPS,
  SPRING,
  SWELLING,
  balanceBuild,
  halfAt,
  momentAt,
} from "../src/balance.ts";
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
      nodes: [{ id: "b", use: "Balance", props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const anchors = (spin: number) =>
  Balance.anchors!(balanceBuild({ spin }), {} as never) as Record<
    string,
    [number, number]
  >;
/** Where a place on the canal is, the head's turn taken off it. */
const unturned = ([x, y]: [number, number], spin: number) => {
  const a = (momentAt(spin).turned * Math.PI) / 180;
  return [
    (x * Math.cos(a) - y * Math.sin(a)) / MM,
    (x * Math.sin(a) + y * Math.cos(a)) / MM,
  ] as const;
};
const signals = (spin: number) => {
  const m = draw({ spin }).marks.find((x) => x.key.includes("/signals"))!;
  return JSON.stringify(m).length;
};

void suite("balance", () => {
  void test("is drawn to the sizes measured, with nothing wrong at any count", () => {
    assert.ok(Math.abs(2 * halfAt(0) - DUCT) < 1e-9);
    assert.ok(Math.abs(2 * halfAt(118) - SWELLING) < 0.02, `${halfAt(118)}`);
    for (const spin of [0, 0.5, 1, 1.4, 2, 3, 4]) {
      assert.deepEqual(draw({ spin }).issues.map(formatIssue), [], `${spin}`);
    }
  });

  void test("the fluid lags as the head turns, comes along, and runs on as it stops", () => {
    assert.equal(SPIN_STEPS.length, 5);
    const lag = (s: number) => momentAt(s).lag;
    assert.equal(lag(0) + 0, 0);
    assert.ok(Math.abs(lag(1) - 1) < 1e-9);
    assert.ok(lag(2) > 0 && lag(2) < 0.05, `${lag(2)}`);
    assert.ok(lag(3) < -0.95, `${lag(3)}`);
    assert.ok(Math.abs(lag(4)) < 0.05, `${lag(4)}`);
    // Turning steadily, a third of the bend is left after one spring.
    assert.ok(Math.abs(lag(1 + SPRING / 14) - Math.exp(-1)) < 1e-6);
    assert.ok(Math.abs(momentAt(4).turned - 720) < 1e-6);
    assert.ok(momentAt(0).speed === 0 && momentAt(4).speed < 1e-9);
  });

  void test("the jelly bends the way the fluid goes, and no farther than it is pushed", () => {
    const rest = unturned(anchors(0).bend!, 0);
    const by = (spin: number) => {
      const [x, y] = unturned(anchors(spin).bend!, spin);
      return [x - rest[0], y - rest[1]] as const;
    };
    // To the right is clockwise, so what lags goes left along the front,
    // toward the vestibule.
    const [turning, stopped] = [by(1), by(3)];
    assert.ok(turning[0] < -0.2, `${turning[0]}`);
    assert.ok(stopped[0] > 0.2, `${stopped[0]}`);
    assert.ok(Math.abs(Math.hypot(...turning) - BEND) < 0.03);
    assert.ok(Math.hypot(...by(2)) < 0.05 && Math.hypot(...by(4)) < 0.05);
    // And the nerve says so: more signals one way, fewer the other.
    assert.ok(signals(1) > signals(0));
    assert.ok(signals(3) < signals(0));
  });

  void test("stays in one box however far the head turns, and nothing jumps", () => {
    // Placed by its middle, so the box is half its size each way.
    const [x0, y0, x1, y1] = BALANCE_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    for (const s of [0, 0.4, 0.8, 1, 1.15, 1.3, 1.5, 1.7, 2, 2.5, 3, 4]) {
      for (const m of draw({ spin: s }).marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
          `${s} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
    for (let s = 0; s < 4; s += 0.01) {
      const [a, b] = [momentAt(s), momentAt(s + 0.01)];
      assert.ok(Math.abs(a.lag - b.lag) < 0.06, `${s}`);
      assert.ok(b.turned >= a.turned - 1e-9, `${s}`);
    }
  });

  void test("refuses a count there is none of, in words", () => {
    for (const spin of [-1, 5]) {
      assert.match(
        draw({ spin }).issues.map(formatIssue).join(" "),
        /"spin" counts a turn of the head, from 0, still, to 4/,
      );
    }
  });
});
