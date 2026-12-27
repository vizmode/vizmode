/**
 * How fermentation works (fermentation.ts): every atom of a glucose is
 * in what is drawn at each step; the loop keeps its carriers and stops
 * when none is empty; bars are as long as their numbers; and what is
 * said beside a picture is what the picture shows.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import * as F from "../src/fermentation.ts";
import type { Vec } from "../src/geometry.ts";
import { PLACES, WHOLE, carbons } from "../src/gluconeogenesis.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Fermentation";
type Shown = Partial<F.FermentBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => F.LAST[p.shows ?? "loop"];
const steps = (shows: F.FermentView, each: number): Shown[] =>
  along(0, F.LAST[shows], F.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = F.FERMENT_VIEWS.flatMap((v) => steps(v, 1));
const ALL = F.FERMENT_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): F.FermentBuild => ({
  shows: "loop",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => F.drawFermentation(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, p).marks;
  drawn.set(name(p), had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const middles = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).map(middle);
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How near two outlines come, or none where their boxes are well apart. */
const closest = (a: readonly Vec[], b: readonly Vec[]): number => {
  const gap = ([0, 1] as const).map((d) => {
    const [p, q] = [span(a, d), span(b, d)];
    return Math.max(p[0] - q[1], q[0] - p[1], 0);
  });
  return Math.hypot(...gap) > 0.3
    ? Infinity
    : Math.min(...a.map((q) => Math.min(...b.map((v) => apart(q, v)))));
};
const texts = (all: readonly Element[], at = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    if (e.kind === "group") {
      return texts(e.children, key);
    }
    return e.kind === "text" ? [[key, String(e.text)]] : [];
  });
const written = (p: Shown, part = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(part))
    .map(([, s]) => s)
    .join(" ");
const wide = (p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), 0);
  return b - a;
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

/** How many of each atom are in a formula, "C6H12O6". */
type Atoms = Record<"C" | "H" | "O", number>;
const atomsOf = (all: readonly F.Made[]): Atoms => {
  const n: Atoms = { C: 0, H: 0, O: 0 };
  for (const { of: one, many } of all) {
    for (const [, atom, count] of one.formula.matchAll(/([CHO])(\d*)/g)) {
      n[atom as keyof Atoms] += many * Number(count === "" ? 1 : count);
    }
  }
  return n;
};
const GLUCOSE: Atoms = { C: 6, H: 12, O: 6 };
/** Hydrogens that the full carriers hold: two each. */
const HELD = 2 * WHOLE.glycolysis.net.nadh;

void suite("how fermentation works", { concurrency: false }, () => {
  void test("every atom of a glucose is there at each step of both kinds", () => {
    for (const [key, kind] of Object.entries(F.KINDS)) {
      const [glucose, split, off, end] = kind.after.map(atomsOf);
      assert.deepEqual(glucose, GLUCOSE, key);
      // Between glycolysis and the end the carriers hold four hydrogens.
      for (const n of [split!, off!]) {
        assert.deepEqual({ ...n, H: n.H + HELD }, GLUCOSE, key);
      }
      assert.deepEqual(end, GLUCOSE, key);
      for (const { of: one } of kind.after.flat()) {
        assert.equal(
          one.carbons,
          atomsOf([{ of: one, many: 1 }]).C,
          `${one.name}'s beads`,
        );
      }
    }
    assert.equal(carbons(PLACES[0]!), GLUCOSE.C);
  });

  void test("the beads drawn are those carbons, and the sums written are true", () => {
    for (const [n, p] of steps("kinds", 1).entries()) {
      const beads = (key: string, i: number, of_ = "carbons"): number =>
        middles(p, key, `stage${i}`, of_).length;
      for (const i of [0, 1, 2, 3].filter((s) => s <= n)) {
        // Carbon dioxide is drawn once, where it comes off.
        assert.equal(beads("toEthanol", i), i === 3 ? 4 : 6, `${name(p)} ${i}`);
        assert.equal(beads("toLactate", i), i === 2 ? 0 : 6, `${name(p)} ${i}`);
      }
      assert.equal(
        middles(p, "toEthanol", "gas", "carbons").length,
        n > 1 ? 2 : 0,
      );
    }
    const end = { shows: "kinds" } as const;
    assert.match(
      written(end, "toEthanol"),
      /6 carbons = 2 × 2 in ethanol \+ 2 × 1 in CO2 C6H12O6 = 2 C2H6O \+ 2 CO2/,
    );
    assert.match(
      written(end, "toLactate"),
      /6 carbons = 2 × 3 in lactate C6H12O6 = 2 C3H6O3/,
    );
    for (const kind of Object.values(F.KINDS)) {
      const [whole, sum] = kind.sum.split(" = ");
      const total = [...sum!.matchAll(/(\d) × (\d)/g)].reduce(
        (a, [, x, y]) => a + Number(x) * Number(y),
        0,
      );
      assert.equal(total, parseInt(whole!, 10), kind.sum);
    }
    assert.match(written(end), /nets 2 ATP and gets back as much NAD\+/);
    for (const p of steps("kinds", 1)) {
      for (const key of ["toEthanol", "toLactate"]) {
        const full = middles(p, key, "electrons").length / 2;
        assert.equal(full, p.step === 1 || p.step === 2 ? 2 : 0, name(p));
        assert.match(
          written(p, `${key}/carriersRound`),
          full === 2 ? /^2 NADH$/ : /^2 NAD\+$/,
        );
      }
    }
  });

  void test("the loop loses no carbon and no carrier, and stops when none is empty", () => {
    const { atp, nadh } = WHOLE.glycolysis.net;
    let before = F.counted(0);
    for (const t of along(0, 4, 400)) {
      const now = F.counted(t);
      const split = F.SUGARS - now.glucose;
      assert.equal(now.empty + now.full, F.CARRIERS, `at ${t}`);
      assert.equal(now.pyruvate + now.lactate, 2 * split, `at ${t}`);
      assert.equal(now.atp, atp * split, `at ${t}`);
      assert.ok(now.atp >= before.atp && now.lactate >= before.lactate);
      if (split > F.SUGARS - before.glucose) {
        assert.ok(before.empty + before.full - now.full >= 0);
        assert.ok(before.full <= F.CARRIERS - nadh, `at ${t}: no room`);
      }
      before = now;
    }
    const whole = [0, 1, 2, 3, 4].map((t) => F.counted(t));
    assert.deepEqual(
      whole.map((w) => [w.glucose, w.pyruvate, w.lactate, w.atp, w.empty]),
      [
        [3, 0, 0, 0, 4],
        [2, 2, 0, 2, 2],
        [1, 4, 0, 4, 0],
        [1, 0, 4, 4, 4],
        [0, 2, 4, 6, 2],
      ],
    );
    // Without fermentation, the third glucose waits however long.
    for (const t of along(2, 2.3, 30)) {
      assert.equal(F.counted(t).atp, 4);
    }
  });

  void test("what is counted in the loop is what is drawn", () => {
    for (const p of steps("loop", 10)) {
      const now = F.counted(p.step!);
      const beads = (k: string): number => middles(p, k, "carbons").length;
      assert.equal(beads("glucose"), 6 * now.glucose, name(p));
      assert.equal(beads("pyruvate"), 3 * now.pyruvate, name(p));
      assert.equal(beads("lactate"), 3 * now.lactate, name(p));
      assert.equal(middles(p, "atpMade", "coins").length, now.atp, name(p));
      assert.equal(middles(p, "carriers", "disc").length, F.CARRIERS);
      assert.match(written(p, "empty0"), new RegExp(`: ${now.empty}$`));
      assert.match(written(p, "full0"), new RegExp(`: ${now.full}$`));
      assert.equal(written(p, "atpCount"), String(now.atp));
      const stopped = /stopped/.test(written(p));
      assert.ok(!stopped || (now.empty === 0 && now.glucose > 0), name(p));
      if (p.step === Math.round(p.step!)) {
        assert.equal(stopped, p.step === 2, name(p));
      }
      // No two molecules cross on their way.
      const chains = ["glucose", "pyruvate", "lactate"].flatMap((k) =>
        middles(p, k, "carbons"),
      );
      for (const [i, a] of chains.entries()) {
        for (const b of chains.slice(0, i)) {
          assert.ok(apart(a, b) > 0.15, `${name(p)}: two carbons meet`);
        }
      }
      const all = middles(p, "carriers", "disc");
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(0, i)) {
          assert.ok(apart(a, b) > 0.42, `${name(p)}: two carriers touch`);
        }
      }
    }
    for (const p of steps("loop", 1)) {
      const full = middles(p, "carriers", "electrons").length / 2;
      assert.equal(full, F.counted(p.step!).full, name(p));
    }
  });

  void test("each bar is as long as its number, and the one with no number says so", () => {
    const p = { shows: "beside" } as const;
    const [small, big] = ["noChain", "withOxygen"].map((k) =>
      wide(p, k, "bar"),
    );
    assert.equal(F.YIELD.fermentation, WHOLE.glycolysis.net.atp);
    assert.ok(near(small! / big!, F.YIELD.fermentation / F.YIELD.oxygen));
    assert.ok(near(big! / wide(p, "mostBar"), F.YIELD.oxygen / F.YIELD.most));
    assert.match(written(p, "noChain"), /^Fermentation: no chain .*2 ATP/);
    assert.match(written(p, "withOxygen"), /about 30 ATP.*about 33.*about 18/);
    assert.match(
      written(p, "otherTaker"),
      /less than with oxygen: no one number/,
    );
    assert.ok(wide(p, "otherTaker", "between") < big!);
    // Only the other two have a chain in a membrane.
    assert.equal(shapes(p, "noChain", "links").length, 0);
    for (const k of ["withOxygen", "otherTaker"]) {
      assert.equal(shapes(p, k, "links").length, 3, k);
    }
    assert.match(written(p, "withOxygen"), /\boxygen\b/);
    assert.match(written(p, "otherTaker"), /such as nitrate/);
  });

  void test("a color is explained while it is there, and only then", () => {
    const says = (p: Shown): string => written(p, "/colors/");
    for (const p of steps("dough", 10)) {
      const [gas, ethanol] = ["gas", "drivenOff"].map(
        (k) => middles(p, k).length > 0,
      );
      assert.equal(/carbon dioxide/.test(says(p)), gas, name(p));
      assert.equal(/alcohol/.test(says(p)), ethanol, name(p));
      assert.equal(/dead/.test(says(p)), /bread/.test(written(p, "tinSays")));
    }
    for (const p of steps("jar", 10)) {
      const acid = middles(p, "sourness").length > 0;
      assert.equal(/lactic acid$/.test(says(p)), acid, name(p));
    }
    for (const p of steps("oxygen", 10)) {
      const plenty = written(p, "plentySugar");
      assert.equal(
        /later/.test(plenty),
        /respires the ethanol/.test(plenty),
        name(p),
      );
    }
  });

  void test("bubbles swell and never touch, the dough rises, and a little alcohol is left", () => {
    let top = -Infinity;
    for (const p of steps("dough", 5)) {
      const bubbles = shapes(p, "bubbles", "air");
      assert.equal(bubbles.length, F.BUBBLES.length, name(p));
      const yeasts = [
        ...shapes(p, "yeasts", "bodyCells"),
        ...shapes(p, "yeasts", "budCells"),
      ];
      const gas = middles(p, "gas");
      const drops = middles(p, "drivenOff");
      const pane = shapes(p, "inDough", "ground")[0]!;
      for (const [i, a] of bubbles.entries()) {
        for (const b of [...bubbles.slice(0, i), ...yeasts]) {
          assert.ok(closest(a, b) > 0.02, `${name(p)}: bubble ${i} touches`);
        }
        for (const d of [...drops, ...gas]) {
          assert.ok(!insidePolygon(a, d), `${name(p)}: a dot in a bubble`);
        }
        assert.ok(a.every((q) => insidePolygon(pane, q)));
      }
      for (const d of drops) {
        assert.ok(insidePolygon(pane, d));
        assert.ok(!yeasts.some((y) => insidePolygon(y, d)));
        assert.ok(
          gas.every((g) => apart(g, d) > 0.12),
          `${name(p)}: dots`,
        );
      }
      const [, high] = span(shapes(p, "loaf", "body").flat(), 1);
      assert.ok(high >= top - 1e-6, `${name(p)}: it sinks`);
      top = high;
    }
    const at = (step: number): number =>
      middles({ shows: "dough", step }, "drivenOff").length;
    assert.equal(at(0), 0);
    assert.ok(at(1) > 0 && at(2) > at(1));
    assert.equal(at(3), F.LEFT_IN);
    assert.match(written({ shows: "dough" }), /A little alcohol is left/);
  });

  void test("the makers of acid go from few to most, and the others never all go", () => {
    const at = (step: number) => {
      const p = { shows: "jar", step } as const;
      return {
        makers: middles(p, "makers", "cells").length / 2,
        others: middles(p, "others", "body").length,
        acid: middles(p, "sourness").length,
      };
    };
    const [first, on, end] = [0, 1, 2].map(at);
    assert.ok(first!.makers < first!.others / 2 && first!.acid === 0);
    assert.ok(on!.makers > first!.makers && on!.acid > 0);
    assert.ok(end!.makers > 5 * end!.others && end!.acid > on!.acid);
    assert.equal(end!.makers, F.MAKERS.length);
    assert.equal(end!.others, F.HELD_ON);
    assert.match(
      written({ shows: "jar" }),
      /tough strains could still be found/,
    );
    for (const p of steps("jar", 1)) {
      const all = [
        ...shapes(p, "makers", "cells"),
        ...shapes(p, "others", "body"),
        ...shapes(p, "sourness"),
      ];
      const pane = shapes(p, "inJar", "ground")[0]!;
      const half = middles(p, "makers", "cells").length;
      for (const [i, a] of all.entries()) {
        assert.ok(a.every((q) => insidePolygon(pane, q)));
        for (const [j, b] of all.slice(0, i).entries()) {
          // The two halves of a pair do touch.
          if (i < half && j === i - 1 && i % 2 === 1) {
            continue;
          }
          assert.ok(closest(a, b) > 0.015, `${name(p)}: ${i} touches ${j}`);
        }
      }
    }
  });

  void test("lactate leaves the muscle, and the run that raised it left no one sore", () => {
    const inBlood = (step: number): number => {
      const p = { shows: "muscle", step } as const;
      const [low, high] = span(shapes(p, "bloodstream", "body").flat(), 1);
      return middles(p, "lactates").filter((q) => q[1] > low && q[1] < high)
        .length;
    };
    assert.equal(inBlood(0), 0);
    assert.ok(inBlood(0.6) > 0 && inBlood(1) > inBlood(0.6));
    assert.deepEqual(
      F.RUNS.map(({ key, acid, sore }) => [key, acid, sore]),
      [
        ["level", true, false],
        ["downhill", false, true],
      ],
    );
    const p = { shows: "muscle" } as const;
    assert.match(written(p, "/level/"), /blood\? yes sore .* no$/);
    assert.match(written(p, "/downhill/"), /blood\? no sore .* yes$/);
    assert.match(written(p, "cause"), /isn't settled/);
    // The one downhill runs down, and the other is level.
    const drop = (k: string): number => {
      const [a, b] = span(shapes(p, k, "ground").flat(), 1);
      return b - a;
    };
    assert.ok(drop("level") < 0.15 && drop("downhill") > 0.9);
    // As a muscle makes it, no carbon goes either.
    const made = { shows: "muscle", step: 0 } as const;
    assert.equal(middles(made, "made", "carbons").length, 3 * GLUCOSE.C);
  });

  void test("yeast makes ethanol only with plenty, and burns it once the sugar is gone", () => {
    for (const step of [1, 2]) {
      const p = { shows: "oxygen", step } as const;
      for (const k of ["littleSugar", "plentySugar"]) {
        assert.equal(middles(p, k, "air").length, 6, `${k}: oxygen`);
      }
      assert.equal(middles(p, "littleSugar", "spirit").length, 0);
    }
    const plenty = (step: number, k: string): number =>
      middles({ shows: "oxygen", step }, "plentySugar", k).length;
    const little = middles(
      { shows: "oxygen", step: 1 },
      "littleSugar",
      "sugar",
    );
    assert.ok(plenty(1, "sugar") > 5 * little.length);
    assert.equal(plenty(2, "sugar"), 0);
    assert.ok(
      plenty(2, "spirit") > 0 && plenty(2, "spirit") < plenty(1, "spirit"),
    );
    assert.match(written({ shows: "oxygen", step: 1 }), /is debated/);
    assert.match(written({ shows: "oxygen", step: 2 }), /later: no sugar left/);
  });

  void test("it hedges where its sources do, and gives no recipe and no claim of health", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.match(all, /still debated/);
    assert.match(all, /a sketch, not a count/);
    assert.doesNotMatch(
      all,
      /good for|healthier|immune|probiotic|brew|wine|beer|degrees|teaspoon|cup of/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of F.FERMENT_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, F.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = F.FERMENT_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(F.fermentAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = closest([at], shapes(p, part).flat());
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or what it is beside, at any whole step", () => {
    const LOOSE = [
      "carbons",
      "coins",
      "disc",
      "ring0",
      "ring1",
      "ring2",
      "ring3",
      "line",
      "across",
      "track",
      "bar",
      "mostBar",
      "taker",
      "links",
      "shoe",
      "dots",
      "spirit",
      "lid",
      "curls",
    ];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = LOOSE.flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, points: s })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          // Two labels side by side are read as one if they are close.
          assert.ok(
            a.x[1] + 0.13 < b.x[0] ||
              b.x[1] + 0.13 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A slanted or curved line has room within its own box.
          assert.ok(
            !over ||
              (["track", "line", "shoe"].includes(key) &&
                !points.some(
                  (q) =>
                    q[0] > a.x[0] &&
                    q[0] < a.x[1] &&
                    q[1] > a.y[0] &&
                    q[1] < a.y[1],
                )),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of F.FERMENT_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = F.Fermentation.absent!(
        F.Fermentation.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(loop|kinds|beside|dough|jar|muscle|oxygen)"/.exec(
          how,
        )![1] as F.FermentView;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(
            els({ shows, ...(n === undefined ? {} : { step: Number(n) }) }),
          ).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
