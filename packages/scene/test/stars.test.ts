/**
 * The stars (src/stars.ts and its star-*.ts): a star's mass decides its
 * size, heat, light and life as measured stars and models have it; colors
 * are by heat; the chart's stars are where their color puts them; the
 * Sun's life meets its published stages; S2 goes around as it was measured
 * to; and a black hole in the Sun's place changes no orbit.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import { parseColor } from "../src/color.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { ORIGINS, PLACES } from "../src/star-atoms.ts";
import { lightOf } from "../src/star-colors.ts";
import {
  SKY_TO,
  SUN_LIFE,
  SUPERNOVA,
  WAVE,
  nearStars,
  skyStars,
} from "../src/star-data.ts";
import { SUN_HEAT, starOf, sunAt, widthOf } from "../src/star-light.ts";
import { S2, S2_YEARS, s2At } from "../src/star-orbit.ts";
import * as S from "../src/stars.ts";
import { Sun } from "../src/sun.ts";

const USE = "Stars";
type Build = Partial<S.StarBuild>;
const elsAt = (b: Build): Element[] =>
  S.drawStars({ shows: "shine", step: 0, mass: 1, year: 2027, ...b });
const said = (b: Build): string => [...words(elsAt(b)).values()].join("\n");
const of = (b: Build, ...within: readonly string[]): Mark[] =>
  draw(USE, b).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (b: Build, ...within: readonly string[]): Vec[][] =>
  of(b, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const p of ls.flat()) {
    low = Math.min(low, p[d]);
    high = Math.max(high, p[d]);
  }
  return [low, high];
};
const size = (ls: readonly (readonly Vec[])[]): number =>
  span(ls, 0)[1] - span(ls, 0)[0];
const middle = (ls: readonly (readonly Vec[])[]): Vec => {
  const [x, y] = [span(ls, 0), span(ls, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
/** Within a share of what it should be. */
const close = (a: number, b: number, share: number, what = ""): void =>
  assert.ok(Math.abs(a / b - 1) <= share, `${what} ${a}, not ${b}`);
const STEPS: readonly Build[] = S.STAR_VIEWS.flatMap((shows) =>
  counts(S.LAST[shows], 1).map((step) => ({ shows, step })),
);

void suite("what a star is like", () => {
  void test("by its mass: the Sun's own, and measured stars", () => {
    const sun = starOf(1);
    close(sun.heat, SUN_HEAT, 0.01);
    close(sun.wide, 1, 0.02);
    close(sun.bright, 1, 0.03);
    // Sirius A has 2.063 Suns: 1.71 wide, 24.7 bright, 9845 kelvins (Bond 2017).
    const sirius = starOf(2.063);
    close(sirius.bright, 24.74, 0.15);
    close(sirius.heat, 9845, 0.15);
    // Light is width squared times heat to the fourth, at every mass.
    for (const m of [0.2, 0.5, 1, 1.4, 1.6, 3, 8, 30]) {
      const s = starOf(m);
      close(widthOf(s.bright, s.heat), s.wide, 1e-9);
    }
  });

  void test("more mass is hotter, wider and brighter, and lasts less long", () => {
    let last = starOf(0.2);
    for (let m = 0.21; m <= 30; m *= 1.02) {
      const s = starOf(m);
      assert.ok(s.bright > last.bright, `bright ${m}`);
      // Red dwarfs under half a Sun are all about as hot, near 3,550 kelvins.
      assert.ok(s.heat > last.heat * (m < 0.5 ? 0.99 : 1), `heat ${m}`);
      assert.ok(s.lasts < last.lasts, `lasts ${m}`);
      last = s;
    }
    assert.equal(S.lastsSaid(starOf(1).lasts), "10 billion years");
    assert.equal(S.lastsSaid(starOf(30).lasts), "6 million years");
    // Geneva's own models agree within a third from 2 Suns to 25 (Ekström 2012).
    for (const [m, my] of [
      [2, 1008.8],
      [5, 88.2],
      [9, 26.3],
      [15, 11.0],
      [25, 6.31],
    ] as const) {
      close(starOf(m).lasts, my, 0.33, `${m} Suns`);
    }
  });

  void test("the star drawn is as wide as its mass has it, beside the Sun", () => {
    for (const mass of [0.5, 1, 5, 30]) {
      const b: Build = { step: 2, mass };
      const wide = size(loops(b, "massStar", "face"));
      const beside = size(loops(b, "sunBeside", "face"));
      close(wide / beside, starOf(mass).wide, 0.02, `${mass}`);
      const fill = of(b, "massStar", "face")[0]!.fill;
      const light = parseColor(lightOf(starOf(mass).heat));
      assert.ok(fill !== null);
      light.forEach((v, i) => assert.ok(Math.abs(v - (fill[i] ?? 0)) < 0.01));
    }
  });

  void test("color is heat: the cool are orange, the Sun near white, the hot blue", () => {
    const [cool, sun, hot] = [3000, SUN_HEAT, 20_000].map((k) =>
      parseColor(lightOf(k)),
    );
    assert.ok(cool![0] > cool![1] && cool![1] > cool![2] + 0.15);
    assert.ok(Math.min(...sun!) > 0.93, "the Sun is near white");
    assert.ok(hot![2] > hot![0] + 0.3);
    // No star is green or yellow: green is never the most, nor blue the
    // least with red and green alike.
    for (let k = 2300; k < 55_000; k *= 1.03) {
      const [r, g, b] = parseColor(lightOf(k));
      assert.ok(g <= Math.max(r, b) + 1e-9, `green at ${k}`);
      assert.ok(!(b < g - 0.1 && r - g < 0.05), `yellow at ${k}`);
    }
  });

  void test("Planck's law: the Sun's light is nearly even, and hotter is bluer", () => {
    const lean = (k: number): number => S.glows(420, k) / S.glows(680, k);
    assert.ok(lean(3600) < 0.35 && lean(9845) > 1.8);
    close(lean(SUN_HEAT), 1, 0.15);
  });

  void test("Sun takes a heat for its color, and its named colors as before", () => {
    const face = (color: string | number): string =>
      JSON.stringify(Sun.render({ r: 1, color, shine: 1 }, undefined as never));
    assert.ok(face(3600).includes(lightOf(3600)));
    assert.ok(face("yellow").includes("#ffd54f"));
    assert.ok(face("#88ccff").includes("#88ccff"));
  });
});

void suite("the chart and the Sun's life", () => {
  void test("the near stars make a band, a few giants and the white dwarfs", () => {
    const all = nearStars();
    assert.equal(all.length, 2437);
    const giants = all.filter(([t, l]) => l > 1.2 && t < 3.72);
    const dwarfs = all.filter(([t, l]) => l < -1.3 && t > 3.72);
    assert.ok(giants.length >= 10 && giants.length < 30, `${giants.length}`);
    assert.ok(dwarfs.length > 90 && dwarfs.length < 160, `${dwarfs.length}`);
    const cooler = all.filter(([t]) => 10 ** t < SUN_HEAT).length;
    close(cooler / all.length, 0.8, 0.06);
    // Most of the rest are near what a star of some mass is.
    const band = counts(60, 1).map((i) => starOf(0.2 * 150 ** (i / 60)));
    const on = all.filter(([t, l]) =>
      band.some(
        (s) =>
          Math.abs(Math.log10(s.heat) - t) < 0.05 &&
          Math.abs(Math.log10(s.bright) - l) < 0.6,
      ),
    );
    assert.ok(on.length / all.length > 0.75, `${on.length}`);
  });

  void test("the Sun meets its published stages, and is its own width", () => {
    for (const [age, bright, heat, wide] of [
      [0, 0.7, 5596, 0.89],
      [4.58, 1, 5774, 1],
      [7.13, 1.26, 5820, 1.11],
      [10, 1.84, 5751, 1.37],
      [12.17, 2730, 2602, 256],
      [12.3, 4170, 3467, 179],
    ] as const) {
      const s = sunAt(age);
      close(s.bright, bright, 0.01, `light at ${age}`);
      close(s.heat, heat, 0.01, `heat at ${age}`);
      close(s.wide, wide, 0.02, `width at ${age}`);
    }
    // A tenth brighter in a billion years, and a white dwarf near Earth's size.
    close(sunAt(5.58).bright, 1.1, 0.02);
    const earths = sunAt(12.42).wide * 109;
    assert.ok(earths > 1 && earths < 2, `${earths} Earths`);
    const ages = SUN_LIFE.map(([a]) => a);
    assert.deepEqual(
      ages,
      ages.toSorted((a, b) => a - b),
    );
  });

  void test("the giant is to the orbits' scale: past Venus, and past Earth", () => {
    const b: Build = { shows: "sun", step: 1, age: 12.17 };
    const giant = size(loops(b, "giant", "face"));
    const wide = (k: string): number => size(loops(b, k));
    close(giant / wide("earthPath"), 257 / 215, 0.03);
    assert.ok(wide("venusPath") < giant && wide("mercuryPath") < giant);
    // Today it would be a speck there.
    assert.ok(
      size(loops({ ...b, age: 4.58 }, "giant", "face")) <
        0.05 * wide("earthPath"),
    );
  });

  void test("the ring on the chart is where the Sun is at its age", () => {
    for (const age of [0, 4.58, 11, 12.1]) {
      const at = middle(loops({ shows: "chart", step: 2, age }, "sunHere"));
      const s = sunAt(age);
      const on = S.onChart(s.heat, s.bright);
      assert.ok(Math.hypot(at[0] - on[0], at[1] - on[1]) < 0.02, `${age}`);
    }
  });
});

void suite("ends, atoms and black holes", () => {
  void test("the supernova: three hours to the first light, 5,000 times at its peak", () => {
    const all = S.brightened();
    assert.ok(Math.abs(SUPERNOVA[0]![0] * 24 - 3) < 1);
    const peak = all.reduce((a, b) => (b[1] > a[1] ? b : a));
    close(peak[1], 5100, 0.05);
    assert.ok(peak[0] > 70 && peak[0] < 95, `day ${peak[0]}`);
    // No step of the picture brightens anything of a sudden: it is drawn
    // whole, and no part of it changes with a date.
    assert.equal(of({ shows: "massive", step: 2 }, "blastLine").length, 1);
  });

  void test("every element has a place of its own and a source", () => {
    assert.equal(PLACES.length, 118);
    assert.equal(
      new Set(PLACES.map(({ column, row }) => `${column},${row}`)).size,
      118,
    );
    const at = (s: string): readonly [number, number] => {
      const p = PLACES.find((x) => x.symbol === s)!;
      return [p.column, p.row];
    };
    assert.deepEqual(at("He"), [18, 1]);
    assert.deepEqual(at("Fe"), [8, 4]);
    assert.deepEqual(at("Au"), [11, 6]);
    assert.deepEqual(at("La"), [4, 8]);
    assert.deepEqual(at("Hf"), [4, 6]);
    assert.deepEqual(at("U"), [7, 9]);
    assert.deepEqual(ORIGINS["H"], ["bang"]);
    assert.deepEqual(ORIGINS["O"], ["great"]);
    assert.deepEqual(ORIGINS["C"], ["small"]);
    assert.deepEqual(ORIGINS["Fe"], ["dwarf"]);
    assert.deepEqual(ORIGINS["Au"], ["merge"]);
    assert.deepEqual(ORIGINS["Ca"], ["great", "dwarf"]);
    for (const { symbol } of PLACES) {
      assert.ok(ORIGINS[symbol] !== undefined, symbol);
    }
  });

  void test("the sums said of people are those of the bars", () => {
    const by = (from: string): number =>
      S.BODY.filter((b) => b.from === from).reduce((n, b) => n + b.part, 0);
    close(by("great"), 66.7, 0.02);
    close(by("small"), 21.7, 0.01);
    close(by("bang"), 9.5, 0.01);
    const bar = (k: string): number =>
      size(loops({ shows: "atoms", step: 1 }, `${k}Bar`));
    close(bar("oxygen") / bar("carbon"), 65 / 18.5, 0.01);
  });

  void test("sizes of black holes, and that Earth's orbit stays", () => {
    close(S.holeRadius(1), 3, 0.02);
    close(2 * S.holeRadius(10), 60, 0.02);
    close(2 * S.holeRadius(S2.mass), 25e6, 0.02);
    // Earth's mass is 1/332,946 of the Sun's: 18 millimeters.
    close((2 * S.holeRadius(1) * 1e6) / 332_946, 18, 0.03);
    for (const year of [2027, 2027.3, 2029.8]) {
      const b: Build = { shows: "hole", step: 1, year };
      for (const n of ["mercury", "venus", "earth"]) {
        const from = (side: string): Vec => {
          const c = middle(loops(b, side, "middle"));
          const p = middle(loops(b, side, n, "ground"));
          return [p[0] - c[0], p[1] - c[1]];
        };
        const [a, h] = [from("withSun"), from("withHole")];
        assert.ok(Math.hypot(a[0] - h[0], a[1] - h[1]) < 0.01, `${n} ${year}`);
      }
    }
  });

  void test("S2 goes around as it was measured to", () => {
    close(S2_YEARS, 16.0455, 0.001);
    const at = s2At(S2.at);
    close(at.far, 120, 0.02);
    close(at.fast, 7650, 0.02);
    // Kepler's second law: its area from the dark point grows evenly.
    const swept = (year: number): number => {
      const [a, b] = [s2At(year).sky, s2At(year + 0.001).sky];
      return Math.abs(a[0] * b[1] - a[1] * b[0]);
    };
    close(swept(2020), swept(2026), 0.01);
    close(swept(2019), swept(2026), 0.01);
    const b: Build = { shows: "seen", year: 2022 };
    const drawn = middle(loops(b, "starS2", "face"));
    const on = S.onSky(s2At(2022).sky);
    assert.ok(Math.hypot(drawn[0] - on[0], drawn[1] - on[1]) < 0.01);
    assert.match(said({ shows: "seen", year: 2018.379 }), /7,700 kilometers/);
  });

  void test("the wave quickens as the two meet, and then stops", () => {
    const crossings = WAVE.flatMap(([t, s], i) =>
      i > 0 && s >= 0 !== WAVE[i - 1]![1] >= 0 ? [t] : [],
    );
    const gaps = crossings.slice(1).map((t, i) => t - crossings[i]!);
    assert.ok(gaps[0]! > 3 * Math.min(...gaps));
    const tops = WAVE.map(([, s]) => Math.abs(s));
    close(Math.max(...tops), 1.2, 0.1);
    assert.ok(tops.at(-1)! < 0.05);
  });

  void test("the sky has every star of magnitude 6 or under, each where it is", () => {
    assert.equal(skyStars().length, 5080);
    assert.equal(SKY_TO.at(-1), 5080);
    assert.equal(SKY_TO[2], 174);
    // Sirius is the brightest, at 101.3 degrees and 16.7 south.
    const [first] = skyStars();
    assert.ok(Math.abs(first![0] - 101.3) < 0.1);
    assert.ok(Math.abs(first![1] + 16.7) < 0.1);
    const [n, s] = [S.onDome([0, 90]), S.onDome([0, -90])];
    assert.ok(n[0] < 0 && s[0] > 0);
  });
});

void suite("the stars, drawn", () => {
  void test("each picture is clean, at other masses, ages and years too", () => {
    const more: readonly Build[] = [
      ...[0.2, 0.7, 3, 12, 30].map((mass) => ({ step: 2, mass })),
      ...[0, 8, 10, 11, 12, 12.15, 12.2, 12.3, 12.31, 13].flatMap((age) => [
        { shows: "chart" as const, step: 2, age },
        { shows: "sun" as const, step: 0, age },
        { shows: "sun" as const, step: 1, age },
      ]),
      ...[1995, 2010.4, 2018.3, 2018.5, 2034.4].map((year) => ({
        shows: "seen" as const,
        year,
      })),
    ];
    for (const b of [...STEPS, ...more]) {
      assert.deepEqual(issues(draw(USE, b)), [], JSON.stringify(b));
    }
  });

  void test("words are large enough, and say what is sketched", () => {
    const small: string[] = [];
    const look = (els: readonly Element[]): void => {
      for (const e of els) {
        if (e.kind === "group") {
          look(e.children);
        } else if (e.kind === "text" && (e.size ?? 1) < 0.24) {
          small.push(e.text);
        }
      }
    };
    for (const b of STEPS) {
      look(elsAt(b));
    }
    assert.deepEqual(small, []);
    assert.match(said({}), /a sketch/);
    assert.match(said({ shows: "massive" }), /not to scale/);
    assert.match(said({ shows: "sun", step: 1 }), /it is close/);
    assert.match(said({ shows: "atoms" }), /still debated/);
  });

  void test("a step that isn't there is turned away in words", () => {
    const errors = (b: Record<string, unknown>): string =>
      draw(USE, b)
        .issues.map((i) => i.message)
        .join("\n");
    assert.match(errors({ shows: "atoms", step: 2 }), /goes from 0 to 1/);
  });
});
