/**
 * Why we cough (cough.ts): the mucus and the crumb lie in the windpipe
 * until the burst, the signal goes from them to the brainstem, the
 * vocal folds shut while the chest squeezes the same air, the burst
 * takes both out through the mouth, and nothing is left behind.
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
import * as C from "../src/cough.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Cough";
/** The marks at a count whose keys hold every one of these. */
const of = (course: number, ...within: readonly string[]): Mark[] =>
  draw(USE, { course }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const points = (ms: readonly Mark[]): Vec[] => ms.flatMap(outlines).flat();
const span = (ms: readonly Mark[], d: 0 | 1): [number, number] => {
  const on = points(ms).map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const middle = (o: readonly Vec[]): Vec => [
  o.reduce((sum, p) => sum + p[0], 0) / o.length,
  o.reduce((sum, p) => sum + p[1], 0) / o.length,
];
const nearest = (p: Vec, ms: readonly Mark[]): number =>
  Math.min(...points(ms).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
const said = (course: number): string =>
  [...words(C.drawCough({ course })).values()].join(" ");

void suite("why we cough", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(C.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, C.LAST), []);
  });

  void test("each written label's line ends on what it names", () => {
    const names: Record<string, string> = {
      stemSaid: "brainstem",
      throatSaid: "vocalFolds",
      pipeSaid: "airway",
      lungSaid: "lungs",
      domeSaid: "diaphragm",
    };
    for (const course of counts(C.LAST, 4)) {
      for (const [label, part] of Object.entries(names)) {
        const ends = points(of(course, label, "leader"));
        const last = ends.reduce((a, b) => (b[0] > a[0] ? b : a));
        assert.ok(
          marksOf(draw(USE, { course }), part).some((m) => inside(m, last)),
          `${course}: ${label} ends off its part`,
        );
      }
    }
  });

  void test("mucus and a crumb lie in the windpipe to the burst, go up through the throat with it, and are gone after", () => {
    const crumb = (course: number): Vec => middle(points(of(course, "crumb")));
    for (const course of [0, 1, 2, 3]) {
      assert.ok(of(course, "stuck", "slime").length === 1, `${course}`);
      const folds = middle(points(of(course, "vocalFolds")));
      assert.ok(
        crumb(course)[1] < folds[1] - 0.6,
        `${course}: under the folds`,
      );
      assert.ok(
        of(course, "lungs", "windpipe").some((m) => inside(m, crumb(course))) ||
          of(course, "airway").some((m) => inside(m, crumb(course))),
        `${course}: in the windpipe`,
      );
    }
    // On the way out it stays in the airway, and only ever goes on.
    let before = -Infinity;
    for (const course of [3.15, 3.2, 3.25, 3.3, 3.35, 3.4, 3.45]) {
      const at = crumb(course);
      assert.ok(
        of(course, "airway").some((m) => inside(m, at)) ||
          of(course, "windpipe").some((m) => inside(m, at)),
        `${course}: in the airway`,
      );
      assert.ok(at[0] + at[1] > before, `${course}`);
      before = at[0] + at[1];
    }
    assert.ok(C.throatAt(3.2) > 0.5, "the throat is open as it passes");
    for (const course of [3.6, 4]) {
      assert.equal(of(course, "stuck").length, 0);
      assert.equal(of(course, "mucusOut").flatMap(outlines).length, 3);
      assert.equal(of(course, "crumbOut").length, 1);
    }
    // "Why" is the first count beside the last.
    assert.ok(of(0, "closeLining", "heap").length === 1);
    assert.ok(of(0, "closeLining", "grain").length === 1);
    assert.equal(of(5, "heap").length + of(5, "grain").length, 0);
    assert.equal(of(5, "stuck").length + of(5, "burst").length, 0);
  });

  void test("the signal goes from the windpipe up to the brainstem, which lights as it comes", () => {
    const signal = (course: number): Vec =>
      middle(points(of(course, "nerve", "signal")));
    assert.ok(nearest(signal(0.15), of(0.15, "stuck")) < 0.25);
    assert.ok(nearest(signal(1), of(1, "brainstem")) < 0.2);
    let height = -Infinity;
    for (const course of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      assert.ok(signal(course)[1] > height, `${course}`);
      height = signal(course)[1];
    }
    assert.equal(of(0.5, "brainstem", "glow").length, 0);
    assert.equal(of(1, "brainstem", "glow").length, 1);
  });

  void test("the folds shut at 3 alone, on as much air as was breathed in, in a smaller chest", () => {
    const gap = (course: number): number => {
      const [a, b] = of(course, "vocalFolds")
        .flatMap(outlines)
        .toSorted((x, y) => middle(x)[0] - middle(y)[0]);
      return (
        Math.min(...b!.map((p) => p[0])) - Math.max(...a!.map((p) => p[0]))
      );
    };
    assert.ok(gap(3) < 0.02, `${gap(3)} open at 3`);
    for (const course of [0, 1, 2, 4, 5]) {
      assert.ok(gap(course) > 0.15, `${gap(course)} open at ${course}`);
    }
    const air = (course: number): number =>
      of(course, "lungs", "air").flatMap(outlines).length;
    assert.equal(air(3), air(2));
    assert.ok(air(2) > air(1) && air(4) < air(3));
    const wide = (course: number): number => {
      const [a, b] = span(of(course, "lungs", "lung"), 0);
      const [c, d] = span(of(course, "lungs", "lung"), 1);
      return (b - a) * (d - c);
    };
    assert.ok(wide(3) < 0.95 * wide(2));
    assert.equal(of(3, "squeeze", "heads").flatMap(outlines).length, 4);
  });

  void test("the burst goes out of the mouth alone, and forward", () => {
    for (const course of counts(C.LAST, 8)) {
      assert.equal(of(course, "fromNose").length, 0);
      if (course > 4.8 || course <= 3) {
        assert.equal(of(course, "burst").length, 0, `${course}`);
      }
    }
    const jet = of(4, "fromMouth", "wide");
    const lips = middle(points(of(4, "mouth", "teeth")));
    assert.ok(span(jet, 0)[0] > lips[0]);
    assert.ok(span(jet, 0)[1] - span(jet, 0)[0] > 4);
  });

  void test("the speed is the average that was read, said to be adults', and at the burst alone", () => {
    // Kwon 2012: 10.6 meters a second in women, 15.3 in men.
    const mph = 3600 / 1609.344;
    const [slow, fast] = [Math.round(10.6), Math.round(15.3)];
    assert.ok(
      said(4).includes(`air measured in adults: ${slow} to ${fast} meters`),
      said(4),
    );
    assert.ok(
      said(4).includes(
        `${Math.round(10.6 * mph)} to ${Math.round(15.3 * mph)} miles an hour`,
      ),
    );
    for (const course of [0, 1, 2, 3, 5]) {
      assert.doesNotMatch(said(course), /\d/);
    }
  });

  void test("no line of words touches another, or a shape it isn't written on", () => {
    for (const course of counts(C.LAST, 4)) {
      const boxes = [
        ...["title", "titleToo", "speed", "speedToo", "said"],
        ...["stemSaid", "throatSaid", "pipeSaid", "lungSaid", "domeSaid"],
      ]
        .map((key) => ({
          key,
          marks: of(course, key).filter((m) => !m.key.includes("leader")),
        }))
        .filter(({ marks }) => marks.length > 0)
        .map(({ key, marks }) => ({
          key,
          x: span(marks, 0),
          y: span(marks, 1),
        }));
      const shapes = ["shirt", "face", "hair", "round", "wide", "heads"]
        .flatMap((k) => of(course, k))
        .flatMap(outlines);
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
        for (const p of shapes.flat()) {
          assert.ok(
            p[0] < a.x[0] - 0.03 ||
              p[0] > a.x[1] + 0.03 ||
              p[1] < a.y[0] - 0.03 ||
              p[1] > a.y[1] + 0.03,
            `${course}: ${a.key} on a shape`,
          );
        }
      }
    }
  });
});
