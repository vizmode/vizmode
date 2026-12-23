/**
 * How a new species forms (speciation.ts): the ridge only rises and shuts
 * the sea when the pair was parted, nothing changes in either's gene
 * before that, each side's changes are its own and only add up, and the
 * two are tried together once.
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
import type { Mark } from "../src/mark.ts";
import type { Vec } from "../src/geometry.ts";
import * as S from "../src/speciation.ts";

const USE = "Speciation";
const STATES = counts(S.LAST, 4);
/** What is drawn of a part, or of one part within another. */
const of = (course: number, part: string, within = part): Mark[] =>
  marksOf(draw(USE, { course }), part).filter((m) =>
    m.key.split("/").includes(within),
  );
const at = (course: number, part: string, within = part): Vec[] =>
  of(course, part, within).flatMap(outlines).flat();
const most = (ns: readonly number[]): number =>
  ns.reduce((a, b) => Math.max(a, b), -Infinity);
const least = (ns: readonly number[]): number => -most(ns.map((n) => -n));
const xs = (pts: readonly Vec[]): number[] => pts.map((p) => p[0]);
const ys = (pts: readonly Vec[]): number[] => pts.map((p) => p[1]);
const rises = (ns: readonly number[]): boolean =>
  ns.every((n, i) => i === 0 || n >= ns[i - 1]! - 1e-9);
const said = (course: number): Map<string, string> =>
  words(S.drawSpeciation(S.speciationBuild({ course })));
/** How many changed letters are drawn on a side's gene. */
const marked = (course: number, gene: string): number =>
  of(course, "changes", gene).flatMap(outlines).length;

void suite("how a new species forms", () => {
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
      counts(S.LAST, 8).flatMap((course) => labelsAstray(USE, course)),
      [],
    );
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, S.LAST), []);
  });

  void test("the ridge only rises, and is land from when the two were parted", () => {
    const high = STATES.map(S.ridgeAt);
    assert.ok(rises(high));
    for (const [i, c] of STATES.entries()) {
      if (S.agoAt(c) <= S.PARTED) {
        assert.ok(high[i]! > S.SEA + 0.2, String(c));
      }
    }
    assert.ok(S.ridgeAt(0) < S.ridgeAt(1) && S.ridgeAt(1) < S.SEA - 0.3);
  });

  void test("the young cross only while the sea is open, in the water over the ridge", () => {
    for (const c of STATES) {
      const young = at(c, "larvae");
      assert.equal(young.length > 0, S.openAt(c) > 0, String(c));
      for (const [x, y] of young) {
        assert.ok(y < S.SEA + 0.02 && y > S.groundAt(x, c) - 0.02, `${c}`);
      }
    }
    assert.equal(S.openAt(2), 0);
  });

  void test("no letter differs until they are parted, and then 14 in 1,000 more each million years", () => {
    assert.deepEqual(counts(S.LAST).map(S.changedAt), [0, 0, 0, 7, 14, 21, 21]);
    assert.ok(rises(STATES.map(S.changedAt)));
    for (const c of counts(S.LAST)) {
      const n = S.changedAt(c);
      assert.equal(marked(c, "pacificGene"), n);
      assert.equal(marked(c, "caribbeanGene"), n);
      const w = said(c);
      assert.equal(w.get("differ"), n === 0 ? "0" : `about ${2 * n}`);
      assert.equal(
        w.get("pacificChanged"),
        n === 0 ? "one gene, the same" : `about ${n} have changed`,
      );
      assert.equal(w.get("caribbeanChanged"), w.get("pacificChanged"));
    }
  });

  void test("each side's changes are its own: no letter changes on both, and none hides another", () => {
    const [a, b] = S.CHANGES as [readonly number[], readonly number[]];
    assert.equal(a.length, 21);
    assert.equal(b.length, 21);
    assert.equal(new Set([...a, ...b]).size, 42);
    for (const side of [a, b]) {
      const sorted = [...side].sort((p, q) => p - q);
      assert.ok(sorted.every((n, i) => i === 0 || n - sorted[i - 1]! > 14));
      assert.ok(sorted.every((n) => n >= 0 && n < S.LETTERS));
    }
  });

  void test("the words give the time, and the two have their names from today", () => {
    assert.deepEqual(
      counts(S.LAST).map((c) => said(c).get("year")),
      [
        "5 million years ago",
        "4 million years ago",
        "3 million years ago",
        "2 million years ago",
        "1 million years ago",
        "today",
        "today, in one tank",
      ],
    );
    // Clear of the arrow that comes over it.
    const title = most(xs(at(S.LAST, "year")));
    const low = least(ys(at(S.LAST, "year")));
    assert.ok(
      at(S.LAST, "eastTrip").every(
        ([x, y]) => x > title + 0.1 || y < low - 0.1,
      ),
    );
    // Not while they are still on the way to it.
    assert.equal(said(5.5).get("year"), "today");
    assert.equal(said(4).get("pacificName"), undefined);
    assert.equal(said(5).get("pacificName"), "Alpheus colombiensis");
    assert.equal(said(5).get("caribbeanName"), "Alpheus estuariensis");
  });

  void test("each sea keeps its pair, one of them with eggs, all the while", () => {
    for (const c of counts(S.LAST)) {
      for (const side of S.SIDES) {
        const pair = at(c, `${side.key}Shrimp`);
        assert.ok(pair.length > 0);
        // In their burrow: under the sea's bed.
        assert.ok(most(ys(pair)) < S.groundAt(side.x, c) - 0.2);
        assert.ok(least(xs(pair)) > -S.W && most(xs(pair)) < S.W);
        assert.ok(at(c, "eggs", `${side.key}Shrimp`).length > 0);
      }
    }
  });

  void test("on the way to it neither leaves the picture, and each comes from its own sea", () => {
    for (const c of [5.25, 5.35, 5.45, 5.55, 5.65, 5.75, 5.85]) {
      for (const [part, s] of [
        ["fromPacific", -1],
        ["fromCaribbean", 1],
      ] as const) {
        const one = at(c, part);
        assert.ok(one.length === 0 || most(ys(one)) < S.TOP, `${part} ${c}`);
        assert.ok(
          one.every(([x]) => s * x > -0.15),
          `${part} ${c}`,
        );
      }
    }
    assert.ok(least(xs(at(5.35, "fromCaribbean"))) > 2);
    assert.ok(most(xs(at(5.35, "fromPacific"))) < -2);
  });

  void test("the two are tried together only at the end, in water, and neither has eggs", () => {
    for (const c of counts(5)) {
      for (const part of ["tank", "fromPacific", "fromCaribbean", "snap"]) {
        assert.equal(at(c, part).length, 0, `${part} at ${c}`);
      }
    }
    const tank = at(S.LAST, "tank");
    const [west, east] = ["fromPacific", "fromCaribbean"].map((k) =>
      at(S.LAST, k),
    ) as [Vec[], Vec[]];
    for (const one of [west, east]) {
      assert.ok(least(xs(one)) > least(xs(tank)));
      assert.ok(most(xs(one)) < most(xs(tank)));
      assert.ok(least(ys(one)) > least(ys(tank)));
      assert.ok(most(ys(one)) < most(ys(tank)));
    }
    // The Pacific's from the left, the Caribbean's from the right, face to face.
    assert.ok(most(xs(west)) < 0.12 && least(xs(east)) > -0.12);
    assert.equal(of(S.LAST, "eggs").length, S.SIDES.length);
  });
});
