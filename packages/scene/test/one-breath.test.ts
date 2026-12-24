/**
 * How breathing works (one-breath.ts): the chest changes size round air
 * that stays the same, and then air goes from where it is more crowded
 * to where it is less, until it is as crowded inside as outside; the
 * diaphragm goes down as it pulls tight, and rises as it lets go.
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
import type { Mark } from "../src/mark.ts";
import * as B from "../src/one-breath.ts";

const USE = "OneBreath";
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
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Where the dots of a part are. */
const dotsOf = (course: number, part: string): Vec[] =>
  of(course, part, "dots").flatMap(outlines).map(middle);
/** How many dots of air there are for a unit of the lungs' area. */
const lungCrowd = (course: number): number =>
  dotsOf(course, "lungAir").length /
  B.areaOf(of(course, "lungs", "lung").flatMap(outlines)[0]!);
const written = (course: number): string =>
  [...words(B.drawOneBreath({ course })).values()].join(" ");

void suite("how breathing works", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(B.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, B.LAST), []);
  });

  void test("each written label's line ends on what it names", () => {
    const names: Record<string, string> = {
      pipeSaid: "airway",
      lungSaid: "lungs",
      ribsSaid: "ribs",
      domeSaid: "diaphragm",
    };
    for (const course of counts(B.LAST, 4)) {
      for (const [label, part] of Object.entries(names)) {
        const last = points(of(course, label, "leader")).reduce((a, b) =>
          b[0] > a[0] ? b : a,
        );
        assert.ok(
          marksOf(draw(USE, { course }), part).some((m) => inside(m, last)),
          `${course}: ${label} ends off its part`,
        );
      }
    }
  });

  void test("no air goes in or out while the chest changes size, and the chest is still while air does", () => {
    const wide = (course: number): number =>
      B.areaOf(of(course, "lungs", "lung").flatMap(outlines)[0]!);
    for (const [from, many] of [
      [0, B.RESTING],
      [2, B.FULL],
    ] as const) {
      for (const step of counts(1, 8)) {
        const course = from + step;
        assert.equal(dotsOf(course, "lungAir").length, many, `${course}`);
        assert.equal(of(course, "onTheWay").length, 0, `${course}`);
      }
      assert.notEqual(wide(from).toFixed(2), wide(from + 1).toFixed(2));
    }
    for (const from of [1, 3]) {
      for (const step of counts(1, 8)) {
        assert.ok(
          Math.abs(wide(from + step) - wide(from)) < 1e-6,
          `${from + step}: the chest moves while the air does`,
        );
      }
    }
    assert.ok(wide(1) > 1.5 * wide(0));
  });

  void test("inside is as crowded as outside at 0, 2 and 4, less at 1 and more at 3, in the lungs and in the round", () => {
    const rest = lungCrowd(0);
    for (const [course, ratio] of [
      [0, 1],
      [1, B.RESTING / B.FULL],
      [2, 1],
      [3, B.FULL / B.RESTING],
      [4, 1],
    ] as const) {
      const drawn = lungCrowd(course) / rest;
      assert.ok(Math.abs(drawn / ratio - 1) < 0.03, `${course}: ${drawn}`);
      assert.ok(Math.abs(B.crowdedAt(course) / drawn - 1) < 0.01, `${course}`);
      // The rounds hold the same room, so their dots compare as they are.
      const [outside, round] = [
        dotsOf(course, "outsideClose").length,
        dotsOf(course, "insideClose").length,
      ];
      assert.equal(outside, dotsOf(0, "outsideClose").length);
      if (ratio === 1) {
        assert.equal(round, outside, `${course}`);
      } else {
        assert.ok(Math.abs(round / outside / ratio - 1) < 0.2, `${course}`);
      }
      assert.match(
        written(course),
        ratio === 1
          ? /as crowded/
          : ratio < 1
            ? /less crowded/
            : /more crowded/,
      );
    }
  });

  void test("air only ever goes from where it is more crowded to where it is less", () => {
    let [inward, outward] = [B.RESTING, B.FULL];
    for (const step of counts(1, 16)) {
      const [a, b] = [B.heldAt(1 + step), B.heldAt(3 + step)];
      assert.ok(a >= inward && b <= outward, `${step}`);
      assert.ok(B.crowdedAt(1 + step) < 1.02, `${1 + step}: past even`);
      assert.ok(B.crowdedAt(3 + step) > 0.98, `${3 + step}: past even`);
      [inward, outward] = [a, b];
    }
    assert.equal(inward, B.FULL);
    assert.equal(outward, B.RESTING);
  });

  void test("the air outside lies before the nose and mouth, as crowded as the lungs at rest, and never thins", () => {
    const air = dotsOf(0, "outsideAir");
    const face = span(of(0, "head", "face"), 0)[1];
    for (const p of air) {
      assert.ok(p[0] > face, p.join(" "));
    }
    for (const course of counts(B.LAST, 4)) {
      assert.deepEqual(dotsOf(course, "outsideAir"), air);
    }
    // The mean way to the nearest other dot goes with one over the crowding's root.
    const near = (l: readonly Vec[]): number =>
      l.reduce(
        (sum, p) =>
          sum + Math.min(...l.filter((q) => q !== p).map((q) => apart(p, q))),
        0,
      ) / l.length;
    const ratio = near(air) / near(dotsOf(0, "lungAir"));
    assert.ok(ratio > 0.85 && ratio < 1.15, `${ratio}`);
  });

  void test("each dot of the breath goes through the nose and the windpipe", () => {
    const lung = (course: number): Mark[] => of(course, "lungs");
    let seen = 0;
    for (const course of [...counts(1, 16).map((c) => 1 + c), 3.3, 3.5, 3.7]) {
      const face = of(course, "head", "face");
      for (const p of of(course, "onTheWay").flatMap(outlines).map(middle)) {
        if (face.some((m) => inside(m, p))) {
          seen++;
          // Under the nose's tip there is skin between the air and the nostril.
          assert.ok(
            [
              ...of(course, "airway"),
              ...of(course, "lining"),
              ...lung(course),
            ].some((m) => inside(m, p)) || p[0] > -1.35,
            `${course}: ${p.join(" ")} is in the flesh`,
          );
        }
      }
    }
    assert.ok(seen > 20, `${seen}`);
  });

  void test("the diaphragm goes down as it pulls tight and rises as it lets go, and the ribs lift and fall", () => {
    const height = (course: number): number =>
      span(of(course, "diaphragm"), 1)[1];
    const front = (course: number): number => {
      const ends = points(of(course, "ribs"));
      return ends.reduce((a, b) => (b[0] > a[0] ? b : a))[1];
    };
    for (const [from, way] of [
      [0, -1],
      [2, 1],
    ] as const) {
      for (const step of counts(1, 8).slice(1)) {
        const [a, b] = [from + step - 0.125, from + step];
        assert.ok(way * (height(b) - height(a)) > 0, `${b}: the diaphragm`);
        assert.ok(way * (front(a) - front(b)) > 0, `${b}: the ribs`);
      }
    }
    assert.ok(height(0) - height(1) > 0.4);
    const tight = [0, 1, 2, 3, 4].map((c) => of(c, "tight").length > 0);
    assert.deepEqual(tight, [false, true, true, false, false]);
    // The arrows say the same.
    const arrow = (course: number, key: string): number[] =>
      of(course, key, "heads")
        .flatMap(outlines)
        .map((o) => o[0]![1] - middle(o)[1])
        .toSorted((a, b) => a - b);
    const [down, up] = [arrow(1, "pullsDown"), arrow(3, "springsBack")];
    assert.ok(down[0]! < 0 && down[1]! > 0);
    assert.ok(up[0]! < 0 && up[1]! > 0);
    assert.match(written(1), /pulls tight, goes down/);
    assert.match(written(3), /lets go, rises/);
  });

  void test("it says the cause where it happens, that breathing out takes no effort, and never that the lungs pull", () => {
    assert.match(written(1), /more room, the same air, so it pushes less/);
    assert.match(written(2), /the air outside pushes in/);
    assert.match(written(3), /less room, the same air, so it pushes more/);
    assert.match(written(4), /breathing out takes no effort/);
    // Between counts it says what is under way.
    assert.match(written(0.25), /the chest grows/);
    assert.match(written(1.25), /outside pushes in .*held tight, down/);
    assert.match(written(2.25), /the lungs spring back/);
    assert.match(written(3.25), /air goes out/);
    for (const course of counts(B.LAST, 2)) {
      assert.doesNotMatch(
        written(course),
        /suck|pulls? (?:the )?air|pulls? in|draws? in|\d/,
      );
    }
  });

  void test("the air's dots are clear of the diaphragm, of one another and of the arrows", () => {
    for (const course of [0, 1, 2, 3, 4]) {
      const dots = dotsOf(course, "lungAir");
      const solid = [
        ...of(course, "diaphragm"),
        ...of(course, "tight"),
        ...of(course, "heads"),
        ...of(course, "shafts"),
      ];
      for (const [i, p] of dots.entries()) {
        assert.ok(
          of(course, "lungs", "lung").some((m) => inside(m, p)),
          `${course}: ${p.join(" ")} is out of the lung`,
        );
        for (const [dx, dy] of [
          [0, 0],
          [0.055, 0],
          [-0.055, 0],
          [0, 0.055],
          [0, -0.055],
        ] as const) {
          const q: Vec = [p[0] + dx, p[1] + dy];
          assert.ok(
            !solid.some((m) => inside(m, q)),
            `${course}: a dot at ${p.join(" ")} is on a shape`,
          );
        }
        for (const q of dots.slice(i + 1)) {
          assert.ok(apart(p, q) > 0.15, `${course}: two dots touch`);
        }
      }
    }
  });

  void test("no line of words touches another, or a shape it isn't written on", () => {
    for (const course of counts(B.LAST, 4)) {
      const boxes = [
        ["title"],
        ["titleToo"],
        ["domeDoes"],
        ["domeDoesToo"],
        ["pipeSaid", "line0"],
        ["lungSaid", "line0"],
        ["ribsSaid", "line0"],
        ["domeSaid", "line0"],
        ["outsideClose", "said"],
        ["insideClose", "said"],
        ["insideClose", "saidToo"],
      ].map((keys) => ({
        key: keys.join("/"),
        x: span(of(course, ...keys), 0),
        y: span(of(course, ...keys), 1),
      }));
      const shapes = ["shirt", "face", "cap", "round", "heads", "dots"]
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
