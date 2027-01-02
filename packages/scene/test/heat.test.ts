/**
 * Heat holds to what it is worked out from: the box melts and boils by
 * itself, water's heats add up, and what is drawn stands where the law
 * puts it (src/heat.ts, src/heat-laws.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as L from "../src/heat-laws.ts";
import * as H from "../src/heat.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

type Build = Record<string, unknown>;
const near = (a: number, b: number, by: number, said = ""): void =>
  assert.ok(Math.abs(a - b) <= by, `${said} ${a} is not within ${by} of ${b}`);
const marks = (b: Build, ...within: string[]): Mark[] =>
  draw("Heat", b).marks.filter((m) =>
    `/${m.key}/`.includes(`/${within.join("/")}/`),
  );
const loops = (b: Build, ...within: string[]): Vec[][] => {
  const found = marks(b, ...within).flatMap(outlines);
  assert.ok(found.length > 0, `${within.join("/")} is drawn`);
  return found;
};
const span = (of: readonly Vec[][], k: 0 | 1): [number, number] => {
  const all = of.flat().map((p) => p[k]);
  return [Math.min(...all), Math.max(...all)];
};
const middle = (of: readonly Vec[][]): Vec => [
  (span(of, 0)[0] + span(of, 0)[1]) / 2,
  (span(of, 1)[0] + span(of, 1)[1]) / 2,
];
const long = (of: readonly Vec[][], k: 0 | 1): number =>
  span(of, k)[1] - span(of, k)[0];
const elsAt = (b: Build): readonly Element[] =>
  H.drawHeat(H.buildOf(H.props.parse(b)));
const said = (b: Build): string => [...words(elsAt(b)).values()].join("\n");
const spread = (T: number): number => {
  const xs = L.boxAt(T).map(([x]) => x);
  return Math.max(...xs) - Math.min(...xs);
};
const high = (T: number): number =>
  L.boxAt(T).reduce((s, [, y]) => s + y, 0) / L.BOX.count;

void suite("heat", () => {
  void test("the box is a crystal while cold, a liquid that runs over the floor, and a gas that fills it", () => {
    // In a crystal each has six close by, less at its edges; in a gas hardly any.
    assert.ok(L.closeBy(L.boxAt(H.SET[0])) > 4.8);
    assert.ok(L.closeBy(L.boxAt(H.SET[1])) < 4.2);
    assert.ok(L.closeBy(L.boxAt(H.SET[1])) > 3);
    assert.ok(L.closeBy(L.boxAt(H.SET[2])) < 2);
    assert.ok(spread(H.SET[1]) > 1.4 * spread(H.SET[0]));
    assert.ok(high(H.SET[2]) > 1.7 * high(H.SET[1]));
  });
  void test("what it loses is lost where the marks say it melts and boils", () => {
    const at = (T: number): number =>
      [-3, 0, 3].reduce((s, d) => s + L.closeBy(L.boxAt(T + d)), 0) / 3;
    const { melts, boils } = H.TURNS;
    assert.ok(at(melts - 12) > 4.7 && at(melts + 12) < 4.1);
    assert.ok(at(boils - 12) > 2.8 && at(boils + 14) < 2.2);
  });
  void test("the box comes out the same each time, and no particle leaves it", () => {
    for (const T of [0, 25, 50, 75, 100]) {
      for (const t of [0, L.BOX_GOES]) {
        for (const [x, y] of L.boxAt(T, t)) {
          assert.ok(x > -0.3 && x < L.BOX.wide + 0.3, `${T} ${x}`);
          assert.ok(y > -0.3 && y < L.BOX.tall + 0.3, `${T} ${y}`);
        }
      }
    }
    // One place late in the run, so that any change in the arithmetic is seen.
    assert.deepEqual(
      L.boxAt(100)[0]!.map((v) => v.toFixed(4)),
      ["15.9574", "9.2923"],
    );
    assert.equal(
      loops({ temperature: 60 }, "particles", "dark").length,
      L.BOX.count,
    );
  });
  void test("a small turn of the temperature moves each particle only a little", () => {
    for (let T = 0; T < 100; T += 7) {
      const [a, b] = [L.boxAt(T), L.boxAt(T + 0.02)];
      a.forEach(([x, y], i) =>
        assert.ok(Math.hypot(x - b[i]![0], y - b[i]![1]) < 0.4, `${T} ${i}`),
      );
    }
  });
  void test("water's heats add up, and its temperature stands still while it melts and boils", () => {
    const { iced, melted, hot, boiled, all } = L.STAGES;
    near(melted - iced, 333.4, 0.1);
    near(hot - melted, 419.06, 0.1);
    near(boiled - hot, 2675.5 - 419.06, 0.2);
    assert.ok((boiled - hot) / (hot - melted) > 5);
    for (const h of [iced + 1, (iced + melted) / 2, melted - 1]) {
      assert.equal(L.warmed(h).degrees, 0);
    }
    for (const h of [hot + 1, (hot + boiled) / 2, boiled - 1]) {
      assert.equal(L.warmed(h).degrees, 100);
    }
    near(L.warmed(all).degrees, 120, 0.01);
    for (let h = 0; h <= all; h += 50) {
      const { ice, water, steam } = L.warmed(h);
      near(ice + water + steam, 1, 1e-9);
    }
  });
  void test("the dot stands on the curve, and the jar holds what is left", () => {
    for (const heat of [0, 200, 600, 1400, 3000]) {
      const b = { shows: "melting", heat };
      const [x, y] = middle(loops(b, "heatNow"));
      near(x, H.onX(H.WARMING, heat), 0.01);
      near(y, H.onY(H.WARMING, L.warmed(heat).degrees), 0.01);
    }
    assert.match(said({ shows: "melting", heat: 200 }), /200 kilojoules: 0 °C/);
    const level = (heat: number): number =>
      span(loops({ shows: "melting", heat }, "jar", "water"), 1)[1];
    assert.ok(level(1400) > level(2400));
    assert.equal(marks({ shows: "melting", heat: 1000 }, "cube0").length, 0);
  });
  void test("the bars of what each change takes are as long as the heats", () => {
    const b = { shows: "melting", step: 1 };
    const unit = long(loops(b, "toMelt", "bar"), 0) / L.WATER.melts;
    for (const { key, heat } of H.TAKES) {
      near(long(loops(b, key, "bar"), 0), unit * heat, 0.01, key);
    }
  });
  void test("water boils at 100 °C by the sea, a degree lower for each 300 meters or so, and at 72 on Everest", () => {
    near(L.boilsAt(101.325), 100, 0.05);
    near(L.boilsAt(L.airAt(0)), 100, 0.05);
    // New Mexico State University: about 202 °F at 5,000 feet.
    near(L.boilsAt(L.airAt(1524)) * 1.8 + 32, 202, 1);
    near(L.boilsAt(L.EVEREST.pressure), 71.8, 0.1);
    for (const height of [0, 3000, 8848]) {
      const b = { shows: "melting", step: 2, height };
      const [x, y] = middle(loops(b, "boilsNow"));
      near(x, H.onX(H.CLIMB, L.boilsAt(L.airAt(height))), 0.01);
      near(y, H.onY(H.CLIMB, height), 0.01);
      // The pot stands on the mountain as high as the chart says.
      near(span(loops(b, "potUp", "legs"), 1)[0], y, 0.08);
    }
  });
  void test("where there is boiling water, it says what to do for a burn", () => {
    for (const step of [0, 1, 2]) {
      assert.match(
        said({ shows: "melting", step }),
        /cool running water for 20 minutes\. No ice/,
      );
    }
  });
  void test("the lake took ten million cups' heat", () => {
    const [cup, lake] = [H.heldIn(H.HELD.cup), H.heldIn(H.HELD.lake)];
    near(cup, 84, 0.5);
    near(lake / 1e6, 842, 3);
    near(lake / cup / 1e7, 1, 0.02);
    const bar = (k: string): number =>
      long(loops({ shows: "measure" }, `${k}Temperature`, "bar"), 0);
    near(bar("cup") / bar("lake"), 8, 0.05);
  });
  void test("the thermometer climbs to the water's temperature and no farther", () => {
    assert.equal(H.dippedAt(0), 20);
    near(H.dippedAt(60), 60, 0.01);
    const top = (t: number): number =>
      span(loops({ shows: "measure", step: 1, t }, "reader", "red"), 1)[1];
    near((top(200) - top(0)) / 40, 0.0275, 0.0005);
  });
  void test("warmth along a rod follows the law walked in small steps", () => {
    // Thirty slices, each warmed by the two beside it.
    const n = 30;
    const now: number[] = Array.from({ length: n + 1 }, (_, i) =>
      i === 0 ? 1 : 0,
    );
    const step = 0.4 / (n * n);
    for (let s = 0; s * step < 0.33; s++) {
      const was = [...now];
      for (let i = 1; i <= n; i++) {
        const beyond = i === n ? was[n - 1]! : was[i + 1]!;
        now[i] = was[i]! + 0.4 * (was[i - 1]! - 2 * was[i]! + beyond);
      }
    }
    for (const i of [5, 15, 30]) {
      near(L.alongRod(i / n, 0.33), now[i]!, 0.005, `${i}`);
    }
  });
  void test("the metal spoon is hot at the top in minutes, and the wooden one is not", () => {
    near(H.spoonAt("aluminum", 1, 3), 47, 1);
    near(H.spoonAt("pine", 1, 30), 20, 0.1);
    assert.match(said({ shows: "moves" }), /aluminum, 47 °C/);
  });
  void test("metal takes skin's heat five times as fast as wood, and the arrows say so", () => {
    near(H.feltAt("pine"), 30, 0.1);
    near(H.feltAt("aluminum"), 21.6, 0.1);
    near(H.TAKEN, 5.07, 0.02);
    const arrows = (k: string): number =>
      marks({ shows: "moves", step: 3 }, k, "takes").filter((m) =>
        m.key.endsWith("/shaft"),
      ).length;
    assert.equal(arrows("metalBlock"), 5);
    assert.equal(arrows("woodBlock"), 1);
  });
  void test("the ice floats with 92% of it under, and the squares hold as many particles as the weights say", () => {
    near(L.UNDER, 0.917, 0.001);
    const [low, top] = span(loops({ shows: "ice" }, "floatingIce", "front"), 1);
    near((H.FLOATS.level - low) / (top - low), L.UNDER, 0.005);
    near(H.RINGED.spots.length / H.LOOSE.length, L.UNDER, 0.015);
    // None of the loose ones lie over each other.
    H.LOOSE.forEach(([x, y], i) =>
      H.LOOSE.slice(i + 1).forEach(([a, b]) =>
        assert.ok(Math.hypot(a - x, b - y) > 0.26),
      ),
    );
  });
  void test("each thing stands at its temperature, in both scales", () => {
    for (const { c, f, key } of H.COLDS) {
      // Nitrogen's and the glow of space are rounded as their sources are.
      near(c * 1.8 + 32, f, 0.25, key);
    }
    for (const { key, k } of H.HEATS) {
      near(
        middle(loops({ shows: "scale", step: 1 }, key, "dot"))[0],
        H.tensX(k),
        0.01,
        key,
      );
    }
  });
  void test("the energy is never made or lost, evens out by chance, and stays so", () => {
    for (const t of [0, 13, 37.5, 80, 100]) {
      near(
        L.sharedAt(t).reduce((a, b) => a + b, 0),
        L.SHARED.bits,
        1e-6,
      );
    }
    assert.equal(H.onLeft(0), L.SHARED.bits);
    const later = Array.from({ length: 31 }, (_, i) => H.onLeft(70 + i));
    near(later.reduce((a, b) => a + b, 0) / 31 / L.SHARED.bits, 0.5, 0.1);
  });
  void test("the ways are counted right", () => {
    const { atoms, bits } = H.COUNT;
    // By hand, for two blocks of 2 atoms and 2 bits: 3, 4 and 3 ways of 10.
    near(L.shareOfWays(2, 2, 0), 0.3, 1e-9);
    near(L.shareOfWays(2, 2, 1), 0.4, 1e-9);
    const all = Array.from({ length: bits + 1 }, (_, i) =>
      L.shareOfWays(atoms, bits, i),
    );
    near(
      all.reduce((a, b) => a + b, 0),
      1,
      1e-9,
    );
    near(1 / all[bits]!, 6882, 0.5);
  });
  void test("no step and no time between has a fault in it", () => {
    for (const shows of H.HEAT_VIEWS) {
      for (let s = 0; s <= 2 * H.LAST[shows]; s++) {
        const b = { shows, step: s / 2 };
        assert.deepEqual(issues(draw("Heat", b)), [], JSON.stringify(b));
      }
    }
  });
  void test("a step or a time that isn't there is refused in words", () => {
    assert.throws(
      () => elsAt({ shows: "ice", step: 2 }),
      /"step" goes from 0 to 1/,
    );
    assert.throws(() => elsAt({ t: 11 }), /"t" goes from 0 to 10/);
  });
  void test("it draws with no numbers that aren't", () => {
    const bad = (els: readonly Element[]): boolean =>
      JSON.stringify(els).includes("null,null");
    for (const shows of H.HEAT_VIEWS) {
      assert.ok(
        !bad(
          H.drawHeat({
            shows,
            step: 0,
            t: 0,
            temperature: 50,
            heat: 0,
            height: 0,
            outline: undefined,
          }),
        ),
      );
    }
  });
});
