/**
 * Natural selection in Darwin's finches (selection.ts): the measured
 * means the dots are drawn to, the birds that died emptied where they
 * stood while no bird's beak moves, their young drawn apart from them,
 * and the rains turning the mean back.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, draw, issues, labelsAstray, refusalsAstray } from "./drawn.ts";
import { markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import {
  AFTER_RAINS,
  BEFORE,
  DIED,
  LIVED,
  LIVED_RAINS,
  MEANS,
  meanOf,
  SELECTION_BOUNDS,
  YOUNG,
} from "../src/selection.ts";

const LAST = 3;
const sum = (c: readonly number[]): number => c.reduce((a, b) => a + b, 0);
const middle = (m: Mark): [number, number] => {
  const b = markBox(m);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
};
/** The dots of a row, living or emptied, by where they stand. */
const dots = (f: Frame, row: string, what: "bird" | "died"): string[] =>
  f.marks
    .filter(
      (m) =>
        m.key.includes(`/${row}/`) &&
        new RegExp(`/${what}\\d+_\\d+$`).test(m.key),
    )
    .filter((m) => (m.opacity ?? 1) > 0.5)
    .map((m) =>
      middle(m)
        .map((v) => v.toFixed(3))
        .join(","),
    )
    .sort();

void suite(
  "natural selection in Darwin's finches: the drought of 1977 empties the shallow-beaked, their young, and the rains that turned it back",
  () => {
    void test("the dots are drawn to the means measured, and about 85% die in the drought", () => {
      assert.ok(Math.abs(meanOf(BEFORE) - MEANS.before) < 0.05);
      assert.ok(Math.abs(meanOf(LIVED) - MEANS.survivors) < 0.05);
      assert.ok(Math.abs(meanOf(YOUNG) - MEANS.young) < 0.05);
      assert.ok(Math.abs(meanOf(LIVED_RAINS) - AFTER_RAINS) < 0.05);
      assert.ok(Math.abs(1 - sum(LIVED) / sum(BEFORE) - DIED) < 0.02);
      // No bin keeps more birds than it had.
      LIVED.forEach((n, i) => assert.ok(n <= BEFORE[i]!));
      LIVED_RAINS.forEach((n, i) => assert.ok(n <= YOUNG[i]!));
    });

    void test("draws at every quarter count within its bounds", () => {
      for (const course of counts(LAST, 4)) {
        const f = draw("NaturalSelection", { course });
        assert.deepEqual(
          issues(f).filter((i) => !i.includes("both anchors and keyed")),
          [],
          `${course}`,
        );
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= SELECTION_BOUNDS[0] - 1e-6 &&
              b.x1 <= SELECTION_BOUNDS[2] + 1e-6 &&
              b.y0 >= SELECTION_BOUNDS[1] - 1e-6 &&
              b.y1 <= SELECTION_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("NaturalSelection", course), []);
      }
    });

    void test("a count outside its course is refused by name, and each later part says which count draws it", () => {
      assert.deepEqual(refusalsAstray("NaturalSelection", LAST), []);
    });

    void test("no bird's beak changes: the drought empties dots where they stood, and those left are those that were", () => {
      const before = draw("NaturalSelection", { course: 0 });
      const after = draw("NaturalSelection", { course: 1 });
      const was = dots(before, "parents", "bird");
      const left = dots(after, "parents", "bird");
      const died = dots(after, "parents", "died");
      assert.equal(was.length, sum(BEFORE));
      assert.equal(left.length, sum(LIVED));
      assert.equal(died.length, sum(BEFORE) - sum(LIVED));
      // Every dot after is one that was there before, in its place.
      assert.deepEqual([...left, ...died].sort(), was);
      // The parents stay as they were once their young are drawn.
      for (const course of [2, 3]) {
        const f = draw("NaturalSelection", { course });
        assert.deepEqual(dots(f, "parents", "bird"), left, `${course}`);
      }
    });

    void test("the young are drawn apart from their parents, from the second count, and the rains empty the deep-beaked", () => {
      assert.equal(
        dots(draw("NaturalSelection", { course: 1 }), "young", "bird").length,
        0,
      );
      const young = draw("NaturalSelection", { course: 2 });
      assert.equal(dots(young, "young", "bird").length, sum(YOUNG));
      const rains = draw("NaturalSelection", { course: 3 });
      const died = dots(rains, "young", "died").map((s) =>
        Number(s.split(",")[0]),
      );
      const left = dots(rains, "young", "bird").map((s) =>
        Number(s.split(",")[0]),
      );
      assert.equal(left.length, sum(LIVED_RAINS));
      const mean = (xs: number[]): number =>
        xs.reduce((a, b) => a + b, 0) / xs.length;
      assert.ok(mean(died) > mean(left));
    });

    void test("the mean's line stands where the living dots' mean is", () => {
      for (const [course, row, mark] of [
        [0, "parents", "meanBefore"],
        [1, "parents", "meanSurvivors"],
        [2, "young", "meanYoung"],
        [3, "young", "meanRains"],
      ] as const) {
        const f = draw("NaturalSelection", { course });
        const xs = dots(f, row, "bird").map((s) => Number(s.split(",")[0]));
        const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
        const at = middle(
          f.marks.find((m) => m.key.endsWith(`/${mark}/line`))!,
        )[0];
        assert.ok(Math.abs(at - mean) < 0.01, `${course} ${mark}`);
      }
    });

    void test("the two beaks are drawn at one scale, 8 and 11 mm deep at their base, on heads alike", () => {
      const f = draw("NaturalSelection", {});
      const box = (k: string): ReturnType<typeof markBox> =>
        markBox(f.marks.find((m) => m.key.endsWith(k))!);
      const tall = (k: string): number => {
        const b = box(k);
        return b.y1 - b.y0;
      };
      const wide = (k: string): number => {
        const b = box(k);
        return b.x1 - b.x0;
      };
      for (const part of ["head", "eye", "glint"]) {
        assert.ok(
          Math.abs(
            tall(`shallowBeak/bird/${part}`) - tall(`deepBeak/bird/${part}`),
          ) < 1e-9,
          part,
        );
        assert.ok(
          Math.abs(
            wide(`shallowBeak/bird/${part}`) - wide(`deepBeak/bird/${part}`),
          ) < 1e-9,
          part,
        );
      }
      assert.ok(
        Math.abs(
          tall("shallowBeak/measure/depth") / tall("deepBeak/measure/depth") -
            8 / 11,
        ) < 1e-9,
      );
      for (const beak of ["shallowBeak", "deepBeak"]) {
        const d = box(`${beak}/measure/depth`);
        const upper = box(`${beak}/bird/upper`);
        const lower = box(`${beak}/bird/lower`);
        // Across the base: from the lower mandible's foot to the upper's top.
        assert.ok(Math.abs(d.y0 - lower.y0) < 1e-9, beak);
        assert.ok(Math.abs(d.y1 - upper.y1) < 1e-9, beak);
        assert.ok(Math.abs(d.x0 - upper.x0) < 1e-9, beak);
        // The upper mandible reaches past the lower to the tip.
        assert.ok(upper.x1 > lower.x1, beak);
      }
    });

    void test("the eye and the beak keep their colors in both themes", () => {
      const f = draw("NaturalSelection", {});
      for (const beak of ["shallowBeak", "deepBeak"]) {
        for (const part of [
          "head",
          "upper",
          "lower",
          "eye",
          "glint",
          "mouth",
        ]) {
          const m = f.marks.find((m) =>
            m.key.endsWith(`${beak}/bird/${part}`),
          )!;
          assert.equal(m.trueColor, true, `${beak} ${part}`);
        }
      }
    });

    void test("no words meet a dot, and no seed meets another or its words", () => {
      // Boxes leave out a line's width, so each keeps 0.06 clear: a
      // ring's line and a gap that shows.
      const CLEAR = 0.06;
      const meets = (
        a: ReturnType<typeof markBox>,
        b: ReturnType<typeof markBox>,
      ): boolean =>
        a.x0 < b.x1 + CLEAR &&
        b.x0 < a.x1 + CLEAR &&
        a.y0 < b.y1 + CLEAR &&
        b.y0 < a.y1 + CLEAR;
      for (const course of counts(LAST, 4)) {
        const f = draw("NaturalSelection", { course });
        const seen = f.marks.filter((m) => (m.opacity ?? 1) > 0.05);
        const texts = seen.filter(
          (m) => m.textSize !== undefined && !m.key.includes("~halo"),
        );
        const dotMarks = seen.filter((m) =>
          /\/(bird|died)\d+_\d+$/.test(m.key),
        );
        for (const t of texts) {
          for (const d of dotMarks) {
            assert.ok(
              !meets(markBox(t), markBox(d)),
              `${course} ${t.key} ${d.key}`,
            );
          }
        }
        const large = seen.filter((m) =>
          /\/largeSeeds\/seed\d+\/husk$/.test(m.key),
        );
        const spread = (m: Mark): ReturnType<typeof markBox> => {
          const b = markBox(m);
          // The spines reach out 0.03 past the husk on each side, and up 0.07.
          return {
            ...b,
            x0: b.x0 - 0.03 * 0.92,
            x1: b.x1 + 0.03 * 0.92,
            y1: b.y1 + 0.07 * 0.92,
          };
        };
        for (let i = 0; i < large.length; i++) {
          for (let j = i + 1; j < large.length; j++) {
            assert.ok(
              !meets(spread(large[i]!), spread(large[j]!)),
              `${course} ${large[i]!.key} ${large[j]!.key}`,
            );
          }
        }
        const keyed = seen.filter((m) => m.key.includes("/island/key/"));
        for (const seed of keyed.filter((m) => m.textSize === undefined)) {
          for (const t of keyed.filter((m) => m.textSize !== undefined)) {
            assert.ok(
              !meets(markBox(seed), markBox(t)),
              `${course} ${seed.key} ${t.key}`,
            );
          }
        }
      }
    });

    void test("1978, the young's year, is said by its year alone, its rain and seeds not drawn", () => {
      const f = draw("NaturalSelection", { course: 2 });
      const year = f.marks
        .filter(
          (m) => m.key.includes("/island/year/") && !m.key.includes("~halo"),
        )
        .map((m) => m.glyph ?? "")
        .join("");
      assert.match(year, /^1978/);
      assert.equal(
        f.marks.some((m) => m.key.includes("/island/rain")),
        false,
      );
      assert.equal(
        f.marks.some((m) => m.key.includes("/island/seeds/")),
        false,
      );
      assert.equal(
        f.marks.some((m) => m.key.includes("/island/key/")),
        false,
      );
      for (const course of [0, 1, 3]) {
        assert.ok(
          draw("NaturalSelection", { course }).marks.some((m) =>
            m.key.includes("/island/seeds/"),
          ),
          `${course}`,
        );
      }
    });

    void test("no words come near the island panel's edge", () => {
      for (const course of counts(LAST, 2)) {
        const f = draw("NaturalSelection", { course });
        const box = markBox(
          f.marks.find((m) => m.key.endsWith("/island/panel"))!,
        );
        const margin = 0.1 * 0.92;
        for (const m of f.marks.filter(
          (m) =>
            m.textSize !== undefined &&
            m.key.includes("/island/") &&
            !m.key.includes("~halo"),
        )) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= box.x0 + margin &&
              b.x1 <= box.x1 - margin &&
              b.y0 >= box.y0 + margin &&
              b.y1 <= box.y1 - margin,
            `${course} ${m.key}`,
          );
        }
      }
    });
  },
);
