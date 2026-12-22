/**
 * How an eye evolved (eye-evolution.ts, eye-sight.ts): the eye drawn is
 * as open as the living one, the picture it makes follows from that, and
 * the animals stand as kin and not as a ladder.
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
} from "./drawn.ts";
import * as E from "../src/eye-evolution.ts";
import { HIGH, WIDE, tellsAt } from "../src/eye-sight.ts";
import type { Vec } from "../src/geometry.ts";
import { trueColorOn } from "../src/held.ts";
import type { Frame } from "../src/mark.ts";
import { exactMarkBox } from "../src/mark.ts";

const USE = "EyeEvolution";
const PUPILS = [0, 0.5, 1];
/** Every count, and halfway and a quarter between, with the pupil open, half shut and shut. */
const STATES = counts(E.LAST, 4).flatMap((course) =>
  PUPILS.map((pupil) => ({ course, pupil })),
);
/** The large eye's marks alone, by key. */
const large = (f: Frame, key: string): Vec[][] =>
  marksOf(f, "cut")
    .filter((m) => m.key.split("/").includes(key))
    .flatMap(outlines);
/** How light a place of the picture is told. */
const tone = (course: number, pupil: number, p: Vec): number => {
  const [r, g, b] = tellsAt(E.opticsAt(course, pupil), p);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

void suite("how an eye evolved", () => {
  void test("it draws at every count, all of it in its bounds and readable", () => {
    for (const props of STATES) {
      assert.deepEqual(
        issues(draw(USE, props)).filter(
          (i) => !i.includes("both anchors and keyed"),
        ),
        [],
        JSON.stringify(props),
      );
    }
  });

  void test("every label ends on what it names, at every count and pupil", () => {
    for (const { course, pupil } of STATES) {
      assert.deepEqual(labelsAstray(USE, course, { pupil }), [], `${pupil}`);
    }
  });

  void test("a count or a pupil outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, E.LAST), []);
    for (const pupil of [-0.1, 1.1]) {
      const [said = ""] = issues(draw(USE, { pupil }));
      assert.match(said, /prop "pupil"/);
      assert.match(said, new RegExp(`from 0, .* to 1, .*not ${pupil}`));
    }
  });

  void test("the hole is drawn as wide, for its depth, as the living eye's", () => {
    for (const course of counts(E.LAST).slice(1)) {
      for (const pupil of PUPILS) {
        const f = draw(USE, { course, pupil });
        const cells = large(f, "tips").flat();
        const back = Math.max(...cells.map((p) => p[0]));
        const middle =
          (Math.min(...cells.map((p) => p[1])) +
            Math.max(...cells.map((p) => p[1]))) /
          2;
        // The rims: the ends of the skin that turns in over each edge.
        const ends = large(f, "skin").map((l) => l.at(-1)!);
        const half = Math.abs(ends[0]![1] - ends[1]![1]) / 2;
        const [ball] = large(f, "ball");
        const from =
          ball === undefined
            ? ends[0]![0]
            : (Math.min(...ball.map((p) => p[0])) +
                Math.max(...ball.map((p) => p[0]))) /
              2;
        const seen = (2 * Math.atan2(half, back - from) * 180) / Math.PI;
        const { open } = E.opticsAt(course, pupil);
        assert.ok(
          Math.abs(seen - open) < 0.08 * open + 0.5,
          `${course} ${pupil}: drawn ${seen}, ${open} in life`,
        );
        assert.ok(Math.abs((ends[0]![1] + ends[1]![1]) / 2 - middle) < 0.01);
      }
    }
  });

  void test("each step tells finer than the last, and the nautilus's as fine as one was found to", () => {
    const takes = counts(E.LAST, 8).map((c) => E.opticsAt(c, 0).takes);
    assert.ok(takes.every((t, i) => i === 0 || t < takes[i - 1]!));
    assert.deepEqual(
      counts(E.LAST).map((c) => Math.round(E.opticsAt(c, 0).takes)),
      [180, 90, 13, 7, 0],
    );
    // Between 11.25 and 5.5 degrees (Muntz and Raj 1984), its pupil part shut.
    assert.ok(E.opticsAt(2, 0).takes > 11.25 && E.opticsAt(2, 1).takes < 5.5);
  });

  void test("shutting a pinhole sharpens and dims it, and shutting a lens eye's pupil only dims it", () => {
    const [open, shut] = [E.opticsAt(2, 0), E.opticsAt(2, 1)];
    assert.ok(shut.takes < open.takes / 4);
    // The nautilus's pupil shuts to a twentieth of its area.
    assert.ok(Math.abs(open.light / shut.light - 20) < 0.5);
    const [wide, small] = [E.opticsAt(4, 0), E.opticsAt(4, 1)];
    assert.equal(wide.takes, small.takes);
    assert.ok(small.light < wide.light / 6);
    // A lens ends the trade: finer than the pinhole shut, and lighter than it open.
    assert.ok(wide.takes < shut.takes && wide.light > 5 * open.light);
    for (const course of [0, 1, 3]) {
      assert.deepEqual(E.opticsAt(course, 0), E.opticsAt(course, 1));
    }
  });

  void test("a patch tells one tone, a cup which way the light is, and a lens the fish's eye", () => {
    const places = [-0.9, -0.4, 0, 0.4, 0.9].flatMap((x) =>
      [-0.9, 0, 0.9].map((y): Vec => [x * WIDE, y * HIGH]),
    );
    const range = (course: number, pupil = 0): number => {
      const all = places.map((p) => tone(course, pupil, p));
      return Math.max(...all) / Math.min(...all);
    };
    assert.equal(range(0), 1);
    assert.ok(range(1) > 1.5);
    // Up toward the light, and down and away from it.
    const [sun, away]: [Vec, Vec] = [
      [-30, 30],
      [40, -20],
    ];
    assert.ok(tone(1, 0, sun) > 1.4 * tone(1, 0, away));
    // The fish's dark back against the water over it: not told by a cup.
    const [back, water]: [Vec, Vec] = [
      [-4, 6],
      [-4, 24],
    ];
    const told = (course: number, pupil = 0): number =>
      tone(course, pupil, water) / tone(course, pupil, back);
    assert.ok(told(1) < 1.5 && told(2) > 5);
    // The line where its pale belly meets its flank, finer still.
    const line = (course: number, pupil = 0): number =>
      tone(course, pupil, [-4, -4]) / tone(course, pupil, [-4, -1]);
    assert.ok(line(1) < line(2) && line(2) < line(3) && line(3) < line(2, 1));
    // Only the lens draws the scene as it is.
    for (const { course, pupil } of STATES) {
      const f = draw(USE, { course, pupil });
      const view = marksOf(f, "view");
      const has = (k: string): boolean =>
        view.some((m) => m.key.split("/").includes(k));
      const [sharp, cells] = [has("sharp"), has("cells")] as const;
      assert.ok(cells || sharp, `${course}`);
      assert.ok(course > 3 || !sharp, `${course}`);
      assert.ok(course < 4 || !cells, `${course}`);
    }
  });

  void test("the picture's lines run under one another, so that no gap shows however small it is drawn", () => {
    const f = draw(USE, { course: 1 });
    const rows = marksOf(f, "view")
      .filter((m) => /\/row\d+$/.test(m.key))
      .map(exactMarkBox);
    assert.ok(rows.length > 50);
    // By all of what is left of it: every line ends at the foot.
    assert.ok(rows.every((b) => Math.abs(b.y0 - rows[0]!.y0) < 1e-9));
  });

  void test("a dim picture is as dim on the dark ground as on white", () => {
    for (const pupil of PUPILS) {
      const [veil] = marksOf(draw(USE, { course: 2, pupil }), "view").filter(
        (m) => m.key.endsWith("/dimness"),
      );
      assert.ok(veil !== undefined && "fill" in veil && veil.fill !== null);
      assert.deepEqual(
        trueColorOn(false)(veil.fill),
        trueColorOn(true)(veil.fill),
      );
    }
  });

  void test("all the light to the cell goes through the hole, and through the lens where there is one", () => {
    for (const course of [1, 2, 3, 4]) {
      for (const pupil of PUPILS) {
        const f = draw(USE, { course, pupil });
        const rays = marksOf(f, "rays").flatMap(outlines)[0]!;
        const [up, down] = large(f, "skin").map((l) => l.at(-1)!);
        const at = rays.filter((p) => Math.abs(p[0] - up![0]) < 0.02);
        assert.ok(at.length > 0);
        assert.ok(
          at.every((p) => p[1] < up![1] + 0.01 && p[1] > down![1] - 0.01),
          `${course} ${pupil}`,
        );
        const [ball] = large(f, "ball");
        if (ball !== undefined) {
          const xs = ball.map((p) => p[0]);
          const ys = ball.map((p) => p[1]);
          const x = (Math.min(...xs) + Math.max(...xs)) / 2;
          const through = rays.filter((p) => Math.abs(p[0] - x) < 0.02);
          assert.ok(through.length > 0);
          assert.ok(
            through.every(
              (p) => p[1] <= Math.max(...ys) && p[1] >= Math.min(...ys),
            ),
            `${course} ${pupil}`,
          );
        }
      }
    }
  });

  void test("the six stand level, out of the stages' order, and those with the eye drawn are lit", () => {
    const stages = {
      secondFocusing: 4,
      cup: 1,
      patch: 0,
      covered: 3,
      pinhole: 2,
      focusing: 4,
    };
    for (const course of counts(E.LAST)) {
      const f = draw(USE, { course });
      const eyes = Object.keys(stages).map((k) => {
        const own = f.marks.filter((m) => m.key.includes(`/${k}/itsEye/water`));
        return exactMarkBox(own[0]!);
      });
      assert.ok(eyes.every((b) => Math.abs(b.y0 - eyes[0]!.y0) < 1e-6));
      const across = eyes.map((b) => b.x0);
      assert.deepEqual(
        across,
        across.toSorted((a, b) => a - b),
      );
      const lit = Object.keys(stages).filter((k) =>
        marksOf(f, k).some((m) => m.key.endsWith("/plate")),
      );
      assert.deepEqual(
        lit,
        Object.entries(stages)
          .filter(([, stage]) => stage === course)
          .map(([k]) => k),
      );
    }
    const order = Object.values(stages);
    assert.notDeepEqual(order, order.toSorted());
    assert.notDeepEqual(order, order.toSorted().toReversed());
  });
});
