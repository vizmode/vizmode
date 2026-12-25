/**
 * What a spirometry test measures (spirometry.ts): the air gone from the
 * lungs is always the height of the curve; every amount written is the
 * curve's; the two charts agree; what stays is there from first to last;
 * and nothing says what anyone has.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as G from "../src/spirometry.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Spirometry";
type Shown = Partial<G.SpirometryBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const TEST = along(0, G.LAST, 45).map((course): Shown => ({ course }));
const STAYS = along(0, 1, 15).map((out): Shown => ({ shows: "stays", out }));
const ALL: readonly Shown[] = [
  ...TEST,
  ...along(0, 2, 16).map((amount): Shown => ({ shows: "amounts", amount })),
  ...along(0, 2, 24).map((blow): Shown => ({ shows: "shapes", blow })),
  ...along(0, 2, 24).map((blow): Shown => ({ shows: "flow", blow })),
  ...along(0, 1, 16).map((after): Shown => ({ shows: "inhaler", after })),
  ...STAYS,
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.SpirometryBuild => ({
  shows: "test",
  course: G.LAST,
  amount: 2,
  blow: 2,
  after: 1,
  out: 1,
  outline: undefined,
  ...p,
});
const els = (p: Shown): Element[] => G.drawSpirometry(build(p));
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const area = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((sum, [x, y], i) => {
      const [a, b] = l[(i + 1) % l.length]!;
      return sum + x * b - a * y;
    }, 0),
  ) / 2;
const middle = (l: readonly Vec[]): Vec => {
  const [xs, ys] = [l.map((p) => p[0]), l.map((p) => p[1])];
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
};
const lines = (all: readonly Element[], under = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" | ");
const near = (a: number, b: number, by: number, what: string): void =>
  assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`);
/** Liters drawn in the lung, by its area beside the full lung's. */
const FULL = area(shapes({ course: 1 }, "inside", "body")[0]!);
const heldIn = (p: Shown): number =>
  (G.FULL * area(shapes(p, "inside", "body")[0]!)) / FULL;
/** Where a curve has come to: the dot at its end. */
const tip = (p: Shown, key: string): Vec => middle(shapes(p, key, "now")[0]!);
const up = (c: G.Chart, y: number): number => (y - c.y0) / c.liter;
const BLOWS = Object.entries(G.BLOWS) as [keyof typeof G.BLOWS, G.Blow][];

void suite("what a spirometry test measures", () => {
  void test("the air gone from the lungs is the height of the curve", () => {
    let before = 0;
    for (const { course } of TEST) {
      if (course! <= 1) {
        assert.equal(of({ course: course! }, "trace").length, 0);
        continue;
      }
      const p = { course: course! };
      const out = up(G.CHARTS.test, tip(p, "trace")[1]);
      near(G.FULL - heldIn(p), out, 0.004, said(p));
      assert.ok(out >= before, said(p));
      before = out;
      // And it is the number written beside the lungs, to its rounding.
      const told = /the lungs: \| ([\d.]+) liters/.exec(written(p));
      if (told !== null) {
        near(Number(told[1]), out, 0.051, said(p));
      }
    }
    // The lungs fill before the blow, and never hold more than full.
    const filling = along(0, 1, 10).map((course) => heldIn({ course }));
    filling.forEach((v, i) => assert.ok(i === 0 || v >= filling[i - 1]!));
    near(filling.at(-1)!, G.FULL, 1e-6, "full");
  });

  void test("the two amounts, and their share, are the curve's", () => {
    for (const [name, b] of BLOWS) {
      near(G.outAt(b, 0), 0, 1e-9, name);
      near(G.outAt(b, 1), b.first, 1e-9, name);
      near(G.outAt(b, b.lasts), b.all, 1e-9, name);
      // It is over as the standard has it: 0.025 liters at most in the last second.
      assert.ok(b.all - G.outAt(b, b.lasts - 1) <= 0.025, name);
      for (const t of along(0, b.lasts, 200)) {
        assert.ok(G.fastAt(b, t) >= 0, `${name} ${t}`);
      }
      assert.equal(G.percent(b), `${Math.round((b.first / b.all) * 100)}%`);
    }
    const p: Shown = { shows: "amounts" };
    const c = G.CHARTS.amounts;
    const u = G.BLOWS.usual;
    const all = written(p);
    for (const [key, v] of [
      ["fev1", u.first],
      ["fvc", u.all],
    ] as const) {
      const top = middle(shapes(p, key).at(-1)!);
      near(up(c, top[1]), v, 0.004, key);
      assert.ok(all.includes(`${v.toFixed(1)} liters`), key);
    }
    assert.ok(all.includes("3.2 of 4.0 is 80%"), all);
    const wide = (key: string): number => {
      const xs = shapes(p, "ratio", key)[0]!.map((q) => q[0]);
      return Math.max(...xs) - Math.min(...xs);
    };
    near(wide("firstPart") / wide("all"), u.first / u.all, 1e-6, "the bar");
  });

  void test("three blows, on two charts that agree", () => {
    const keys = ["usual", "slow", "less"] as const;
    for (const blow of along(0.1, 2, 19)) {
      for (const key of keys) {
        const a = tip({ shows: "shapes", blow }, key);
        const b = tip({ shows: "flow", blow }, key);
        near(
          up(G.CHARTS.shapes, a[1]),
          (b[0] - G.CHARTS.flow.x0) / G.CHARTS.flow.second,
          0.006,
          `${key} ${blow}`,
        );
      }
    }
    // How fast it comes is how steep the first chart is.
    for (const [name, b] of BLOWS) {
      for (const t of along(0.05, b.lasts - 0.05, 60)) {
        const d = 1e-4;
        const steep = (G.outAt(b, t + d) - G.outAt(b, t - d)) / (2 * d);
        near(G.fastAt(b, t), steep, 1e-3, `${name} ${t}`);
      }
      // Fastest near the start.
      const most = along(0, b.lasts, 1000).reduce((m, t) =>
        G.fastAt(b, t) > G.fastAt(b, m) ? t : m,
      );
      assert.ok(most > 0 && most < 0.3, `${name} ${most}`);
    }
    const { usual, slow, less } = G.BLOWS;
    assert.ok(slow.first / slow.all < usual.first / usual.all);
    assert.ok(less.first / less.all >= usual.first / usual.all);
    assert.ok(less.all < slow.all && slow.all < usual.all);
    // Its numbers are written once each blow is over.
    assert.doesNotMatch(written({ shows: "shapes", blow: 1.5 }), /%/);
    for (const key of keys) {
      const b = G.BLOWS[key];
      const line = `${b.first.toFixed(1)} of ${b.all.toFixed(1)} liters in the first second: ${G.percent(b)}`;
      assert.ok(written({ shows: "shapes" }).includes(line), line);
      assert.ok(written({ shows: "flow" }).includes(line), line);
    }
  });

  void test("air stays in the lungs, and is there all along", () => {
    const { liter } = G.COLUMN;
    const tall = (p: Shown, key: string): number => {
      const ys = shapes(p, "column", key)
        .flat()
        .map((q) => q[1]);
      return ys.length === 0 ? 0 : (Math.max(...ys) - Math.min(...ys)) / liter;
    };
    for (const p of STAYS) {
      const mark = shapes(p, "inside", "staysIn")[0]!;
      near((G.FULL * area(mark)) / FULL, G.STAYS, 0.004, said(p));
      near(tall(p, "body"), G.STAYS, 1e-6, said(p));
      near(tall(p, "body") + tall(p, "toCome"), heldIn(p), 0.012, said(p));
      // It lies in the lung as it is then.
      const [lung] = of(p, "inside", "body");
      const edge = outlines(lung!).flat();
      for (const q of mark) {
        const off = Math.min(
          ...edge.map((e) => Math.hypot(e[0] - q[0], e[1] - q[1])),
        );
        assert.ok(inside(lung!, q) || off < 0.03, `${said(p)} ${q.join()}`);
      }
    }
    assert.ok(heldIn({ shows: "stays", out: 1 }) > 1);
    // It is said not to be measured, and no number is given for it.
    const all = written({ shows: "stays" });
    assert.match(all, /can't tell how much it is/);
    assert.doesNotMatch(all, new RegExp(G.STAYS.toFixed(1)));
  });

  void test("says what a shape shows, and no one's result", () => {
    for (const p of ALL) {
      const all = written(p);
      assert.doesNotMatch(
        all,
        /you have|normal|abnormal|healthy|sick|disease|severe|poor|bad/i,
        said(p),
      );
      if (/\d\.\d/.test(all)) {
        assert.match(all, /for no one in particular|only an example/, said(p));
      }
    }
    const shown = written({ shows: "shapes" });
    assert.match(shown, /doesn't say by itself what someone has/);
    assert.match(shown, /may be narrow/);
    assert.match(shown, /it takes other tests to know why/);
    assert.match(written({ shows: "inhaler" }), /The NHS says/);
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = G.SPIROMETRY_BOUNDS;
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, at] of Object.entries(G.spirometryAnchors(build(p)))) {
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => Math.hypot(q[0] - at[0], q[1] - at[1])),
        );
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.15, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another", () => {
    for (const p of ALL) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        const [xs, ys] = [ps.map((q) => q[0]), ps.map((q) => q[1])];
        return {
          key,
          x: [Math.min(...xs), Math.max(...xs)] as const,
          y: [Math.min(...ys), Math.max(...ys)] as const,
        };
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [key, last] of [
      ["course", G.LAST],
      ["amount", 2],
      ["blow", 2],
      ["after", 1],
      ["out", 1],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${last}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const here = drawnKeys(els(p));
      const absent = G.Spirometry.absent!(
        G.Spirometry.props.parse(p),
        {} as never,
      );
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"shows": "([a-z]+)"/.exec(why)![1] as G.SpirometryView;
        const between = /between "course" (\d) and (\d)/.exec(why);
        assert.ok(
          drawnKeys(
            els({
              shows,
              ...(between === null ? {} : { course: Number(between[1]) + 0.3 }),
            }),
          ).has(part),
          `${part} ${why}`,
        );
      }
    }
  });
});
