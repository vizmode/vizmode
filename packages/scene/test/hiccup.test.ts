/**
 * Why we hiccup (hiccup.ts): the order reaches the diaphragm and the
 * folds, the diaphragm is down before the folds shut, they shut on a
 * breath part of the way in, "hic!" is written only while they are shut,
 * and each number written is the one that was read.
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
import { drawingDigest } from "./drawing-digest.ts";
import type { Vec } from "../src/geometry.ts";
import * as H from "../src/hiccup.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Hiccup";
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
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const said = (course: number): string =>
  [...words(H.drawHiccup({ course })).values()].join(" ");
/** The room between the two folds in the neck. */
const gap = (course: number): number => {
  const [a, b] = of(course, "vocalFolds")
    .flatMap(outlines)
    .toSorted((x, y) => middle(x)[0] - middle(y)[0]);
  return Math.min(...b!.map((p) => p[0])) - Math.max(...a!.map((p) => p[0]));
};

void suite("why we hiccup", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(H.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  // The child it is drawn on is shared (child-side.ts), and a change made
  // there for another drawing shows here.
  void test("it is the drawing it was before more of its body was shared, at every eighth of a count, outlined or not", () => {
    const drawn = [undefined, "#334155"].map((outline) =>
      drawingDigest(
        counts(H.LAST, 8).map((course) => {
          const build = { course, outline };
          return [H.drawHiccup(build), H.hiccupAnchors(build)];
        }),
      ),
    );
    assert.deepEqual(drawn, ["f3281db83492cb9b", "a8339ad3bb2000e3"]);
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, H.LAST), []);
  });

  void test("each written label's line ends on what it names", () => {
    const names: Record<string, string> = {
      stemSaid: "brainstem",
      throatSaid: "vocalFolds",
      lungSaid: "lungs",
      domeSaid: "diaphragm",
    };
    for (const course of counts(H.LAST, 4)) {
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

  void test("the order leaves the brainstem and reaches the diaphragm and the vocal folds", () => {
    const pulses = (course: number): Vec[] =>
      of(course, "pulses").flatMap(outlines).map(middle);
    for (const p of pulses(0.3)) {
      const stem = points(of(0.3, "brainstem"));
      assert.ok(Math.min(...stem.map((q) => far(p, q))) < 0.6);
    }
    const [toDiaphragm, toFolds] = pulses(1.7);
    const near = (p: Vec, part: string): number =>
      Math.min(...points(of(1.7, part)).map((q) => far(p, q)));
    assert.ok(near(toDiaphragm!, "diaphragm") < 0.25);
    assert.ok(near(toFolds!, "vocalFolds") < 0.25);
  });

  void test("the diaphragm is down, and the throat wide, before the folds shut, which they are at 3 alone", () => {
    const top = (course: number): number => span(of(course, "diaphragm"), 1)[1];
    assert.ok(top(2) < top(1) - 0.2);
    assert.ok(top(3) < top(1) - 0.2);
    assert.ok(Math.abs(top(4) - top(0)) < 0.01);
    assert.ok(gap(3) < 0 && gap(3) > -0.03, `${gap(3)} open at 3`);
    for (const course of [0, 1, 2, 4]) {
      assert.ok(gap(course) > 0.15, `${gap(course)} open at ${course}`);
      assert.ok(H.throatAt(course) <= H.throatAt(2));
    }
  });

  void test("the breath is on its way in as the folds shut, part of it past them, and none goes through shut folds", () => {
    const dots = (course: number): Vec[] =>
      of(course, "airIn", "air").flatMap(outlines).map(middle);
    assert.equal(dots(0).length + dots(1).length + dots(4).length, 0);
    assert.ok(dots(2).length >= 6);
    const height = (course: number): number =>
      middle(points(of(course, "vocalFolds")))[1];
    const past = (course: number): number =>
      dots(course).filter((p) => p[1] < height(course)).length;
    assert.equal(past(2), 0);
    assert.ok(past(3) >= 2 && dots(3).length - past(3) >= 2, `${past(3)}`);
    for (const course of counts(H.LAST, 32)) {
      if (course > 2 && course < 3.8 && H.throatAt(course) < 0.3) {
        assert.equal(past(course), past(3), `${course}`);
      }
    }
    // All of it is in the airway once the folds are shut.
    for (const dot of dots(3)) {
      assert.ok(of(3, "airway").some((m) => inside(m, dot)));
    }
  });

  void test('"hic!" is written only while the folds are shut, and they are said to shut only as they do', () => {
    for (const course of counts(H.LAST, 32)) {
      if (of(course, "hic").length > 0) {
        assert.ok(H.throatAt(course) < 0.1, `${course}`);
      }
      assert.equal(
        /snap shut/.test(said(course)),
        H.throatAt(course) < 0.35,
        `${course}`,
      );
    }
    assert.match(said(3), /hic!/);
  });

  void test("the numbers are the ones read, and no cause or cure is given", () => {
    // Howes 2012: about 35 milliseconds, and 4 to 60 a minute.
    assert.match(said(3), /about 35 thousandths of a second into the jerk/);
    assert.match(said(4), /4 to 60 times a minute/);
    assert.match(said(1), /often for no clear reason/);
    for (const course of [0, 1, 2]) {
      assert.doesNotMatch(said(course), /\d/);
    }
    for (const course of counts(H.LAST)) {
      assert.doesNotMatch(said(course), /cure|stop|because/);
    }
  });

  void test("no line of words touches another, or a shape it isn't written on", () => {
    for (const course of counts(H.LAST, 4)) {
      const boxes = [
        ...["title", "titleToo", "hicSaid", "soon", "often", "said"],
        ...["stemSaid", "throatSaid", "lungSaid", "domeSaid"],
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
      const shapes = ["shirt", "face", "hair", "waves", "round", "air"]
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
