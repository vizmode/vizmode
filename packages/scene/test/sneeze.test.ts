/**
 * Why we sneeze (sneeze.ts): the signal goes from the nose to the
 * brainstem, the vocal folds are shut only while the chest squeezes,
 * round the air that was breathed in, the dust leaves with the burst, and
 * the one speed written is the one that was measured.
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
import type { Mark } from "../src/mark.ts";
import * as S from "../src/sneeze.ts";

const USE = "Sneeze";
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
const area = (ms: readonly Mark[]): number =>
  ms.flatMap(outlines).reduce(
    (sum, o) =>
      sum +
      Math.abs(
        o.reduce((s, [x, y], i) => {
          const [a, b] = o[(i + 1) % o.length]!;
          return s + x * b - a * y;
        }, 0),
      ) /
        2,
    0,
  );
const said = (course: number): Map<string, string> =>
  words(S.drawSneeze({ course }));

void suite("why we sneeze", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(S.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  // The child it is drawn on is shared (child-side.ts), and a change made
  // there for another drawing shows here.
  void test("it is the drawing it was before its body was shared, at every eighth of a count, outlined or not", () => {
    const drawn = [undefined, "#334155"].map((outline) =>
      drawingDigest(
        counts(S.LAST, 8).map((course) => {
          const build = { course, outline };
          return [S.drawSneeze(build), S.sneezeAnchors(build)];
        }),
      ),
    );
    assert.deepEqual(drawn, ["7ef9de851038b27e", "41f57db03b9c1db6"]);
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, S.LAST), []);
  });

  void test("each written label's line ends on what it names", () => {
    const names: Record<string, string> = {
      stemSaid: "brainstem",
      throatSaid: "vocalFolds",
      lungSaid: "lungs",
      domeSaid: "diaphragm",
    };
    for (const course of counts(S.LAST, 4)) {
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

  void test("the signal runs along the nerve from the nose's lining to the brainstem", () => {
    const at = (course: number): Vec =>
      middle(points(of(course, "nerve", "signal")));
    const end = at(1);
    const nose = middle(points(of(0.2, "dust")));
    assert.ok(far(at(0.2), nose) < 0.5, "it starts at the dust");
    assert.ok(of(1, "brainstem").some((m) => inside(m, at(1))));
    let before = Infinity;
    for (const course of [0.2, 0.4, 0.6, 0.8, 1]) {
      const now = far(at(course), end);
      assert.ok(now < before, `${course} goes back`);
      before = now;
    }
  });

  void test("the vocal folds are shut at 3 alone, in the neck and close up, and widest for the breath", () => {
    const gap = (course: number): number => {
      const [a, b] = of(course, "vocalFolds")
        .flatMap(outlines)
        .toSorted((x, y) => middle(x)[0] - middle(y)[0]);
      return (
        Math.min(...b!.map((p) => p[0])) - Math.max(...a!.map((p) => p[0]))
      );
    };
    // They press on one another there, by no more than they would give.
    assert.ok(gap(3) < 0 && gap(3) > -0.03, `${gap(3)} open at 3`);
    for (const course of [0, 1, 2, 4, 5]) {
      assert.ok(gap(course) > 0.15, `${gap(course)} open at ${course}`);
      assert.ok(S.throatAt(course) <= S.throatAt(2));
    }
    const [shut, wide] = [3, 2].map((c) => area(of(c, "opening")));
    assert.ok(shut! < wide! / 10, `${shut} of ${wide}`);
    // It opens again before any of the burst is out.
    for (const course of [3.05, 3.1, 3.2]) {
      assert.ok(of(course, "burst").length === 0 || S.throatAt(course) > 0);
    }
  });

  void test("the breath brings air in, and the shut throat holds all of it in a smaller chest", () => {
    const air = (course: number): Vec[][] =>
      of(course, "lungs", "air").flatMap(outlines);
    const lung = (course: number): number => area(of(course, "lung"));
    assert.ok(air(2).length > 2 * air(1).length);
    assert.equal(air(3).length, air(2).length);
    assert.ok(lung(3) < 0.93 * lung(2), `${lung(3)} of ${lung(2)}`);
    assert.ok(lung(2) > 1.1 * lung(1));
    assert.equal(air(4).length, air(1).length);
    assert.ok(lung(4) < lung(1));
    for (const course of counts(S.LAST, 4)) {
      const skin = of(course, "lung");
      for (const dot of air(course)) {
        assert.ok(
          skin.some((m) => inside(m, middle(dot))),
          `${course}: air outside the lung`,
        );
      }
    }
  });

  void test("the diaphragm goes down for the breath and up for the squeeze and the burst", () => {
    const top = (course: number): number => span(of(course, "diaphragm"), 1)[1];
    assert.ok(top(2) < top(1) - 0.2);
    assert.ok(top(3) > top(2) + 0.2);
    assert.ok(top(4) > top(3) + 0.1);
  });

  void test("the dust lies in the nose until the burst, which goes out of the mouth and the nose, forward and down, and takes it along", () => {
    for (const course of [0, 1, 2, 3]) {
      const air = of(course, "airway");
      const dust = of(course, "dust").flatMap(outlines);
      assert.equal(dust.length, 5);
      for (const d of dust) {
        assert.ok(
          air.some((m) => inside(m, middle(d))),
          `${course}`,
        );
      }
      assert.equal(of(course, "burst").length, 0);
    }
    for (const course of [4, 5]) {
      assert.equal(of(course, "dust").length, 0);
      assert.equal(of(course, "grains").length, 0);
    }
    assert.equal(of(4, "dustOut").flatMap(outlines).length, 5);
    // The throat is said to be shut only while nothing is out.
    for (const course of counts(S.LAST, 16)) {
      if (of(course, "burst").length > 0) {
        assert.doesNotMatch(said(course).get("title")!, /shuts/, `${course}`);
      }
    }
    const face = span(of(4, "face"), 0)[1];
    for (const jet of ["fromMouth", "fromNose"]) {
      const puff = of(4, jet, "puff");
      const [x, y] = [span(puff, 0), span(puff, 1)];
      assert.ok(x[0] > face - 0.6 && x[0] < face + 0.1, `${jet} from ${x[0]}`);
      const start = points(puff).reduce((a, b) => (b[0] < a[0] ? b : a));
      assert.ok(start[1] - (y[0] + y[1]) / 2 > 0.4, `${jet} doesn't go down`);
      for (const drop of of(4, jet, "droplets").flatMap(outlines)) {
        assert.ok(
          puff.some((m) => inside(m, middle(drop))),
          `${jet}: a drop outside its cloud`,
        );
      }
    }
  });

  void test("the eye is shut for the squeeze and the burst", () => {
    for (const course of counts(S.LAST)) {
      assert.equal(
        of(course, "eye", "iris").length === 0,
        course === 3 || course === 4,
      );
    }
  });

  void test("the speed is the measured one, in both units, and written only over the burst", () => {
    // Han and others 2021: 15.9 m/s at most.
    const all = [...said(4).values()].join(" ");
    assert.match(
      all,
      /measured at up to about 16 meters a second, or 36 miles/,
    );
    assert.equal(Math.round(15.9), 16);
    assert.equal(Math.round((15.9 * 3600) / 1609.344), 36);
    for (const course of [0, 1, 2, 3, 5]) {
      assert.doesNotMatch([...said(course).values()].join(" "), /meters|miles/);
    }
  });

  void test("no line of words touches another, or a shape it isn't written on", () => {
    for (const course of counts(S.LAST, 4)) {
      const boxes = [
        ...["title", "titleToo", "speed", "speedToo", "said"],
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
      const shapes = ["shirt", "face", "hair", "puff", "round", "heads"]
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
