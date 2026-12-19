/**
 * InsulinUptake (insulin-uptake.ts): insulin stays outside and the sugar
 * comes in through carriers it brings up; with no insulin none come, and
 * with a weak answer fewer.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  InsulinUptake,
  UPTAKE_STEPS,
  boundAt,
  drawUptake,
  glucoses,
  uptakeAnchors,
  uptakeBuild,
  vesicles,
} from "../src/insulin-uptake.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = UPTAKE_STEPS.length - 1;
const at = (uptake: number, diabetes = "none") =>
  uptakeBuild({ uptake, diabetes });
const keys = (uptake: number, diabetes = "none"): ReadonlySet<string> =>
  drawnKeys(drawUptake(at(uptake, diabetes)));
const inside = (uptake: number, diabetes = "none"): number =>
  glucoses(at(uptake, diabetes)).filter((g) => g.inside).length;

void suite("insulin uptake", () => {
  void test("binds, brings the carriers up, lets sugar in, and takes them back", () => {
    assert.equal(boundAt(at(0)), 0);
    assert.equal(boundAt(at(1)), 1);
    assert.ok(keys(0).has("vesicles"));
    assert.ok(!keys(2).has("vesicles"), "opened into the membrane");
    assert.ok(vesicles(at(2)).every((v) => v.open === 1));
    assert.equal(inside(2), 0);
    assert.ok(inside(3) > 0);
    assert.ok(!keys(4).has("insulin"), "gone, the carriers still up");
    assert.ok(vesicles(at(4)).every((v) => v.open === 1));
    assert.ok(keys(LAST).has("vesicles"), "taken back");
    assert.equal(inside(LAST), inside(4), "and what came in stays");
  });

  void test("insulin never goes in, and the sugar never goes out", () => {
    for (let i = 0; i <= 10 * LAST; i++) {
      const a = uptakeAnchors(at(i / 10));
      const p = a["insulin"];
      assert.ok(p === undefined || p[1] > 0, `insulin at ${i / 10}`);
      if (i > 0) {
        assert.ok(inside(i / 10) >= inside((i - 1) / 10), `${i / 10}`);
      }
    }
  });

  void test("with type 1 nothing comes, and with type 2 less gets in", () => {
    for (const t of [1, 3, LAST]) {
      assert.ok(!keys(t, "type1").has("insulin"));
      assert.equal(inside(t, "type1"), 0);
      assert.ok(vesicles(at(t, "type1")).every((v) => v.open === 0));
    }
    assert.ok(inside(3, "type2") > 0);
    assert.ok(inside(3, "type2") < inside(3));
    assert.ok(keys(1, "type2").has("insulin"), "the insulin is there");
  });

  void test("every count and kind is drawn within its box", () => {
    const box = InsulinUptake.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const diabetes of ["none", "type1", "type2"]) {
      for (let i = 0; i <= 10 * LAST; i++) {
        for (const [k, p] of Object.entries(
          uptakeAnchors(at(i / 10, diabetes)),
        )) {
          assert.ok(
            p[0] > box[0]! &&
              p[0] < box[2]! &&
              p[1] > box[1]! &&
              p[1] < box[3]!,
            `${k} at ${i / 10}, ${diabetes}: ${p.join(" ")}`,
          );
        }
      }
    }
  });

  void test("refuses a count past its last step in words", () => {
    assert.throws(
      () => uptakeBuild({ uptake: 6 }),
      /"uptake" counts the steps from no insulin to the carriers taken back, from 0 to 5, not 6/,
    );
  });
});
