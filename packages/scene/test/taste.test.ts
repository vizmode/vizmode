/**
 * How taste works (taste.ts): the tongue's bumps, a taste bud in the side
 * of a vallate papilla, a cell for each of the five tastes, all five
 * tasted on every part with buds, and food's odor rising to the nose.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  outlines,
  refusalsAstray,
} from "./drawn.ts";
import { markBox } from "../src/mark.ts";
import type { Mark } from "../src/mark.ts";
import {
  BUDS_A,
  CELLS,
  LAST,
  PALATE,
  RISING,
  SMELLING,
  SURFACE,
  TASTED_AT,
  TASTES,
  TASTE_BOUNDS,
  arrivedAt,
  litAt,
  restingAt,
} from "../src/taste.ts";

const within = (f: ReturnType<typeof draw>, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));
type Pt = readonly [number, number];
const toSegment = (q: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
};

void suite(
  "how taste works: the tongue's bumps, a taste bud and its cells, the five tastes on every part with buds, and smell",
  () => {
    void test("draws at every quarter count within its bounds, which fit the frame's height", () => {
      assert.ok(TASTE_BOUNDS[3] - TASTE_BOUNDS[1] <= 9);
      for (const course of counts(LAST, 4)) {
        const f = draw("Taste", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= TASTE_BOUNDS[0] - 1e-6 &&
              b.x1 <= TASTE_BOUNDS[2] + 1e-6 &&
              b.y0 >= TASTE_BOUNDS[1] - 1e-6 &&
              b.y1 <= TASTE_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Taste", course), []);
      }
    });

    void test("a count outside its course is refused by name", () => {
      assert.deepEqual(refusalsAstray("Taste", LAST), []);
    });

    void test("the cut papilla's buds sit in its sides, facing the trench, and none on its top", () => {
      // The papilla's walls, from the trench's floor up to its shoulders.
      const walls: [Pt, Pt][] = [
        [SURFACE[5]!, SURFACE[6]!],
        [SURFACE[9]!, SURFACE[10]!],
      ];
      const top = SURFACE[7]![1];
      for (const b of BUDS_A) {
        assert.ok(
          Math.min(...walls.map(([p, q]) => toSegment(b, p, q))) < 0.08,
          `${b}`,
        );
        assert.ok(b[1] < top - 0.2, `${b}`);
      }
    });

    void test("the bud has a cell of its own for each of the five tastes, and sour and salty come through channels, the rest receptors", () => {
      for (const t of TASTES) {
        assert.equal(CELLS.filter((k) => k === t.key).length, 1, t.key);
        assert.equal(
          t.by,
          ["salty", "sour"].includes(t.key) ? "channel" : "receptor",
          t.key,
        );
      }
      assert.equal(TASTES.length, 5);
    });

    void test("a cell lights only once its own taste has come to it: sweet at 3, all five at 4", () => {
      for (const c of counts(LAST, 8)) {
        for (const t of TASTES) {
          assert.ok(
            litAt(c, t.key) === 0 || arrivedAt(c, t.key) > 0.9,
            `${c} ${t.key}`,
          );
        }
      }
      assert.equal(litAt(3, "sweet"), 1);
      assert.ok(
        TASTES.every((t) => t.key === "sweet" || litAt(3, t.key) === 0),
      );
      assert.ok(TASTES.every((t) => litAt(4, t.key) === 1));
    });

    void test("at 5 all five are tasted at every place shown, from the tip to the back: no map of one taste to a part", () => {
      const f = draw("Taste", { course: 5 });
      for (const [i] of TASTED_AT.entries()) {
        const place = within(f, `place${i}`);
        for (const t of TASTES) {
          assert.ok(
            place.some((m) => m.key.split("/").includes(t.key)),
            `${i} ${t.key}`,
          );
        }
      }
      const ys = TASTED_AT.map(([, y]) => y);
      assert.ok(Math.min(...ys) < -2.5 && Math.max(...ys) > 1.5);
      assert.equal(
        within(draw("Taste", { course: 4 }), "everywhere").length,
        0,
      );
    });

    void test("no leader runs across a place shown tasting all five, and no words lie on one, at 5 and 6", () => {
      for (const course of [5, 6]) {
        const f = draw("Taste", { course });
        const lines = f.marks.filter((m) =>
          /Leader$|\/toPapilla\/|\/toBud\//.test(m.key),
        );
        const words = f.marks.filter((m) => /Words\/line\d+\//.test(m.key));
        assert.ok(lines.length >= 5 && words.length > 5, `${course}`);
        for (const [i] of TASTED_AT.entries()) {
          const [ground] = within(f, `place${i}`).filter((m) =>
            m.key.endsWith("/ground"),
          );
          const b = markBox(ground!);
          const at: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
          const r = (b.x1 - b.x0) / 2;
          for (const m of lines) {
            const [o] = outlines(m);
            const d = toSegment(at, o![0]!, o!.at(-1)!);
            assert.ok(d > r + m.width / 2, `${course} place${i} ${m.key}`);
          }
          for (const m of words) {
            const w = markBox(m);
            assert.ok(
              w.x1 < b.x0 || w.x0 > b.x1 || w.y1 < b.y0 || w.y0 > b.y1,
              `${course} place${i} ${m.key}`,
            );
          }
        }
      }
    });

    void test("from 4 on, each of the five molecules rests apart at its own cell's hair, in the cells' order", () => {
      const tastes = CELLS.filter((k) => k !== "support");
      const xs = tastes.map((k) => restingAt(k)[0]);
      assert.deepEqual(
        xs,
        [...xs].sort((a, b) => a - b),
      );
      for (const course of [4, 5, 6]) {
        const f = draw("Taste", { course });
        const at = tastes.map((k) => {
          const [m] = within(f, "food").filter((x) =>
            x.key.endsWith(`/${k}/molecule`),
          );
          const b = markBox(m!);
          return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
        });
        for (let i = 1; i < at.length; i++) {
          assert.ok(at[i]![0] > at[i - 1]![0], `${course} ${tastes[i]}`);
          for (let j = 0; j < i; j++) {
            const d = Math.hypot(at[i]![0] - at[j]![0], at[i]![1] - at[j]![1]);
            assert.ok(d > 0.14, `${course} ${tastes[i]} ${tastes[j]} ${d}`);
          }
        }
      }
    });

    void test("the odor rises from the mouth round behind the palate's end and up to where the nose smells", () => {
      const end = PALATE.at(-1)!;
      assert.ok(
        RISING[0]![1] < PALATE[0]![1],
        "it starts in the mouth, under the palate",
      );
      assert.ok(
        RISING.some(
          ([x, y]) => x > end[0] + 0.05 && Math.abs(y - end[1]) < 0.3,
        ),
        "it goes round behind the palate's end",
      );
      const last = RISING.at(-1)!;
      assert.ok(
        Math.hypot(last[0] - SMELLING[0], last[1] - SMELLING[1]) < 0.15,
      );
      assert.equal(within(draw("Taste", { course: 5 }), "rising").length, 0);
      assert.ok(within(draw("Taste", { course: 6 }), "rising").length > 0);
    });
  },
);
