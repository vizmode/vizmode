/**
 * MenstrualCycle (menstrual-cycle.ts): that each hormone peaks when it is
 * measured to, that the lining and the follicle are within their
 * measures, that the egg is let go after LH's peak and lives a day, that
 * the cycle ends where it begins, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import {
  BLEEDING,
  CYCLE_BOUNDS,
  DAYS,
  FERTILE,
  HORMONES,
  LH_PEAK,
  MenstrualCycle,
  OVULATION,
  dayOf,
  follicleAt,
  liningAt,
} from "../src/menstrual-cycle.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (day: number): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        {
          id: "t",
          use: "MenstrualCycle",
          props: { day },
          place: [{ center: [0, 0] }],
        },
      ],
      params: {},
      camera: {},
    },
    new Map([...STANDARD_COMPONENTS, ["MenstrualCycle", MenstrualCycle]]),
    shaper,
  );
const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => (m.key ?? "").split("/")));
const days = Array.from({ length: DAYS * 24 + 1 }, (_, i) => 1 + i / 24);
const peakOf = (f: (day: number) => number): number =>
  days.reduce((best, d) => (f(d) > f(best) ? d : best), 1);

void suite("menstrual cycle", () => {
  void test("has nothing wrong on any day, within its box", () => {
    const [x0, y0, x1, y1] = CYCLE_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    for (let day = 1; day <= 1 + DAYS; day += 1) {
      const f = draw(day);
      assert.deepEqual(f.issues.map(formatIssue), []);
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
          `day ${day} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("peaks each hormone when it is measured to", () => {
    assert.ok(Math.abs(peakOf(HORMONES.estradiol) - 13) < 0.1);
    for (const f of [HORMONES.lh, HORMONES.fsh]) {
      assert.ok(Math.abs(peakOf(f) - LH_PEAK) < 0.05);
    }
    // Six to nine days after LH's peak.
    const late = peakOf(HORMONES.progesterone) - LH_PEAK;
    assert.ok(late > 6 && late < 9, `${late}`);
    for (const f of Object.values(HORMONES)) {
      assert.ok(days.every((d) => f(d) >= 0 && f(d) <= 1));
      assert.equal(f(1), f(1 + DAYS));
    }
  });

  void test("thickens the lining and the follicle as measured", () => {
    for (const d of days) {
      const mm = liningAt(d);
      if (d >= BLEEDING && d <= 6) {
        assert.ok(mm >= 1 && mm <= 4, `day ${d}: ${mm}`);
      } else if (d >= 10 && d <= OVULATION) {
        assert.ok(mm >= 4 && mm <= 8, `day ${d}: ${mm}`);
      } else if (d >= OVULATION + 1 && d <= DAYS) {
        assert.ok(mm >= 7 && mm <= 14, `day ${d}: ${mm}`);
      }
    }
    assert.equal(liningAt(1), liningAt(1 + DAYS));
    const before = follicleAt(OVULATION - 1);
    assert.ok(before >= 22 && before <= 30, `${before}`);
  });

  void test("lets the egg go after LH's peak, for a day", () => {
    const hours = (OVULATION - LH_PEAK) * 24;
    assert.ok(hours >= 10 && hours <= 12, `${hours}`);
    assert.ok(keys(draw(13.9)).has("follicle"));
    assert.ok(!keys(draw(13.9)).has("corpusLuteum"));
    assert.ok(keys(draw(14.1)).has("corpusLuteum"));
    assert.ok(keys(draw(14.5)).has("egg"));
    assert.ok(!keys(draw(16)).has("egg"));
    assert.deepEqual([...FERTILE], [9, 15]);
  });

  void test("bleeds in the period alone, and goes round", () => {
    assert.ok(keys(draw(2)).has("blood"));
    assert.ok(!keys(draw(10)).has("blood"));
    assert.ok(!keys(draw(25)).has("blood"));
    assert.equal(dayOf(1 + DAYS), 1);
    assert.equal(dayOf(10 + 2 * DAYS), 10);
  });

  void test("refuses a day before the first", () => {
    assert.match(
      draw(0).issues.map(formatIssue).join("\n"),
      /"day" counts from 1, the first day of bleeding, not 0/,
    );
  });
});
