/**
 * What an A1C number means (glycated-hemoglobin.ts): the sugar that
 * sticks stays with its cell until the cell goes, whatever the level does
 * in between, the two bloods' counts follow from one law, and the scale
 * and its words are the sources'.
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
} from "./drawn.ts";
import type { Vec } from "../src/geometry.ts";
import * as G from "../src/glycated-hemoglobin.ts";
import type { Element } from "../src/draw.ts";
import type { Mark } from "../src/mark.ts";

const USE = "GlycatedHemoglobin";
const WHOLE = [0, 1, 2, 3, 4, 5];
/** The marks at a count whose keys hold every one of these. */
const of = (course: number, ...within: readonly string[]): Mark[] =>
  draw(USE, { course }).marks.filter((m) => {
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
const middle = (o: readonly Vec[]): Vec => [
  (span([o], 0)[0] + span([o], 0)[1]) / 2,
  (span([o], 1)[0] + span([o], 1)[1]) / 2,
];
/** The lines written at a count, those of both rows, with their keys. */
const lines = (els: readonly Element[], under = ""): [string, string][] =>
  els.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (course: number): string =>
  lines(G.drawGlycated({ course }))
    .map(([, said]) => said)
    .join(" ");
const cellOf = (course: number, k: number): G.RedCell | undefined =>
  G.cellsAt(course).find((c) => c.k === k);
const on = (row: G.Row, cell: G.RedCell): number[] =>
  G.stuckOn(row, cell)
    .filter((s) => s.u >= 1)
    .map((s) => s.on);

void suite("what an A1C number means", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(G.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, G.LAST), []);
  });

  void test("of a hundred hemoglobins 5 have sugar in one blood and 8 in the other, at every count", () => {
    for (const course of WHOLE) {
      assert.equal(G.cellsAt(course).length, G.CELLS);
      for (const row of G.ROWS) {
        const { a1c } = G.BLOODS[row];
        assert.equal(G.countedAt(course, row), a1c, `${row} at ${course}`);
        // As drawn, too.
        assert.equal(
          loops(course, `${row}Blood`, "hemoglobin", "dots").length,
          G.CELLS * G.EACH,
        );
        assert.equal(
          loops(course, `${row}Blood`, "stuckSugar", "dots").length,
          a1c,
        );
      }
    }
    // One law: over its life a cell takes on twice what is counted.
    for (const row of G.ROWS) {
      const held = Array.from({ length: 1000 }, (_, i) =>
        on(row, { k: 0, age: (i + 0.5) / 1000 }),
      ).reduce((sum, s) => sum + s.length, 0);
      assert.ok(
        Math.abs(held / 1000 / G.EACH - G.BLOODS[row].a1c / 100) < 0.011,
        `${row}: ${held}`,
      );
    }
  });

  void test("what sticks stays with its cell, on the same hemoglobin, until the cell goes", () => {
    for (const row of G.ROWS) {
      const seen = new Map<number, number[]>();
      let lost = 0;
      for (const course of counts(3, 64)) {
        const cells = G.cellsAt(course);
        for (const cell of cells) {
          const [was, now] = [seen.get(cell.k) ?? [], on(row, cell)];
          assert.deepEqual(now.slice(0, was.length), was, `cell ${cell.k}`);
          assert.equal(new Set(now).size, now.length);
          seen.set(cell.k, now);
        }
        for (const [k, held] of seen) {
          if (cells.every((c) => c.k !== k)) {
            lost += held.length;
            seen.delete(k);
          }
        }
      }
      assert.ok(lost > 0, `no ${row} cell took its sugar with it`);
    }
  });

  void test("the loose sugar comes and goes meanwhile, about its average, and is more in the higher blood", () => {
    for (const row of G.ROWS) {
      const { loose, average, a1c } = G.BLOODS[row];
      // 10 mg/dL to a dot, and the average is the study's for that A1C.
      const mean = (10 * loose.reduce((a, b) => a + b, 0)) / loose.length;
      const mg = Number.parseFloat(average[0]);
      assert.ok(Math.abs(mean - mg) < 4, `${row}: ${mean}, not ${mg}`);
      assert.equal(Math.round(28.7 * a1c - 46.7), mg);
      assert.equal(
        Math.round((1.5944 * a1c - 2.594) * 10) / 10,
        Number.parseFloat(average[1]),
      );
      for (const course of WHOLE) {
        assert.equal(
          loops(course, `${row}Blood`, "looseSugar", "dots").length,
          loose[course],
        );
      }
      // Up and down several times between one count and the next.
      const way = counts(1, 32).map((c) => G.looseAt(c, row));
      const turns = way.filter(
        (n, i) =>
          i > 0 &&
          i < way.length - 1 &&
          (n - way[i - 1]!) * (way[i + 1]! - n) < 0,
      );
      assert.ok(turns.length >= 5, `${row}: ${turns.length} turns`);
    }
    for (const course of counts(G.LAST, 16)) {
      assert.ok(G.looseAt(course, "higher") > G.looseAt(course, "usual") + 3);
    }
  });

  void test("at rest the loose sugar is clear of the cells, the ring and other sugar", () => {
    for (const course of WHOLE) {
      for (const row of G.ROWS) {
        const at = (key: string, part: string): Vec[] =>
          loops(course, `${row}Blood`, key, part).map(middle);
        const loose = at("looseSugar", "rims");
        const ring = at("followed", "ring")[0]!;
        const apart = (a: Vec, b: Vec): number =>
          Math.hypot(a[0] - b[0], a[1] - b[1]);
        for (const [i, p] of loose.entries()) {
          for (const cell of at("redCells", "body")) {
            assert.ok(apart(p, cell) > 0.6, `${course} ${row}: on a cell`);
          }
          assert.ok(apart(p, ring) > 0.69, `${course} ${row}: on the ring`);
          for (const q of loose.slice(i + 1)) {
            assert.ok(apart(p, q) > 0.25, `${course} ${row}: two touch`);
          }
        }
      }
    }
  });

  void test("one cell is followed from new to old to gone, and then the one that comes", () => {
    assert.deepEqual(
      [0, 1, 2].map((c) => Math.round(cellOf(c, 0)!.age * 120)),
      [6, 66, 114],
    );
    assert.equal(cellOf(3, 0), undefined);
    assert.equal(cellOf(3, 10)!.age, cellOf(0, 0)!.age);
    const said = (course: number): string[] =>
      G.ROWS.map(
        (row) =>
          loops(course, `${row}Cell`, "stuck", "dots").length +
          `/${loops(course, `${row}Cell`, "dots").length}`,
      );
    // The sugar of each, over its ten hemoglobins and that sugar.
    assert.deepEqual([0, 1, 2, 3].map(said), [
      ["0/10", "0/10"],
      ["1/11", "1/11"],
      ["1/11", "2/12"],
      ["0/10", "0/10"],
    ]);
    // The ring in the blood is on the cell shown close up.
    for (const course of WHOLE) {
      const k = course < 3 ? 0 : 10;
      const x = -4.65 + 11.85 * cellOf(course, k)!.age;
      for (const row of G.ROWS) {
        const ring = loops(course, `${row}Blood`, "followed", "ring");
        assert.ok(Math.abs(middle(ring[0]!)[0] - x) < 0.02, `${course}`);
      }
    }
  });

  void test("the hundred is counted from the cells, and its percentage said", () => {
    for (const row of G.ROWS) {
      const { a1c } = G.BLOODS[row];
      assert.equal(loops(4, `${row}Count`, "hundred").length, 100);
      const [square] = loops(4, `${row}Count`, "square");
      const sugared = loops(4, `${row}Count`, "sugared", "dots");
      const places = loops(4, `${row}Count`, "hundred").map(middle);
      assert.equal(sugared.length, a1c);
      for (const s of sugared.map(middle)) {
        assert.ok(insideOf(square!, s));
        assert.equal(
          places.filter((p) => Math.hypot(p[0] - s[0], p[1] - s[1]) < 0.01)
            .length,
          1,
        );
      }
      assert.match(written(4), new RegExp(`${a1c} in 100: A1C ${a1c}%`));
    }
  });

  void test("the scale is the sources': its bands, both units, and each result in its place", () => {
    assert.deepEqual(G.BANDS.slice(1), [
      ["prediabetes", 5.7, 39],
      ["diabetes", 6.5, 48],
    ]);
    // mmol/mol and percent, by the formula between them.
    const si = (percent: number): number =>
      Math.round((percent - 2.152) / 0.09148);
    for (const [, percent, mmol] of G.BANDS.slice(1)) {
      assert.ok(Math.abs(si(percent) - mmol) <= 0.5, `${percent}%`);
    }
    for (const row of G.ROWS) {
      const { a1c, si: mmol } = G.BLOODS[row];
      assert.equal(si(a1c), mmol);
      assert.match(written(5), new RegExp(`${row}: ${a1c}%, ${mmol} mmol/mol`));
      const mark = middle(loops(5, "results", row, "mark")[0]!);
      const [left, right] = span(
        loops(5, row === "usual" ? "normal" : "diabetes", "band"),
        0,
      );
      assert.ok(mark[0] > left && mark[0] < right, row);
      assert.ok(Math.abs(mark[0] - G.alongScale(a1c)) < 0.01);
    }
    assert.match(written(5), /5\.7% 39 mmol\/mol 6\.5% 48 mmol\/mol/);
    assert.match(written(5), /bands used in the U\.S\./);
  });

  void test("it is told to someone with a number of their own: no alarm, no target, no verdict", () => {
    assert.match(written(1), /comes and goes with every meal, but what sticks/);
    assert.match(written(3), /its sugar with it, and a new one comes/);
    assert.match(written(3), /a record of about three months/);
    assert.match(written(5), /one number alone is not a diagnosis/);
    for (const course of counts(G.LAST, 2)) {
      assert.doesNotMatch(
        written(course),
        /\b(bad|good|poor|danger|risk|target|goal|too|should|treat|warning)\b/i,
      );
    }
    // The three bands are one hue, more of it and not another.
    const fills = ["normal", "prediabetes", "diabetes"].map(
      (b) => of(5, b, "band")[0]!.fill,
    );
    assert.equal(new Set(fills.map((f) => JSON.stringify(f))).size, 1);
  });

  void test("no line of words touches another, or a shape it isn't written on", () => {
    for (const course of counts(G.LAST, 4)) {
      const { marks } = draw(USE, { course });
      const boxes = lines(G.drawGlycated({ course })).map(([key]) => {
        const letters = marks.filter((m) => m.key.startsWith(`n${key}/`));
        const o = letters.flatMap(outlines);
        assert.ok(o.length > 0, `${course}: ${key} isn't drawn`);
        return { key, x: span(o, 0), y: span(o, 1) };
      });
      assert.ok(boxes.length > 12);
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
      }
      const shapes = [
        ["usualBlood", "body"],
        ["higherBlood", "body"],
        ["walls"],
        ["ring"],
        ["square"],
        ["line"],
        ["results", "mark"],
      ].flatMap((k) => loops(course, ...k));
      for (const a of boxes) {
        for (const p of shapes.flat()) {
          assert.ok(
            p[0] < a.x[0] - 0.02 ||
              p[0] > a.x[1] + 0.02 ||
              p[1] < a.y[0] - 0.02 ||
              p[1] > a.y[1] + 0.02,
            `${course}: ${a.key} on a shape at ${p.join(" ")}`,
          );
        }
      }
    }
  });
});

/** Whether a point is within a loop. */
function insideOf(o: readonly Vec[], [x, y]: Vec): boolean {
  return o.reduce((within, [ax, ay], i) => {
    const [bx, by] = o.at(i - 1)!;
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax
      ? !within
      : within;
  }, false);
}
