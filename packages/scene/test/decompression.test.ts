/**
 * Why divers get the bends (decompression.ts): the pressure on the scale
 * is the sea's, the dots are the count the gas law gives, none is lost
 * when bubbles take them in, a bubble is as large as its gas at the
 * pressure round it, and nothing written could be dived by.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
import * as D from "../src/decompression.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Decompression";
const LENS = { slow: "lens", fast: "fastLens" } as const;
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
const boxesOf = (ms: readonly Mark[]): Box[] => ms.flatMap(outlines).map(boxOf);
const said = (course: number): Map<string, string> =>
  words(D.drawDecompression(D.decompressionBuild({ course })));
const dotsIn = (course: number, way: D.Way, where: string): Box[] =>
  boxesOf(of(course, LENS[way], where, "dots"));
const middle = (b: Box): Vec => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
const waysAt = (course: number): readonly D.Way[] =>
  course < 3 ? ["slow"] : course < 5 ? D.WAYS : ["fast"];

void suite("why divers get the bends", () => {
  void test("it draws at every count, all of it in its bounds and readable", () => {
    for (const course of counts(D.LAST, 8)) {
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
      counts(D.LAST, 8).flatMap((course) => labelsAstray(USE, course)),
      [],
    );
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, D.LAST), []);
  });

  void test("the pressure is one atmosphere at the surface and one more for each 10 m, as the scale says", () => {
    // NOAA: one atmosphere for each 10.06 m of sea water.
    assert.ok(Math.abs(D.PER_ATM / 10.06 - 1) < 0.01);
    const w = said(1);
    for (const m of [0, 10, 20, 30]) {
      assert.equal(w.get(`depth${m}`), `${m} m`);
      assert.equal(w.get(`pressure${m}`), `${1 + m / 10} atm`);
    }
    assert.equal(D.pressureAt("slow", 0), 1);
    assert.equal(D.pressureAt("slow", 1), 4);
    assert.match(w.get("titleToo")!, /four times the pressure/);
    // The head of the diver is at the depth it is said to be at.
    for (const [course, m] of [
      [1, D.DEEP],
      [3, D.STOP],
    ] as const) {
      const mask = boxOf(of(course, "diver", "mask").flatMap(outlines).flat());
      assert.ok(mask.y0 < D.depthY(m) + 0.02 && mask.y1 > D.depthY(m) - 0.02);
      // And the dot on the scale is at it too.
      const [dot] = boxesOf(of(course, "slowDepth", "pointer"));
      assert.ok(Math.abs(middle(dot!)[1] - D.depthY(m)) < 1e-6, `${course}`);
    }
  });

  void test("the dots are what the gas law gives: 12 an atmosphere in tissue, 4 in blood", () => {
    for (const course of counts(D.LAST)) {
      for (const way of waysAt(course)) {
        assert.equal(
          dotsIn(course, way, "inTissue").length,
          Math.round(D.TISSUE * D.heldAt(way, course)),
          `tissue, ${way} at ${course}`,
        );
        assert.equal(
          dotsIn(course, way, "inBlood").length,
          Math.round(D.BLOOD * D.breathedAt(way, course)),
          `blood, ${way} at ${course}`,
        );
      }
    }
    // And each is drawn whole, so that they can be counted.
    for (const course of counts(D.LAST)) {
      for (const way of waysAt(course)) {
        const wide = [
          ...dotsIn(course, way, "inTissue"),
          ...dotsIn(course, way, "inBlood"),
        ].map((b) => b.x1 - b.x0);
        assert.ok(
          Math.min(...wide) > 0.99 * Math.max(...wide),
          `${way} at ${course}`,
        );
      }
    }
    // Four times the pressure is four times the nitrogen in the blood.
    assert.equal(dotsIn(1, "slow", "inBlood").length, 16);
    assert.equal(dotsIn(0, "slow", "inBlood").length, 4);
  });

  void test("the tissue moves toward the pressure breathed and never past it, and a longer stay holds more", () => {
    for (const way of D.WAYS) {
      for (const course of counts(D.LAST, 16).slice(1)) {
        const was = D.heldAt(way, course - 1 / 16);
        const now = D.heldAt(way, course);
        const air = [
          D.breathedAt(way, course - 1 / 16),
          D.breathedAt(way, course),
        ];
        assert.ok(now <= Math.max(was, ...air) + 1e-9, `${way} ${course}`);
        assert.ok(now >= Math.min(was, ...air) - 1e-9, `${way} ${course}`);
      }
    }
    assert.ok(D.heldAt("slow", 1) > D.heldAt("slow", 0));
    assert.ok(D.heldAt("slow", 2) > 2 * D.heldAt("slow", 1));
    assert.ok(D.heldAt("slow", 2) < D.pressureAt("slow", 2));
  });

  void test("both ways up start from one dive, and the slow one leaves less nitrogen", () => {
    for (const course of counts(2, 8)) {
      assert.equal(D.depthAt("slow", course), D.depthAt("fast", course));
      assert.equal(D.heldAt("slow", course), D.heldAt("fast", course));
    }
    for (const course of [3, 4]) {
      assert.ok(D.heldAt("slow", course) < D.heldAt("fast", course));
    }
    assert.equal(D.depthAt("slow", 3), D.STOP);
    assert.equal(D.depthAt("fast", 3), 0);
    assert.equal(D.depthAt("slow", 4), 0);
  });

  void test("only the fast way has bubbles, and each holds the dots it is said to", () => {
    for (const course of counts(D.LAST, 8)) {
      assert.equal(of(course, "lens", "bubbles").length, 0, `${course}`);
    }
    for (const course of [3, 4, 5, 6]) {
      const all = dotsIn(course, "fast", "inTissue").map(middle);
      let inside = 0;
      for (const [nest, [, , most, first]] of D.NESTS.entries()) {
        const due = course === 3 ? first : most;
        if (due === 0) {
          assert.equal(of(course, "fastLens", `bubble${nest}`).length, 0);
          continue;
        }
        const gas = boxesOf(of(course, "fastLens", `bubble${nest}`, "gas"))[0]!;
        const [x, y] = middle(gas);
        const r = (gas.x1 - gas.x0) / 2;
        const held = all.filter((p) => Math.hypot(p[0] - x, p[1] - y) < r);
        assert.equal(held.length, due, `${course} bubble ${nest}`);
        inside += held.length;
      }
      assert.equal(
        inside,
        D.NESTS.reduce(
          (n, [, , most, first]) => n + (course === 3 ? first : most),
          0,
        ),
      );
      assert.ok(all.length > inside, "some is still dissolved");
    }
  });

  void test("at a whole count every dot is in a bubble or out of it, none on an edge or on another dot in one", () => {
    for (const course of [3, 4, 5, 6]) {
      const dots = [
        ...dotsIn(course, "fast", "inTissue"),
        ...dotsIn(course, "fast", "inBlood"),
      ];
      const r = (dots[0]!.x1 - dots[0]!.x0) / 2;
      const ats = dots.map(middle);
      for (const [nest, [, , , first]] of D.NESTS.entries()) {
        if (course === 3 && first === 0) {
          continue;
        }
        const gas = boxesOf(of(course, "fastLens", `bubble${nest}`, "gas"))[0]!;
        const mid = middle(gas);
        const big = (gas.x1 - gas.x0) / 2;
        const held: Vec[] = [];
        for (const p of ats) {
          const d = Math.hypot(p[0] - mid[0], p[1] - mid[1]);
          assert.ok(
            d + r < big || d - r > big,
            `${course} bubble ${nest} at ${p.join(" ")}`,
          );
          if (d < big) {
            held.push(p);
          }
        }
        for (const [i, p] of held.entries()) {
          for (const q of held.slice(i + 1)) {
            assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 2 * r);
          }
        }
      }
    }
  });

  void test("a bubble's room is its gas at the pressure round it, so the chamber shrinks it", () => {
    const size = (course: number, nest: number): number => {
      const gas = boxesOf(of(course, "fastLens", `bubble${nest}`, "gas"))[0]!;
      return (gas.x1 - gas.x0) / 2;
    };
    const room = (course: number, nest: number): number =>
      (size(course, nest) ** 3 * D.pressureAt("fast", course)) /
      D.NESTS[nest]![2];
    for (const nest of D.NESTS.keys()) {
      assert.ok(size(6, nest) < 0.75 * size(5, nest));
      assert.ok(Math.abs(room(6, nest) / room(5, nest) - 1) < 0.02);
      assert.ok(Math.abs(room(5, nest) / room(5, 0) - 1) < 0.02);
    }
    assert.equal(D.pressureAt("fast", 6), D.CHAMBER);
    assert.match(said(6).get("chamberSaid")!, new RegExp(`${D.CHAMBER} atm`));
    assert.equal(of(7, "bubbles").length, 0);
  });

  void test("oxygen holds no nitrogen: none in the blood, and the tissue's leaves", () => {
    // One cause at a time: the pressure alone at 6, then the oxygen.
    assert.equal(D.breathedAt("fast", 6), D.CHAMBER);
    assert.equal(of(6, "oxygen").length, 0);
    assert.equal(D.breathedAt("fast", 7), 0);
    assert.equal(dotsIn(7, "fast", "inBlood").length, 0);
    assert.ok(D.heldAt("fast", 7) < D.heldAt("fast", 0));
    assert.ok(of(7, "oxygen").length > 0);
  });

  void test("the number under a lens is the nitrogen in it", () => {
    for (const course of [1, 2, 5, 6, 7]) {
      const way = waysAt(course)[0]!;
      assert.equal(
        said(course).get("times"),
        `${D.heldAt(way, course).toFixed(1)} times the usual nitrogen`,
      );
    }
    assert.equal(said(0).get("times"), "the usual nitrogen");
    for (const way of D.WAYS) {
      assert.equal(
        said(4).get(`${way}Times`),
        `${D.heldAt(way, 4).toFixed(1)} times the usual nitrogen`,
      );
    }
  });

  void test("no time, rate or stop to dive by is given, in the picture or the guide", () => {
    const time = /\b(minutes?|mins?|hours?|seconds?|per minute|m\/min)\b/i;
    for (const course of counts(D.LAST, 2)) {
      for (const text of said(course).values()) {
        assert.doesNotMatch(text, time, text);
      }
    }
    const guide = readFileSync(
      new URL("../../core/src/guides.ts", import.meta.url),
      "utf8",
    );
    const from = guide.indexOf("\nTHE BENDS\n");
    assert.ok(from > 0);
    const own = guide.slice(from, guide.indexOf("\n\n", from));
    assert.match(own, /is not a dive table/);
    assert.match(own, /Nor is a careful way up a guarantee/);
    assert.doesNotMatch(own, /\d+(\.\d+)? (minutes?|hours?|seconds?)/);
    // The stop's depth is a place in the picture, never a number in words.
    assert.doesNotMatch(own, new RegExp(`\\b${D.STOP} (m|meters)\\b`));
    assert.equal(said(4).get("slowFate"), "few bubbles, or none");
  });

  void test("no two lines of words touch, and none crosses the lens or a diver", () => {
    for (const course of counts(D.LAST)) {
      const boxes = [...said(course).keys()].map((key) => ({
        key,
        ...boxOf(of(course, key).flatMap(outlines).flat()),
      }));
      const lenses = waysAt(course).flatMap((way) =>
        boxesOf(of(course, LENS[way], "rim")),
      );
      const divers = [
        ...of(course, "diver"),
        ...of(course, "fastDiver"),
        ...of(course, "person"),
        ...of(course, "patient"),
      ];
      const solid = [
        ...lenses,
        ...(divers.length === 0 ? [] : boxesOf(divers)),
        ...boxesOf(of(course, "trail")),
      ];
      const meet = (a: Box, b: Box, by: number): boolean =>
        a.x0 < b.x1 + by &&
        a.x1 > b.x0 - by &&
        a.y0 < b.y1 + by &&
        a.y1 > b.y0 - by;
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(!meet(a, b, 0.03), `${course}: ${a.key} on ${b.key}`);
        }
        for (const s of solid) {
          assert.ok(!meet(a, s, 0.01), `${course}: ${a.key} on a shape`);
        }
      }
    }
  });
});
