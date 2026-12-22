/**
 * How a coral reef is built (coral-reef.ts): each picture is the ringed
 * spot of the next, the pace of each is the one written on it, and the
 * reef keeps up with the sea as its island sinks.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  marksOf,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import * as R from "../src/coral-reef.ts";
import type { Vec } from "../src/geometry.ts";

const USE = "CoralReef";
/** Every count, and each quarter between. */
const STATES = counts(R.LAST, 4);
const at = (course: number, part: string): Vec[] =>
  marksOf(draw(USE, { course }), part).flatMap(outlines).flat();
const most = (ns: readonly number[]): number =>
  ns.reduce((a, b) => Math.max(a, b), -Infinity);
const least = (ns: readonly number[]): number => -most(ns.map((n) => -n));
const ys = (pts: readonly Vec[]): number[] => pts.map((p) => p[1]);

void suite("how a coral reef is built", () => {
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
    for (const course of counts(R.LAST, 8)) {
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, R.LAST), []);
  });

  void test("the polyp rises a floor a month, at the pace the colony grows", () => {
    const { polyps } = R.PICTURES;
    assert.ok(Math.abs(R.FLOOR * polyps.unit * 12 - R.RATES.coral) < 1e-9);
    // Three months on, it stands on three floors, clear of the rock.
    const [first, third] = [R.standing(0), R.standing(1)];
    assert.equal(first.rock, third.rock);
    assert.ok(Math.abs(third.floor - first.floor - 3 * R.FLOOR) < 1e-9);
    for (const course of STATES) {
      const { rock, floor } = R.standing(course);
      assert.ok(floor > rock);
      // Its foot is on its last floor at every count.
      const foot = least(ys(at(course, "polyps")));
      const y = polyps.at[1] + floor;
      assert.ok(foot > y - 0.03 && foot < y + 0.1, `${course}: ${foot - y}`);
    }
  });

  void test("the colony stands as high as its years of growth, and never shrinks", () => {
    const { colony } = R.PICTURES;
    const tall = (course: number): number =>
      most(ys(at(course, "livingSkin"))) - least(ys(at(course, "livingSkin")));
    const grown = (R.STEPS[2].years * R.RATES.coral) / colony.unit;
    assert.ok(Math.abs(tall(2) - grown) < 0.1, `${tall(2)} for ${grown}`);
    const all = STATES.map(tall);
    assert.ok(all.every((t, i) => i === 0 || t >= all[i - 1]! - 1e-9));
  });

  void test("corals stand under the sea's surface, and on the reef or the rock", () => {
    const { reef } = R.PICTURES;
    for (const course of STATES) {
      const pts = at(course, "corals");
      assert.ok(
        pts.length === 0 || most(ys(pts)) <= reef.at[1] + R.metersDown(0),
        String(course),
      );
    }
  });

  void test("the island sinks no faster than it was found to, and the reef stays at the sea", () => {
    const sunk = STATES.map(R.sunkAt);
    assert.ok(sunk.every((s, i) => i === 0 || s >= sunk[i - 1]!));
    for (const i of [3, 4]) {
      const [a, b] = [R.STEPS[i]!, R.STEPS[i + 1]!];
      const pace =
        ((R.sunkAt(i + 1) - R.sunkAt(i)) * 1e6) / (b.years - a.years);
      assert.ok(pace > 0 && pace <= 1.05 * R.RATES.sinking, `${pace}`);
    }
    // The shore draws in, and is gone at the atoll, under the reef's own rock.
    const shores = counts(R.LAST).map((c) => R.shoreAt(R.sunkAt(c)));
    assert.ok(shores[3]! > shores[4]! && shores[4]! > 0);
    assert.equal(shores[5], 0);
    for (const course of [3, 4, 5]) {
      const sunkTo = R.sunkAt(course);
      for (let r = 0; r < 4.3; r += 0.05) {
        assert.ok(R.limestoneAt(r, course) <= 0);
        assert.ok(
          R.volcanoAt(r, sunkTo) <= 0.001 || r <= R.shoreAt(sunkTo) + 0.03,
        );
      }
      assert.ok(Math.abs(R.limestoneAt(4.1, course)) < 1e-9, String(course));
    }
  });

  void test("each picture's ring is on what the picture before it shows", () => {
    for (const course of STATES) {
      const f = draw(USE, { course });
      const skin = marksOf(f, "livingSkin").flatMap(outlines).flat();
      const [polyp, colony, edge] = R.spots(course);
      const near = (pts: readonly Vec[], [x, y]: Vec): number =>
        least(pts.map((p) => Math.hypot(p[0] - x, p[1] - y)));
      assert.ok(near(skin, polyp!.at) < polyp!.r, `${course}`);
      if (course >= 2) {
        const corals = marksOf(f, "corals").flatMap(outlines).flat();
        assert.ok(near(corals, colony!.at) < colony!.r, `${course}`);
      }
      if (course >= 3) {
        const rim = marksOf(f, "livingRim").flatMap(outlines).flat();
        assert.ok(near(rim, edge!.at) < edge!.r, `${course}`);
      }
    }
  });

  void test("it says how old it is, older at every step", () => {
    assert.deepEqual(counts(R.LAST).map(R.ageSaid), [
      "just settled",
      "3 months",
      "100 years",
      "10,000 years",
      "3.5 million years",
      "over 34 million years",
    ]);
    const ages = STATES.map(R.yearsAt);
    assert.ok(ages.every((a, i) => i === 0 || a > ages[i - 1]!));
    for (const course of STATES) {
      const said = words(R.drawCoralReef(R.reefBuild({ course })));
      assert.equal(said.get("age"), R.ageSaid(course));
      assert.doesNotMatch(R.ageSaid(course), /NaN|\be\d|^1 years|\.\d\d/);
    }
  });
});
