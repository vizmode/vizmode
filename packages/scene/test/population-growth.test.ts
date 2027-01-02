/**
 * How populations grow (src/population-growth.ts, src/population-run.ts):
 * the cells keep their rules and come out the same; many runs double, and
 * hold, as the law says; one change changes one thing; the crowd of ages
 * grows on by as much as its young have children to come; what is drawn is
 * counted from the runs and the published numbers; and nothing is
 * forecast, blamed or threatened.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as G from "../src/population-growth.ts";
import * as R from "../src/population-run.ts";

const USE = "PopulationGrowth";
type At = readonly [G.GrowthView, number, number?];
const every = (per: number): At[] =>
  G.GROWTH_VIEWS.flatMap((shows) =>
    counts(G.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
/** "limits" as `time` plays it. */
const PLAYING: At[] = counts(G.LAST.limits).flatMap((step) =>
  [0, 20, 45, 60, 80].map((time): At => ["limits", step, time]),
);
const ALL: At[] = [...every(4), ...PLAYING];
const frameAt = ([shows, step, time]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step, ...(time === undefined ? {} : { time }) });
const elsAt = ([shows, step, time]: At): Element[] =>
  G.drawGrowth({ shows, step, time });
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
  Number(/[\d,]+(\.\d+)?/.exec(s)![0].replaceAll(",", ""));
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );
/** Two to any power, by multiplying and by square roots. */
const twoTo = (x: number): number => {
  let n = 1;
  for (let i = 0; i < Math.floor(x); i++) {
    n *= 2;
  }
  let root = 2;
  let left = x - Math.floor(x);
  for (let i = 0; i < 40; i++) {
    root = Math.sqrt(root);
    left *= 2;
    if (left >= 1) {
      n *= root;
      left -= 1;
    }
  }
  return n;
};

const free = R.runOf(G.FREE);
const held = R.runOf(G.LIMITED);
const RUNS = [free, held, R.runOf(G.SHRUNK), R.runOf(G.LATE)];

void suite("how populations grow", () => {
  void test("every cell comes from one alive, at a turn of its own, to a place of its own, and a run is the same again", () => {
    for (const run of RUNS) {
      assert.deepEqual(R.runOnce(run.setup), run);
      const { cells, turns } = run;
      assert.equal(cells[0]!.from, -1);
      for (const c of cells.slice(1)) {
        assert.ok(R.aliveAt(cells[c.from]!, c.born));
      }
      const split = turns.filter((t) => t.came === "divided").length;
      const died = turns.filter((t) => t.came === "died").length;
      assert.equal(cells.length, 1 + split);
      assert.equal(cells.filter((c) => c.died < Infinity).length, died);
      for (const t of turns) {
        assert.equal(R.countAt(run, t.at - 1e-9), t.n);
        if (run.setup.room === undefined) {
          assert.equal(t.came, "divided");
        }
      }
      for (const h of counts(run.setup.hours)) {
        const seats = cells.filter((c) => R.aliveAt(c, h)).map((c) => c.seat);
        assert.equal(new Set(seats).size, seats.length);
      }
    }
  });

  void test("with no limit every run doubles each hour, and its logs make a straight line", () => {
    const runs = counts(39).map((s) => R.runOnce({ seed: 100 + s, hours: 9 }));
    const by = counts(9).map((h) => mean(runs.map((r) => R.countAt(r, h))));
    for (const h of [3, 4, 5, 6, 7, 8]) {
      assert.ok(near(by[h + 1]! / by[h]!, 2, 0.06), `hour ${h}`);
    }
    for (const [h, ratio] of [
      [7, 2],
      [8, 2],
    ] as const) {
      const got = R.countAt(free, h + 1) / R.countAt(free, h);
      assert.ok(near(got, ratio, 0.1));
    }
    // The log scale puts twice as many the same way up, wherever it starts.
    const p = G.FREE_PANEL;
    const up = (n: number): number => G.onPanel(p, 0, n, 1)[1];
    for (const n of [1, 3, 20, 200]) {
      assert.ok(near(up(2 * n) - up(n), up(2) - up(1), 1e-9));
    }
    assert.ok(near(up(450), p.y[1]) && near(up(1), p.y[0]));
    // And plain before that.
    assert.ok(near(G.onPanel(p, 0, 225)[1], (p.y[0] + p.y[1]) / 2));
  });

  void test("with a limit the number holds where as many die as split", () => {
    for (const room of [G.ROOM, G.SMALLER]) {
      // By bisection on the two chances, and not by the formula it uses.
      let [low, high] = [0, room];
      for (let i = 0; i < 60; i++) {
        const n = (low + high) / 2;
        if (G.chanceTo("divide", n, room) > G.chanceTo("die", n, room)) {
          low = n;
        } else {
          high = n;
        }
      }
      assert.ok(near(R.holds(room), low, 1e-6));
      const runs = counts(19).map((s) =>
        R.runOnce({ seed: 300 + s, hours: 24, room }),
      );
      const late = runs.flatMap((r) =>
        [18, 20, 22, 24].map((h) => R.countAt(r, h)),
      );
      assert.ok(near(mean(late), low, 0.025 * low), `${mean(late)}, ${low}`);
    }
    // Once it holds, about as many split as die.
    const last = held.turns.filter((t) => t.at > 14);
    const split = last.filter((t) => t.came === "divided").length;
    const died = last.filter((t) => t.came === "died").length;
    assert.ok(split > 500 && near(split / died, 1, 0.05));
  });

  void test("only what is changed changes", () => {
    const upTo = (r: R.Run, h: number): readonly R.Turn[] =>
      r.turns.filter((t) => t.at < h);
    const shrunk = R.runOf(G.SHRUNK);
    assert.deepEqual(upTo(shrunk, 14), upTo(held, 14));
    assert.ok(near(R.countAt(shrunk, 24), R.holds(G.SMALLER), 20));
    // The limited cells split just as the free ones do, while there are few.
    assert.deepEqual(
      upTo(held, 5).map((t) => [t.at, t.came]),
      upTo(free, 5).map((t) => [t.at, t.came]),
    );
    // A late limit overshoots, falls below, and comes to the same number.
    const late = R.runOf(G.LATE);
    const [top, low] = G.topAndLow(late);
    const k = R.holds(G.ROOM);
    assert.ok(top > 1.8 * k && low < 0.75 * k);
    assert.ok(near(R.countAt(late, 24), k, 25));
    assert.match(
      said(["limits", 4]),
      new RegExp(`to ${top}, and fall to ${low} `),
    );
    const [topHeld] = G.topAndLow(held);
    assert.ok(topHeld < 1.1 * k);
  });

  void test("the cells drawn, the count and the line are the run's at that hour", () => {
    const check = (at: At, run: R.Run, hour: number): void => {
      const n = R.countAt(run, hour);
      assert.equal(loops(at, "cells").length, n, at.join(" "));
      assert.equal(number(wordsAt(at).get("count")!), n);
      const young = run.cells.filter(
        (c) => c.from >= 0 && R.aliveAt(c, hour) && hour - c.born < 1,
      );
      assert.equal(loops(at, "newest").length, young.length);
    };
    const hourOf = (stops: readonly number[], step: number): number => {
      const i = Math.min(Math.floor(step), stops.length - 2);
      return stops[i]! + (stops[i + 1]! - stops[i]!) * (step - i);
    };
    for (const step of counts(4, 4)) {
      check(["doubling", step], free, hourOf(G.HOUR_STOPS.doubling, step));
    }
    for (const at of PLAYING) {
      check(at, R.runOf(G.LIMITS[at[1]]!), (G.HOURS * at[2]!) / 100);
    }
    for (const [h, n] of G.upTo(held, 17.3)) {
      assert.equal(R.countAt(held, h), n);
    }
    // About half are new after nine hours, as the words say.
    const all = R.countAt(free, 9);
    assert.ok(near(loops(["doubling", 2], "newest").length / all, 0.5, 0.05));
    for (const [h, n] of [
      [12, 4096],
      [24, 16777216],
      [48, 281474976710656],
    ] as const) {
      assert.equal(G.doubled(h), n);
      assert.equal(number(wordsAt(["doubling", 4]).get(`many${h}`)!), n);
    }
  });

  void test("how often they split and die, as counted, is what the rule says", () => {
    const at: At = ["limits", 2];
    const often = G.oftenBy(held, 24);
    assert.ok(often.length >= 5);
    for (const b of often) {
      for (const what of ["divide", "die"] as const) {
        assert.ok(
          near(b[what], G.chanceTo(what, b.n, G.ROOM), 0.1),
          `${what} at ${b.n}`,
        );
      }
    }
    const q = G.MEET_PANEL;
    for (const [key, what] of [
      ["birthsCounted", "divide"],
      ["deathsCounted", "die"],
    ] as const) {
      const at2 = loops(at, key).map(middle);
      for (const [i, b] of often.entries()) {
        const [x, y] = G.onPanel(q, b.n, b[what]);
        assert.ok(near(at2[i]![0], x, 1e-3) && near(at2[i]![1], y, 1e-3));
      }
    }
    assert.equal(number(wordsAt(at).get("meetIs")!), 375);
    assert.equal(number(wordsAt(["limits", 3]).get("meetIs")!), 200);
  });

  void test("the herd's numbers are the published ones, and its line meets them", () => {
    const at: At = ["reindeer", 0];
    const p = G.HERD_PANEL;
    const dots = loops(at, "herdCounts").map(middle);
    for (const [i, [year, n]] of G.HERD.entries()) {
      const [x, y] = G.onPanel(p, year, n);
      assert.ok(near(dots[i]![0], x, 1e-3) && near(dots[i]![1], y, 1e-3));
      assert.equal(number(wordsAt(at).get(`herd${year}`)!), n);
    }
    assert.deepEqual(
      G.HERD.map(([, n]) => n),
      [29, 1350, 6000, 42],
    );
    // 1.32 times a year for 19 years, by multiplying.
    let n = 29;
    for (let y = 1944; y < 1963; y++) {
      assert.ok(near(G.herdAt(y), n, 1e-6 * n));
      n *= 1.32;
    }
    assert.ok(near(n / 6000, 1, 0.06));
    assert.equal(loops(at, "sixThousand").length * 100, 6000);
    const [big, small] = [
      long(at, "fortyTwo", 0),
      span(loops(at, "sixThousand").slice(0, 1), 0),
    ];
    const ratio = big / (small[1] - small[0]);
    assert.ok(near(ratio * ratio, 0.42, 0.01));
    assert.equal(loops(["reindeer", 2], "calvesBars").length, 2);
    assert.match(said(["reindeer", 2]), /one very hard winter.*is disputed/);
  });

  void test("a crowd grows on by what its young have yet to have", () => {
    const first = R.agesOf(G.CHILDREN.before, G.AT_FIRST);
    // It is the shape that stays as it is while each couple has four.
    const next = R.later5(first, G.CHILDREN.before);
    const grew = sum(next) / sum(first);
    for (const [g, n] of first.entries()) {
      assert.ok(near(next[g]!, n * grew, 1e-6 * G.AT_FIRST));
    }
    assert.ok(grew > 1.1);
    // With two each the number settles at so many births each five years,
    // for as long as people live. Each one alive has, at two for a couple,
    // the children of the parents' ages still ahead; weighed by how long
    // it takes until those come, they give that number of births.
    const ahead = first.map(
      (n, g) => (n * R.PARENTS.filter((p) => p >= g).length) / R.PARENTS.length,
    );
    const turn = 1 + mean([...R.PARENTS]);
    const births = sum(ahead) / turn;
    let lives = 0;
    let reach = 1;
    for (const l of R.LIVES) {
      lives += reach;
      reach *= l;
    }
    assert.ok(near(G.crowdAt(100) / (births * lives), 1, 0.01));
    // It goes on growing for decades, by more than half.
    for (const y of [5, 20, 40, 60]) {
      assert.ok(G.crowdAt(y) > G.crowdAt(y - 5));
    }
    assert.ok(G.crowdAt(65) > 1.5 * G.AT_FIRST);
    assert.ok(near(G.crowdAt(100) / G.crowdAt(65), 1, 0.02));
  });

  void test("the bars of ages, and who was born and died, are the crowd's", () => {
    for (const [step, year] of G.YEAR_STOPS.entries()) {
      const at: At = ["ages", step];
      const people = G.agesAt(year);
      const bars = [...loops(at, "otherAges"), ...loops(at, "parentAges")];
      assert.equal(bars.length, R.GROUPS);
      const wide = bars.map((l) => span([l], 0)).map(([a, b]) => b - a);
      assert.ok(near(sum(wide) / (2 * G.AGE_BARS.wide), sum(people), 0.5));
      assert.equal(
        number(wordsAt(at).get("crowdIs")!),
        Math.round(sum(people)),
      );
      const { births, deaths } = G.fiveYears(year);
      assert.ok(
        near(
          long(at, "birthsNow", 0) / long(at, "deathsNow", 0),
          births / deaths,
          0.01,
        ),
      );
      if (year >= 5) {
        const change = G.crowdAt(year) - G.crowdAt(year - 5);
        assert.ok(near(births - deaths, change, 1e-6));
      }
    }
    const { births, deaths } = G.fiveYears(65);
    assert.ok(near(births / deaths, 1, 0.05));
  });

  void test("the world's numbers are drawn where they were published", () => {
    const p = G.WORLD_PANEL;
    const dots = loops(["people", 0], "worldCounts").map(middle);
    for (const [i, [year, n]] of G.WORLD.entries()) {
      const [x, y] = G.onPanel(p, year, n);
      assert.ok(near(dots[i]![0], x, 1e-3) && near(dots[i]![1], y, 1e-3));
    }
    assert.ok(near(G.worldIn(1927), 2000, 30));
    assert.ok(near(G.worldIn(2022), 8000, 30));
    // The most is in 1963, and the words name it.
    const top = Math.max(...G.GROWTH_RATE);
    assert.equal(1950 + G.GROWTH_RATE.indexOf(top as never), 1963);
    assert.equal(G.GROWTH_RATE.length, 74);
    assert.match(said(["people", 1]), /1963 the world grew by 2\.3 in 100/);
    assert.match(said(["people", 1]), /In 2023 it was 0\.9/);
    for (const c of [G.SWEDEN, ...G.COUNTRIES]) {
      assert.equal(c.births.length, c.years.length);
      assert.equal(c.deaths.length, c.years.length);
    }
    // Sweden's deaths had fallen by a third before its births began to.
    const at = (y: number): number => G.SWEDEN.years.indexOf(y);
    const { births, deaths } = G.SWEDEN;
    assert.ok(deaths[at(1865)]! < 0.75 * deaths[at(1805)]!);
    assert.ok(births[at(1865)]! > births[at(1805)]!);
    const japan = G.COUNTRIES.find((c) => c.name === "Japan")!;
    assert.ok(japan.deaths.at(-1)! > japan.births.at(-1)!);
  });

  void test("each projection is as far off as it was, some high and some low", () => {
    const ends = G.PROJECTED.map((m) => {
      const [year, n] = m.for.at(-1)!;
      const came = G.WORLD.find(([y]) => y === year)![1];
      const off = G.offBy(m.made, year);
      assert.ok(near(off, n / came - 1));
      const dots = loops(["people", 4], `made${m.made}Dots`).map(middle);
      const want = G.onPanel(G.MADE_PANEL, year, 100 * off);
      assert.ok(near(dots.at(-1)![1], want[1], 1e-3));
      return off;
    });
    assert.ok(Math.max(...ends) > 0.02 && Math.min(...ends) < -0.02);
    assert.ok(ends.every((e) => Math.abs(e) < 0.055));
    assert.match(said(["people", 4]), /one of 1968 was 5 in 100 too high/);
    const peak = G.NEWEST.reduce((a, b) => (b[1] > a[1] ? b : a));
    assert.deepEqual(peak, [2084, 10289]);
  });

  void test("the equations are the cells' own, from hour 4", () => {
    const start = R.countAt(free, 4);
    for (const t of [4, 5, 6.5, 9]) {
      const want = start * twoTo(t - 4);
      assert.ok(near(G.byExponential(t) / want, 1, 1e-9));
    }
    for (const h of [5, 6, 7, 8, 9]) {
      assert.ok(near(G.byExponential(h) / R.countAt(free, h), 1, 0.08));
    }
    // The logistic one obeys its own equation, and comes near the cells.
    const k = R.holds(G.ROOM);
    for (const t of [5, 8, 10, 14]) {
      const e = 1e-4;
      const fast = (G.byLogistic(t + e) - G.byLogistic(t - e)) / (2 * e);
      const n = G.byLogistic(t);
      assert.ok(near(fast, R.RATE * n * (1 - n / k), 1e-3));
    }
    assert.ok(near(twoTo(1) - Math.E ** R.RATE, 0, 1e-9));
    for (const h of counts(24).slice(4)) {
      const off = Math.abs(G.byLogistic(h) - R.countAt(held, h));
      assert.ok(off < 0.14 * k, `hour ${h}: ${off}`);
    }
    // The tallest bar is at half of K, and past K they go down.
    const bars = loops(["equations", 2], "addedBars").map((l) => span([l], 1));
    const foot = bars[0]![0];
    const tall = bars.map(([, b]) => b - foot);
    assert.ok(near(12.5 + 25 * tall.indexOf(Math.max(...tall)), k / 2, 12.5));
    assert.ok(bars.slice(-2).every(([a]) => a < foot - 0.1));
  });

  void test("the eggs and calves are counted", () => {
    const at: At = ["strategies", 1];
    assert.equal(loops(at, "eggDots").length * 10, G.EGGS);
    assert.equal(G.CALVES_BY_50, 9);
    assert.equal(loops(at, "calvesLive").length, 2);
    assert.equal(loops(at, "calvesLost").length, G.CALVES_BY_50 - 2);
    assert.match(said(at), /2 in 7,500.*2 in about 9/);
  });

  void test("gives the UN's numbers as the UN's, and blames and threatens nobody", () => {
    assert.match(
      said(["people", 5]),
      /In 2024 the UN expected.*may move again/,
    );
    assert.match(said(["doubling", 0]), /made-up kind.*A harmless bacterium/);
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\b(overpopulat\w*|too many people|explosion|crisis|burden|threat\w*|should|must|developed|developing|third world|agar|broth|incubat\w*|round)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words written on what they name.
    const under = /\/(cards|missing|ideas)$/;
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
    const [x0, y0, x1, y1] = G.GROWTH_BOUNDS;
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

  void test("refuses a step or a time that isn't there, in words for its author", () => {
    const why = (props: Record<string, unknown>): string =>
      JSON.stringify(draw(USE, props).issues[0] ?? "");
    assert.match(why({ step: 9 }), /goes from 0 to 4/);
    assert.match(why({ shows: "limits", time: 101 }), /0 to 100/);
    assert.match(why({ step: 1, time: 5 }), /moves it on/);
  });
});
