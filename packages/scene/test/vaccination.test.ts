/**
 * Vaccination (vaccination.ts) and HerdImmunity (herd-immunity.ts): the
 * memory stays when the antibodies have gone, a booster raises it from
 * where it was, the germ met after a vaccine never makes one ill, and in
 * a crowd the germ goes only where it can reach.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  BABIES,
  FIRST,
  HerdImmunity,
  PEOPLE,
  SPREAD_STEPS,
  drawHerd,
  herdAnchors,
  herdBuild,
  reachOf,
  vaccinatedOf,
} from "../src/herd-immunity.ts";
import {
  ILL,
  VACCINATE_STEPS,
  Vaccination,
  antibodyAt,
  drawVaccination,
  germAt,
  memoryAt,
  vaccinationAnchors,
  vaccinationBuild,
} from "../src/vaccination.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = VACCINATE_STEPS.length - 1;
const SPREAD = SPREAD_STEPS.length - 1;
const vac = (vaccinate: number, vaccinated = true) =>
  vaccinationBuild({ vaccinate, vaccinated });
const keys = (vaccinate: number, vaccinated = true): ReadonlySet<string> =>
  drawnKeys(drawVaccination(vac(vaccinate, vaccinated)));
const moments = Array.from({ length: 10 * LAST + 1 }, (_, i) => i / 10);

void suite("vaccination", () => {
  void test("the antibodies fall and the memory stays", () => {
    assert.ok(antibodyAt(2, true) < antibodyAt(1, true) / 2);
    assert.ok(memoryAt(2, true) > 0.8 * memoryAt(1, true));
    assert.ok(antibodyAt(4, true) < antibodyAt(3, true) / 2);
    assert.ok(memoryAt(4, true) > 0.8 * memoryAt(3, true));
  });

  void test("a booster raises the memory from where it was, sooner and higher", () => {
    assert.ok(memoryAt(3, true) > memoryAt(2, true) + 0.2);
    assert.ok(antibodyAt(3, true) > antibodyAt(1, true));
    // Half its height reached in less time after the booster than after the first dose.
    const half = (from: number, top: number): number =>
      moments.find((t) => t > from && antibodyAt(t, true) >= top / 2)! - from;
    assert.ok(half(2.3, antibodyAt(3, true)) <= half(0.3, antibodyAt(1, true)));
  });

  void test("vaccinated, the germ never makes one ill; never vaccinated, it does", () => {
    for (const t of moments) {
      assert.ok(germAt(t, true) < ILL, `${t}`);
    }
    assert.ok(germAt(LAST, false) > ILL);
    assert.ok(antibodyAt(LAST, false) < antibodyAt(LAST, true));
  });

  void test("a vaccine has no germ in it, and the germ comes only at the end", () => {
    for (const t of moments.filter((t) => t <= 4)) {
      assert.ok(!keys(t).has("germs"), `${t}`);
      assert.ok(!keys(t, false).has("germs"), `${t}`);
    }
    assert.ok(keys(1).has("vaccine") && keys(3).has("vaccine"));
    assert.ok(!keys(2).has("vaccine") && !keys(4).has("vaccine"));
    for (const t of moments) {
      assert.ok(!keys(t, false).has("vaccine"), `${t}`);
    }
  });

  void test("never vaccinated, nothing happens until the germ", () => {
    for (const t of moments.filter((t) => t <= 4)) {
      assert.ok(!keys(t, false).has("memoryCells"), `${t}`);
      assert.ok(!keys(t, false).has("antibodies"), `${t}`);
    }
  });

  void test("every moment is drawn, its anchors within its box, and refuses in words", () => {
    const box = Vaccination.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const vaccinated of [true, false]) {
      for (const t of moments) {
        assert.ok(drawVaccination(vac(t, vaccinated)).length > 0);
        for (const [k, p] of Object.entries(
          vaccinationAnchors(vac(t, vaccinated)),
        )) {
          assert.ok(
            p[0] > box[0]! &&
              p[0] < box[2]! &&
              p[1] > box[1]! &&
              p[1] < box[3]!,
            `${k} at ${t}: ${p.join(" ")}`,
          );
        }
      }
    }
    assert.throws(() => vac(LAST + 0.5), /"vaccinate" counts the years/);
    assert.throws(() => vac(-1), /from 0 to 5/);
  });
});

void suite("herd immunity", () => {
  const herd = (spread: number, vaccinated = 0.8) =>
    herdBuild({ spread, vaccinated });

  void test("the germ never reaches anyone vaccinated", () => {
    for (const share of [0.2, 0.5, 0.8, 1]) {
      const immune = vaccinatedOf(share);
      const when = reachOf(share);
      for (const k of immune) {
        assert.equal(when[k], undefined, `${share}: ${k}`);
      }
    }
  });

  void test("with most vaccinated it can't reach the babies; with none it reaches everyone", () => {
    for (const share of [0.8, 0.9]) {
      for (const k of BABIES) {
        assert.equal(reachOf(share)[k], undefined, `${share}`);
      }
    }
    const all = reachOf(0);
    assert.ok(all.every((w) => w !== undefined && w <= SPREAD));
    for (const k of BABIES) {
      assert.ok(drawnKeys(drawHerd(herd(SPREAD, 0))).has("babies"));
      assert.notEqual(all[k], undefined);
    }
  });

  void test("the one already ill stays ill, whatever the share", () => {
    for (const share of [0, 0.5, 1]) {
      assert.equal(vaccinatedOf(share).has(FIRST), false);
      for (let s = 0; s <= SPREAD; s++) {
        assert.ok(drawnKeys(drawHerd(herd(s, share))).has("firstCase"));
      }
    }
    assert.equal(vaccinatedOf(1).size, PEOPLE.length - 1 - BABIES.length);
  });

  void test("every count is drawn, its anchors within its box, and refuses in words", () => {
    const box = HerdImmunity.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const share of [0, 0.5, 0.8, 1]) {
      for (let i = 0; i <= 10 * SPREAD; i++) {
        for (const [k, p] of Object.entries(herdAnchors(herd(i / 10, share)))) {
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
    assert.throws(() => herd(SPREAD + 1), /"spread" counts the times/);
    assert.throws(() => herd(1, 1.5), /"vaccinated" is the share/);
  });
});
