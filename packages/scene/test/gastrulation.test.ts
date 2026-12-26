/**
 * Gastrulation (gastrulation.ts): no cell is made, lost or jumps; the disc
 * from above and the cut are the same cells; they go in at the streak and
 * nowhere else, the endoderm's first; three layers come of it; and it says
 * what is known in people and what from animals.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import * as G from "../src/gastrulation.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Gastrulation";
type Shown = Partial<G.GastrulationBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const STEPS = along(0, G.LAST_STEP, 80);
const ALL: readonly Shown[] = [
  ...STEPS.map((step): Shown => ({ step })),
  ...along(0, G.LAST_LAYER, 12).map((layer): Shown => ({
    shows: "body",
    layer,
  })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.GastrulationBuild => ({
  shows: "disc",
  step: G.LAST_STEP,
  layer: 0,
  outline: undefined,
  ...p,
});
const els = (p: Shown): Element[] => G.drawGastrulation(build(p));
/** Each state is drawn once, and asked about many times. */
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const key = said(p);
  const had = drawn.get(key) ?? draw(USE, p).marks;
  drawn.set(key, had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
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
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
/** How far out from the middle, 1 at the disc's edge. */
const outBy = (c: G.Cell): number => Math.abs(c.at[0]) / G.edgeAt(c.at[1]);

void suite("gastrulation", () => {
  void test("no cell is made and none is lost, and none jumps", () => {
    const fine = along(0, G.LAST_STEP, 800);
    let before = G.cellsAt(0);
    const ids = before.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const step of fine.slice(1)) {
      const now = G.cellsAt(step);
      assert.deepEqual(
        now.map((c) => c.id),
        ids,
      );
      for (const [i, c] of now.entries()) {
        const was = before[i]!;
        const far = Math.hypot(c.at[0] - was.at[0], c.at[1] - was.at[1]);
        assert.ok(far < 0.03, `${c.id} at ${step} moves ${far}`);
        assert.ok(Math.abs(c.up - was.up) < 0.04, `${c.id} at ${step} falls`);
        assert.ok(Math.abs(c.wide - was.wide) < 0.03, `${c.id} at ${step}`);
        assert.equal(c.fate, was.fate);
        assert.equal(c.side, was.side);
      }
      before = now;
    }
  });

  void test("the cut is the rows its line goes through, at every step, and both views draw one state", () => {
    const low = G.CUT_Y - (1.5 * 2 * G.LONG) / G.ROWS;
    const high = G.CUT_Y + (1.5 * 2 * G.LONG) / G.ROWS;
    const first = G.inCut(G.cellsAt(0)).map((c) => c.id);
    for (const step of STEPS) {
      const cells = G.cellsAt(step);
      const own = G.inCut(cells);
      assert.deepEqual(
        own.map((c) => c.id),
        first,
      );
      // Those within the disc and between its lines are those of the cut.
      assert.deepEqual(
        cells
          .filter((c) => c.at[1] > low && c.at[1] < high && outBy(c) <= 1)
          .map((c) => c.id),
        own.filter((c) => outBy(c) <= 1).map((c) => c.id),
        `${step}`,
      );
      for (const c of own) {
        const drawnAt = middle(shapes({ step }, "cut", c.id).flat());
        const at = G.onCut(c, step);
        assert.ok(Math.abs(drawnAt[0] - at[0]) < 0.02, `${step} ${c.id}`);
        assert.ok(Math.abs(drawnAt[1] - at[1]) < 0.12, `${step} ${c.id}`);
        assert.ok(
          Math.abs((at[0] - G.SIDE.x) / G.SIDE.k - c.side * outBy(c)) < 1e-9,
        );
      }
      // Each number is on its cell, in both views, on the cut's own line
      // from above, and clear of the others.
      const across: number[] = [];
      for (const f of G.FOLLOWED) {
        const c = own.find((q) => q.id === f.id)!;
        assert.equal(c.fate, f.fate);
        assert.ok(Math.abs(c.at[1] - G.CUT_Y) < 1e-9, `${step} ${f.key}`);
        for (const x of across) {
          assert.ok(Math.abs(G.fromAbove(c.at)[0] - x) > 0.36, `${step}`);
        }
        across.push(G.fromAbove(c.at)[0]);
        for (const [view, at] of [
          ["above", G.fromAbove(c.at)],
          ["inTheCut", G.onCut(c, step)],
        ] as const) {
          const tag = middle(shapes({ step }, f.key, view, "dot").flat());
          assert.ok(Math.hypot(tag[0] - at[0], tag[1] - at[1]) < 1e-3);
        }
      }
    }
    // From above, as many are drawn as there are.
    for (const step of [0, 1, 2, 3, 4]) {
      const cells = G.cellsAt(step);
      const n = (key: string): number =>
        shapes({ step }, "fromAbove", key).length;
      const top = cells.filter((c) => c.inward === 0).length;
      const count = n("lowerLayer") + n("endoderm") + n("mesoderm");
      assert.equal(count, cells.length - top, `${step}`);
    }
  });

  void test("the top layer stays whole: its cells fill it, side by side, however many have gone in", () => {
    for (const step of STEPS) {
      const own = G.inCut(G.cellsAt(step)).filter(
        (c) => c.side === 1 && c.inward === 0 && c.fate !== "lowerLayer",
      );
      const across = own.reduce((a, c) => a + c.wide, 0);
      const widest = Math.max(...own.map((c) => c.wide));
      assert.ok(Math.abs(across - 1) <= widest + 1e-9, `${step}: ${across}`);
      const sorted = [...own].sort((a, b) => outBy(a) - outBy(b));
      for (const [i, c] of sorted.slice(1).entries()) {
        const last = sorted[i]!;
        const gap = outBy(c) - outBy(last) - (c.wide + last.wide) / 2;
        assert.ok(Math.abs(gap) < 1e-9, `${step}: ${gap}`);
      }
    }
  });

  void test("cells go in at the streak and nowhere else, the endoderm's before the mesoderm's", () => {
    const left = new Map<string, number>();
    let before = G.cellsAt(0);
    for (const step of along(0, G.LAST_STEP, 400).slice(1)) {
      const now = G.cellsAt(step);
      const tip = -G.LONG + 2 * G.LONG * (G.streakAt(step) / 8);
      for (const [i, c] of now.entries()) {
        const was = before[i]!;
        // Down, and never back up.
        assert.ok(c.up <= was.up + 1e-9, `${c.id} rises at ${step}`);
        if (was.inward === 0 && c.inward > 0) {
          left.set(c.id, step);
          // The cell next to the middle, whichever it is by then.
          assert.ok(outBy(was) <= was.wide, `${c.id} goes in ${outBy(c)} out`);
          assert.ok(c.at[1] <= tip, `${c.id} goes in before the streak`);
        }
        // Those that stay move to the middle, or keep their place.
        if (c.fate === "ectoderm") {
          assert.ok(outBy(c) <= outBy(was) + 1e-9, `${c.id} at ${step}`);
        }
      }
      before = now;
    }
    const when = (fate: G.Fate): number[] =>
      G.inCut(before)
        .filter((c) => c.fate === fate)
        .map((c) => left.get(c.id) ?? Infinity);
    assert.ok(Math.max(...when("endoderm")) < Math.min(...when("mesoderm")));
    assert.ok(when("mesoderm").every(Number.isFinite));
    assert.ok(when("ectoderm").every((t) => t === Infinity));
    for (const c of before) {
      assert.equal(
        left.has(c.id),
        c.fate === "endoderm" || c.fate === "mesoderm",
        c.id,
      );
    }
  });

  void test("three layers come of it, one over another and each right across, the first lower layer outside", () => {
    const cells = G.cellsAt(G.LAST_STEP);
    const own = G.inCut(cells);
    const of_ = (fate: G.Fate) => own.filter((c) => c.fate === fate);
    const heights = (fate: G.Fate): [number, number] =>
      span(
        of_(fate).flatMap((c) => shapes({}, "cut", c.id).flat()),
        1,
      );
    assert.ok(heights("ectoderm")[0] > heights("mesoderm")[1]);
    assert.ok(heights("mesoderm")[0] > heights("endoderm")[1]);
    for (const fate of ["ectoderm", "mesoderm", "endoderm"] as const) {
      const out = of_(fate).map(outBy);
      assert.ok(Math.min(...out) < 0.12 && Math.max(...out) > 0.88, fate);
      // And toward the head as far as the tail.
      const y = cells.filter((c) => c.fate === fate).map((c) => c.at[1]);
      assert.ok(Math.max(...y) > 0.85 * G.LONG, fate);
      assert.ok(Math.min(...y) < -0.85 * G.LONG, fate);
    }
    for (const c of cells.filter((q) => q.fate === "lowerLayer")) {
      assert.ok(Math.hypot(c.at[0], c.at[1] / G.LONG) >= 1 - 0.02, c.id);
    }
    // Two layers to begin with, and only the top one makes the three.
    const start = G.cellsAt(0);
    assert.ok(start.every((c) => c.up === (c.fate === "lowerLayer" ? 0 : 1)));
  });

  void test("the words say what is drawn, and what is known in people and from animals", () => {
    for (const step of STEPS) {
      const words = written({ step });
      assert.match(words, /In people, in the third week after fertilization/);
      assert.match(words, /known mostly from chick and mouse embryos/);
      assert.match(words, /Cells also divide all the while, which isn't drawn/);
      assert.equal(
        /mesoderm: went in later/.test(words),
        step >= 2.5,
        `${step}`,
      );
      // A layer is named once a cell of it is on its way.
      const going = (fate: G.Fate): boolean =>
        G.cellsAt(step).some((c) => c.fate === fate && c.inward > 0);
      if (/endoderm: went in first/.test(words)) {
        assert.ok(going("endoderm"));
      }
      if (/mesoderm: went in later/.test(words)) {
        assert.ok(going("mesoderm"));
      }
    }
    const body = written({ shows: "body" });
    assert.match(body, /Brain and skin come from one layer/);
    assert.match(body, /there are exceptions/);
    const made = (key: string): string =>
      G.MAKES.find((m) => m.key === key)!.lines.join(" ");
    assert.match(made("ectoderm"), /skin.*brain/);
    assert.match(made("mesoderm"), /muscle around the gut/);
    assert.match(made("endoderm"), /lining of the gut/);
    // Each thing named in the body is drawn in its own layer.
    for (const [key, layer] of [
      ["skin", "ectoderm"],
      ["cord", "ectoderm"],
      ["muscle", "mesoderm"],
      ["gutMuscle", "mesoderm"],
      ["gutLining", "endoderm"],
    ] as const) {
      assert.equal(of({ shows: "body" }, layer, key).length, 1, key);
    }
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\byou\b.*\bpregnan|baby|mother|abnormal|defect|ethic|law\b|\blife\b/i,
        said(p),
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = G.GASTRULATION_BOUNDS;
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
      for (const [part, at] of Object.entries(
        G.gastrulationAnchors(build(p)),
      )) {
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

  void test("no word touches another, and none lies on a cell but a number", () => {
    for (const p of ALL) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1), ps };
      });
      const cells = ["lowerLayer", "cells"].flatMap((k) =>
        of(p, k).flatMap((m) => outlines(m).map((o) => middle([...o]))),
      );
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
        if (!a.key.endsWith("/number")) {
          assert.ok(
            !cells.some(
              ([x, y]) =>
                x > a.x[0] - 0.06 &&
                x < a.x[1] + 0.06 &&
                y > a.y[0] - 0.06 &&
                y < a.y[1] + 0.06,
            ),
            `${said(p)}: ${a.key} lies on a cell`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [key, most] of [
      ["step", G.LAST_STEP],
      ["layer", G.LAST_LAYER],
    ] as const) {
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const here = drawnKeys(els(p));
      const absent = G.Gastrulation.absent!(
        G.Gastrulation.props.parse(p),
        {} as never,
      );
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"shows": "([a-z]+)"/.exec(why)?.[1];
        assert.ok(
          ALL.filter((q) => (q.shows ?? "disc") === shows).some((q) =>
            drawnKeys(els(q)).has(part),
          ),
          `${part}: ${why}`,
        );
      }
    }
  });
});
