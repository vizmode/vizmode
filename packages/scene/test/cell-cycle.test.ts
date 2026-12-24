/**
 * How a cell knows when to divide (cell-cycle.ts): the cell goes through no
 * gate that isn't open, each gate opens only once what it checks is so, the
 * DNA is copied on the copying stretch alone, and what comes of one cell is
 * two of its first size.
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
} from "./drawn.ts";
import * as C from "../src/cell-cycle.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
} from "../src/color.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "CellCycle";
const LAST = C.CYCLE_STEPS.length - 1;
const ways = [{}, { stuck: true }] as const;
/** The marks at a count whose keys hold every one of these. */
const of = (props: object, ...within: readonly string[]): Mark[] =>
  draw(USE, { ...props }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const points = (ms: readonly Mark[]): Vec[] => ms.flatMap(outlines).flat();
const span = (ms: readonly Mark[], d: 0 | 1): [number, number] => {
  const on = points(ms).map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const written = (els: readonly Element[]): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [e.text]
      : e.kind === "group"
        ? written(e.children)
        : [],
  );
const said = (course: number, stuck = false): string =>
  written(C.drawCycle({ course, stuck })).join(" ");

void suite("how a cell knows when to divide", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const also of ways) {
      for (const course of counts(LAST, 8)) {
        const wrong = issues(draw(USE, { course, ...also })).filter(
          (i) => !i.includes("both anchors and keyed"),
        );
        assert.deepEqual(wrong, [], `${course}`);
        assert.deepEqual(labelsAstray(USE, course, also), []);
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, LAST), []);
  });

  void test("the written label's line ends on the receptor, or the signal on it", () => {
    for (const [course, part] of [
      [0, "receptors"],
      [1, "signals"],
      [5, "receptors"],
    ] as const) {
      const line = points(of({ course }, "receptorSaid", "leader"));
      const end = line.reduce((a, b) => (b[1] < a[1] ? b : a));
      assert.ok(
        of({ course }, part).some((m) => inside(m, end)),
        `${course}: ends off the ${part}`,
      );
    }
    assert.match(said(0), /empty receptors/);
    assert.match(said(1), /growth signals/);
  });

  void test("the cell goes through no gate that isn't open, and only ever on", () => {
    for (const stuck of [false, true]) {
      let before = C.turnAt(0);
      for (const t of counts(LAST, 100).slice(1)) {
        const u = C.turnAt(t);
        assert.ok(u >= before, `${t}: back`);
        for (const [i, g] of C.GATES.entries()) {
          if (before < g.at && u >= g.at) {
            assert.ok(C.openAt(t, stuck)[i]! > 0.9, `${t}: ${g.key} shut`);
          }
        }
        before = u;
      }
      // Once round, and short of the first gate again.
      assert.ok(before > 1 && before + 0.06 < 1 + C.GATES[0].at);
    }
    // At rest in a count, the gate it is at is open or shut as it says.
    const open = (t: number) => C.openAt(t, false).map((x) => x > 0.5);
    assert.deepEqual(open(0), [false, false, false]);
    assert.deepEqual(open(1), [true, false, false]);
    assert.deepEqual(open(2), [false, false, false]);
    assert.deepEqual(open(3), [false, true, false]);
    assert.deepEqual(open(4), [false, false, true]);
    assert.deepEqual(open(5), [false, false, false]);
    for (const [course, word] of [
      [0, "Stop"],
      [1, "Go"],
      [2, "Stop"],
      [3, "Go"],
      [4, "Go"],
      [5, "Stop"],
    ] as const) {
      assert.match(said(course), new RegExp(`\\b${word}\\b`), `${course}`);
      assert.doesNotMatch(
        said(course),
        new RegExp(word === "Go" ? "Stop" : "\\bGo\\b"),
      );
    }
  });

  void test("each gate opens only once what it checks is so", () => {
    for (const t of counts(LAST, 100)) {
      const [one, two, three] = C.openAt(t, false);
      if (one! > 0.01) {
        assert.ok(C.boundAt(t, 4) > 0.2 || t > 1, `${t}: no signal yet`);
      }
      if (two! > 0.01) {
        assert.ok(C.copiedAt(t) === 1 && C.mendedAt(t) === 1, `${t}: broken`);
      }
      if (three! > 0.01) {
        assert.ok(C.dividesAt(t) >= 2.95, `${t}: not lined up`);
      }
      // Drawn apart only through the third gate, past it.
      if (C.dividesAt(t) > 3.05) {
        assert.ok(three! > 0.9 || t > 4.2, `${t}`);
      }
    }
  });

  void test("the DNA is copied on the copying stretch alone, and each copy ends in one cell", () => {
    const strands = (course: number): number =>
      points(of({ course }, "dna")).length === 0
        ? 0
        : of({ course }, "dna").flatMap(outlines).length;
    const [grow, copy, check] = C.STAGES;
    for (const t of counts(3, 50)) {
      const u = C.turnAt(t);
      assert.equal(C.copiedAt(t) > 0, u > copy.from, `${t}`);
      assert.equal(C.copiedAt(t) === 1, u >= check.from, `${t}`);
    }
    assert.equal(grow.to, copy.from);
    // One strand and its copy lie as one until they part.
    const wide = (course: number): number => {
      const [a, b] = span(of({ course }, "dna", "two"), 0);
      return b - a;
    };
    assert.ok(wide(2) > wide(1) * 1.05);
    // Eight strands with one of them in two, eight whole, and four a cell.
    assert.equal(strands(2), 9);
    assert.equal(strands(3), 8);
    assert.equal(strands(5), 8);
    assert.equal(of({ course: 4 }, "dna").length, 0);
    assert.ok(of({ course: 4 }, "chromosomes").length > 0);
  });

  void test("the signals leave once it is through the first gate, and with the gate stuck never come", () => {
    assert.equal(of({ course: 0 }, "signals").length, 0);
    assert.equal(of({ course: 1 }, "signals").flatMap(outlines).length, 5);
    for (const course of [2, 3, 4, 5]) {
      assert.equal(of({ course }, "signals").length, 0, `${course}`);
    }
    for (const course of counts(LAST, 4)) {
      const stuck = { course, stuck: true };
      assert.equal(of(stuck, "signals").length, 0, `${course}`);
      assert.equal(of(stuck, "relay").length, 0, `${course}`);
      assert.equal(C.openAt(course, true)[0], 1);
      assert.doesNotMatch(said(course, true), /signals/);
    }
    // Both daughters have the changed gene.
    assert.equal(
      of({ course: 5, stuck: true }, "change").flatMap(outlines).length,
      2,
    );
    assert.equal(of({ course: 5 }, "change").length, 0);
  });

  void test("it doubles before it divides, and its two are each as large as it was", () => {
    assert.ok(Math.abs((C.sizeAt(3.1) / C.sizeAt(0)) ** 3 - 2) < 1e-6);
    const tall = (course: number): number => {
      const [a, b] = span(of({ course }, "cell", "bilayer"), 1);
      return b - a;
    };
    assert.ok(Math.abs(tall(5) / tall(0) - 1) < 0.02, `${tall(5) / tall(0)}`);
    assert.ok(tall(3) > 1.2 * tall(0));
  });

  void test("the way round reads on every stretch, lit or not, in both themes", () => {
    for (const [look, ground] of [
      [DARK, BACKGROUND],
      [LIGHT, LIGHT_BACKGROUND],
    ] as const) {
      for (const course of counts(LAST, 8)) {
        for (const { key } of C.STAGES) {
          const [band] = of({ course }, key, "band");
          const [way] = of({ course }, key, "way");
          assert.ok(band?.fill && way?.stroke, `${course}: ${key}`);
          const [r, g, b, a] = paintFor(band, look)(band.fill);
          const under = parseColor(ground);
          const alpha = a * band.opacity;
          const on = [r, g, b].map(
            (c, i) => c * alpha + under[i]! * (1 - alpha),
          );
          const got = contrast(paintFor(way, look)(way.stroke), [
            on[0]!,
            on[1]!,
            on[2]!,
            1,
          ]);
          assert.ok(got >= 3, `${course}: ${key} on ${ground}: ${got}`);
          assert.equal(way.opacity, 1);
        }
      }
    }
  });

  void test("the ring off the round says what it is, at every count", () => {
    for (const course of counts(LAST)) {
      assert.match(said(course), /at rest/);
    }
  });

  void test("no line of words touches another, or a shape", () => {
    for (const also of ways) {
      for (const course of counts(LAST, 4)) {
        const props = { course, ...also };
        const boxes = [
          "growSaid",
          "copySaid",
          "checkSaid",
          "divideSaid",
          "restSaid",
          "receptorSaid",
          "verdict",
        ].flatMap((key) =>
          ["line0", "line1"].flatMap((line) => {
            const marks = of(props, key, line);
            return marks.length === 0
              ? []
              : [
                  {
                    key: `${key} ${line}`,
                    x: span(marks, 0),
                    y: span(marks, 1),
                  },
                ];
          }),
        );
        const shapes = [
          ...["cell", "receptors", "otherReceptors", "signals", "place"],
          ...["firstGate", "secondGate", "thirdGate", "rest", "band"],
        ].flatMap((k) => points(marksOf(draw(USE, props), k)));
        for (const [i, a] of boxes.entries()) {
          for (const b of boxes.slice(i + 1)) {
            assert.ok(
              a.x[0] > b.x[1] ||
                b.x[0] > a.x[1] ||
                a.y[0] > b.y[1] ||
                b.y[0] > a.y[1],
              `${course}: ${a.key} on ${b.key}`,
            );
          }
          const hit = shapes.find(
            (p) =>
              p[0] > a.x[0] - 0.03 &&
              p[0] < a.x[1] + 0.03 &&
              p[1] > a.y[0] - 0.03 &&
              p[1] < a.y[1] + 0.03,
          );
          assert.equal(hit, undefined, `${course}: ${a.key} on a shape`);
        }
      }
    }
  });
});
