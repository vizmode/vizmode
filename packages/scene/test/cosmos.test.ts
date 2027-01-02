/**
 * Cosmos holds to what was measured and what is worked out from it: the
 * universe's age and edge, the glow's color, Andromeda's turning, and
 * where each thing is drawn (src/cosmos.ts, src/cosmos-laws.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, issues, outlines, words } from "./drawn.ts";
import * as C from "../src/cosmos.ts";
import * as D from "../src/cosmos-data.ts";
import * as L from "../src/cosmos-laws.ts";
import type { Element } from "../src/draw.ts";
import * as G from "../src/galaxy-art.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

type Build = Record<string, unknown>;
const near = (a: number, b: number, by: number, said = ""): void =>
  assert.ok(Math.abs(a - b) <= by, `${said} ${a} is not within ${by} of ${b}`);
const marks = (b: Build, ...within: string[]): Mark[] =>
  draw("Cosmos", b).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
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
  C.drawCosmos(C.buildOf(C.props.parse(b)));
const said = (b: Build): string => [...words(elsAt(b)).values()].join("\n");

void suite("cosmos", () => {
  void test("the universe is 13.8 billion years old, and its edge 46 billion light-years off", () => {
    near(L.ageAt(1), 13.79, 0.02);
    near(L.farNow(1e-9), 46.1, 0.3);
    // When the fog cleared, and the oldest galaxy its finders put at 280 million years.
    near(L.ageAt(1 / 1090) * 1e9, 372_000, 3000);
    near(L.ageAt(1 / 15.44) * 1000, 280, 5);
  });
  void test("its growth sped up some six billion years ago", () => {
    const speed = (a: number): number => a * L.rateAt(a);
    const ago = (a: number): number => L.ageAt(1) - L.ageAt(a);
    assert.ok(speed(0.55) > speed(0.6) && speed(0.66) < speed(0.72));
    near(ago(0.613), 6.1, 0.1);
  });
  void test("the glow is Planck's law at 2.725 kelvins, and at no other heat near it", () => {
    const off = (kelvins: number): number =>
      Math.max(...D.GLOW.map(([v, b]) => Math.abs(b - L.glows(v, kelvins))));
    // The table gives each color to a hundredth, which alone moves it by 0.4.
    assert.ok(off(2.725) < 0.5, `${off(2.725)}`);
    assert.ok(off(2.6) > 20 && off(2.85) > 20);
  });
  void test("Hubble's points and the supernovae stand where they were measured", () => {
    const b = { shows: "grows" };
    assert.equal(D.HUBBLE.length, 24);
    const his = loops(b, "hubbles", "points");
    assert.equal(his.length, 24);
    D.HUBBLE.forEach(([d, v], i) => {
      const [x, y] = middle([his[i]!]);
      near(x, C.onX(C.THEN, d), 0.01);
      near(y, C.onY(C.THEN, v), 0.01);
    });
    // All of his reach less far than the nearest of the supernovae.
    assert.ok(
      Math.max(...D.HUBBLE.map(([d]) => d)) <
        Math.min(...D.SUPERNOVAE.map(([d]) => d)),
    );
    // Their growth is near 70: the middle one of speed over distance.
    const each = D.SUPERNOVAE.map(([d, v]) => v / d).toSorted((p, q) => p - q);
    near(each[Math.floor(each.length / 2)]!, 70, 3);
  });
  void test("light's lines are moved by as much as it was stretched", () => {
    for (const stretch of [0, 0.16, 0.5]) {
      const b = { shows: "grows", step: 1, stretch };
      const [x0, x1] = span(loops(b, "there", "lines"), 0);
      near(x0, C.onX(C.COLORS, 410.17 * (1 + stretch)), 0.06);
      near(
        x1,
        C.onX(C.COLORS, Math.min(656.28, 1000 / (1 + stretch)) * (1 + stretch)),
        0.06,
      );
    }
    assert.match(
      said({ shows: "grows", step: 1, stretch: 1 }),
      /stretched by 100%: the universe was 50% of today's size/,
    );
  });
  void test("from either galaxy the others go straight away, twice as fast at twice as far", () => {
    for (const [key, who] of [
      ["fromOne", C.LOOKERS[0]],
      ["fromOther", C.LOOKERS[1]],
    ] as const) {
      const me = middle(loops({ shows: "grows", step: 2 }, key, "looker"));
      const ratios = C.FIELD.flatMap((_, i) => {
        const found = marks({ shows: "grows", step: 2 }, key, `goes${i}`);
        if (i === who || found.length === 0) {
          return [];
        }
        const [from, to] = outlines(found[0]!)[0]!;
        const far = Math.hypot(from![0] - me[0], from![1] - me[1]);
        const gone = Math.hypot(to![0] - from![0], to![1] - from![1]);
        // It points along the line between them.
        const cross =
          (from![0] - me[0]) * (to![1] - from![1]) -
          (from![1] - me[1]) * (to![0] - from![0]);
        near(cross / (far * gone), 0, 0.01);
        return [gone / far];
      });
      assert.ok(ratios.length > 15);
      near(Math.max(...ratios), Math.min(...ratios), 0.01);
    }
  });
  void test("as the universe grows the gaps do, and the galaxies don't", () => {
    const at = (size: number): Build => ({ shows: "grows", step: 3, size });
    const gap = (size: number): number => long(loops(at(size), "gap0"), 0);
    near(gap(1.5) / gap(0.75), 2, 0.02);
    const wide = (size: number): number =>
      long(loops(at(size), "held2", "one1", "middle"), 0);
    near(wide(1.5), wide(0.75), 1e-6);
  });
  void test("Andromeda's stars alone can't turn it, and its halo can", () => {
    const off = (of: (r: number) => number): number =>
      D.TURNING.reduce((s, [r, v, e]) => s + ((v - of(r)) / e) ** 2, 0) /
      D.TURNING.length;
    assert.ok(off((r) => L.turns(r)) < 1, `${off((r) => L.turns(r))}`);
    assert.ok(off(L.byStars) > 5, `${off(L.byStars)}`);
    near(L.turns(30), 208, 2);
    const { bulge, disk, halo } = L.ANDROMEDA;
    near(halo.mass / (bulge.mass + disk.mass), 10.4, 0.2);
    // With none of it, the two lines are one.
    const b = { shows: "dark", halo: 0 };
    near(
      span(loops(b, "withHalo"), 1)[0],
      span(loops(b, "starsOnly"), 1)[0],
      0.02,
    );
  });
  void test("the supernovae fit dark energy, and not matter alone", () => {
    const off = (of: L.Made): number =>
      Math.sqrt(
        D.DIMMED.reduce(
          (s, [v, m]) => s + (m - C.SET - L.dimAt(v, of)) ** 2,
          0,
        ) / D.DIMMED.length,
      );
    assert.ok(off(L.MODELS.ours) < 0.08, `${off(L.MODELS.ours)}`);
    assert.ok(off(L.MODELS.noDark) > 0.3);
  });
  void test("the slices are the shares, and add up to all", () => {
    assert.equal(
      C.PARTS.reduce((s, p) => s + p.share, 0),
      100,
    );
    const area = (key: string): number => {
      const [l] = loops({ shows: "dark", step: 1 }, key, "slice");
      return Math.abs(
        l!.reduce((s, [x, y], i) => {
          const [a, b] = l![(i + 1) % l!.length]!;
          return s + (x * b - a * y) / 2;
        }, 0),
      );
    };
    near(area("darkMatter") / area("ordinary"), 27 / 5, 0.05);
    near(area("darkEnergy") / area("darkMatter"), 68 / 27, 0.05);
  });
  void test("each team's bar is as wide as its doubt", () => {
    for (const { key, v, by } of C.ARGUED) {
      const [a, z] = span(loops({ shows: "dark", step: 3 }, key, "range"), 0);
      near(a, C.onX(C.RATE, v - by), 0.01, key);
      near(z, C.onX(C.RATE, v + by), 0.01, key);
    }
  });
  void test("the Sun and the arms are where they were measured", () => {
    const [x, y] = middle(loops({}, "theSun", "ring"));
    near(x, C.WAY.at[0], 0.01);
    near(y, C.WAY.at[1] - G.SUN_OUT * C.WAY.kpc, 0.01);
    for (const a of G.ARMS) {
      const bend = G.placed(a.out, a.bend);
      const line = G.armLine(a, a.ends[0], a.ends[1], 400);
      assert.ok(
        Math.min(
          ...line.map(([p, q]) => Math.hypot(p - bend[0], q - bend[1])),
        ) < 0.15,
        a.name,
      );
    }
    near(C.SUN_YEAR, 212, 2);
  });
  void test("the same stars make the band: nearly all lie low in our sky, most of them toward the middle", () => {
    const all = G.skyStars();
    const low = all.filter(({ at }) => Math.abs(at[1]) < 0.11);
    assert.ok(low.length / all.length > 0.9);
    const toward = all.filter(({ at }) => Math.abs(at[0]) < 0.5);
    assert.ok(toward.length / all.length > 0.75);
  });
  void test("each window is as wide as it says, and its things to scale in it", () => {
    for (const [step, key, part, meters] of [
      [0, "theEarth", "earthHere", 6.371e6],
      [1, "theMoon", "moonPath", 3.844e8],
      [7, "theEdge", "view", 46.1e9 * C.LY],
    ] as const) {
      const wide = long(loops({ shows: "far", step }, key, part), 0);
      near(wide / 2, C.inWindow(meters, C.STOPS[step].out), 0.03, key);
    }
    assert.equal(C.lightTakes(8.5846), "1.3 seconds");
    assert.match(C.lightTakes(C.STOPS[2].out), /hours/);
  });
  void test("what is written in the walk goes by where the window is", () => {
    assert.match(said({ shows: "far", out: 20.9 }), /Our galaxy\n/);
    near(C.stopAt(22.5), 5, 1e-9);
    near(C.stopAt(7), 0, 1e-9);
  });
  void test("the meeting ends with both in one, and begins as far apart as they are", () => {
    near(L.metAt(0).apart, 780, 1);
    assert.ok(L.metAt(4).apart > 60);
    assert.ok(L.metAt(10).apart < 5);
  });
  void test("unevenness only ever grows, and the web with it", () => {
    near(L.grown(1), 1, 1e-9);
    assert.ok(L.grown(0.1) < L.grown(0.5));
    // While all was matter it grew as the universe did.
    near(L.grown(0.2) / L.grown(0.1), 2, 0.03);
    // In equal squares of the grid: even at first, and heaped later.
    const uneven = (much: number): number => {
      const n = new Map<string, number>();
      for (const [x, y] of L.webAt(much)) {
        const k = `${Math.floor(x / 4)},${Math.floor(y / 4)}`;
        n.set(k, (n.get(k) ?? 0) + 1);
      }
      return Math.max(...n.values());
    };
    assert.ok(uneven(0) < 30 && uneven(1) > 60);
  });
  void test("the map is NASA's, whole, and as warm as it is cool", () => {
    assert.equal(D.SKY.length, 48);
    const all = D.SKY.flatMap((r) =>
      r
        .split("")
        .filter((c) => c !== ".")
        .map((c) => Number.parseInt(c, 36) - 17.5),
    );
    assert.equal(all.length, 3807);
    near(all.reduce((a, b) => a + b, 0) / all.length, 0, 0.5);
    // 10 millionths of a degree to a level: some 50 on the whole.
    const spread = Math.sqrt(all.reduce((a, b) => a + b * b, 0) / all.length);
    near(spread * 10, 52, 3);
  });
  void test("no step and no moment between has a fault in it", () => {
    for (const shows of C.COSMOS_VIEWS) {
      for (let s = 0; s <= 2 * C.LAST[shows]; s++) {
        const b = { shows, step: s / 2 };
        assert.deepEqual(issues(draw("Cosmos", b)), [], JSON.stringify(b));
      }
    }
  });
  void test("what isn't there is refused in words", () => {
    assert.throws(
      () => elsAt({ shows: "began", step: 2 }),
      /"step" goes from 0 to 1/,
    );
    assert.throws(
      () => elsAt({ shows: "glow", step: 2, size: 1.5 }),
      /"size" goes from 0\.01 to 1/,
    );
  });
  void test("it says what isn't known, and takes no side", () => {
    assert.match(said({}), /Nobody has ever seen it from outside/);
    assert.match(
      said({ shows: "kinds", step: 2 }),
      /as likely that they never/,
    );
    assert.match(said({ shows: "dark", step: 1 }), /Nobody knows what/);
    assert.match(said({ shows: "dark", step: 2 }), /strong enough yet/);
  });
});
