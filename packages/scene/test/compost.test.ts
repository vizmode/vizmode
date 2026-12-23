/**
 * How composting works (compost.ts): the heap, the chart, the
 * thermometer, the lenses and the hundred kilograms all tell one course,
 * the heap only ever shrinks, and the animals wait until it has cooled.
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
import * as C from "../src/compost.ts";
import type { Vec } from "../src/geometry.ts";

const USE = "Compost";
/** Every count, and each quarter between. */
const STATES = counts(C.LAST, 4);
const at = (course: number, part: string): Vec[] =>
  marksOf(draw(USE, { course }), part).flatMap(outlines).flat();
const most = (ns: readonly number[]): number =>
  ns.reduce((a, b) => Math.max(a, b), -Infinity);
const least = (ns: readonly number[]): number => -most(ns.map((n) => -n));
const xs = (pts: readonly Vec[]): number[] => pts.map((p) => p[0]);
const ys = (pts: readonly Vec[]): number[] => pts.map((p) => p[1]);
const falls = (ns: readonly number[]): boolean =>
  ns.every((n, i) => i === 0 || n <= ns[i - 1]! + 1e-9);
const said = (course: number): Map<string, string> =>
  words(C.drawCompost(C.compostBuild({ course })));

void suite("how composting works", () => {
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
      counts(C.LAST, 8).flatMap((course) => labelsAstray(USE, course)),
      [],
    );
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, C.LAST), []);
  });

  void test("it heats and cools as heaps were found to", () => {
    const heats = STATES.map((c) => C.heatAt(C.daysAt(c)));
    const hottest = heats.indexOf(most(heats));
    assert.equal(STATES[hottest], 2);
    // Up all the way to its hottest, down all the way after.
    assert.ok(falls(heats.slice(0, hottest + 1).reverse()));
    assert.ok(falls(heats.slice(hottest)));
    // Warm in 1 to 3 days, hot at 49 to 66 °C for weeks, curing at 27 to 43.
    assert.ok(C.heatAt(1) < C.LOVES_HEAT && C.heatAt(3) > C.LOVES_HEAT);
    for (let day = 5; day <= 26; day++) {
      assert.ok(C.heatAt(day) >= 49 && C.heatAt(day) <= 66, `day ${day}`);
    }
    for (let day = 60; day <= 85; day++) {
      assert.ok(C.heatAt(day) >= 27 && C.heatAt(day) <= 43, `day ${day}`);
    }
    assert.ok(heats.every((h) => h >= C.AIR));
  });

  void test("the chart's mark and the words give the temperature of the day", () => {
    for (const course of STATES) {
      const day = C.daysAt(course);
      const mark = at(course, "temperature");
      const [x, y] = C.onChart(day, C.heatAt(day));
      assert.ok(
        mark.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.12),
        String(course),
      );
      assert.ok(
        [...said(course).values()].includes(
          `${C.timeSaid(course)}, ${Math.round(C.heatAt(day))} °C`,
        ),
        `${course}: ${[...said(course).values()].join("; ")}`,
      );
    }
    assert.deepEqual(counts(C.LAST).map(C.timeSaid), [
      "just piled",
      "2 days",
      "1 week",
      "6 weeks",
      "10 weeks",
      "4 months",
    ]);
  });

  void test("the hundred kilograms are all there at every count, and only leave", () => {
    const all = STATES.map((c) => C.weights(C.daysAt(c)));
    for (const [i, w] of all.entries()) {
      assert.ok(Math.abs(w.left + w.water + w.breath - 100) < 1e-9);
      const course = STATES[i]!;
      // Each block is as tall as its weight.
      for (const [part, kg] of [
        ["leftInHeap", w.left],
        ["driedOff", w.water],
        ["breathedOut", w.breath],
      ] as const) {
        const block = ys(
          at(course, part).filter(
            (p) =>
              p[0] >= C.BAR.x - 0.01 && p[0] <= C.BAR.x + C.BAR.wide + 0.01,
          ),
        );
        if (block.length > 0) {
          const tall = most(block) - least(block);
          assert.ok(
            Math.abs(tall - (C.BAR.tall * kg) / 100) < 0.05,
            `${course} ${part}: ${tall} for ${kg} kg`,
          );
        }
      }
    }
    assert.ok(falls(all.map((w) => w.left)));
    assert.ok(falls(all.map((w) => -w.water)));
    assert.ok(falls(all.map((w) => -w.breath)));
    const end = all.at(-1)!;
    assert.deepEqual(
      [end.left, end.water, end.breath].map(Math.round),
      [36, 49, 15],
    );
  });

  void test("the kilograms written add up to a hundred", () => {
    for (const course of counts(C.LAST)) {
      const kg = [...said(course).values()]
        .map((t) => /^(\d+) kg$/.exec(t)?.[1])
        .filter((t) => t !== undefined)
        .map(Number);
      assert.equal(kg.length, course >= 4 ? 3 : kg.length);
      assert.ok(kg.length > 0);
      // A block too thin to write by goes unsaid, and the rest never pass it.
      const all = kg.reduce((x, y) => x + y, 0);
      assert.ok(kg.length === 3 ? all === 100 : all <= 100, kg.join(" + "));
    }
  });

  void test("the heap holds about a cubic yard, halves in six weeks, and never grows", () => {
    const yard = 91.44 ** 3;
    const [r, h] = [C.HEAP.half * C.HEAP_UNIT, C.HEAP.high * C.HEAP_UNIT];
    const volume = (Math.PI * r * r * h) / 2;
    assert.ok(Math.abs(volume / yard - 1) < 0.12, `${volume / yard}`);
    assert.ok(Math.abs(C.volumeAt(42) - 0.5) < 0.02);
    const wide = STATES.map((c) => {
      const pts = xs(at(c, "mass"));
      return most(pts) - least(pts);
    });
    const high = STATES.map((c) => most(ys(at(c, "mass"))));
    assert.ok(falls(wide) && falls(high));
    for (const [i, c] of STATES.entries()) {
      assert.ok(
        Math.abs(wide[i]! / wide[0]! - C.sizeAt(C.daysAt(c))) < 0.01,
        String(c),
      );
    }
  });

  void test("the worms and woodlice are out of it until it has cooled", () => {
    for (const course of STATES) {
      const day = C.daysAt(course);
      for (const part of ["worms", "woodlice"]) {
        const up = ys(at(course, part));
        if (C.heatAt(day) > 45.5) {
          assert.ok(most(up) < C.HEAP.foot, `${part} at ${course}`);
        }
        if (course >= 4) {
          assert.ok(least(up) > C.HEAP.foot, `${part} at ${course}`);
        }
      }
    }
  });

  void test("the worms and woodlice are in the soil or the heap, never in the open", () => {
    for (const course of counts(C.LAST, 16)) {
      const mass = marksOf(draw(USE, { course }), "mass");
      for (const part of ["worms", "woodlice"]) {
        for (const p of at(course, part)) {
          assert.ok(
            p[1] <= C.HEAP.foot || mass.some((m) => inside(m, p)),
            `${part} at ${course}: ${p.join(", ")}`,
          );
        }
      }
    }
  });

  void test("each lens looks at what it shows: the hot middle, and a worm", () => {
    for (const course of STATES) {
      const [core, foot] = C.looksAt(course);
      const near = (part: string, [x, y]: Vec): number =>
        least(at(course, part).map((p) => Math.hypot(p[0] - x, p[1] - y)));
      assert.ok(near("worms", foot!.at) < 0.05, String(course));
      assert.ok(
        marksOf(draw(USE, { course }), "mass").some((m) => inside(m, core!.at)),
        String(course),
      );
    }
  });

  void test("the microbes take turns by how hot it is", () => {
    // The heat-loving kind have the heap while it is hot, the others before and after.
    assert.ok(C.warmAt(2) > C.loversAt(2));
    assert.ok(C.loversAt(7) > 0.9 && C.warmAt(7) < 0.05);
    assert.ok(C.warmAt(70) > 0.5 && C.loversAt(70) < 0.05);
    assert.equal(at(2, "warmMicrobes").length, 0);
    for (const course of [0, 1, 4, 5]) {
      assert.ok(at(course, "warmMicrobes").length > 0, String(course));
    }
    // It ends breathing next to nothing, so nothing is drawn leaving it.
    for (const part of ["carbonDioxide", "waterVapor", "airIn", "heat"]) {
      assert.ok(at(2, part).length > 0, part);
      assert.equal(at(5, part).length, 0, part);
    }
  });
});
