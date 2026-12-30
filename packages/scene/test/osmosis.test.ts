/**
 * Osmosis (src/osmosis.ts, src/osmosis-tank.ts): the molecules cross only
 * at a pore and by chance, what can't cross never does, and they come to
 * rest where the law of osmotic pressure says; every count, level and line
 * is what the drawn molecules are; the cells are Cell's; and the words say
 * nothing pulls.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as T from "../src/osmosis-tank.ts";
import * as O from "../src/osmosis.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "Osmosis";
type At = readonly [O.OsmosisView, number, number?];
const propsOf = ([shows, step, time]: At): Record<string, unknown> => ({
  shows,
  step,
  ...(time === undefined ? {} : { time }),
});
const every = (per: number): At[] =>
  O.OSMOSIS_VIEWS.flatMap((shows) =>
    counts(O.LAST[shows], per).map((step): At => [shows, step]),
  );
const TIMES = [0, 1, 13.37, 28, 50, 71.9, 88, 100];
const PLAYED: At[] = O.PLAYED.flatMap((shows) =>
  counts(O.LAST[shows]).flatMap((step) =>
    TIMES.map((time): At => [shows, step, time]),
  ),
);
const frameAt = (at: At): ReturnType<typeof draw> => draw(USE, propsOf(at));
const elsAt = ([shows, step, time]: At): Element[] =>
  O.drawOsmosis({ shows, step, time: time ?? 100 });
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const l of ls) {
    for (const p of l) {
      low = Math.min(low, p[d]);
      high = Math.max(high, p[d]);
    }
  }
  return [low, high];
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by: number): boolean =>
  Math.abs(a - b) <= by;
const VESSELS = {
  PLAIN: O.PLAIN,
  SUGAR: O.SUGAR,
  RISING: O.RISING,
  PRESSED: O.PRESSED,
  SPREADING: O.SPREADING,
  HELD: O.HELD,
} as const;

/** Each vessel, where it is drawn and the group it is in. */
const WHERE: readonly (readonly [
  (typeof O)["PLAIN"],
  O.OsmosisView,
  number,
  string,
])[] = [
  [O.PLAIN, "crossing", 0, "waterAlone"],
  [O.SUGAR, "crossing", 1, "withSugar"],
  [O.RISING, "balance", 1, "rising"],
  [O.PRESSED, "balance", 3, "pressed"],
  [O.SPREADING, "beside", 0, "wideTank"],
  [O.HELD, "beside", 0, "narrowTank"],
];

const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text" || e.kind === "math"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );

void suite("osmosis", () => {
  void test("draws with no issues and every part it says is there, at every quarter of a step and through each run", () => {
    for (const at of [...every(4), ...PLAYED]) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
    }
    const c = STANDARD_COMPONENTS.get(USE)!;
    const seen = new Map<string, Set<string>>();
    for (const at of every(1)) {
      const set = seen.get(at[0]) ?? new Set<string>();
      frameAt(at).marks.forEach((m) =>
        m.key.split("/").forEach((k) => set.add(k)),
      );
      seen.set(at[0], set);
    }
    for (const at of every(1)) {
      const absent = c.absent!(c.props.parse(propsOf(at)), {} as never);
      for (const [part, why] of Object.entries(absent)) {
        const view = /"shows": "(\w+)"/.exec(why)![1]!;
        assert.ok(seen.get(view)!.has(part), `${part}: ${why}`);
      }
    }
  });

  void test("a molecule crosses only at a pore, and what is too big never does", () => {
    for (const [name, v] of Object.entries(VESSELS)) {
      const run = T.runOf(v.setup);
      const { many, waters, across, along } = run;
      const { pores, pore, wide } = v.setup;
      let [right, left] = [0, 0];
      for (let t = 1; t <= T.TICKS; t++) {
        let on = 0;
        for (let i = 0; i < many; i++) {
          const [a, b] = [across[(t - 1) * many + i]!, across[t * many + i]!];
          on += Number(b < 0);
          if (a < 0 === b < 0) {
            continue;
          }
          assert.ok(i < waters || wide === true, `${name}: sugar crossed`);
          // It has moved on with the level since, a step at most.
          const y = along[t * many + i]!;
          assert.ok(
            pores.some((p) => Math.abs(y - p) < pore + 0.12),
            `${name} ${t}: crossed at ${y}`,
          );
          if (i < waters) {
            [right, left] = b < 0 ? [right, left + 1] : [right + 1, left];
          }
        }
        assert.equal(run.left[t], on, `${name} ${t}`);
        assert.deepEqual([run.toRight[t], run.toLeft[t]], [right, left]);
      }
      assert.ok(right > 60 && left > 40, `${name}: ${right} and ${left}`);
    }
  });

  void test("it goes the same way every time, from its start alone", () => {
    for (const v of Object.values(VESSELS)) {
      const again = T.runOf({ ...v.setup });
      const run = T.runOf(v.setup);
      assert.notEqual(again, run);
      assert.deepEqual(again.across, run.across);
      assert.deepEqual(again.along, run.along);
    }
  });

  void test("left to run, it rests where the law of osmotic pressure says", () => {
    // Where it should rest, by the law written out: the pressure is minus
    // the logarithm of the share that is water.
    for (const [name, v] of Object.entries(VESSELS)) {
      if (v.setup.wide === true) {
        continue;
      }
      const s = v.setup;
      const l = T.restOf(s);
      const all = s.water[0] + s.water[1];
      const up =
        s.lift * (T.reachOf(s, all - l + s.solute[1]) - T.reachOf(s, l)) +
        (s.press ?? 0);
      const share = (all - l) / (all - l + s.solute[1]);
      assert.ok(near(up, -Math.log(share), 1e-6), `${name}: ${up}`);
    }
    // And where it does, over long runs from other starts.
    const long = 30_000;
    for (const [name, s] of [
      ["water alone", O.PLAIN.setup],
      ["sugar", O.RISING.setup],
      ["pressed", O.PRESSED.setup],
      ["half the sugar", { ...O.RISING.setup, solute: [0, 20] as const }],
    ] as const) {
      const means = [21, 22, 23, 24].map((seed) => {
        const run = T.runOf({ ...s, seed }, long);
        let [sum, n] = [0, 0];
        for (let t = 4000; t <= long; t += 10) {
          sum += run.left[t]!;
          n++;
        }
        return sum / n;
      });
      const mean = means.reduce((a, b) => a + b) / means.length;
      const rest = T.restOf(s);
      assert.ok(near(mean, rest, 4.5), `${name}: ${mean}, not ${rest}`);
    }
  });

  void test("sugar moves the balance by how many there are, and each run ends near its own", () => {
    const at = (n: number): number =>
      O.restHigher({
        ...O.RISING,
        setup: { ...O.RISING.setup, water: [105, 105 - n], solute: [0, n] },
      });
    assert.ok(near(at(0), 0, 1e-6));
    assert.ok(at(10) > 0.2 && at(20) > at(10) + 0.2 && at(40) > at(20) + 0.4);
    for (const [name, v] of Object.entries(VESSELS)) {
      const n = O.playedAt(v, 100);
      const rest = v.setup.wide === true ? 0 : O.restHigher(v);
      assert.ok(
        near(O.higher(v, n), rest, 0.55),
        `${name}: ${O.higher(v, n)}, not ${rest}`,
      );
    }
    // Pushed harder than that, the sugar side ends lower.
    assert.ok(O.restHigher(O.PRESSED) < -0.5);
  });

  void test("every count said is a count of the molecules drawn", () => {
    for (const time of TIMES) {
      for (const [v, shows, step, key] of WHERE) {
        const at: At = [shows, step, time];
        const label = at.join(" ");
        const n = O.playedAt(v, time);
        const [fx] = v.foot;
        const sides = (part: string): [number, number] => {
          const all = loops(at, key, part).map(middle);
          const left = all.filter(([x]) => x < fx).length;
          return [left, all.length - left];
        };
        assert.deepEqual(sides("water"), [...n.water], `${label}: water`);
        assert.deepEqual(sides("solute"), [...n.solute], `${label}: sugar`);
        const said = words(elsAt(at));
        if (shows === "crossing") {
          assert.equal(said.get("toRight"), `${n.toRight} to the right`);
          assert.equal(said.get("toLeft"), `${n.toLeft} to the left`);
          const net = n.toRight - n.toLeft;
          assert.equal(n.water[1] - v.setup.water[1], net, label);
          assert.equal(
            said.get("net"),
            net === 0
              ? "the same each way"
              : `${Math.abs(net)} more to the ${net > 0 ? "right" : "left"}`,
          );
          assert.match(
            said.get("leftHolds")!,
            new RegExp(`^left: ${n.water[0]} water`),
          );
          assert.match(
            said.get("rightHolds")!,
            new RegExp(`^right: ${n.water[1]} water`),
          );
        }
        if (shows === "beside") {
          const k = v === O.HELD ? "b" : "a";
          for (const side of [0, 1] as const) {
            assert.equal(
              said.get(`${k}Sugar${side}`),
              `${n.solute[side]} sugar`,
            );
            assert.equal(
              said.get(`${k}Water${side}`),
              `${n.water[side]} water`,
            );
          }
        }
      }
    }
  });

  void test("the levels hold their molecules, and the chart is the levels", () => {
    for (const time of TIMES) {
      for (const [v, shows, step, key] of WHERE) {
        const at: At = [shows, step, time];
        const n = O.playedAt(v, time);
        const [fx] = v.foot;
        const liquid = loops(at, key, "liquid");
        const tops = [0, 1].map((side) =>
          Math.max(
            ...liquid
              .filter((l) => middle(l)[0] < fx === (side === 0))
              .map((l) => span([l], 1)[1]),
          ),
        );
        for (const side of [0, 1] as const) {
          assert.ok(near(tops[side]!, O.levelOf(v, n.held[side]), 1e-6));
        }
        for (const l of loops(at, key, "water")) {
          const [x, y] = middle(l);
          assert.ok(
            y <= tops[x < fx ? 0 : 1]! + 1e-6,
            `${at.join(" ")}: water over its level at ${x} ${y}`,
          );
        }
        // As many in a unit of area on either side.
        const many = n.held[0] + n.held[1];
        assert.equal(many, T.runOf(v.setup).many);
        if (shows === "balance") {
          const [x, y] = middle(loops(at, "heightNow")[0]!);
          const [px, py] = O.plotted(time, tops[1]! - tops[0]!);
          assert.ok(near(x, px, 0.01) && near(y, py, 0.01), at.join(" "));
          const dashes = loops(at, "restLine").flat();
          const rest = O.plotted(0, O.restHigher(v))[1];
          assert.ok(dashes.every((p) => near(p[1], rest, 0.02)));
        }
      }
    }
  });

  void test("the one followed wanders both ways, and is never drawn out of the water", () => {
    const at: At = ["crossing", 2];
    const run = T.runOf(O.SUGAR.setup);
    const i = O.followed(run);
    const [fx] = O.SUGAR.foot;
    const way = loops(at, "wayLine").flat();
    const [low, high] = [0, 1].map((side) =>
      O.levelOf(O.SUGAR, O.playedAt(O.SUGAR, 100).held[side as 0 | 1]),
    );
    assert.ok(way.every(([x, y]) => y <= (x < fx - 0.2 ? low! : high!) + 0.02));
    const sides = Array.from(
      { length: T.TICKS + 1 },
      (_, t) => run.across[t * run.many + i]! < 0,
    );
    const crossed = sides.filter((s, t) => t > 0 && s !== sides[t - 1]).length;
    assert.ok(crossed >= 4, `it crosses ${crossed} times`);
  });

  void test("the cells are Cell's, and change as their water is", () => {
    for (const step of counts(2, 4)) {
      assert.equal(O.redAt(1, step), 0);
      assert.equal(O.leafAt(1, step), -1);
    }
    assert.deepEqual(
      [0, 1, 2].map((k) => O.redAt(k, 0) === 0),
      [true, true, true],
    );
    assert.deepEqual([O.redAt(0, 1), O.redAt(0, 2), O.redAt(2, 1)], [1, 2, -1]);
    assert.deepEqual([O.leafAt(0, 1), O.leafAt(2, 1)], [0, -2]);
    // Fewer, as many and more dissolved outside, drawn as such.
    const at: At = ["cells", 1];
    const many = [0, 1, 2].map((k) => loops(at, `outside${k}`).length);
    assert.deepEqual(many, [...O.OUTSIDE]);
    // Arrows while the cells change, the wider one the way more goes, and
    // none before, nor once they have settled or burst.
    for (const step of [0, 1.5, 2]) {
      assert.equal(of(["cells", step], "flow0").length, 0);
    }
    const wide = (key: string): number => {
      const [lo, hi] = span(loops(at, key), 1);
      return hi - lo;
    };
    for (const cell of ["red", "leaf"]) {
      assert.ok(wide(`${cell}0In`) > 2 * wide(`${cell}0Out`));
      assert.ok(near(wide(`${cell}1In`), wide(`${cell}1Out`), 1e-6));
      assert.ok(wide(`${cell}2Out`) > 2 * wide(`${cell}2In`));
    }
    // Nothing dissolved is drawn on a cell.
    for (const k of [0, 1, 2]) {
      const dots = loops(at, `outside${k}`).map(middle);
      const cells = [...of(at, `redCell${k}`), ...of(at, `plantCell${k}`)];
      for (const p of dots) {
        assert.ok(!cells.some((m) => covers(m, p)), `${k}: ${p.join(" ")}`);
      }
    }
  });

  void test("the real push is worked out from what was measured", () => {
    // Two thirds of an atmosphere, over water's weight.
    assert.ok(near(O.COLUMN, (2 / 3) * 10.33, 0.02));
    const at: At = ["balance", 2];
    assert.equal(words(elsAt(at)).get("columnIs"), "about 7 m of water");
    const tall = (key: string): number => {
      const [lo, hi] = span(loops(at, key), 1);
      return hi - lo;
    };
    assert.ok(near(tall("column") / tall("person"), O.COLUMN / 1.7, 0.15));
  });

  void test("says that it is a model, and never that anything pulls the water", () => {
    const said = every(1).flatMap((at) => [...words(elsAt(at)).values()]);
    const all = said.join(" ");
    for (const wrong of [
      /attract/i,
      /\bsucks?\b/i,
      /wants? to/i,
      /draws? (the )?water/i,
      /pulls (the )?water/i,
      /hormone|vasopressin|ADH\b/i,
    ]) {
      assert.doesNotMatch(all, wrong);
    }
    const foot = (at: At): string => words(elsAt(at)).get(`${at[0]}Sketch`)!;
    assert.match(
      foot(["crossing", 0]),
      /A model.*far smaller, faster and more/,
    );
    assert.match(foot(["crossing", 1]), /In real pores the membrane's push/);
    assert.match(foot(["beside", 0]), /Not to scale/);
    assert.match(foot(["cells", 0]), /aren't drawn to one scale/);
    assert.match(words(elsAt(["life", 2])).get("lifeSketch")!, /never safe/);
  });

  void test("no word touches another, and no shape lies on one", () => {
    const grounds = ["baths", "liquid"];
    for (const at of [...every(2), ...PLAYED]) {
      const texts = textKeys(elsAt(at));
      const mine = (m: Mark): string | undefined =>
        texts.find((k) => `/${m.key}/`.includes(`${k}/`));
      const seen = frameAt(at).marks.filter((m) => m.opacity > 0.05);
      const boxes = texts.flatMap((k) => {
        const l = seen.filter((m) => mine(m) === k).flatMap(outlines);
        return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[0] > b.x[1] ||
              b.x[0] > a.x[1] ||
              a.y[0] > b.y[1] ||
              b.y[0] > a.y[1],
            `${at.join(" ")}: ${a.k} on ${b.k}`,
          );
        }
      }
      for (const m of seen) {
        if (
          mine(m) !== undefined ||
          grounds.some((g) => m.key.split("/").includes(g))
        ) {
          continue;
        }
        const l = outlines(m);
        const [mx, my] = [span(l, 0), span(l, 1)];
        for (const b of boxes) {
          if (
            mx[0] > b.x[1] ||
            mx[1] < b.x[0] ||
            my[0] > b.y[1] ||
            my[1] < b.y[0]
          ) {
            continue;
          }
          for (const u of counts(1, 8)) {
            for (const w of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * w,
              ];
              assert.ok(!covers(m, p), `${at.join(" ")}: ${m.key} on ${b.k}`);
            }
          }
        }
      }
    }
  });

  void test("no word is drawn smaller than 0.24, and all of it is inside its bounds", () => {
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text" || e.kind === "math"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = O.OSMOSIS_BOUNDS;
    for (const at of [...every(4), ...PLAYED]) {
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });

  void test("refuses a step or a time that isn't there, in words for its author", () => {
    const parse = (p: Record<string, unknown>): string =>
      issues(draw(USE, p)).join(" ");
    assert.match(parse({ shows: "beside", step: 2 }), /goes from 0 to 1/);
    assert.match(
      parse({ shows: "cells", time: 20 }),
      /plays "shows": "crossing", "balance" or "beside"/,
    );
  });
});
