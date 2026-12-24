/**
 * Why hemoglobin's oxygen curve is an S (hemoglobin-oxygen.ts): the curve
 * is the model's and agrees with the measured one, the molecule drawn
 * fills and shifts as the curve says, and myoglobin's has no S.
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
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as H from "../src/hemoglobin-oxygen.ts";
import type { Mark } from "../src/mark.ts";

const USE = "HemoglobinOxygen";
const REST = H.tenseAt(H.HALF.rest);
const WORK = H.tenseAt(H.HALF.work);
const atRest = (p: number): number => H.fullAt(p, REST);
const inWork = (p: number): number => H.fullAt(p, WORK);
const near = (a: number, b: number, by: number, said: string): void => {
  assert.ok(Math.abs(a - b) <= by, `${said}: ${a}, not ${b}`);
};
/** The marks whose keys hold every one of these. */
const of = (
  course: number,
  shift: number,
  ...within: readonly string[]
): Mark[] =>
  draw(USE, { course, shift }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (
  course: number,
  shift: number,
  ...within: readonly string[]
): Vec[][] =>
  of(course, shift, ...within)
    .flatMap(outlines)
    .map((o) => [...o]);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const middle = (o: readonly Vec[]): Vec => {
  const [x, y] = [span([o], 0), span([o], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const lines = (els: readonly Element[], under = ""): [string, string][] =>
  els.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (course: number, shift = 0): string =>
  lines(H.drawHemoglobinOxygen({ course, shift }))
    .map(([, said]) => said)
    .join(" ");
/** How far a share rises for each mmHg there. */
const slope = (f: (p: number) => number, p: number): number =>
  (f(p + 0.05) - f(p - 0.05)) / 0.1;

void suite("why hemoglobin's oxygen curve is an S", () => {
  void test("it draws at every count and between, shifted and not, in its bounds, each label on its part", () => {
    for (const shift of [0, 0.5, 1]) {
      for (const course of counts(H.LAST, 8)) {
        const wrong = issues(draw(USE, { course, shift })).filter(
          (i) => !i.includes("both anchors and keyed"),
        );
        assert.deepEqual(wrong, [], `${course} ${shift}`);
        assert.deepEqual(labelsAstray(USE, course, { shift }), []);
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, H.LAST), []);
    assert.match(
      issues(draw(USE, { shift: 1.5 })).join(" "),
      /"shift" goes from 0/,
    );
  });

  void test("the curve passes the known points, and keeps to the measured curve all the way", () => {
    near(atRest(26.86), 0.5, 1e-9, "half full near 27 mmHg");
    assert.ok(atRest(100) > 0.95 && atRest(100) < 0.98, "the lungs");
    near(atRest(40), 0.75, 0.01, "the tissues at rest");
    // Severinghaus's fit to the measured curve, itself within 0.0055.
    for (let p = 1; p <= 150; p++) {
      const measured = 1 / (23400 / (p * p * p + 150 * p) + 1);
      near(atRest(p), measured, 0.013, `${p} mmHg`);
    }
    // The published ratio of the two forms, 560,000, is not far off.
    assert.ok(REST > 4e5 && REST < 6e5, String(REST));
  });

  void test("each oxygen on makes the next go on more easily, and all four places shift together", () => {
    const { tense, relaxed } = H.GRIP;
    // How strongly the next binds to a molecule with n on.
    const grips = [0, 1, 2, 3].map((n) => {
      const r = H.relaxedWith(n, REST);
      return r * relaxed + (1 - r) * tense;
    });
    for (const [n, g] of grips.entries()) {
      assert.ok(n === 0 || g > grips[n - 1]!, grips.join(" "));
    }
    assert.ok(grips[3]! > 50 * grips[0]!);
    assert.ok(H.relaxedWith(2, REST) < 0.1 && H.relaxedWith(3, REST) > 0.7);
  });

  void test("an S: it steepens and then flattens, where myoglobin's only flattens", () => {
    assert.ok(slope(atRest, 20) > 2 * slope(atRest, 1));
    assert.ok(slope(atRest, 20) > 20 * slope(atRest, 90));
    for (let p = 1; p < 100; p++) {
      assert.ok(slope(H.myoglobinAt, p) > slope(H.myoglobinAt, p + 1));
      assert.ok(H.myoglobinAt(p) > atRest(p));
    }
    near(H.myoglobinAt(2.4), 0.5, 1e-9, "myoglobin half full");
  });

  void test("the counts are one, two and three places full, the lungs, and the tissues", () => {
    assert.deepEqual(
      [0, 1, 2, 3].map((c) => Math.round(H.held(c) * 1e6) / 1e6),
      [0, 1, 2, 3],
    );
    assert.deepEqual(
      H.PRESSURES.map((p) => Math.round(p)),
      [0, 17, 27, 40, 100, 20, 20],
    );
    assert.match(written(1), /it takes 17 mmHg/);
    assert.match(written(2), /only 10 more/);
    const { flat, steep } = H.FALLS;
    assert.equal(flat.from - flat.to, steep.from - steep.to);
    const lost = ({ from, to }: { from: number; to: number }): number =>
      Math.round(100 * (atRest(from) - atRest(to)));
    assert.deepEqual([lost(flat), lost(steep)], [2, 43]);
    assert.match(written(5), /lungs lets go 2% tissues lets go 43%/);
  });

  void test("the molecule and the curve move together, at every count and between", () => {
    for (const shift of [0, 0.5, 1]) {
      const now = H.tenseAt(H.HALF.rest + shift * (H.HALF.work - H.HALF.rest));
      for (const course of counts(H.LAST, 8)) {
        const p = H.pressureAt(course);
        const share = H.fullAt(p, now);
        // The mark is on the curve, over its pressure.
        const [x, y] = middle(loops(course, shift, "reading", "mark")[0]!);
        const [ax, ay] = H.onChart(p, share);
        near(x, ax, 0.01, `${course} ${shift} the mark's pressure`);
        near(y, ay, 0.01, `${course} ${shift} the mark's share`);
        // The oxygens on the molecule are as many, to the nearest place.
        const on = loops(course, shift, "boundOxygen", "dots").length / 2;
        assert.ok(
          Math.abs(on - 4 * share) <= 0.7 && Number.isInteger(on),
          `${course} ${shift}: ${on} on, ${4 * share} by the curve`,
        );
      }
    }
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map(
        (c) => loops(c, 0, "boundOxygen", "dots").length / 2,
      ),
      [0, 1, 2, 3, 4, 1],
    );
  });

  void test("it is tense until two are on, its links whole, and relaxed at three, its links gone", () => {
    const wide = (course: number, shift = 0): number => {
      const [a, b] = ["chain1", "chain3"].map((k) =>
        span(loops(course, shift, k, "body"), 0),
      );
      return b![0] - a![1];
    };
    for (const c of [0, 1, 2, 5]) {
      assert.equal(of(c, 0, "bridges").length, 1, `${c}`);
      assert.match(written(c), /tense form: weak grip/);
    }
    for (const c of [3, 4]) {
      assert.equal(of(c, 0, "bridges").length, 0, `${c}`);
      assert.match(written(c), /relaxed form: strong grip/);
      assert.ok(wide(c) < wide(0) - 0.1 && wide(c) > 0.02, `${wide(c)}`);
    }
    // In hard work it goes back to the tense form at the same pressure.
    assert.equal(of(3, 1, "bridges").length, 1);
    assert.match(written(3, 1), /tense form/);
  });

  void test("hard work moves the curve right, by as much as was measured, and more is let go", () => {
    near(H.HALF.work - H.HALF.rest, 10.3, 0.05, "the shift");
    near(inWork(H.HALF.work), 0.5, 1e-9, "half full in work");
    for (let p = 1; p < 107; p++) {
      assert.ok(inWork(p) < atRest(p), `${p}`);
    }
    // Far less is lost at the lungs' pressure than at the tissues'.
    assert.ok(atRest(100) - inWork(100) < 0.06);
    assert.ok(atRest(40) - inWork(40) > 0.18);
    assert.ok(of(3, 1, "atRest", "line").length > 0);
    assert.match(written(3, 1), /at the same pressure, more oxygen is let go/);
    assert.match(written(3, 1), /heat, acid and carbon dioxide/);
  });

  void test("the curves are told apart by their lines and their names, not by color alone", () => {
    const dashed = (m: Mark): boolean => (m.dash ?? []).length > 0;
    assert.ok(of(6, 0, "myoglobinCurve", "line").every(dashed));
    assert.ok(of(3, 1, "atRest", "line").every(dashed));
    assert.ok(!of(6, 0, "curve").some(dashed));
    assert.match(written(6), /myoglobin hemoglobin/);
    assert.match(written(3, 1), /at rest in hard work/);
  });

  void test("the axis is in mmHg, with kPa beside it", () => {
    const kpa: Readonly<Record<number, string>> = {
      0: "0",
      20: "2.7",
      40: "5.3",
      60: "8.0",
      80: "10.7",
      100: "13.3",
    };
    const said = new Map(
      lines(H.drawHemoglobinOxygen({ course: 4, shift: 0 })).map(([k, s]) => [
        k.split("/").at(-1)!,
        s,
      ]),
    );
    for (const [mmHg, si] of Object.entries(kpa)) {
      assert.equal(said.get(`mass${mmHg}`), mmHg);
      assert.equal(said.get(`si${mmHg}`), si);
    }
    assert.equal(said.get("mass"), "mmHg");
    assert.equal(said.get("si"), "kPa");
    assert.equal(said.get("pressure"), "oxygen pressure");
  });

  void test("no line of words touches another, the molecules or the curves", () => {
    for (const shift of [0, 0.5, 1]) {
      for (const course of counts(H.LAST, 8)) {
        const { marks } = draw(USE, { course, shift });
        const boxes = lines(H.drawHemoglobinOxygen({ course, shift })).map(
          ([key]) => {
            const letters = marks.filter((m) => m.key.startsWith(`n${key}/`));
            const o = letters.flatMap(outlines);
            assert.ok(o.length > 0, `${course}: ${key} isn't drawn`);
            return { key, x: span(o, 0), y: span(o, 1) };
          },
        );
        assert.ok(boxes.length > 18);
        for (const [i, a] of boxes.entries()) {
          for (const b of boxes.slice(i + 1)) {
            assert.ok(
              a.x[0] > b.x[1] ||
                b.x[0] > a.x[1] ||
                a.y[0] > b.y[1] ||
                b.y[0] > a.y[1],
              `${course} ${shift}: ${a.key} on ${b.key}`,
            );
          }
        }
        const shapes = [
          ["body"],
          ["looseOxygen"],
          ["boundOxygen"],
          ["reading", "rim"],
          ["full"],
          ["places"],
        ].flatMap((k) => loops(course, shift, ...k));
        const curves = Array.from({ length: 215 }, (_, i) => i / 2).flatMap(
          (p): Vec[] => [
            H.onChart(p, (1 - shift) * atRest(p) + shift * inWork(p)),
            ...(shift > 0 ? [H.onChart(p, atRest(p))] : []),
            ...(course > 5.4 ? [H.onChart(p, H.myoglobinAt(p))] : []),
          ],
        );
        for (const a of boxes) {
          for (const p of [
            ...shapes.flat(),
            ...(shift === 0.5 ? [] : curves),
          ]) {
            assert.ok(
              p[0] < a.x[0] - 0.03 ||
                p[0] > a.x[1] + 0.03 ||
                p[1] < a.y[0] - 0.03 ||
                p[1] > a.y[1] + 0.03,
              `${course} ${shift}: ${a.key} on a shape at ${p.join(" ")}`,
            );
          }
        }
      }
    }
  });

  void test("loose oxygen follows the pressure, a molecule for every 5 mmHg, clear of the hemoglobin", () => {
    for (const course of [1, 2, 3, 4, 5, 6]) {
      const n = loops(course, 0, "looseOxygen", "dots").length / 2;
      near(n, H.pressureAt(course) / H.EACH, 1, `${course}`);
      const chains = loops(course, 0, "body").map((o) => ({
        at: middle(o),
        r: (span([o], 0)[1] - span([o], 0)[0]) / 2,
      }));
      for (const p of loops(course, 0, "looseOxygen", "rims").flat()) {
        for (const { at, r } of chains) {
          assert.ok(Math.hypot(p[0] - at[0], p[1] - at[1]) > r, `${course}`);
        }
      }
    }
  });
});
