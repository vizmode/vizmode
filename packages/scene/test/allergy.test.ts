/**
 * Allergy (allergy.ts): nothing happens at the first meeting, the IgE
 * made then waits on the mast cell, and the second meeting sets it off.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  ALLERGY_STEPS,
  Allergy,
  allergensAt,
  allergyAnchors,
  allergyBuild,
  antibodiesAt,
  drawAllergy,
  granulesAt,
  histamineAt,
} from "../src/allergy.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = ALLERGY_STEPS.length - 1;
const at = (allergy: number, allergic = true) =>
  allergyBuild({ allergy, allergic });
const keys = (allergy: number, allergic = true): ReadonlySet<string> =>
  drawnKeys(drawAllergy(at(allergy, allergic)));

void suite("allergy", () => {
  void test("nothing is let go before the second meeting", () => {
    const whole = granulesAt(at(0)).length;
    for (let i = 0; i <= 40; i++) {
      const b = at(i / 10);
      assert.equal(histamineAt(b).length, 0, `${i / 10}`);
      assert.equal(granulesAt(b).length, whole, `${i / 10}`);
      assert.ok(!drawnKeys(drawAllergy(b)).has("leakedFluid"));
    }
    assert.ok(histamineAt(at(LAST)).length > 0);
    assert.ok(granulesAt(at(LAST)).length < whole);
    assert.ok(keys(LAST).has("leakedFluid"));
  });

  void test("the IgE made at the first meeting waits on the mast cell", () => {
    assert.equal(antibodiesAt(at(1)).length, 0);
    assert.ok(keys(2).has("plasmaCells"));
    const armed = antibodiesAt(at(3));
    assert.ok(armed.length > 1 && armed.every((a) => a.seated));
    assert.ok(keys(3).has("antibodies"));
    assert.ok(!keys(3).has("allergen"), "the first allergen is gone");
    assert.deepEqual(
      antibodiesAt(at(4)),
      armed,
      "and is there when it comes again",
    );
  });

  void test("the second meeting's allergen comes to rest between two IgE", () => {
    const near = (b: ReturnType<typeof at>): number => {
      const a = allergyAnchors(b);
      const m = a["mastCell"]!;
      const p = a["allergen"]!;
      return Math.hypot(p[0] - m[0], p[1] - m[1]);
    };
    assert.ok(
      near(at(4)) < near(at(4, false)),
      "and not in a body that isn't allergic",
    );
    assert.ok(allergensAt(at(4)).length > 0);
  });

  void test("a body that isn't allergic meets it twice, and nothing happens", () => {
    for (const t of [1, 2, 3, 4, LAST]) {
      const k = keys(t, false);
      for (const part of [
        "antibodies",
        "plasmaCells",
        "histamine",
        "leakedFluid",
        "helperTCell",
      ]) {
        assert.ok(!k.has(part), `${part} at ${t}`);
      }
    }
    assert.ok(keys(4, false).has("allergen"));
  });

  void test("every count is drawn within its box", () => {
    const box = Allergy.bounds!({} as never, {} as never) as readonly number[];
    for (const allergic of [true, false]) {
      for (let i = 0; i <= 10 * LAST; i++) {
        for (const [k, p] of Object.entries(
          allergyAnchors(at(i / 10, allergic)),
        )) {
          assert.ok(
            p[0] > box[0]! &&
              p[0] < box[2]! &&
              p[1] > box[1]! &&
              p[1] < box[3]!,
            `${k} at ${i / 10}: ${p.join(" ")}`,
          );
        }
      }
    }
  });

  void test("refuses a count past its last step in words", () => {
    assert.throws(
      () => allergyBuild({ allergy: 6 }),
      /"allergy" counts the steps from before the first meeting to the second one's end, from 0 to 5, not 6/,
    );
  });
});
