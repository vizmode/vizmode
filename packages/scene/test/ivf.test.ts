/**
 * The steps of IVF (src/ivf.ts): every step on one line of days, at the
 * days sources give; the embryo true to its day; the dish an example
 * inside what sources give, its dish coming with the first egg; each
 * egg in the needle until it is out of the body; the day marked said and
 * agreeing with the lens; the needle and the tube clear of what they
 * must not cross; and words with no promise, no blame and no advice.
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
import type { Vec } from "../src/geometry.ts";
import * as F from "../src/ivf.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Ivf";
const WHOLE = [0, 1, 2, 3, 4, 5, 6];
const frames = new Map<number, ReturnType<typeof draw>>();
const frameAt = (course: number): ReturnType<typeof draw> => {
  let f = frames.get(course);
  if (f === undefined) {
    f = draw(USE, { course });
    frames.set(course, f);
  }
  return f;
};
const wordsAt = (course: number): Map<string, string> =>
  words(F.drawIvf({ course }));
const said = (course: number): string =>
  [...wordsAt(course).values()].join(" ");
const spoken = (course: number): string => {
  const w = wordsAt(course);
  return [w.get("title"), w.get("said"), w.get("saidToo")].join(" ");
};
const of = (course: number, ...within: readonly string[]): Mark[] =>
  frameAt(course).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (course: number, ...within: readonly string[]): Vec[][] =>
  of(course, ...within)
    .flatMap(outlines)
    .map((o) => [...o]);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
/** Inside a loop, by the even-odd rule. */
const within = (l: readonly Vec[], p: Vec): boolean => {
  let isIn = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [a, b] = [l[i]!, l[j]!];
    if (a[1] > p[1] !== b[1] > p[1]) {
      const x = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (p[0] < x) {
        isIn = !isIn;
      }
    }
  }
  return isIn;
};
const dist = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The course at which a day is drawn, within the step that grows the embryo. */
const courseOfDay = (t: number): number =>
  t <= F.FERTILIZED ? 3 : 3 + (t - F.FERTILIZED) / (F.TRANSFER - F.FERTILIZED);
/** How far a point is from a segment. */
const offSegment = (p: Vec, a: Vec, b: Vec): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const u = Math.min(
    1,
    Math.max(
      0,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy),
    ),
  );
  return dist(p, [a[0] + u * dx, a[1] + u * dy]);
};

void suite("the steps of IVF", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(F.LAST, 8)) {
      assert.deepEqual(issues(frameAt(course)), [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), [], `${course}`);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, F.LAST), []);
  });

  void test("the steps come in order on one line of days, at the days sources give", () => {
    let last = -Infinity;
    for (const course of counts(F.LAST, 40)) {
      const t = F.dayOf(course);
      assert.ok(t >= last, `${course}: the day goes back`);
      last = t;
    }
    assert.ok(F.INJECTION_DAYS >= 10 && F.INJECTION_DAYS <= 14);
    assert.equal(F.COLLECTED - F.TRIGGER, 36 / 24);
    assert.ok(F.dayOf(1) < F.TRIGGER, "the injections still going at 1");
    assert.equal(F.dayOf(2), F.COLLECTED);
    assert.equal(F.dayOf(2.5), F.COLLECTED, "egg and sperm together from 2.5");
    assert.equal(F.dayOf(3), F.FERTILIZED, "3 rests on the next morning");
    assert.equal(F.dayOf(4), F.TRANSFER);
    assert.equal(F.dayOf(5), F.TRANSFER);
    assert.equal(F.dayOf(6), F.TEST[0]);
    assert.deepEqual(F.TEST, [16, 21]);
  });

  void test("the line is drawn to the days: each span where its days are, and the day drawn marked on it", () => {
    for (const [key, from, to] of [
      ["injections", F.INJECTIONS_FROM, F.TRIGGER],
      ["days", F.COLLECTED, F.TRANSFER],
      ["testDays", F.TEST[0], F.TEST[1]],
      ["wait", F.TRANSFER, F.TEST[0]],
    ] as const) {
      const [x0, x1] = span(loops(1, "timeline", key), 0);
      assert.ok(Math.abs(x0 - F.xOfDay(from)) < 0.01, `${key} starts`);
      assert.ok(Math.abs(x1 - F.xOfDay(to)) < 0.01, `${key} ends`);
    }
    // One unit of the line is the same number of days all along it.
    assert.ok(
      Math.abs(
        F.xOfDay(F.TRANSFER) -
          F.xOfDay(F.COLLECTED) -
          (F.xOfDay(F.TRIGGER) - F.xOfDay(F.INJECTIONS_FROM)) *
            (5 / F.INJECTION_DAYS),
      ) < 1e-9,
    );
    // The lab's days and the test's are numbered under their days.
    for (const d of [0, 1, 2, 3, 4, 5, 16, 17, 18, 19, 20, 21]) {
      const [x0, x1] = span(loops(1, `day${d}`), 0);
      assert.ok(Math.abs((x0 + x1) / 2 - F.xOfDay(d)) < 0.05, `day ${d}`);
    }
    // The test's span has a look of its own from the start, edged and striped.
    for (const course of [0, 6]) {
      assert.ok(of(course, "timeline", "testStripes").length > 0);
      assert.ok(of(course, "timeline", "testLine").length > 0);
      assert.equal(of(course, "timeline", "wait", "testStripes").length, 0);
    }
    assert.equal(of(0, "today").length, 0);
    // What happens on the day marked is said beside the mark.
    for (const [course, words] of [
      [2, "day 0: eggs collected"],
      [3, "day 1: fertilized"],
      [4, "day 5: blastocysts"],
      [5, "day 5: one put into the womb"],
      [6, "day 16: the test"],
    ] as const) {
      assert.equal(wordsAt(course).get("todaySaid"), words, `${course}`);
      const [x0, x1] = span(loops(course, "todaySaid"), 0);
      const x = F.xOfDay(F.dayOf(course));
      assert.ok(
        Math.min(Math.abs(x0 - x), Math.abs(x1 - x)) < 0.3,
        `${course}`,
      );
    }
    for (const course of [1, 2, 3, 3.5, 4, 5, 6]) {
      const [x0, x1] = span(loops(course, "today", "line"), 0);
      assert.ok(
        Math.abs((x0 + x1) / 2 - F.xOfDay(F.dayOf(course))) < 0.02,
        `${course}`,
      );
      // The mark stops above the days' numbers, and crosses none.
      const [low] = span(loops(course, "today", "line"), 1);
      const [, top] = span(loops(course, "timeline", "day5"), 1);
      assert.ok(low > top, `${course}: the mark crosses the numbers`);
    }
  });

  void test("the embryo is true to its days: two to four cells on day 2, six to eight on day 3, a ball on day 4, hollow on day 5", () => {
    const cellsDrawn = (course: number): number =>
      of(course, "embryo", "cells")
        .filter((m) => /\/(front|behind)$/.test(m.key))
        .flatMap(outlines).length;
    for (const [t, low, high, stage] of [
      [1, 1, 1, /day 1: fertilized/],
      [2, 2, 4, /day 2/],
      [3, 6, 8, /day 3: eight cells/],
    ] as const) {
      const course = courseOfDay(t);
      const n = cellsDrawn(course);
      assert.ok(n >= low && n <= high, `day ${t}: ${n} cells`);
      assert.equal(n, F.cellCount(t), `day ${t}`);
      assert.match(wordsAt(course).get("stageSaid") ?? "", stage);
      assert.equal(of(course, "blastocyst").length, 0, `day ${t}`);
    }
    assert.ok(
      of(courseOfDay(1), "pronuclei").length > 0,
      "day 1 shows two nuclei",
    );
    // The lens names the day the line marks, never one it hasn't reached.
    for (const course of counts(F.LAST, 200).filter((c) => F.lensIn(c) > 0)) {
      const day = F.dayReached(F.dayOf(course));
      const lens = /^day (\d+)/.exec(F.stageSaid(F.dayOf(course)))!;
      assert.equal(Number(lens[1]), day, `${course}: the lens`);
      assert.ok(Number(lens[1]) <= F.dayOf(course) + 1e-9, `${course}`);
      const mark = /^day (\d+)/.exec(F.todaySaid(course));
      if (mark !== null) {
        assert.equal(Number(mark[1]), day, `${course}: the mark`);
      }
    }
    // The blastocyst's inner cells are packed with none over another, inside its hollow.
    for (const [i, [ax, ay, ar]] of F.INNER.entries()) {
      assert.ok(
        Math.hypot(ax, ay) + ar <= 0.92,
        `inner cell ${i} out of the hollow`,
      );
      for (const [bx, by, br] of F.INNER.slice(i + 1)) {
        assert.ok(
          Math.hypot(ax - bx, ay - by) >= ar + br,
          "inner cells overlap",
        );
      }
    }
    const four = courseOfDay(4);
    assert.match(wordsAt(four).get("stageSaid") ?? "", /day 4: a ball/);
    assert.ok(of(four, "embryo", "ball").length > 0, "day 4 is compacted");
    assert.equal(of(four, "embryo", "hollow").length, 0, "day 4 is not hollow");
    assert.match(
      wordsAt(4).get("stageSaid") ?? "",
      /day 5: a hollow ball, a blastocyst/,
    );
    assert.ok(of(4, "embryo", "hollow").length > 0);
    assert.ok(of(4, "embryo", "innerCells").length > 0);
    assert.equal(of(4, "embryo", "cells").length, 0);
    // The days of the halvings, the ball and the hollow, as their sources give.
    assert.deepEqual(
      F.HALVINGS.map(([a, b]) => Math.floor((a + b) / 2)),
      [1, 1, 2, 3],
    );
    assert.equal(Math.floor(F.COMPACTS[1]), 3);
    assert.ok(F.HOLLOWS[1] <= F.TRANSFER && F.HOLLOWS[0] >= 4);
  });

  void test("every cell of the embryo up close stays inside its zona as it divides", () => {
    for (const course of counts(F.LAST, 80).filter((c) => F.lensIn(c) > 0.05)) {
      const t = Math.max(0, F.dayOf(course));
      const zona =
        1 +
        0.1 *
          Math.min(
            1,
            Math.max(0, (t - F.HOLLOWS[0]) / (F.HOLLOWS[1] - F.HOLLOWS[0])),
          );
      for (const l of [
        ...loops(course, "embryo", "cells"),
        ...loops(course, "embryo", "blastocyst"),
      ]) {
        for (const p of l) {
          assert.ok(
            dist(p, F.LENS) <= zona + 0.03,
            `${course}: a cell outside the zona by ${(dist(p, F.LENS) - zona).toFixed(3)}`,
          );
        }
      }
    }
  });

  void test("the dish is one example inside what sources give, and says so", () => {
    const follicles = F.FOLLICLES.length;
    const eggs = F.FOLLICLES.filter((f) => f.egg >= 0).length;
    assert.equal(eggs, F.EGGS);
    assert.ok(F.EGGS >= 7 && F.EGGS <= 14, "most under 38 have 7 to 14");
    assert.ok(eggs / follicles >= 0.8 && eggs / follicles <= 0.95);
    const fertilized = F.FATES.filter((f) => f.fertilized).length;
    const blastocysts = F.FATES.filter((f) => f.stops === Infinity).length;
    assert.ok(fertilized / F.EGGS >= 0.75 - 1e-9);
    assert.ok(
      blastocysts / fertilized >= 0.4 && blastocysts / fertilized <= 0.6,
    );
    assert.ok(F.FATES.every((f) => f.fertilized || f.stops < F.FERTILIZED));
    assert.equal(F.FATES[F.PUT_BACK]!.stops, Infinity);
    assert.ok(F.FROZEN.every((i) => F.FATES[i]!.stops === Infinity));
    // What is drawn on day 5: the three hollow, the rest dimmed where they stopped.
    const hollow = Array.from({ length: F.EGGS }, (_, i) =>
      of(4, `egg${i}`, "hollow").length > 0 ? i : -1,
    ).filter((i) => i >= 0);
    assert.deepEqual(hollow, [0, 2, 5]);
    for (const i of [1, 3, 4, 6, 7]) {
      assert.ok(
        of(4, `egg${i}`).every((m) => m.opacity < 0.7),
        `egg ${i} stopped and is not dimmed`,
      );
    }
    assert.match(said(4), /one example, and each differs/);
    // The dish comes as the first egg does, and its drops are clear fluid,
    // paler than an egg and cool, plainly no cell.
    assert.equal(of(0, "dish").length, 0);
    assert.equal(of(1, "dish").length, 0);
    let first = Infinity;
    for (const course of counts(F.LAST, 2000)) {
      const inDish = Array.from({ length: F.EGGS }, (_, i) =>
        F.eggAt(i, course),
      ).some((e) => e !== undefined && dist(e.at, F.DISH) <= F.DISH_R + 0.01);
      if (inDish && first === Infinity) {
        first = course;
      }
      assert.ok(
        !inDish || F.dishIn(course) === 1,
        `${course}: an egg, no dish`,
      );
    }
    assert.equal(F.dishIn(first - 0.15), 0, "the dish long before its egg");
    const rgb = (h: string): number[] =>
      [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [drop, egg] = [rgb(F.HUE.drop), rgb(F.HUE.egg)];
    assert.ok(drop.reduce((a, b) => a + b) > egg.reduce((a, b) => a + b));
    assert.ok(drop[2]! >= drop[0]!, "a drop is cool, not an egg's warm");
    for (const course of WHOLE) {
      assert.doesNotMatch(said(course), /%|\bin 100\b|chance/i, `${course}`);
    }
  });

  void test("the follicles grow to 18 to 20 mm by the last injection, none crossing another or its ovary's edge", () => {
    const at = 1.25;
    const mm = F.FOLLICLES.map((_, k) => (2 * F.follicleAt(k, at)[1]) / F.MM);
    assert.ok(
      mm.every((d) => d >= 14 - 1e-6 && d <= 20 + 1e-6),
      `${mm}`,
    );
    assert.ok(mm.filter((d) => d >= 18 - 1e-6).length >= mm.length / 2);
    for (const course of counts(F.LAST, 40)) {
      const all = F.FOLLICLES.map((_, k) => F.follicleAt(k, course));
      for (const [i, [a, ra]] of all.entries()) {
        for (const [b, rb] of all.slice(i + 1)) {
          assert.ok(dist(a, b) >= ra + rb, `${course}: follicles cross`);
        }
        const edge = F.ovaryEdge(F.FOLLICLES[i]!.ovary, course);
        assert.ok(within(edge, a), `${course}: a follicle out of its ovary`);
      }
    }
    // Where the ovaries' label ends is on the ovary, clear of every follicle.
    for (const course of counts(F.LAST, 100)) {
      const p = F.ovaryClear(course);
      assert.ok(within(F.ovaryEdge(0, course), p), `${course}: off the ovary`);
      for (const [k, f] of F.FOLLICLES.entries()) {
        if (f.ovary === 0) {
          const [at, r] = F.follicleAt(k, course);
          assert.ok(dist(p, at) > r + 0.03, `${course}: on a follicle`);
        }
      }
    }
    // In a usual month one follicle ripens, and the injections ripen several.
    const ripe = (course: number): number =>
      F.FOLLICLES.filter(
        (_, k) => (2 * F.follicleAt(k, course)[1]) / F.MM >= 12,
      ).length;
    assert.equal(ripe(0), 1);
    assert.equal(ripe(1), F.FOLLICLES.length);
  });

  void test("each egg goes from its follicle to its drop, and the embryo put back ends in the womb, two others frozen", () => {
    for (let i = 0; i < F.EGGS; i++) {
      const e = F.eggAt(i, 2.5)!;
      assert.ok(dist(e.at, F.DROPS[i]!) < 1e-9, `egg ${i}`);
      assert.ok(dist(e.at, F.DISH) < F.DISH_R, `egg ${i} in the dish`);
    }
    const cavity = F.both(F.CAVITY);
    for (const course of [5, 6]) {
      const put = F.eggAt(F.PUT_BACK, course)!;
      assert.ok(within(cavity, put.at), `${course}: not in the womb`);
    }
    for (const i of F.FROZEN) {
      assert.ok(dist(F.eggAt(i, 6)!.at, F.frozenSpot(i)) < 1e-9);
    }
    assert.ok(of(6, "frozen").length > 0);
    // The straw is thin and long, and the frozen ones are inside it.
    assert.ok(F.STRAW_HALF[0] >= 8 * F.STRAW_HALF[1]);
    for (const i of F.FROZEN) {
      for (const p of loops(6, `egg${i}`).flat()) {
        assert.ok(
          Math.abs(p[0] - F.STRAW[0]) <= F.STRAW_HALF[0] &&
            Math.abs(p[1] - F.STRAW[1]) <= F.STRAW_HALF[1],
          `egg ${i} out of the straw`,
        );
      }
    }
    assert.equal(F.FOLLICLES.filter((f) => f.egg < 0).length, 1);
  });

  void test("each egg rides in the needle until it is out of the body, then on one way carrying straight on to the dish", () => {
    const bottom = Math.min(
      ...loops(2, "vagina")
        .flat()
        .map((p) => p[1]),
    );
    for (const [k, f] of F.FOLLICLES.entries()) {
      if (f.egg < 0) {
        continue;
      }
      const leaves = F.eggLeaves(k);
      for (let j = 0; j <= 40; j++) {
        const course = leaves + (F.DOWN * j) / 40 - (j === 40 ? 1e-9 : 0);
        const n = F.needleAt(course)!;
        assert.ok(n !== undefined, `${course}: no needle`);
        const e = F.eggAt(f.egg, course)!;
        assert.ok(
          offSegment(e.at, n.tip, n.end) < 1e-6,
          `${course}: egg ${f.egg} off the needle`,
        );
      }
      const out = F.eggAt(f.egg, leaves + F.DOWN)!;
      assert.ok(dist(out.at, F.NEEDLE_END[f.ovary]!) < 1e-6);
      assert.ok(out.at[1] < bottom, "out of the body");
      // The way carries straight on from the needle as it was.
      const n = F.needleAt(leaves + F.DOWN / 2)!;
      const way = F.WAYS[f.ovary]!;
      const [a, b] = [way[0]!, way[1]!];
      const needle = Math.atan2(n.end[1] - n.tip[1], n.end[0] - n.tip[0]);
      const on = Math.atan2(b[1] - a[1], b[0] - a[0]);
      assert.ok(dist(a, n.end) < 1e-9);
      assert.ok(
        Math.abs(Math.atan2(Math.sin(on - needle), Math.cos(on - needle))) <
          0.3,
        `egg ${f.egg}: the way turns from the needle`,
      );
      assert.ok(Math.abs(dist(way.at(-1)!, F.DISH) - F.DISH_R) < 1e-6);
      for (const u of [0.25, 0.5, 0.75]) {
        const e = F.eggAt(f.egg, leaves + F.DOWN + F.ACROSS * u)!;
        const off = Math.min(
          ...way.slice(1).map((p, i) => offSegment(e.at, way[i]!, p)),
        );
        assert.ok(off < 1e-6, `egg ${f.egg} off its way`);
      }
    }
  });

  void test("what is in the body is named: the womb, an ovary, a follicle with its egg", () => {
    for (const course of [0, 1]) {
      const w = wordsAt(course);
      assert.equal(w.get("wombSaid"), "the womb");
      assert.equal(w.get("ovarySaid"), "an ovary");
      assert.equal(w.get("follicleSaid"), "a follicle with its egg");
      const [at, r] = F.follicleAt(F.USUAL, course);
      const ends = loops(course, "follicleLead").flat();
      assert.ok(
        ends.some((p) => Math.abs(dist(p, at) - r) < 0.08),
        `${course}: the follicle's line ends off it`,
      );
    }
    // Once the eggs are out, no follicle holds one to name.
    assert.equal(wordsAt(2).get("follicleSaid"), undefined);
  });

  void test("the needle and the tube cross no wall of the womb, and the test shows no result", () => {
    const uterus = F.both(F.HALF);
    for (const course of counts(F.LAST, 400)) {
      const n = F.needleAt(course);
      if (n === undefined) {
        continue;
      }
      for (let k = 0; k <= 50; k++) {
        const p: Vec = [
          n.end[0] + ((n.tip[0] - n.end[0]) * k) / 50,
          n.end[1] + ((n.tip[1] - n.end[1]) * k) / 50,
        ];
        assert.ok(!within(uterus, p), `${course}: the needle in the womb`);
      }
    }
    // The tube goes up the middle, through the cervix's canal.
    const canal = F.CAVITY.filter(([, y]) => y < 0);
    assert.ok(canal.every(([w]) => w > 0));
    assert.equal(F.CATHETER.x, F.UX);
    for (const l of [...F.WAYS, F.BACK]) {
      for (const p of l) {
        assert.ok(!within(uterus, p), "a way through the womb");
      }
    }
    const parts = new Set(
      of(6, "test").map((m) => {
        const keys = m.key.split("/");
        return keys[keys.indexOf("test") + 1];
      }),
    );
    assert.deepEqual([...parts].sort(), ["edge", "fill", "testSaid", "window"]);
  });

  void test("the words take the steps in order and say the days, warm and plain, with no promise, blame or advice", () => {
    for (const [course, n] of [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
    ] as const) {
      assert.match(wordsAt(course).get("title") ?? "", new RegExp(`^${n}\\. `));
    }
    assert.match(spoken(0), /one egg/);
    assert.match(spoken(1), /about 12 days, 10 to 14/);
    assert.match(spoken(1), /several eggs/);
    assert.match(spoken(2), /36 hours/);
    assert.match(spoken(2), /fine needle/);
    assert.match(spoken(3), /ICSI/);
    assert.match(spoken(3), /Not every egg is/);
    assert.match(spoken(4), /day 2.*day 3.*day 4.*day 5/);
    assert.match(spoken(4), /blastocyst/);
    assert.match(spoken(4), /Some stop growing/);
    assert.match(spoken(5), /thin, soft tube/);
    assert.match(spoken(6), /about two weeks/i);
    assert.match(spoken(6), /the day the clinic gives/);
    assert.match(spoken(6), /Not every embryo becomes a baby/);
    for (const course of counts(F.LAST, 4)) {
      assert.doesNotMatch(
        said(course),
        /\b(should|must|need to|you will|guarantee|promise|fault|blame|couple|husband|wife|partner|mother|father|mom|dad|success|fail)/i,
        `${course}`,
      );
    }
  });

  void test("calm: no alarm reds", () => {
    const fills = new Set(
      WHOLE.flatMap((course) =>
        frameAt(course).marks.flatMap((m) =>
          Array.isArray(m.fill) ? [m.fill as number[]] : [],
        ),
      ).map((rgb) => rgb.slice(0, 3).map((v) => Math.round(v * 255))),
    );
    for (const [r, g, b] of fills) {
      const [hi, lo] = [Math.max(r!, g!, b!), Math.min(r!, g!, b!)];
      const red = r === hi && g! - b! < (hi - lo) * 0.35;
      assert.ok(
        !red || (hi - lo) / hi < 0.7 || hi < 150,
        `${r},${g},${b} is an alarm red`,
      );
    }
  });

  void test("no line of words touches another, and each has clear room round it", () => {
    const room = 0.08;
    const LINES = [["title", "said", "saidToo"]];
    for (const course of counts(F.LAST, 4)) {
      const keys = [...wordsAt(course).keys()];
      const boxes = keys
        .map((k) => ({ k, l: loops(course, k) }))
        .filter(({ l }) => l.length > 0)
        .map(({ k, l }) => ({ k, x: span(l, 0), y: span(l, 1) }));
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const gap = LINES.some((l) => l.includes(a.k) && l.includes(b.k))
            ? 0
            : room;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${course}: ${a.k} close to ${b.k}`,
          );
        }
      }
    }
  });
});
