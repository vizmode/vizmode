/**
 * Why baby teeth fall out (baby-teeth.ts): both teeth are the sizes Black
 * measured, the root goes before the tooth does, the adult tooth comes up
 * behind it and never through it, and the mouth has a gap where the tooth
 * was and a wider tooth after.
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
  words,
} from "./drawn.ts";
import * as T from "../src/baby-teeth.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";

const USE = "BabyTeeth";
const of = (course: number, ...within: readonly string[]): Mark[] =>
  draw(USE, { course }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
interface Box {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
const boxOf = (pts: readonly Vec[]): Box => ({
  x0: Math.min(...pts.map((p) => p[0])),
  x1: Math.max(...pts.map((p) => p[0])),
  y0: Math.min(...pts.map((p) => p[1])),
  y1: Math.max(...pts.map((p) => p[1])),
});
const ofBox = (ms: readonly Mark[]): Box => boxOf(ms.flatMap(outlines).flat());
const meet = (a: Box, b: Box, by: number): boolean =>
  a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.y0 < b.y1 + by && a.y1 > b.y0 - by;
const near = (a: number, b: number, by: number, what: string): void =>
  assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);
const said = (course: number): Map<string, string> =>
  words(T.drawBabyTeeth(T.babyTeethBuild({ course })));
/** A tooth's outline in the cut, in millimeters: its dentin and enamel. */
const toothAt = (course: number, tooth: string): Box => {
  const b = ofBox([
    ...of(course, tooth, "dentin"),
    ...of(course, tooth, "enamel"),
  ]);
  return {
    x0: b.x0 / T.MM,
    x1: b.x1 / T.MM,
    y0: b.y0 / T.MM,
    y1: b.y1 / T.MM,
  };
};

void suite("why baby teeth fall out", () => {
  void test("it draws at every count, all of it in its bounds and readable", () => {
    for (const course of counts(T.LAST, 8)) {
      assert.deepEqual(
        issues(draw(USE, { course })).filter(
          (i) => !i.includes("both anchors and keyed"),
        ),
        [],
        `${course}`,
      );
    }
  });

  void test("every label ends on what it names, at every count and each eighth between", () => {
    assert.deepEqual(
      counts(T.LAST, 8).flatMap((course) => labelsAstray(USE, course)),
      [],
    );
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, T.LAST), []);
  });

  void test("both teeth are as long and as thick as Black measured, in the cut and in the mouth", () => {
    const baby = toothAt(0, "babyTooth");
    near(baby.y1 - baby.y0, 14, 0.3, "the baby tooth's length");
    near(baby.x1 - baby.x0, 4, 0.3, "the baby tooth, front to back");
    const adult = toothAt(5, "adultTooth");
    near(adult.x1 - adult.x0, 6, 0.4, "the adult tooth, front to back");
    near(
      adult.y1 - adult.y0,
      8.8 + 11.8 * T.rootGrown(5),
      0.3,
      "the adult tooth's length",
    );
    const wide = (course: number, tooth: string): number => {
      const b = ofBox(of(course, tooth).filter((m) => !/Rim/.test(m.key)));
      return b.x1 - b.x0;
    };
    near(
      wide(5, "newTooth") / wide(0, "looseTooth"),
      5.4 / 4.2,
      0.03,
      "how much wider the adult tooth is",
    );
  });

  void test("the root goes before the tooth does, and the adult tooth only rises", () => {
    for (const course of counts(T.LAST, 8).slice(1)) {
      const was = course - 1 / 8;
      assert.ok(T.rootLeft(course) <= T.rootLeft(was), `${course}`);
      assert.ok(T.rootGrown(course) >= T.rootGrown(was), `${course}`);
      assert.ok(T.edgeAt(course) >= T.edgeAt(was), `${course}`);
    }
    assert.equal(T.rootLeft(0), 1);
    // It is loose, then out, with little of its root left.
    assert.ok(T.rootLeft(1) > 0.5);
    assert.ok(T.rootLeft(2) <= 0.2);
    assert.ok(of(2, "looseTooth").length > 0);
    assert.equal(of(3, "looseTooth").length, 0);
    // Caleya and others 2022, citing Haavikko 1973: the adult tooth has a
    // half to three quarters of its root by then.
    assert.ok(T.rootGrown(3) >= 0.5 && T.rootGrown(3) <= 0.75);
    // Under the gum until the baby tooth is out, and through it after.
    assert.ok(T.edgeAt(3) < 0 && T.edgeAt(4) > 0);
    assert.ok(T.rootGrown(T.LAST) < 1);
  });

  void test("the adult tooth comes up behind the baby tooth, on the tongue's side, and never through it", () => {
    for (const course of counts(3, 8)) {
      const [baby, adult] = [
        [...of(course, "babyTooth", "dentin")],
        [...of(course, "adultTooth", "enamel")],
      ].map((ms) => ms.flatMap(outlines));
      for (const p of adult!.flat()) {
        assert.ok(!baby!.some((o) => insidePolygon(o, p)), `${course}`);
      }
      for (const p of baby!.flat()) {
        assert.ok(!adult!.some((o) => insidePolygon(o, p)), `${course}`);
      }
      if (course <= 2) {
        const [b, a] = [
          toothAt(course, "babyTooth"),
          toothAt(course, "adultTooth"),
        ];
        assert.ok(a.x0 + a.x1 > b.x0 + b.x1, `${course}`);
      }
    }
  });

  void test("the adult tooth comes up to the bite and stops: over the baby teeth beside it, clear of the upper teeth, some of its crown still under the gum", () => {
    const teeth = (course: number, ...within: readonly string[]): Box =>
      ofBox(of(course, ...within).filter((m) => !/Rim/.test(m.key)));
    const [grown, upper] = [
      teeth(T.LAST, "newTooth"),
      teeth(T.LAST, "upperTeeth"),
    ];
    const mm = T.IN_MOUTH * T.SMILE;
    assert.ok(upper.y0 - grown.y1 > 1.5 * mm, "clear of the upper teeth");
    const beside = of(T.LAST, "lowerTeeth")
      .filter((m) => /(left|right)[01]$/.test(m.key))
      .map((m) => boxOf(outlines(m).flat()));
    assert.equal(beside.length, 3);
    for (const b of beside) {
      const over = (grown.y1 - b.y1) / mm;
      assert.ok(over > 0.4 && over < 2.5, `${over} mm over a tooth beside it`);
      assert.ok(grown.x1 - grown.x0 > b.x1 - b.x0, "wider");
    }
    // It is under none of them, from the time it shows.
    for (const course of counts(T.LAST, 8).filter((c) => c >= 4)) {
      const tooth = teeth(course, "newTooth");
      for (const m of of(course, "lowerTeeth").filter((x) =>
        /[01]$/.test(x.key),
      )) {
        const b = boxOf(outlines(m).flat());
        const apart = Math.max(b.x0 - tooth.x1, tooth.x0 - b.x1) / mm;
        assert.ok(apart > -0.35, `${course}: ${m.key} is ${apart} mm off`);
      }
    }
    // The cut agrees: as much stands over the gum's edge in each, and
    // less than the 7 mm that shows at 8 years.
    const old = teeth(0, "looseTooth");
    const gum = old.y1 - T.BABY.crown * mm;
    near((grown.y1 - gum) / mm, T.edgeAt(T.LAST), 0.1, "what shows of it");
    near(
      toothAt(T.LAST, "adultTooth").y1 - toothAt(0, "babyTooth").y1,
      T.edgeAt(T.LAST) - T.BABY.crown,
      0.1,
      "how far it stands over the baby tooth's edge",
    );
    assert.ok(T.edgeAt(T.LAST) < 7 && T.edgeAt(T.LAST) < T.ADULT.crown);
  });

  void test("the soft sac has no corner, and holds the adult tooth", () => {
    for (const course of counts(3, 8)) {
      const [sac] = of(course, "sac", "wall").flatMap(outlines);
      const pts = sac!.filter(
        (p, i) =>
          i === 0 ||
          Math.hypot(p[0] - sac![i - 1]![0], p[1] - sac![i - 1]![1]) > 1e-6,
      );
      const turn = (i: number): number => {
        const [a, b, c] = [pts.at(i - 1)!, pts[i]!, pts[(i + 1) % pts.length]!];
        const [u, v] = [
          Math.atan2(b[1] - a[1], b[0] - a[0]),
          Math.atan2(c[1] - b[1], c[0] - b[0]),
        ];
        const d = Math.abs(v - u) % (2 * Math.PI);
        return (Math.min(d, 2 * Math.PI - d) * 180) / Math.PI;
      };
      for (let i = 1; i < pts.length - 1; i++) {
        assert.ok(turn(i) < 20, `${course}: a corner of ${turn(i)} degrees`);
      }
      for (const p of of(course, "adultTooth", "enamel")
        .flatMap(outlines)
        .flat()) {
        assert.ok(
          insidePolygon(pts, p),
          `${course}: the crown is out of its sac`,
        );
      }
    }
  });

  void test("the cells are named where they work, and the gum and the bone at every count", () => {
    for (const course of counts(T.LAST)) {
      const all = said(course);
      const eating = course === 1 || course === 2;
      assert.equal(
        all.get("cellsName"),
        eating ? "cells dissolving" : undefined,
      );
      assert.equal(all.get("cellsToo"), eating ? "the root" : undefined);
      assert.equal(all.get("gumName"), "gum");
      assert.equal(all.get("boneName"), "bone");
    }
    // The line from the cells' name ends on a cell.
    for (const course of [1, 2]) {
      const line = of(course, "cellsSaid", "leader").flatMap(outlines).flat();
      const cells = of(course, "cells", "bodies").flatMap(outlines);
      assert.ok(
        cells.some((o) => line.some((p) => insidePolygon(o, p))),
        `${course}`,
      );
    }
    // The fallen tooth's line is long enough to read as one.
    const b = ofBox(of(3, "babySaid", "leader"));
    assert.ok(b.x1 - b.x0 > 0.8, `${b.x1 - b.x0}`);
  });

  void test("the cells are on the root where it dissolves, and only then", () => {
    for (const course of [0, 3, 4, 5]) {
      assert.equal(of(course, "cells").length, 0, `${course}`);
    }
    for (const course of [1, 2]) {
      const root = of(course, "babyTooth", "dentin").flatMap(outlines).flat();
      for (const o of of(course, "cells", "bodies").flatMap(outlines)) {
        const b = boxOf(o);
        const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
        const r = (b.x1 - b.x0) / 2;
        const off = Math.min(
          ...root.map((p) => Math.hypot(p[0] - x, p[1] - y)),
        );
        assert.ok(off < r * 1.25, `${course}: a cell ${off / r} radii off`);
      }
    }
  });

  void test("the mouth has every other tooth all the while, a gap at 3, and the new tooth where the old one was", () => {
    const teeth = (course: number, row: string): number =>
      of(course, row).filter((m) => !/Rim/.test(m.key)).length;
    for (const course of counts(T.LAST)) {
      assert.equal(teeth(course, "upperTeeth"), 6, `${course}`);
      assert.equal(teeth(course, "lowerTeeth"), 5, `${course}`);
      assert.equal(teeth(course, "looseTooth"), course <= 2 ? 1 : 0);
      assert.equal(teeth(course, "newTooth"), course >= 4 ? 1 : 0);
    }
    const [old, young] = [ofBox(of(0, "looseTooth")), ofBox(of(5, "newTooth"))];
    near((old.x0 + old.x1) / 2, (young.x0 + young.x1) / 2, 0.08, "its place");
    assert.ok(young.y1 > old.y1);
  });

  void test("the words say which tooth is meant, and no two lines touch", () => {
    assert.deepEqual(
      counts(T.LAST).map((course) => said(course).get("which")),
      [
        "this tooth",
        "this tooth",
        "this tooth",
        "the gap",
        "the new tooth",
        "the new tooth",
      ],
    );
    for (const course of counts(T.LAST)) {
      const boxes = [...said(course).keys()].map((key) => ({
        key,
        ...ofBox(of(course, key)),
      }));
      const solid = [
        ...["dentin", "enamel"].flatMap((k) => of(course, k)),
        ...of(course, "red"),
      ]
        .flatMap(outlines)
        .map(boxOf);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(!meet(a, b, 0.02), `${course}: ${a.key} on ${b.key}`);
        }
        for (const s of solid) {
          assert.ok(!meet(a, s, 0.01), `${course}: ${a.key} on a shape`);
        }
        // The bone's name is on it, clear of the sac; every other is off it.
        const bone = of(course, "bone", "bed").flatMap(outlines)[0]!;
        const corners: readonly Vec[] = [
          [a.x0, a.y0],
          [a.x1, a.y0],
          [a.x0, a.y1],
          [a.x1, a.y1],
        ];
        for (const p of corners) {
          assert.equal(insidePolygon(bone, p), a.key === "boneName", a.key);
          for (const o of of(course, "sac", "wall").flatMap(outlines)) {
            assert.ok(!insidePolygon(o, p), `${course}: ${a.key} on the sac`);
          }
        }
      }
    }
  });
});
