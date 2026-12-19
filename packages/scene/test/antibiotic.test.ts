/**
 * Antibiotic (antibiotic.ts) and AntibioticResistance (resistance.ts): an
 * antibiotic acts on what a bacterium has and a virus hasn't, and a course
 * leaves alive the bacteria that can live through it, whose offspring are
 * like them.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  ACT_STEPS,
  Antibiotic,
  VIRUS,
  antibioticAnchors,
  antibioticBuild,
  drawAntibiotic,
  moleculesOf,
} from "../src/antibiotic.ts";
import {
  AntibioticResistance,
  COURSE_STEPS,
  RESISTANT,
  drawResistance,
  populationAt,
  resistanceAnchors,
  resistanceBuild,
} from "../src/resistance.ts";
import { drawnKeys } from "../src/unseen.ts";
import type { Element } from "../src/draw.ts";

const LAST = ACT_STEPS.length - 1;
const DRUGS = ["penicillin", "tetracycline"] as const;
const ab = (act: number, drug: (typeof DRUGS)[number] = "penicillin") =>
  antibioticBuild({ act, drug });
const keys = (act: number, drug: (typeof DRUGS)[number] = "penicillin") =>
  drawnKeys(drawAntibiotic(ab(act, drug)));
const moments = (last: number) =>
  Array.from({ length: 10 * last + 1 }, (_, i) => i / 10);
const inside = (
  box: readonly number[],
  anchors: Readonly<Record<string, readonly number[]>>,
  what: string,
) => {
  for (const [k, p] of Object.entries(anchors)) {
    assert.ok(
      p[0]! > box[0]! && p[0]! < box[2]! && p[1]! > box[1]! && p[1]! < box[3]!,
      `${k} at ${what}: ${p.join(" ")}`,
    );
  }
};
const virusOf = (els: readonly Element[]): string =>
  JSON.stringify(els.filter((e) => e.key === "adenovirus"));

void suite("antibiotic", () => {
  void test("the virus is the same at every count, whatever the drug", () => {
    const first = virusOf(drawAntibiotic(ab(0)));
    assert.notEqual(first, "[]");
    for (const drug of DRUGS) {
      for (const t of moments(LAST)) {
        assert.equal(
          virusOf(drawAntibiotic(ab(t, drug))),
          first,
          `${drug} ${t}`,
        );
      }
    }
  });

  void test("no molecule of the drug binds the virus", () => {
    for (const drug of DRUGS) {
      for (const t of moments(LAST)) {
        for (const p of moleculesOf(ab(t, drug))) {
          const d = Math.hypot(p[0] - VIRUS.at[0], p[1] - VIRUS.at[1]);
          assert.ok(d > VIRUS.across / 2, `${drug} ${t}: ${p.join(" ")}`);
        }
      }
    }
  });

  void test("a penicillin breaks the wall and bursts the cell; a tetracycline stops its proteins", () => {
    assert.ok(keys(3).has("bulge"));
    assert.ok(keys(4).has("spilled"));
    assert.ok(keys(2).has("proteins") && keys(3).has("proteins"));
    for (const t of moments(LAST)) {
      assert.ok(!keys(t, "tetracycline").has("bulge"), `${t}`);
      assert.ok(!keys(t, "tetracycline").has("spilled"), `${t}`);
    }
    assert.ok(keys(1, "tetracycline").has("proteins"));
    assert.ok(!keys(3, "tetracycline").has("proteins"));
    assert.ok(!keys(4, "tetracycline").has("proteins"));
    for (const t of moments(2)) {
      assert.ok(!keys(t).has("bulge") && !keys(t).has("spilled"), `${t}`);
    }
  });

  void test("the drug comes only after the start", () => {
    assert.ok(!keys(0).has("drug"));
    assert.ok(keys(1).has("drug") && keys(1, "tetracycline").has("drug"));
  });

  void test("every count is drawn, its anchors within its box, and refuses in words", () => {
    const box = Antibiotic.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const drug of DRUGS) {
      for (const t of moments(LAST)) {
        inside(box, antibioticAnchors(ab(t, drug)), `${drug} ${t}`);
      }
    }
    assert.throws(() => ab(LAST + 0.5), /"act" counts the steps/);
    assert.throws(() => ab(-1), /from 0 to 4/);
  });
});

void suite("antibiotic resistance", () => {
  const RLAST = COURSE_STEPS.length - 1;
  const alive = (t: number, stopped: boolean) =>
    populationAt(t, stopped).filter((p) => p.alive > 0.5);

  void test("those with the gene live through every course", () => {
    for (const stopped of [false, true]) {
      for (const t of moments(RLAST)) {
        for (const k of RESISTANT) {
          assert.equal(
            populationAt(t, stopped)[k]!.alive,
            1,
            `${stopped} ${t}`,
          );
        }
      }
    }
  });

  void test("a whole course leaves only those with the gene", () => {
    const left = alive(2, false);
    assert.equal(left.length, RESISTANT.length);
    assert.ok(left.every((p) => p.kind === "resistant"));
  });

  void test("a course stopped early leaves the hardier too, and the next course kills them", () => {
    const left = alive(2, true);
    assert.ok(left.some((p) => p.kind === "hardier"));
    assert.ok(alive(3, true).some((p) => p.kind === "hardier"));
    assert.ok(alive(RLAST, true).every((p) => p.kind === "resistant"));
  });

  void test("their offspring are like them, so the next course fails", () => {
    const before = alive(0, false).filter((p) => p.kind === "resistant").length;
    const after = alive(3, false);
    assert.ok(after.length > before);
    assert.ok(after.every((p) => p.kind === "resistant"));
    assert.equal(alive(RLAST, false).length, after.length);
  });

  void test("every count is drawn, its anchors within its box, and refuses in words", () => {
    const box = AntibioticResistance.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const stopped of [false, true]) {
      for (const t of moments(RLAST)) {
        const b = resistanceBuild({ course: t, stopped });
        assert.ok(drawResistance(b).length > 0);
        inside(box, resistanceAnchors(b), `${stopped} ${t}`);
      }
    }
    assert.throws(
      () => resistanceBuild({ course: RLAST + 1 }),
      /"course" counts the steps/,
    );
  });
});
