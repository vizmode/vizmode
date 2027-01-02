/**
 * Chemical reactions, acids and bases (reactions.ts), read back from the
 * drawing: no reaction makes or loses an atom, at any moment; the arrows
 * are as long as their energies; the hill is as high as it says; the
 * model's words are what the model does; each thing stands at its own pH;
 * and the warnings name no product and no amount.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as R from "../src/reactions.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "Reactions";
type Shown = Partial<R.ReactionsBuild>;
const steps = (shows: R.ReactionView, each: number): Shown[] =>
  Array.from({ length: R.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  R.drawReactions({ shows: "burn", step: 0, ...p });
const marks = (p: Shown): readonly Mark[] => draw(USE, { ...p }).marks;
const within = (p: Shown, ...keys: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const own = m.key.split("/");
    return keys.every((k) => own.includes(k));
  });
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => [
  Math.min(...ps.map((q) => q[d])),
  Math.max(...ps.map((q) => q[d])),
];
const long = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const points = (all: readonly Mark[]): Vec[] =>
  all.flatMap((m) => outlines(m).flatMap((o) => [...o]));
const texts = (all: readonly Element[]): string[] =>
  all.flatMap((e) =>
    e.kind === "group"
      ? texts(e.children)
      : e.kind === "text"
        ? [String(e.text)]
        : [],
  );
const written = (p: Shown): string => texts(els(p)).join(" ");
const near = (a: number, b: number, by: number): boolean =>
  Math.abs(a - b) <= by;
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

void suite(
  "chemical reactions, acids and bases",
  { concurrency: false },
  () => {
    void test("no reaction makes or loses an atom, at any moment, and each is counted as its equation has it", () => {
      for (const [shows, key, all, count] of [
        ["burn", "sameAtoms", R.BURNS, { carbon: 1, hydrogen: 4, oxygen: 4 }],
        // 4 Fe + 3 O2 + 6 H2O, and 2 Fe2O3 with 3 H2O each.
        ["rust", "rustAtoms", R.RUSTS, { iron: 4, oxygen: 12, hydrogen: 12 }],
        // NaHCO3 + CH3COOH, and NaCH3COO + H2O + CO2.
        [
          "fizz",
          "fizzAtoms",
          R.FIZZES,
          { carbon: 3, hydrogen: 5, oxygen: 5, sodium: 1 },
        ],
      ] as const) {
        assert.deepEqual(R.countOf(all), count, shows);
        for (const p of steps(shows, 4)) {
          const drawn: Record<string, number> = {};
          for (const m of within(p, key)) {
            const kind = /([a-z]+)\d+$/.exec(m.key)![1]!;
            drawn[kind] = (drawn[kind] ?? 0) + 1;
          }
          assert.deepEqual(drawn, count, name(p));
        }
      }
    });

    void test("what comes out of the flame is one carbon dioxide and two waters, and of the glass one of each", () => {
      for (const [all, step, k, waters] of [
        [R.BURNS, 2, 1.05, 2],
        [R.BURNS, 3, 1.3, 2],
        [R.FIZZES, 2, 1, 1],
      ] as const) {
        const at = (kind: string): Vec[] =>
          all.filter((a) => a.kind === kind).map((a) => a.at[step]!);
        const o = at("oxygen");
        const h = at("hydrogen");
        const wet = o.filter(
          (q) =>
            h.filter((p) => near(apart(p, q), 0.38 * k, 0.01)).length === 2,
        );
        assert.equal(wet.length, waters, `step ${step}`);
        const gas = at("carbon").filter(
          (c) => o.filter((q) => near(apart(c, q), 0.5 * k, 0.01)).length === 2,
        );
        assert.equal(gas.length, 1, `step ${step}`);
        for (const q of wet) {
          const [a, b] = h
            .filter((p) => near(apart(p, q), 0.38 * k, 0.01))
            .map((p) => Math.atan2(p[1] - q[1], p[0] - q[0]));
          const between = Math.abs(a! - b!) * (180 / Math.PI);
          assert.ok(near(Math.min(between, 360 - between), 104.5, 0.1));
        }
      }
    });

    void test("the energies are from their sources, and the arrows are to one scale", () => {
      const { burning, splitting } = R.ENERGY;
      // Purdue has burning methane give off 802.4, worked out another way.
      assert.ok(near(burning.made - burning.broken, 802.4, 2));
      // Splitting two waters takes what making them from the elements gives.
      assert.ok(near(splitting.broken - splitting.made, 2 * 241.826, 0.01));
      assert.ok(near(R.NEUTRAL_HEAT, -55.8, 0.05));
      assert.ok(R.FIZZ_HEAT > 0, "it takes heat in");
      for (const [step, e] of [
        [2, burning],
        [3, splitting],
      ] as const) {
        const p = { shows: "energy", step } as const;
        const up = long(points(within(p, "bondsBroken", "up")), 1);
        const down = long(points(within(p, "bondsMade", "down")), 1);
        const net = long(points(within(p, "leftOver", "net")), 1);
        assert.ok(near(up / down, e.broken / e.made, 0.005), name(p));
        assert.ok(
          near(net / down, Math.abs(e.made - e.broken) / e.made, 0.005),
          name(p),
        );
      }
      assert.match(
        written({ shows: "energy", step: 2 }),
        /2,660.*3,460.*800 left/,
      );
      assert.match(
        written({ shows: "energy", step: 3 }),
        /1,850.*1,370.*480 short/,
      );
    });

    void test("each hill is as high as it is said to be, they all end at one place, and a lower one lets more over", () => {
      let over = -1;
      for (const [step, top] of [
        [1, 75],
        [2, 49],
        [3, 8],
      ] as const) {
        assert.equal(R.hillAt(step), top);
        const all = Array.from({ length: 401 }, (_, i) =>
          R.heightAt(i / 400, top),
        );
        assert.ok(near(Math.max(...all), top, 1e-3));
        assert.equal(all[0], 0);
        assert.equal(all.at(-1), -98);
        const n = R.CROWD.filter((e) => e > top).length;
        assert.ok(n > over);
        over = n;
        assert.equal(within({ shows: "hill", step }, "can").length, n);
      }
      assert.ok(over > R.CROWD.length / 2, "most can get over the last");
    });

    void test("the model does what its words say: warmer and more crowded meet more often, and more come to something", () => {
      const [plain, warm, full] = R.SPEEDS.map((s) => R.runOf(s.each, s.pace));
      assert.ok(warm!.met > plain!.met && warm!.through > plain!.through);
      assert.ok(full!.met > 2 * plain!.met && full!.through > plain!.through);
      // Warmer, a larger share of the meetings is hard enough.
      assert.ok(warm!.through / warm!.met > plain!.through / plain!.met);
      for (const [step, run] of [plain, warm, full].entries()) {
        const p = { shows: "speed", step } as const;
        assert.equal(within(p, "joined").length, 2 * run!.through, name(p));
        assert.match(
          written(p),
          new RegExp(`${run!.through} of ${run!.met}`),
          name(p),
        );
        for (const k of ["blueOnes", "orangeOnes"]) {
          assert.equal(
            within(p, k).length,
            R.SPEEDS[step]!.each - run!.through,
            `${name(p)} ${k}`,
          );
        }
      }
      assert.equal(R.edgeOf(8), 28);
      assert.equal(R.edgeOf(2), 64);
      const cut = { shows: "speed", step: 3 } as const;
      assert.equal(within(cut, "wholeOut").length, 28);
      assert.equal(within(cut, "wholeIn").length, 36);
      assert.equal(within(cut, "cutOut").length, 64);
    });

    void test("an acid brings as much H+ as a base brings OH−, and together they are all water", () => {
      const n = (step: number, ...keys: string[]): number =>
        within({ shows: "acids", step }, ...keys).length;
      assert.equal(n(1, "hydrogenIons"), 9);
      assert.equal(n(1, "hydroxideO"), 0);
      assert.equal(n(2, "hydrogenIons"), 9);
      assert.equal(n(2, "hydroxideO"), 9);
      assert.equal(n(2, "chloride"), n(2, "sodium"));
      for (const k of ["hydrogenIons", "hydroxideO", "hydroxideH"]) {
        assert.equal(n(3, k), 9, k);
      }
      assert.equal(n(3, "plusSigns") + n(3, "minusSigns"), 0);
    });

    void test("each thing stands at its own pH, and each step on the scale is ten times the last", () => {
      const p = { shows: "scale", step: 0 } as const;
      const [a, b] = span(
        within(p, "scaleBar", "ticks").flatMap((m) =>
          outlines(m).flatMap((o) => [...o]),
        ),
        0,
      );
      for (const [what, pH] of R.ON_SCALE) {
        const [x0, x1] = span(points(within(p, `${what}Line`)), 0);
        assert.ok(
          near((((x0 + x1) / 2 - a) / (b - a)) * 14, pH, 0.03),
          `${what} at ${pH}`,
        );
      }
      for (const [pH, n] of [
        [7, 1],
        [6, 10],
        [5, 100],
        [4, 1000],
      ] as const) {
        const dots = within({ shows: "scale", step: 1 }, `of${pH}`).flatMap(
          (m) => outlines(m),
        );
        assert.equal(dots.length, n, `pH ${pH}`);
      }
    });

    void test("both ways go on at once, and are even in the end", () => {
      const start = R.bothAt(0);
      assert.deepEqual([start.joined, start.joins, start.parts], [0, 10, 0]);
      const end = R.bothAt(1);
      assert.ok(near(end.joins, end.parts, 1e-9) && end.joins > 1);
      assert.ok(near(end.joined, 20, 1e-9));
      const p = { shows: "bothWays", step: 1 } as const;
      const halos = within(p, "nowJoined", "halo").length;
      assert.equal(halos, 20);
    });

    void test("the warnings say what to do, and no view names what forms when cleaners are mixed, or any amount", () => {
      const all = R.REACTION_VIEWS.flatMap((v) => steps(v, 1)).map(written);
      for (const s of all) {
        assert.doesNotMatch(s, /chlorine|chloramine|toxic gas called/i);
        assert.doesNotMatch(
          s,
          /\b(cups?|spoons?|tablespoons?|milliliters?|ml)\b/i,
        );
      }
      const s = written({ shows: "safety" });
      for (const needed of [
        /Never mix bleach/,
        /acid/,
        /ammonia/,
        /at least 15 minutes/,
        /medical help right away/,
        /Don't try to neutralize it/,
        /fresh air/,
        /1-800-222-1222/,
      ]) {
        assert.match(s, needed);
      }
      assert.match(
        written({ shows: "scale", step: 2 }),
        /strong base.*burns skin and eyes as a strong acid does/,
      );
      assert.match(written({ shows: "speed", step: 0 }), /only a model/);
      assert.match(written({ shows: "bothWays", step: 1 }), /It is a model/);
      assert.match(written({ shows: "hill", step: 0 }), /isn't drawn to scale/);
    });

    void test("nothing runs past the edge, and no words lie on others", () => {
      for (const v of R.REACTION_VIEWS) {
        for (const p of steps(v, 4)) {
          assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
        }
      }
    });

    void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
      for (const shows of R.REACTION_VIEWS) {
        for (const n of [-0.1, R.LAST[shows] + 0.1]) {
          const [why = ""] = issues(draw(USE, { shows, step: n }));
          assert.match(why, /prop "step"/);
          assert.ok(why.includes(`not ${n}`), why);
        }
        for (const p of steps(shows, 1)) {
          const here = drawnKeys(els(p));
          const absent = R.Reactions.absent!(
            R.Reactions.props.parse(p),
            {} as never,
          );
          for (const [part, how] of Object.entries(absent)) {
            assert.ok(!here.has(part), `${name(p)} ${part}`);
            const view = /"shows": "(\w+)"/.exec(how)![1] as R.ReactionView;
            const n = Number(/at step (\d)/.exec(how)![1]);
            assert.ok(
              drawnKeys(els({ shows: view, step: n })).has(part),
              `${part}: ${how}`,
            );
          }
        }
      }
    });
  },
);
