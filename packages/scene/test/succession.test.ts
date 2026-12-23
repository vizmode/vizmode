/**
 * Ecological succession (succession.ts): a place's plants, soil and
 * nitrogen all follow from how long ago the ice left it, the ice only
 * draws back, the soil only deepens, and the dots add up to what was
 * measured.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  inside,
  issues,
  labelsAstray,
  marksOf,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import type { Vec } from "../src/geometry.ts";
import * as S from "../src/succession.ts";

const USE = "Succession";
/** Every count, and each quarter between. */
const STATES = counts(S.LAST, 4);
const at = (course: number, part: string): Vec[] =>
  marksOf(draw(USE, { course }), part).flatMap(outlines).flat();
const most = (ns: readonly number[]): number =>
  ns.reduce((a, b) => Math.max(a, b), -Infinity);
const least = (ns: readonly number[]): number => -most(ns.map((n) => -n));
const xs = (pts: readonly Vec[]): number[] => pts.map((p) => p[0]);
const rises = (ns: readonly number[]): boolean =>
  ns.every((n, i) => i === 0 || n >= ns[i - 1]! - 1e-9);
const said = (course: number): Map<string, string> =>
  words(S.drawSuccession(S.successionBuild({ course })));
/** The dots of nitrogen drawn at a place. */
const dotsOf = (course: number, i: number): number => {
  const p = S.PLACES[i]!;
  return marksOf(draw(USE, { course }), "nitrogen")
    .flatMap(outlines)
    .filter((o) => {
      const x = (most(xs(o)) + least(xs(o))) / 2;
      return Math.abs(x - p.x) <= p.half;
    }).length;
};

void suite("ecological succession", () => {
  void test("it draws at every count, all of it in its bounds and readable", () => {
    for (const course of STATES) {
      assert.deepEqual(
        issues(draw(USE, { course })).filter(
          (i) => !i.includes("both anchors and keyed"),
        ),
        [],
        String(course),
      );
    }
  });

  void test("every label ends on what it names, at every count and each eighth between", () => {
    assert.deepEqual(
      counts(S.LAST, 8).flatMap((course) => labelsAstray(USE, course)),
      [],
    );
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, S.LAST), []);
  });

  void test("the ice only draws back, past each place in the year it left it", () => {
    const edges = STATES.map((c) => S.frontAt(S.yearAt(c)));
    assert.ok(rises(edges.map((x) => -x)));
    for (const [i, p] of S.PLACES.entries()) {
      // Clear of it at its count, and under it a little before.
      const clear = most(xs(at(i, "glacier")));
      assert.ok(clear < p.x - 0.9 * p.half, `${p.bared}: ${clear}`);
      if (i > 0) {
        assert.ok(S.frontAt(p.bared - 5) > p.x - 0.9 * p.half, `${p.bared}`);
        assert.ok(S.frontAt(S.PLACES[i - 1]!.bared) > p.x + 0.9 * p.half);
      }
    }
  });

  void test("the words give the year, and for each place when the ice left it and how long ago", () => {
    for (const course of counts(S.LAST)) {
      const w = said(course);
      const year = S.YEARS[course]!;
      assert.equal(w.get("year"), String(year));
      for (const p of S.PLACES) {
        const here = p.bared <= year;
        assert.equal(
          w.get(`bared ${p.bared}`),
          here ? `${p.bared}` : undefined,
        );
        assert.equal(
          w.get(`ago ${p.bared}`),
          here ? `${year - p.bared}` : undefined,
        );
      }
    }
    assert.deepEqual(
      S.PLACES.map((p) => S.MEASURED - p.bared),
      [125, 85, 57, 45, 35, 15],
    );
  });

  void test("the soil is as deep as it was measured at each place, by the rule at its side", () => {
    const measured = [9, 6.9, 5.6, 4, 2.9, 0.8];
    for (const [i, p] of S.PLACES.entries()) {
      const deep = S.deepAt(p.x, S.MEASURED) / S.DEEP;
      assert.ok(Math.abs(deep - measured[i]!) < 1e-6, `${p.bared}: ${deep}`);
      // Drawn as deep: soil just above its foot, and none just under.
      const foot: Vec = [p.x, S.groundAt(p.x) - S.deepAt(p.x, S.MEASURED)];
      const soil = ["litter", "humus"].flatMap((k) =>
        marksOf(draw(USE, { course: S.LAST }), k),
      );
      assert.ok(soil.some((m) => inside(m, [foot[0], foot[1] + 0.02])));
      assert.ok(!soil.some((m) => inside(m, [foot[0], foot[1] - 0.02])));
    }
  });

  void test("no soil grows thinner, and there is none under or before the ice", () => {
    for (const x of [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]) {
      const deep = STATES.map((c) => S.deepAt(x, S.yearAt(c)));
      assert.ok(rises(deep), String(x));
      for (const [i, c] of STATES.entries()) {
        if (x <= S.frontAt(S.yearAt(c))) {
          assert.equal(deep[i], 0);
        }
      }
    }
  });

  void test("the dots at each place are its nitrogen, ten grams each, in the soil", () => {
    assert.deepEqual(
      S.PLACES.map((_, i) => dotsOf(S.LAST, i)),
      // 486, 268.8, 249.9, 183.6, 135.8 and 0.4 g under a square meter.
      [49, 27, 25, 18, 14, 0],
    );
    for (const course of STATES) {
      const year = S.yearAt(course);
      for (const [i, p] of S.PLACES.entries()) {
        assert.equal(
          dotsOf(course, i),
          S.dotsAt(year - p.bared),
          `${p.bared} at ${course}`,
        );
      }
      for (const [x, y] of S.nitrogenDots(year)) {
        assert.ok(y < S.groundAt(x), `${x} at ${course}`);
        assert.ok(
          y - S.NITROGEN_R > S.groundAt(x) - S.deepAt(x, year) - 0.03,
          `${x} at ${course}`,
        );
      }
    }
  });

  void test("no dot hides another", () => {
    for (const place of S.nitrogenOf()) {
      for (const [i, a] of place.entries()) {
        for (const b of place.slice(i + 1)) {
          assert.ok(
            Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.6 * S.NITROGEN_R,
            `${a.join()} and ${b.join()}`,
          );
        }
      }
    }
  });

  void test("each place has the plants found on ground of its age", () => {
    const kinds = (age: number): string[] => [
      ...new Set(
        S.standing(1890 + age)
          .filter((s) => s.key.startsWith("1890 ") && s.alive > 0.5)
          .map((s) => s.kind),
      ),
    ];
    assert.deepEqual(kinds(0), []);
    assert.deepEqual(kinds(15), ["vetch", "buckthorn", "poplar"]);
    assert.deepEqual(kinds(45), ["buckthorn", "poplar", "fir"]);
    assert.deepEqual(kinds(57), ["buckthorn", "poplar", "fir"]);
    assert.deepEqual(kinds(85), ["poplar", "fir"]);
    assert.deepEqual(kinds(125), ["fir"]);
    // The poplars stand over the buckthorn before it dies, and the firs over the poplars.
    const tall = (kind: keyof typeof S.TALL, age: number) => S.TALL[kind](age);
    assert.ok(tall("buckthorn", 15) > tall("poplar", 15));
    assert.ok(tall("poplar", 45) > 2 * tall("buckthorn", 45));
    assert.ok(tall("fir", 57) < tall("poplar", 57));
    assert.ok(tall("fir", 110) > tall("poplar", 110));
  });

  void test("nothing is part way to dying at a count, and no plant grows shorter", () => {
    for (const course of counts(S.LAST)) {
      for (const s of S.standing(S.yearAt(course))) {
        assert.ok(s.alive === 0 || s.alive === 1, `${s.key} at ${course}`);
      }
    }
    const tall = new Map<string, number>();
    for (const course of STATES) {
      for (const s of S.standing(S.yearAt(course))) {
        assert.ok(s.tall >= (tall.get(s.key) ?? 0) - 1e-9, s.key);
        tall.set(s.key, s.tall);
      }
    }
  });

  void test("nitrogen comes from the air only where milk vetch or sea buckthorn lives", () => {
    for (const course of STATES) {
      const year = S.yearAt(course);
      for (const p of S.PLACES) {
        const fixers = S.standing(year).filter(
          (s) =>
            s.key.startsWith(`${p.bared} `) &&
            (s.kind === "buckthorn" || s.kind === "vetch") &&
            s.alive > 0.5,
        );
        const arrow = at(course, "nitrogenFromAir").some(
          ([x]) => Math.abs(x - p.x) < 0.3,
        );
        assert.ok(!arrow || fixers.length > 0, `${p.bared} at ${course}`);
      }
    }
    assert.ok(S.fixingAt(37) > 0.99);
    assert.equal(S.fixingAt(85), 0);
  });

  void test("the crowns shade more of the ground with age, and moss covers what was measured", () => {
    assert.ok(rises(counts(130).map(S.coverAt)));
    assert.ok(Math.abs(S.coverAt(37) - 0.35) < 1e-9);
    assert.ok(Math.abs(S.coverAt(47) - 0.5) < 1e-9);
    assert.ok(Math.abs(S.mossAt(29) - 0.787) < 1e-9);
    assert.ok(Math.abs(S.mossAt(39) - 0.302) < 1e-9);
    assert.ok(Math.abs(S.mossAt(89) - 0.929) < 1e-9);
  });
});
