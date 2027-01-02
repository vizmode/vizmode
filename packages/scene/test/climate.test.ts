/**
 * The greenhouse effect and climate change (src/climate.ts,
 * src/climate-model.ts, src/climate-data.ts): the layer obeys the laws of
 * heat, and gives Earth's temperatures; every bit of heat gets out; the
 * lines, bars and dots are the records', and the words' numbers are
 * worked out from them; and nobody is blamed, frightened or told what to
 * do.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as D from "../src/climate-data.ts";
import * as M from "../src/climate-model.ts";
import * as C from "../src/climate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Climate";
type At = readonly [C.ClimateView, number];
const every = (per: number): At[] =>
  C.CLIMATE_VIEWS.flatMap((shows) =>
    counts(C.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const ALL = every(8);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] => C.drawClimate({ shows, step });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const said = (at: At): string => [...wordsAt(at).values()].join(" ");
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
const long = (at: At, key: string, d: 0 | 1): number => {
  const [a, b] = span(loops(at, key), d);
  return b - a;
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);
const mean = (l: readonly number[]): number => sum(l) / l.length;
const number = (s: string): number =>
  Number(/−?[\d,]+(\.\d+)?/.exec(s)![0].replaceAll(",", "").replace("−", "-"));
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );
/** How many times 2 goes into a number, by halving and by square roots. */
function twos(x: number): number {
  let n = 0;
  let left = x;
  while (left >= 2) {
    left /= 2;
    n += 1;
  }
  let part = 1;
  for (let i = 0; i < 45; i++) {
    left *= left;
    part /= 2;
    if (left >= 2) {
      left /= 2;
      n += part;
    }
  }
  return n;
}

void suite("the greenhouse effect and climate change", () => {
  void test("without the gases the ground is at -18 °C, by the law of heat", () => {
    // By bisection on the law itself, in kelvins.
    let [low, high] = [200, 300];
    for (let i = 0; i < 60; i++) {
      const k = (low + high) / 2;
      if (5.670374e-8 * k * k * k * k < 240) {
        low = k;
      } else {
        high = k;
      }
    }
    assert.ok(near(M.warmth(M.TAKEN_IN), low - 273.15, 1e-6));
    assert.ok(near(low - 273.15, -18, 0.2));
    assert.ok(near(M.warmth(M.glow(14)), 14, 1e-9));
    assert.match(said(["effect", 0]), /about −18 °C/);
  });

  void test("the layer makes no heat and loses none, at every moment", () => {
    for (const step of counts(C.LAST.effect, 8)) {
      const f = C.effectAt(step);
      // What the ground gives off goes by or is taken up, and what is
      // taken up comes off again, half each way.
      assert.ok(near(f.through + 2 * f.back, f.up, 1e-9));
      assert.ok(near(f.out, f.through + f.back, 1e-9));
      assert.ok(f.share >= 0 && f.share < 1);
    }
    for (const step of [0, 1, 2, 4, 5]) {
      const f = C.effectAt(step);
      // Settled: as much leaves as comes in, and the ground's books balance.
      assert.ok(near(f.out, M.TAKEN_IN, 1e-6), `step ${step}: ${f.out}`);
      assert.ok(near(M.TAKEN_IN + f.back, f.up, 1e-6));
    }
  });

  void test("twice the gas holds back 3.9 at once, and 3 °C makes it up", () => {
    const at = C.effectAt(3);
    assert.ok(near(M.TAKEN_IN - at.out, 3.93, 1e-9));
    assert.equal(at.ground, 14);
    assert.ok(near(C.effectAt(4).ground, 17, 1e-9));
    for (const ppm of [180, 280, 420, 560, 1120]) {
      const ground = M.settled(ppm);
      const more = ppm >= 280 ? twos(ppm / 280) : -twos(280 / ppm);
      assert.ok(near(ground, 14 + 3 * more, 1e-9), `${ppm}`);
      const f = M.flows(ground, M.takenUp(ppm, ground));
      assert.ok(near(f.out, 240, 1e-6));
    }
    // On the way, less goes out than comes in until it has settled.
    for (const step of [3.2, 3.5, 3.9]) {
      assert.ok(C.effectAt(step).out < M.TAKEN_IN);
    }
  });

  void test("every bit of heat ends in space, and leaves the ground as often as the law says", () => {
    const share = M.takenUp(M.BEFORE, M.WAS);
    const law = 1 / (1 - share / 2);
    const times = (w: M.Way): number => w.filter((x) => x === "ground").length;
    const many = M.waysOf(99, 6000, share);
    assert.ok(near(mean(many.map(times)), law, 0.05));
    const straight = many.filter((w) => w.length === 2).length / 6000;
    assert.ok(near(straight, 1 - share, 0.02));
    for (const w of [...many.slice(0, 300), ...C.WAYS]) {
      assert.equal(w[0], "ground");
      assert.equal(w.at(-1), "space");
      assert.equal(w.filter((x) => x === "space").length, 1);
    }
    assert.ok(near(sum(C.WAYS.map(times)), 24 * law, 2));
    assert.deepEqual(M.waysOf(3, C.BITS, share), C.WAYS);
    const at: At = ["effect", 2];
    assert.equal(loops(at, "wayEnds").length, C.BITS);
    const taken = C.WAYS.flat().filter((x) => x === "gas").length;
    assert.equal(loops(at, "takenUp").length, taken);
    const by = C.WAYS.filter((w) => w.length === 2).length;
    assert.equal(loops(at, "straightWays").length, by);
    assert.match(said(at), new RegExp(`${by} go straight there`));
  });

  void test("the arrows are as wide as what they carry, and the numbers on them too", () => {
    for (const step of [0, 1, 3, 4]) {
      const at: At = ["effect", step];
      const f = C.effectAt(step);
      const w = wordsAt(at);
      const wide = (key: string): number => {
        const [l] = loops(at, key);
        const xs = l!.map((p) => p[0]).toSorted((a, b) => a - b);
        // The head is wider by the same on both sides.
        return xs.at(-1)! - xs[0]! - 0.26;
      };
      const all: [string, string, number][] = [
        ["sunlight", "sunN", M.TAKEN_IN],
        ["fromGround", "upN", step === 0 ? f.up : f.up * f.share],
      ];
      if (step > 0) {
        all.push(
          ["straightOut", "throughN", f.through],
          ["upAgain", "upAgainN", f.back],
          ["backAgain", "downN", f.back],
        );
      }
      for (const [key, text, watts] of all) {
        assert.ok(near(wide(key) / C.WIDE, watts, 0.5), `${step} ${key}`);
        assert.equal(number(w.get(text)!), Math.round(watts));
      }
      const ratio = long(at, "goesOut", 1) / long(at, "comesIn", 1);
      assert.ok(near(ratio, f.out / M.TAKEN_IN, 1e-3));
      assert.equal(number(w.get("isNow")!), Math.round(f.ground));
    }
  });

  void test("air's dots are in air's shares, and each part of the effect in its own", () => {
    assert.equal(C.AIR_DOTS.length, 2500);
    assert.equal(sum(C.AIR.map((g) => g.of)), 10000);
    for (const [k, g] of C.AIR.entries()) {
      const n = loops(["gases", 0], g.key).length;
      assert.equal(n, C.AIR_DOTS.filter((d) => d === k).length);
      assert.ok(near(n * C.PER_DOT, g.of, C.PER_DOT));
    }
    assert.equal(loops(["gases", 0], "carbonDioxide").length, 1);
    assert.equal(sum(C.SHARES.map((g) => g.of)), 100);
    for (const [step, all] of [
      [2, C.SHARES],
      [3, C.MORE],
    ] as const) {
      const unit = long(["gases", step], all[0].key, 0) / all[0].of;
      for (const g of all) {
        const at: At = ["gases", step];
        assert.ok(near(long(at, g.key, 0) / unit, g.of, 0.05));
        assert.equal(number(wordsAt(at).get(`${g.key}N`)!), g.of);
      }
    }
  });

  void test("the records are whole, and agree with one another", () => {
    assert.equal(D.HADLEY.length, 175);
    assert.equal(D.NASA.length, 145);
    assert.equal(D.NOAA.length, 175);
    assert.ok(near(mean(D.HADLEY.slice(0, 51)), 0, 0.005));
    for (const [from, l] of [
      [1880, D.NASA],
      [1850, D.NOAA],
    ] as const) {
      // All three are set level over 1951 to 1980.
      const of30 = (start: number, m: readonly number[]): number =>
        mean(m.slice(1951 - start, 1981 - start));
      assert.ok(near(of30(from, l), of30(1850, D.HADLEY), 0.005));
      const apart = mean(
        l.slice(1950 - from).map((n, i) => Math.abs(n - D.HADLEY[100 + i]!)),
      );
      assert.ok(apart < 0.05, `${apart}`);
    }
    assert.ok(Math.max(...C.LAST_TEN) - Math.min(...C.LAST_TEN) < 0.1);
    // The IPCC has 1.09 for 2011 to 2020, by these and others.
    assert.ok(near(mean(D.HADLEY.slice(161, 171)), 1.09, 0.05));
    // And 20 cm of sea level from 1901 to 2018.
    const gauge = (y: number): number => D.GAUGES.find(([a]) => a === y)![1];
    assert.ok(near(gauge(2020) - gauge(1900), 21, 2));
    // Ice and air meet: before industry it was about 280.
    const [, latest] = D.ICE.reduce((a, b) => (b[0] < a[0] ? b : a));
    assert.ok(near(latest, 280, 6));
    assert.ok(D.CO2.every((n, i) => i === 0 || n > D.CO2[i - 1]!));
  });

  void test("each record is drawn where its numbers are, and the words' numbers are its own", () => {
    const ends = loops(["measured", 0], "co2Ends").map(middle);
    for (const [i, [y, n]] of (
      [
        [1959, D.CO2[0]!],
        [C.CO2_TO, D.CO2.at(-1)!],
      ] as const
    ).entries()) {
      const want = C.onPanel(C.CO2_PANEL, y, n);
      assert.ok(near(ends[i]![0], want[0], 1e-3));
      assert.ok(near(ends[i]![1], want[1], 1e-3));
    }
    assert.match(said(["measured", 0]), /316 parts.*427 in 2025/);
    assert.match(said(["measured", 1]), /about 174 and 299/);
    const bars = loops(["measured", 4], "septemberBars").map((l) =>
      span([l], 1),
    );
    assert.equal(bars.length, D.SEPT_ICE.length);
    for (const [i, [a, b]] of bars.entries()) {
      const p = C.SEPT_PANEL;
      const tall = ((b - a) / (p.y[1] - p.y[0])) * 8;
      assert.ok(near(tall, D.SEPT_ICE[i]!, 1e-3));
    }
    const carbon = loops(["causes", 0], "c13Dots").map(middle);
    assert.equal(carbon.length, D.C13.length);
    for (const [i, [y, d]] of D.C13.entries()) {
      const want = C.onPanel(C.C13_PANEL, y, d);
      assert.ok(near(carbon[i]![1], want[1], 1e-3), `${y}`);
    }
    const years = loops(["differs", 0], "eachYear").map(middle);
    assert.equal(years.length, D.HADLEY.length);
    for (const [i, n] of D.HADLEY.entries()) {
      const want = C.onPanel(C.YEARS_PANEL, 1850 + i, n);
      assert.ok(near(years[i]![1], want[1], 1e-3));
    }
  });

  void test("the sun hasn't brightened while it warmed, and natural causes alone don't warm", () => {
    const over = (l: readonly number[], a: number, b: number): number =>
      mean(l.slice(a - 1850, b - 1850 + 1));
    // By whole cycles of the sun, about 11 years each.
    assert.ok(over(D.SUN, 2009, 2019) < over(D.SUN, 1976, 1986));
    assert.ok(over(D.HADLEY, 2009, 2019) > over(D.HADLEY, 1976, 1986) + 0.5);
    assert.ok(Math.abs(over(D.NATURAL, 2010, 2019)) < 0.1);
    assert.ok(near(over(D.BOTH, 2010, 2019), over(D.HADLEY, 2010, 2019), 0.15));
    const last = D.BAND.at(-1)!;
    assert.equal(last[0], 2019);
    // By then the two don't overlap, and what was measured is in one.
    assert.ok(last[1] > last[4]);
    const measured = over(D.HADLEY, 2015, 2019);
    assert.ok(measured > last[1] && measured < last[2] && measured > last[4]);
    const mid = span(loops(["causes", 1], "noChange"), 0)[0];
    for (const h of C.HEIGHTS) {
      const [a, b] = span(loops(["causes", 1], h.key), 0);
      assert.ok(h.low < 0 ? a < mid - 0.5 : b > mid + 0.5, h.key);
    }
  });

  void test("the feedbacks and the range are the IPCC's, and add up", () => {
    assert.ok(near(C.ALONE, 1.22, 0.01));
    const net = C.PLANCK - sum(C.FEEDBACKS.map((f) => f.of));
    // With the feedbacks it is about 3, well inside the likely range.
    const warms = 3.93 / net;
    assert.ok(warms > C.IN_THE_END.likely[0] && warms < C.IN_THE_END.likely[1]);
    const at: At = ["feedbacks", 1];
    for (const f of C.FEEDBACKS) {
      assert.ok(near(long(at, f.key, 0) / C.ADDS_PANEL.each, f.of, 1e-3));
      assert.equal(number(wordsAt(at).get(`${f.key}N`)!), f.of);
    }
    const in2: At = ["feedbacks", 2];
    assert.ok(
      near(long(in2, "likely", 0) / long(in2, "veryLikely", 0), 1.5 / 3, 1e-3),
    );
  });

  void test("the more is given off in all, the warmer, and the next 20 years hardly differ", () => {
    const ends = D.PATHS.map(C.endOf);
    for (const [i, p] of D.PATHS.entries()) {
      const [x, y] = middle(loops(["paths", 1], `${p.key}Dot`)[0]!);
      const want = C.onPanel(C.TONS_PANEL, p.tons, ends[i]!);
      assert.ok(near(x, want[0], 1e-3) && near(y, want[1], 1e-3));
      if (i > 0) {
        assert.ok(p.tons > D.PATHS[i - 1]!.tons);
        assert.ok(ends[i]! > ends[i - 1]!);
      }
    }
    // The IPCC's own best estimates for 2081 to 2100.
    for (const [i, t] of [1.4, 1.8, 2.7, 3.6, 4.4].entries()) {
      assert.ok(near(ends[i]!, t, 0.1), `${ends[i]} and not ${t}`);
    }
    const spread = (year: number): number => {
      const all = D.PATHS.map((p) => p.at.find(([y]) => y === year)![1]);
      return Math.max(...all) - Math.min(...all);
    };
    assert.ok(spread(2040) < 0.45);
    assert.ok(spread(2095) > 3);
  });

  void test("gives each number its year or its source, and nobody orders", () => {
    for (const at of STEPS) {
      const note = wordsAt(at).get("note");
      assert.ok(note !== undefined && note.length > 8, at.join(" "));
    }
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\b(should|must|ought|need to|crisis|catastroph\w*|disaster\w*|emergency|alarm\w*|hoax|doom\w*|guilty|fault|China|India|America|Europe|round|In truth|likelier)\b/i,
    );
    assert.match(said(["paths", 0]), /not forecasts/);
    assert.match(
      said(["effect", 5]),
      /Not a pane of glass.*Not the ozone hole/,
    );
  });

  void test("no word touches another, and no shape lies on one", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words written on what they name.
    const under =
      /\/(ground|sunlight|fromGround|upAgain|backAgain|cards|vaporLoopCards|iceLoopCards|likely|veryLikely|sure|ranged|open)$/;
    for (const at of ALL) {
      const frame = frameAt(at).marks.filter((m) => m.opacity > 0.05);
      const keys = textKeys(elsAt(at));
      const all = keys.flatMap((k) => {
        const l = frame
          .filter((m) => `/${m.key}/`.includes(`${k}/`))
          .flatMap(outlines);
        return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
      });
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.includes(k.split("/").at(-1)!),
          );
          const gap = both ? 0 : 0.03;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${at.join(" ")}: ${a.k} close to ${b.k}`,
          );
        }
      }
      for (const m of frame) {
        if (
          under.test(m.key) ||
          keys.some((k) => `/${m.key}/`.includes(`${k}/`))
        ) {
          continue;
        }
        const l = outlines(m);
        const by = m.width / 2;
        const [mx, my] = [span(l, 0), span(l, 1)];
        for (const b of all) {
          if (
            mx[0] - by > b.x[1] ||
            mx[1] + by < b.x[0] ||
            my[0] - by > b.y[1] ||
            my[1] + by < b.y[0]
          ) {
            continue;
          }
          for (const u of counts(1, 8)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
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
        e.kind === "text"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = C.CLIMATE_BOUNDS;
    for (const at of ALL) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });

  void test("refuses a step that isn't there, in words for its author", () => {
    const why = (props: Record<string, unknown>): string =>
      JSON.stringify(draw(USE, props).issues[0] ?? "");
    assert.match(why({ step: 9 }), /goes from 0 to 5/);
    assert.match(why({ shows: "paths", step: 3 }), /goes from 0 to 2/);
  });
});
