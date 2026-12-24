/**
 * High blood pressure (high-blood-pressure.ts): a beat and the years are
 * never mixed, an artery's wall and the way through it are as wide as they
 * were measured, a small artery's cells are the same ones before and
 * after, and its words tell nobody what to do.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, inside, issues, marksOf, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as H from "../src/high-blood-pressure.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "HighBloodPressure";
type Shown = Partial<H.PressureBuild>;
const EIGHTHS = Array.from({ length: 9 }, (_, i) => i / 8);
/** Every view through the years, and the beats at both ends of them. */
const ALL: readonly Shown[] = [
  ...H.PRESSURE_VIEWS.flatMap((shows) =>
    EIGHTHS.map((years) => ({ shows, years })),
  ),
  ...[0, 1].flatMap((years) =>
    Array.from({ length: 8 * H.BEATS + 1 }, (_, i) => ({
      years,
      beats: i / 8,
    })),
  ),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): H.PressureBuild => ({
  shows: "pressure",
  beats: 0,
  years: 0,
  ...p,
});
/** The marks whose keys hold every one of these. */
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within)
    .flatMap(outlines)
    .map((o) => [...o]);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const width = (ls: readonly (readonly Vec[])[], d: 0 | 1 = 0): number => {
  const [a, b] = span(ls, d);
  return b - a;
};
const areaOf = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((sum, [x, y], i) => {
      const [a, b] = l[(i + 1) % l.length]!;
      return sum + x * b - a * y;
    }, 0),
  ) / 2;
const near = (got: number, want: number, by: number, what = ""): void =>
  assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);
const lines = (els: readonly Element[], under = ""): [string, string][] =>
  els.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (p: Shown): string =>
  lines(H.drawPressure(build(p)))
    .map(([, s]) => s)
    .join(" ");
/** How wide a small artery is drawn, from one side of its blood to the other, at a height. */
const acrossAt = (
  p: Shown,
  y: number,
  x: [number, number],
  ...keys: string[]
) => {
  const xs = loops(p, ...keys).flatMap((l) =>
    l.flatMap((a, i): number[] => {
      const b = l[(i + 1) % l.length]!;
      if (a[1] > y === b[1] > y) {
        return [];
      }
      const at = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      return at > x[0] && at < x[1] ? [at] : [];
    }),
  );
  return Math.max(...xs) - Math.min(...xs);
};

void suite("high blood pressure, and what years of it do", () => {
  void test("it draws every view through the years and the beats, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
      const named = Object.keys(H.pressureAnchors(build(p))).filter((k) =>
        keys.has(k),
      );
      assert.ok(named.length >= 2, `${said(p)} names ${named.join(" ")}`);
      for (const part of named) {
        const at = f.nodes.get("n")!.anchors[part]!;
        const own = marksOf(f, part);
        const i = f.marks.findLastIndex(
          (m) => own.includes(m) && m.opacity > 0.05 && inside(m, at),
        );
        assert.ok(i >= 0, `${said(p)}: ${part} has no ink there`);
        const over = f.marks.find(
          (m, k) =>
            k > i &&
            !own.includes(m) &&
            m.opacity >= f.marks[i]!.opacity &&
            inside(m, at),
        );
        assert.equal(over?.key, undefined, `${said(p)}: ${part} is covered`);
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [prop, last] of [
      ["beats", H.BEATS],
      ["years", 1],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [prop]: n }));
        assert.match(why, new RegExp(`prop "${prop}"`));
        assert.match(why, new RegExp(`0.* to ${last}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = H.HighBloodPressure.props.parse(p);
      const absent = H.HighBloodPressure.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        const as = JSON.parse(
          `{${/^is drawn with (.*)$/.exec(why)![1]}}`,
        ) as Shown;
        const there = drawnKeys(H.drawPressure(build(as)));
        assert.ok(there.has(part), `${part} ${why}`);
      }
    }
  });

  void test("a beat and the years never move at once", () => {
    // While the years go by, no beat changes anything.
    for (const years of [0.125, 0.25, 0.5, 0.75, 0.875]) {
      const still = JSON.stringify(H.drawPressure(build({ years, beats: 0 })));
      for (const beats of [0.15, 0.6, 1.4, 2.9]) {
        const now = drawnKeys(H.drawPressure(build({ years, beats })));
        assert.ok(!now.has("now"), "nothing runs along the chart");
        assert.equal(
          JSON.stringify(H.drawPressure(build({ years, beats }))),
          still,
          `${years} ${beats}`,
        );
      }
    }
    // And no beat changes a wall that takes years, in any other view.
    for (const shows of H.PRESSURE_VIEWS.slice(1)) {
      assert.equal(
        JSON.stringify(H.drawPressure(build({ shows, beats: 1.15 }))),
        JSON.stringify(H.drawPressure(build({ shows, beats: 0 }))),
        shows,
      );
    }
    assert.match(written({}), /one beat, about a second/);
    assert.match(written({}), /years of high pressure/);
  });

  void test("the two numbers are the top and the bottom of the line, and the wall and the arrows go with it", () => {
    for (const [years, name] of [
      [0, "usual"],
      [1, "high"],
    ] as const) {
      const { top, bottom } = H.PRESSURES[name];
      const line = loops({ years }, "trace", "line");
      const drawn = span(line, 1);
      near(drawn[0], H.heightOf(bottom), 0.06, "bottom");
      near(drawn[1], H.heightOf(top), 0.06, "top");
      for (const [key, p] of [
        ["topNumber", top],
        ["bottomNumber", bottom],
      ] as const) {
        const [a, b] = span(loops({ years }, key, "level"), 1);
        near((a + b) / 2, H.heightOf(p), 0.01, key);
      }
      // Three beats of it: the push comes to its top three times.
      const pushes = Array.from({ length: 301 }, (_, i) =>
        H.pressureAt(i / 100, years),
      );
      const tops = pushes.filter(
        (p, i) => i > 0 && p > pushes[i - 1]! && p >= (pushes[i + 1] ?? 0),
      );
      assert.equal(tops.filter((p) => p > top - 1).length, H.BEATS);
      near(Math.max(...pushes), top, 0.2);
      near(Math.min(...pushes), bottom, 0.01);
    }
    // An arrow is as long as the push is strong, and the wall further out.
    const at = [0, 1].flatMap((years) =>
      [0, 0.15, 0.3, 0.7].map((beats) => ({ years, beats })),
    );
    const measured = at
      .map((p) => ({
        push: H.pressureAt(p.beats, p.years),
        wide: width(loops(p, "largeArtery", "body"), 1),
      }))
      .toSorted((a, b) => a.push - b.push);
    for (const [i, m] of measured.entries()) {
      const before = measured[i - 1];
      assert.ok(before === undefined || m.wide > before.wide);
    }
    for (const p of at) {
      const [, y] = H.pressureAnchors(build(p))["push"]!;
      const heads = loops(p, "push", "heads").filter(
        (l) => span([l], 1)[1] > y,
      );
      const shafts = loops(p, "push", "shafts").filter(
        (l) => span([l], 1)[0] > -1.45,
      );
      const long = span(heads, 1)[1] - span(shafts, 1)[0];
      near(
        long,
        H.ARROW_FOR * H.pressureAt(p.beats, p.years) + 0.03,
        0.01,
        said(p),
      );
    }
  });

  void test("the beats' scale is the chart's, and the gray line is named while it shows", () => {
    for (const p of ALL.filter((b) => (b.shows ?? "pressure") === "pressure")) {
      const chart = [
        ...loops(p, "trace", "line"),
        ...loops(p, "usualTrace", "line"),
      ];
      const scale = [
        ...loops(p, "axis", "line"),
        ...loops(p, "axis", "beat0"),
        ...loops(p, "axis", "beat1"),
        ...loops(p, "axis", "beat2"),
      ];
      const [low, high] = span(scale, 1);
      const above = span(chart, 1)[0] - high;
      const below = low - span(loops(p, "largeArtery", "body"), 1)[1];
      const small = low - span(loops(p, "smallArteries", "walls"), 1)[1];
      assert.ok(above > 0 && above < 0.2, `${said(p)}: ${above} to the line`);
      assert.ok(
        Math.min(below, small) > 3 * above,
        `${said(p)}: ${below} and ${small} to the arteries`,
      );
      const gray = loops(p, "usualTrace", "line");
      const words = lines(H.drawPressure(build(p)))
        .filter(([key]) => key.includes("/usualTrace/"))
        .map(([, s]) => s);
      if (p.years === 0) {
        assert.deepEqual([gray.length, words.length], [0, 0], said(p));
        continue;
      }
      assert.equal(words.join(" "), "a usual pressure", said(p));
      // It starts at the gray line's own end, nearer than the red one's.
      const name = loops(p, "usualTrace", "name0");
      const [left] = span(name, 0);
      const [foot, head] = span(name, 1);
      const middle = (foot + head) / 2;
      const [, end] = span(gray, 0);
      assert.ok(left > end && left - end < 0.3, `${said(p)}: ${left - end}`);
      const { usual, high: raised } = H.PRESSURES;
      const red =
        usual.bottom + (raised.bottom - usual.bottom) * (p.years ?? 0);
      const from = (pressure: number): number =>
        Math.abs(H.heightOf(pressure) - middle);
      assert.ok(from(usual.bottom) < 0.1, said(p));
      assert.ok(from(usual.bottom) < from(red), said(p));
    }
  });

  void test("a small artery is as narrow as was measured, and its wall holds the same cells", () => {
    const shows = "small artery";
    const at = (years: number): { way: number; wall: number } => {
      const way = width(loops({ shows, years }, "wayThrough", "body"));
      const out = width(loops({ shows, years }, "muscle", "body"));
      return { way, wall: (out - way) / 2 };
    };
    const [first, then] = [at(0), at(1)];
    // Schiffrin and Deng 1999: 306 and 244 micrometers; 5.33 and 7.42%.
    near(then.way / first.way, 244 / 306, 0.003, "the way through");
    near(first.wall / first.way, 0.0533, 0.001, "the wall at first");
    near(then.wall / then.way, 0.0742, 0.001, "the wall after");
    // It grows inward: it is narrower outside too, and gains no tissue.
    assert.ok(then.way + 2 * then.wall < first.way + 2 * first.wall);
    const tissue = (r: { way: number; wall: number }): number =>
      (r.way + r.wall) * r.wall;
    assert.ok(tissue(then) <= tissue(first));
    for (const years of EIGHTHS) {
      const cells = [
        ...loops({ shows, years }, "muscle", "cells"),
        ...loops({ shows, years }, "muscle", "cellsToo"),
      ];
      assert.equal(cells.length, 24);
      assert.match(written({ shows, years }), /with 24 muscle cells/);
      // Each as large as it was, and within the wall.
      const was = areaOf(H.muscleCells("small", 0)[0]!);
      for (const cell of cells) {
        near(areaOf(cell), was, 0.06 * was, `a cell at ${years}`);
      }
      const share = Math.round((100 * at(years).way) / first.way);
      assert.ok(written({ shows, years }).includes(`${share}%`), `${share}`);
    }
    // The ring that is left is as wide as the way through was.
    const ring = loops({ shows, years: 1 }, "asItWas", "ring");
    near(width(ring), first.way, 0.06, "the dashed ring");
  });

  void test("a larger artery changes in another way: its wall thickens round a way through as wide", () => {
    const shows = "larger artery";
    const at = (years: number): { way: number; wall: number } => {
      const way = width(loops({ shows, years }, "wayThrough", "body"));
      const out = width(loops({ shows, years }, "muscle", "body"));
      return { way, wall: (out - way) / 2 };
    };
    // Laurent and others 1994: 2.53 and 2.50 mm wide; 0.28 and 0.40 thick.
    near(at(0).wall / at(0).way, 0.28 / 2.53, 0.001);
    near(at(1).wall / at(1).way, 0.4 / 2.5, 0.001);
    near(at(1).way / at(0).way, 2.5 / 2.53, 0.001);
    assert.match(written({ shows, years: 1 }), /the wall is 143%/);
    // Which of the two is on the screen is said in each.
    for (const years of [0, 1]) {
      assert.match(written({ shows, years }), /a larger artery/);
    }
    assert.match(written({ shows: "small artery" }), /a small artery/);
  });

  void test("the same narrowing is drawn wherever a small artery is", () => {
    // In the brain, beside the filters, and past the large artery.
    const deep = (years: number): number =>
      acrossAt(
        { shows: "brain", years },
        1.42,
        [0, 1],
        "deepArteries",
        "blood",
      );
    near(deep(1) / deep(0), H.wayAt(1), 0.03, "the brain");
    const kidney = (years: number): number =>
      acrossAt(
        { shows: "kidney", years },
        0,
        [-1, 0],
        "kidneyArteries",
        "blood",
      );
    near(kidney(1) / kidney(0), H.wayAt(1), 0.03, "the kidney");
    const [tube] = [0, 1].map((years) =>
      of({ years }, "blood", "small").map((m) => m.width),
    );
    const [after] = [of({ years: 1 }, "blood", "small").map((m) => m.width)];
    near(after[0]! / tube![0]!, H.wayAt(1), 0.001, "past the large artery");
    near(H.EYE_ARTERY.high / H.EYE_ARTERY.usual, 0.886, 0.001);
  });

  void test("the left side of the heart has the muscle that was measured, round the same room", () => {
    const at = (years: number): number => {
      const room = width(loops({ shows: "heart", years }, "leftSide", "room"));
      const out = width(loops({ shows: "heart", years }, "leftSide", "wall"));
      near(room, 2.4, 0.01, "the room for blood");
      return (out * out) / (room * room) - 1;
    };
    // Rodrigues and others 2016: 0.80 and 1.39 g for each mL.
    near(at(0), 0.8 / 1.05, 0.01);
    near(at(1), 1.39 / 1.05, 0.01);
    assert.match(written({ shows: "heart", years: 1 }), /in some people/);
  });

  void test("one filter of two turns to scar, one part of the brain goes short, and a vein is pressed on", () => {
    const [good, other] = ["filter", "otherFilter"].map((k) =>
      EIGHTHS.map((years) =>
        width(loops({ shows: "kidney", years }, k, "vessels")),
      ),
    );
    assert.ok(good!.every((w) => Math.abs(w - good![0]!) < 1e-6));
    assert.ok(other!.at(-1)! < 0.65 * other![0]!);
    assert.equal(of({ shows: "brain" }, "shortOfBlood").length, 0);
    assert.ok(of({ shows: "brain", years: 1 }, "shortOfBlood").length > 0);
    // The vein's narrowest place lies under the artery.
    const veins = (years: number): number =>
      Math.min(...loops({ shows: "eye", years }, "veins", "body").map(areaOf));
    assert.ok(veins(1) <= veins(0));
    const all = (years: number): number =>
      loops({ shows: "eye", years }, "veins", "body")
        .map(areaOf)
        .reduce((a, b) => a + b, 0);
    assert.ok(all(1) < 0.98 * all(0) && all(1) > 0.85 * all(0));
  });

  void test("no line of words touches another, and none lies on what is drawn", () => {
    for (const p of ALL) {
      const { marks } = draw(USE, p);
      const boxes = lines(H.drawPressure(build(p)))
        // The meter's words are on its screen.
        .filter(([key]) => !key.includes("/cuff/"))
        .map(([key]) => {
          const o = marks
            .filter((m) => m.key.startsWith(`n${key}/`))
            .flatMap(outlines);
          assert.ok(o.length > 0, `${said(p)}: ${key} isn't drawn`);
          return { key, x: span(o, 0), y: span(o, 1) };
        });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[0] > b.x[1] ||
              b.x[0] > a.x[1] ||
              a.y[0] > b.y[1] ||
              b.y[0] > a.y[1],
            `${said(p)}: ${a.key} on ${b.key}`,
          );
        }
      }
      const shapes = [
        ["largeArtery", "body"],
        ["smallArteries", "walls"],
        ["trace", "line"],
        ["usualTrace", "line"],
        ["heart"],
        ["coat", "body"],
        ["asItWas", "ring"],
        ["closeUp", "rim"],
        ["person", "body"],
        ["meter"],
        ["years", "line"],
        ["years", "soFar"],
        ["axis", "line"],
        ["level"],
      ].flatMap((k) => loops(p, ...k).flat());
      for (const a of boxes) {
        for (const [x, y] of shapes) {
          assert.ok(
            x < a.x[0] || x > a.x[1] || y < a.y[0] || y > a.y[1],
            `${said(p)}: ${a.key} on a shape at ${x} ${y}`,
          );
        }
      }
    }
  });

  void test("its words alarm nobody, give no number to aim for and no advice", () => {
    const all = ALL.map(written).join(" ");
    assert.doesNotMatch(
      all,
      /\bburst|rupture|bleed|die\b|dying|dead|death|danger|damage|attack|sick\b|suffer|abnormal|\bbad\b/i,
    );
    assert.doesNotMatch(all, /\d+ ?(\/|over) ?\d+|mm ?Hg/i);
    assert.doesNotMatch(
      all,
      /should|treat|medicine|drug|\bsalt|exercise|diet|doctor|must\b/i,
    );
    // What it says can happen, it doesn't say will.
    assert.match(written({ shows: "body" }), /can harm.*usually can't feel it/);
    assert.match(written({ shows: "brain", years: 1 }), /can go short/);
    assert.match(written({ shows: "kidney", years: 1 }), /some filters/);
  });
});
