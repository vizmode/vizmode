/**
 * Respiration (respiration.ts): photosynthesis run back, in the same
 * atoms and colors, with everything that goes in counted out again.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawnKeys } from "../src/unseen.ts";
import {
  BACK,
  COUNTS,
  HUES,
  MADE,
  MEMBRANE_ATP,
  MEMBRANE_PROTONS,
  PUMPED,
  PUMPS,
  RESPIRATION_VIEWS,
  RESPIRE_STEPS,
  Respiration,
  WHEEL,
  membraneCounts,
  respirationBuild,
  respirationCounts,
} from "../src/respiration.ts";
import { HUES as LEAF } from "../src/photosynthesis.ts";
import type { Element } from "../src/draw.ts";

const draw = (props: Record<string, unknown>): Element[] =>
  Respiration.render(Respiration.props.parse(props), {} as never) as Element[];
const keys = (props: Record<string, unknown>): ReadonlySet<string> =>
  drawnKeys(draw(props));
/** Its molecules at a count, each with how many of each atom. */
const made = (respire: number): Record<string, Record<string, number>> => {
  const out: Record<string, Record<string, number>> = {};
  for (const a of respirationCounts(respire).atoms) {
    const m = (out[a.of] ??= {});
    m[a.element] = (m[a.element] ?? 0) + 1;
  }
  return out;
};

const LAST = RESPIRE_STEPS.length - 1;

void suite("respiration", () => {
  void test("takes in a sugar, oxygen and water, and gives out carbon dioxide and water", () => {
    assert.deepEqual(made(0), {
      sugar: { carbon: 3, oxygenOfSugar: 3, hydrogen: 6 },
      water: { oxygenOfSugar: 3, hydrogen: 6 },
      oxygen: { oxygenIn: 6 },
    });
    assert.deepEqual(made(LAST), {
      carbonDioxide: { carbon: 3, oxygenOfSugar: 6 },
      newWater: { oxygenIn: 6, hydrogen: 12 },
    });
  });

  void test("loses no atom and makes none on the way", () => {
    const all = respirationCounts(0).atoms.map((a) => a.element);
    for (let i = 0; i <= 80; i++) {
      assert.deepEqual(
        respirationCounts(i / 20).atoms.map((a) => a.element),
        all,
        `${i / 20}`,
      );
    }
  });

  void test("the oxygen breathed in ends in water and none of it in carbon dioxide", () => {
    for (const a of respirationCounts(LAST).atoms) {
      if (a.element === "oxygenIn") {
        assert.equal(a.of, "newWater");
      }
    }
  });

  void test("is in photosynthesis's colors, so one runs into the other", () => {
    assert.equal(HUES.oxygenIn, LEAF.waters);
    assert.equal(HUES.oxygenOfSugar, LEAF.carbons);
    assert.equal(HUES.carbon, LEAF.carbon);
    assert.equal(HUES.atp, LEAF.atp);
  });

  void test("counts its protons and its ATP: 32 to a glucose", () => {
    assert.equal(PUMPED, 56);
    assert.equal(MADE, 16);
    assert.equal(respirationCounts(0).atp, 0);
    assert.equal(respirationCounts(1).atp, 1);
    assert.equal(respirationCounts(2).atp, COUNTS.direct);
    assert.equal(respirationCounts(3).atp, COUNTS.direct);
    assert.equal(respirationCounts(3).protonsOut, PUMPED);
    assert.equal(respirationCounts(LAST).atp, MADE);
    assert.equal(respirationCounts(LAST).protonsOut, 0);
  });

  void test("across the membrane, what is pumped comes back and turns the wheel", () => {
    assert.deepEqual(
      PUMPS.map((p) => [p.name, p.each]),
      [
        ["complexI", 4],
        ["complexIII", 4],
        ["complexIV", 2],
      ],
    );
    assert.equal(membraneCounts(2).out, 0);
    assert.equal(membraneCounts(3).out, MEMBRANE_PROTONS);
    assert.equal(membraneCounts(LAST).out, MEMBRANE_PROTONS - BACK);
    assert.equal(membraneCounts(LAST).atp, MEMBRANE_ATP);
    // One turn: the eight of its wheel, and the three ATP of its head.
    assert.equal(BACK, WHEEL);
    assert.ok(Math.abs(membraneCounts(LAST).turns - 1) < 1e-9);
  });

  void test("each step shows what it is about", () => {
    const body = (respire: number) => keys({ respire });
    assert.ok(body(0).has("sugar") && body(0).has("oxygen"));
    assert.ok(body(1).has("pyruvate") && !body(1).has("sugar"));
    assert.ok(body(2).has("carbonDioxide") && !body(2).has("pyruvate"));
    assert.ok(body(3).has("protons") && body(3).has("newWater"));
    assert.ok(!body(3).has("oxygen"));
    assert.ok(body(4).has("atp") && !body(4).has("protons"));
    const near = (respire: number) => keys({ view: "membrane", respire });
    for (const r of RESPIRE_STEPS.keys()) {
      for (const k of ["complexI", "complexIV", "atpSynthase", "protons"]) {
        assert.ok(near(r).has(k), `${k} at ${r}`);
      }
    }
    assert.ok(near(2.5).has("electrons") && !near(2).has("electrons"));
    assert.ok(near(4).has("atp") && !near(3).has("atp"));
  });

  void test("stays within its box at every count", () => {
    for (const view of RESPIRATION_VIEWS) {
      const p = Respiration.props.parse({ view });
      const box = Respiration.bounds!(p, {} as never) as readonly number[];
      for (let i = 0; i <= 40; i++) {
        const { atoms } = respirationCounts(i / 10);
        for (const a of view === "mitochondrion" ? atoms : []) {
          assert.ok(
            a.at[0] > box[0]! + 0.05 &&
              a.at[0] < box[2]! - 0.05 &&
              a.at[1] > box[1]! + 0.05 &&
              a.at[1] < box[3]! - 0.05,
            `${a.of} at ${i / 10}: ${a.at.join(" ")}`,
          );
        }
      }
    }
  });

  void test("oxygen waits on end between the folds, clear of both", () => {
    for (const r of [1, 1.5, 2]) {
      const pairs = new Map<number, number[]>();
      for (const a of respirationCounts(r).atoms) {
        if (a.of === "oxygen") {
          pairs.set(a.which, [...(pairs.get(a.which) ?? []), a.at[0]]);
        }
      }
      assert.equal(pairs.size, 3);
      for (const [one, other] of pairs.values()) {
        assert.ok(Math.abs(one! - other!) < 1e-9, `${one} ${other} at ${r}`);
      }
    }
  });

  void test("refuses a count past its last step in words", () => {
    assert.throws(
      () => respirationBuild({ respire: 5 }),
      /"respire" runs from 0 to 4, not 5/,
    );
  });
});
