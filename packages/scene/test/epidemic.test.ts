/**
 * How an epidemic spreads (src/epidemic.ts, src/epidemic-run.ts): each run
 * goes by its rules and comes out the same; many runs come out as the law
 * says; the people, lines, bars and words drawn are counts of the runs;
 * only one thing is changed at a time; the model's line is the nearest it
 * has to the school's; and nothing is forecast or recommended.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as E from "../src/epidemic.ts";
import * as R from "../src/epidemic-run.ts";
import type { Vec } from "../src/geometry.ts";
import * as libm from "../src/libm.ts";
import type { Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "Epidemic";
type At = readonly [E.EpidemicView, number, number?];
const every = (per: number): At[] =>
  E.EPIDEMIC_VIEWS.flatMap((shows) =>
    counts(E.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
/** Each view that `time` plays, on its way. */
const PLAYING: At[] = E.PLAYED.flatMap((shows) =>
  counts(E.LAST[shows]).flatMap((step) =>
    [0, 13, 40, 70].map((time): At => [shows, step, time]),
  ),
);
const ALL: At[] = [...every(4), ...PLAYING];
const frameAt = ([shows, step, time]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step, ...(time === undefined ? {} : { time }) });
const elsAt = ([shows, step, time = 100]: At): Element[] =>
  E.drawEpidemic({ shows, step, time });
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
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);
const numbers = (s: string): number[] =>
  (s.match(/\d+(\.\d+)?/g) ?? []).map(Number);
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );

/** The share of a crowd an epidemic reaches in the end, by the law: z = 1 - exp(-r z). */
function reaches(r: number): number {
  let z = 1;
  for (let i = 0; i < 400; i++) {
    z = 1 - libm.exp(-r * z);
  }
  return z;
}
/** Every run the drawing uses. */
const RUNS: readonly R.Run[] = [
  R.runOf(E.MAIN),
  ...E.CHANGES.map((_, k) => E.changed(k)),
  ...E.SEEDS.flatMap((s) => [E.crowdOf(s, false), E.crowdOf(s, true)]),
];
const main = R.runOf(E.MAIN);

void suite("an epidemic", () => {
  void test("each run keeps its own rules, and comes out the same again", () => {
    for (const run of RUNS) {
      const { caught, over, by, vaccinated, order, meetings, setup } = run;
      assert.deepEqual(R.runOnce(setup), run);
      let day = 0;
      for (const m of meetings) {
        assert.ok(m.day >= day && m.to !== m.from);
        day = m.day;
        // Whoever meets someone is sick then, and immune is immune.
        assert.ok(caught[m.from]! <= m.day && m.day < over[m.from]!);
        assert.equal(
          m.came === "immune",
          vaccinated[m.to]! || caught[m.to]! < m.day,
        );
      }
      const passed = meetings.filter((m) => m.came === "caught");
      assert.equal(passed.length, order.length - (setup.first ?? 1));
      for (const m of passed) {
        assert.equal(caught[m.to], m.day);
        assert.equal(by[m.to], m.from);
      }
      assert.equal(new Set(order).size, order.length);
      for (const i of order) {
        assert.ok(!vaccinated[i]! && over[i]! > caught[i]!);
      }
      for (const d of [0, 5.5, 20, 60]) {
        const n = R.countAt(run, d);
        assert.equal(n.well + n.vaccinated + n.sick + n.past, R.CROWD);
      }
    }
  });

  void test("many runs die out, and reach as many, as the law says", () => {
    const seeds = counts(499).map((s) => s + 1000);
    for (const uneven of [false, true]) {
      const ever = seeds.map((seed) => R.everOf(R.runOnce({ seed, uneven })));
      const took = ever.filter((n) => n >= E.TOOK_OFF);
      const died = 1 - took.length / seeds.length;
      // How likely the line of one sick person ends: for a stay of any
      // length q solves q = mean of 1 / (1 + r (1 - q)), over how strong.
      let q = 0;
      for (let i = 0; i < 2000; i++) {
        const by = (r: number): number => 1 / (1 + r * (1 - q));
        q = uneven ? 0.2 * by(4 * R.R0) + 0.8 * by(0.25 * R.R0) : by(R.R0);
      }
      assert.ok(near(died, q, 0.065), `${died} die out, and not ${q}`);
      const mean = sum(took) / took.length / R.CROWD;
      assert.ok(near(mean, reaches(R.R0), 0.02), `${mean} caught it`);
    }
  });

  void test("each change alone leaves about 1.5 infected by each, and all together fewer than one", () => {
    const seeds = counts(599).map((s) => s + 2000);
    const each = E.CHANGES.slice(0, 6).map((c) => {
      const n = seeds.map((seed) => {
        const run = R.runOnce({ seed, ...c });
        return R.passedOn(run)[0]!;
      });
      return sum(n) / n.length;
    });
    // The first infects a little fewer than in an endless crowd.
    assert.ok(each[0]! > 2.15 && each[0]! < 2.6, `${each[0]}`);
    for (const r of each.slice(1, 5)) {
      assert.ok(r > 1.2 && r < 1.65, `${r}`);
    }
    assert.ok(each[5]! < 0.6, `${each[5]}`);
  });

  void test("only what is changed changes: the same people, sick as long", () => {
    const before = E.changed(0);
    for (const k of counts(6).slice(1)) {
      const run = E.changed(k);
      const { seed, first } = run.setup;
      assert.deepEqual([seed, first], [E.BEFORE.seed, E.BEFORE.first]);
      for (const i of run.order.filter((j) => before.caught[j]! < Infinity)) {
        assert.ok(
          near(
            run.over[i]! - run.caught[i]!,
            before.over[i]! - before.caught[i]!,
          ),
        );
      }
      assert.ok(R.peakOf(run).n < R.peakOf(before).n);
    }
    // Lifted early: until that day it is the run that is never lifted.
    const [kept, lifted] = [E.changed(1), E.changed(6)];
    const until = E.CHANGES[6]!.until!;
    const upTo = (r: R.Run): readonly R.Meeting[] =>
      r.meetings.filter((m) => m.day < until);
    assert.deepEqual(upTo(lifted), upTo(kept));
    // The peak is lower and later, and the total nearly the same.
    assert.ok(R.peakOf(lifted).n < 0.6 * R.peakOf(before).n);
    assert.ok(R.peakOf(lifted).day > 2 * R.peakOf(before).day);
    assert.ok(R.everOf(lifted) > 0.95 * R.everOf(before));
    assert.ok(R.everOf(kept) < 0.75 * R.everOf(before));
  });

  void test("the people drawn, and the numbers under them, are the run's on that day", () => {
    const check = (at: At, run: R.Run, day: number): void => {
      const n = R.countAt(run, day);
      const w = wordsAt(at);
      for (const s of ["well", "sick", "past", "vaccinated"] as const) {
        // A head and shoulders each.
        assert.equal(
          loops(at, "people", s).length,
          2 * n[s],
          `${at.join(" ")} ${s}`,
        );
        if (s !== "vaccinated" || n[s] > 0) {
          assert.equal(numbers(w.get(`${s}Is`)!)[0], n[s]);
        }
      }
    };
    for (const step of counts(E.LAST.crowd, 4)) {
      check(["crowd", step], main, E.dayAt(main, step));
    }
    for (const at of [...STEPS, ...PLAYING].filter((a) => a[0] === "changes")) {
      const day = (E.CHANGE_PANEL.days * (at[2] ?? 100)) / 100;
      check(at, E.changed(at[1]), day);
    }
    assert.equal(
      new Set(counts(R.CROWD - 1).map((i) => E.seatOf(i).join(" "))).size,
      R.CROWD,
    );
  });

  void test("the line of the sick is counted from them, its peak too", () => {
    const p = E.SICK_PANEL;
    const at: At = ["crowd", 4];
    const line = E.sickLine(p, main, E.dayAt(main, 4));
    for (const [x, y] of line.slice(0, -1)) {
      const day = ((x - p.x[0]) / (p.x[1] - p.x[0])) * p.days;
      const n = ((y - p.y[0]) / (p.y[1] - p.y[0])) * p.most;
      assert.ok(near(n, Math.round(n)));
      assert.ok(
        [-1e-6, 1e-6].some((e) => near(R.countAt(main, day + e).sick, n)),
        `${n} sick on day ${day}`,
      );
    }
    const top = E.onPanel(p, 0, R.peakOf(main).n)[1];
    assert.ok(near(span([line], 1)[1], top));
    assert.ok(near(span(loops(at, "sickLine"), 1)[1], top, 0.01));
    assert.match(said(["crowd", 2]), new RegExp(`${R.peakOf(main).n} of 300`));
  });

  void test("it turns when about as many can still catch it as the law says", () => {
    const day = R.peakOf(main).day;
    const met = main.meetings.filter(
      (m) => m.day >= day - 1 && m.day < day + 1,
    );
    const can = met.filter((m) => m.came !== "immune").length / met.length;
    assert.ok(near(can, 1 / R.R0, 0.1));
    const w = wordsAt(["crowd", 3]);
    assert.equal(numbers(w.get("nowIsShare")!)[0], Math.round(100 * can));
    const bars = loops(["crowd", 3], "stillCan").map((l) => span([l], 0));
    const wide = (b: [number, number]): number => b[1] - b[0];
    assert.ok(near(wide(bars[1]!) / 5.1, can, 1e-3));
  });

  void test("the tree holds the first ten and all they infected, and R0 is counted from it", () => {
    const tree = E.treeOf(main);
    const ten = main.order.slice(0, E.EARLY);
    const gave = main.order.filter((i) => ten.includes(main.by[i]!));
    assert.deepEqual(
      new Set(tree.map((b) => b.who)),
      new Set([...ten, ...gave]),
    );
    // One line to each but the first.
    assert.equal(loops(["tree", 0], "branches").length, tree.length - 1);
    assert.equal(loops(["tree", 0], "branches").length, gave.length);
    for (const b of tree.filter((x) => main.by[x.who]! >= 0)) {
      const up = tree.find((x) => x.who === main.by[b.who])!;
      assert.ok(up.at[0] < b.at[0]);
    }
    const w = wordsAt(["tree", 1]);
    const each = ten.map((_, i) => numbers(w.get(`gave${i}`)!)[1]!);
    assert.equal(sum(each), gave.length);
    assert.match(
      said(["tree", 1]),
      new RegExp(
        `passed it to ${gave.length} people\\. That is ${(gave.length / 10).toFixed(1)} each`,
      ),
    );
  });

  void test("R is counted by when people caught it, and falls below 1", () => {
    const all = E.SPANS.map(([a, b]) => R.rOver(main, a, b));
    assert.equal(sum(all.map((s) => s.people)), R.everOf(main));
    assert.equal(
      Math.round(sum(all.map((s) => s.people * s.r))),
      R.everOf(main) - 1,
    );
    const bars = loops(["tree", 2], "rBars").map((l) => span([l], 1));
    const one = span(loops(["tree", 2], "one"), 1);
    const foot = bars[0]![0];
    const unit = (one[0] + one[1]) / 2 - foot;
    for (const [i, { r }] of all.entries()) {
      assert.ok(near((bars[i]![1] - foot) / unit, r, 0.01));
    }
    assert.ok(all[0]!.r > 2 && all.at(-1)!.r < 1);
  });

  void test("each real range is drawn where it was published", () => {
    assert.deepEqual(
      E.REAL.map(({ low, high, mid }) => [low, mid, high]),
      [
        [1.19, 1.28, 1.37],
        [1.47, 1.8, 2.27],
        [1.1, 1.95, 10],
        [1.4, 2.79, 6.49],
        [12, undefined, 18],
      ],
    );
    const at: At = ["tree", 3];
    const base = span(loops(at, "realBase"), 0);
    const on = (x: number): number =>
      (20 * (x - base[0])) / (base[1] - base[0]);
    for (const [i, l] of loops(at, "ranges").entries()) {
      const [a, b] = span([l], 0);
      const { low, high, said: name } = E.REAL[i]!;
      assert.ok(near(on(a), low, 0.02) && near(on(b), high, 0.02));
      assert.deepEqual(
        numbers(name).map((x) => x.toFixed(1)),
        [low, high].map((x) => x.toFixed(1)),
      );
    }
    assert.match(said(at), /For flu it is R, which is lower than R0/);
    assert.match(said(["tree", 4]), /isn't a fixed property of a germ/);
  });

  void test("the peak and the total of each change are drawn beside those before it", () => {
    for (const k of counts(6)) {
      const at: At = ["changes", k];
      const w = wordsAt(at);
      const values = (r: R.Run): number[] => [R.peakOf(r).n, R.everOf(r)];
      const now = values(E.changed(k));
      const before = values(E.changed(0));
      for (const [i, b] of ["peaks", "totals"].entries()) {
        assert.equal(Number(w.get(`${b}Is2`)), now[i]);
        const wide = (key: string): number => {
          const [x0, x1] = span(loops(at, key), 0);
          return x1 - x0;
        };
        if (k > 0) {
          assert.equal(numbers(w.get(`${b}Was`)!)[0], before[i]);
          const ratio = wide(`${b}Now`) / wide(`${b}Before`);
          assert.ok(near(ratio, now[i]! / before[i]!, 0.01));
        }
      }
    }
  });

  void test("twelve runs are the first twelve, and their numbers their own", () => {
    assert.deepEqual(E.SEEDS, counts(11));
    for (const step of [0, 1]) {
      const at: At = ["chance", step];
      const all: number[] = E.SEEDS.map((s) =>
        R.everOf(E.crowdOf(s, step === 1)),
      );
      const w = wordsAt(at);
      for (const [i, n] of all.entries()) {
        assert.equal(numbers(w.get(`reached${i}`)!)[0], n);
      }
      const died = all.filter((n) => n < E.TOOK_OFF).length;
      assert.match(said(at), new RegExp(`in ${died} of the 12`, "i"));
      // None is in between, so "died out" is not a matter of where to cut.
      assert.ok(all.every((n) => n < 10 || n > 200));
    }
  });

  void test("one bar for each who caught it, as tall as how many they infected", () => {
    const at: At = ["chance", 2];
    for (const [key, run] of [
      ["evenBars", main],
      ["unevenBars", E.unevenRun()],
    ] as const) {
      const n = R.passedOn(run);
      const each = run.order.map((i) => n[i]!).toSorted((a, b) => b - a);
      const bars = loops(at, key).map((l) => span([l], 1));
      assert.equal(bars.length, R.everOf(run));
      const tall = bars.map(([a, b]) => b - a);
      for (const [i, m] of each.entries()) {
        assert.ok(near(tall[i]! / 0.105, m, 0.2));
      }
      const none = each.filter((m) => m === 0).length;
      assert.match(
        said(at),
        new RegExp(`${none} of ${R.everOf(run)} infected no one`),
      );
    }
    // By the run's own rule a fifth does four fifths; counted, a little more.
    assert.ok(E.topFifth(E.unevenRun()) > 0.75);
    for (const [key, n] of [
      ["sarsFew", 73],
      ["sarsSome", 21],
      ["sarsMany", 6],
    ] as const) {
      assert.equal(loops(["chance", 3], key).length, 2 * n);
    }
  });

  void test("the equations lose nobody, turn at N over R0, and end where the law says", () => {
    const all = R.solve([R.CROWD - 1, 1, 0], R.RATES, 300);
    for (const v of all) {
      assert.ok(near(sum(v), R.CROWD, 1e-8));
    }
    const top = all.reduce((b, v) => (v[1] > b[1] ? v : b));
    assert.ok(near(top[0], R.CROWD / R.R0, 3));
    assert.ok(near(1 - all.at(-1)![0] / R.CROWD, reaches(R.R0), 0.002));
    // It is the crowd's own average.
    const peaks = counts(299)
      .map((s) => R.runOnce({ seed: s + 5000, first: 5 }))
      .map((r) => R.peakOf(r).n);
    assert.ok(near(sum(peaks) / peaks.length, top[1], 10));
    assert.match(
      said(["equations", 3]),
      new RegExp(`${R.countAt(main, R.peakOf(main).day).well} could still`),
    );
  });

  void test("no rates or start near the school's come nearer to the boys in bed", () => {
    const off = (rates: R.Rates, start: number): number => {
      const all = R.solve([E.BOYS - start, start, 0], rates, 13, 20);
      return sum(
        E.IN_BED.map((n, d) => {
          const by = all[20 * d]![1] - n;
          return by * by;
        }),
      );
    };
    const start = E.SCHOOL_START[1];
    const best = off(E.SCHOOL, start);
    for (const [b, g, i] of [
      [0.01, 0, 0],
      [-0.01, 0, 0],
      [0, 0.005, 0],
      [0, -0.005, 0],
      [0, 0, 0.05],
      [0, 0, -0.05],
    ] as const) {
      const { beta, gamma } = E.SCHOOL;
      const other = { ...E.SCHOOL, beta: beta + b, gamma: gamma + g };
      assert.ok(off(other, start + i) > best);
    }
    // Avilov and others find 16 to 16.5 boys for models like it.
    assert.ok(near(Math.sqrt(best / E.IN_BED.length), 16, 0.1));
    const p = E.SCHOOL_PANEL;
    const dots = loops(["school", 0], "schoolSick").map((l) => span([l], 1));
    for (const [d, [a, b]] of dots.entries()) {
      assert.ok(near((a + b) / 2, E.onPanel(p, d, E.IN_BED[d]!)[1], 1e-3));
    }
    assert.ok(E.schoolTotal() > 700);
    assert.match(
      said(["school", 2]),
      new RegExp(`${E.schoolTotal()} boys catching it.* 512 fell ill`),
    );
  });

  void test("says that it is made up, and neither forecasts nor recommends", () => {
    assert.match(said(["crowd", 0]), /A made-up germ in a made-up crowd/);
    assert.match(said(["tree", 3]), /None is a forecast/);
    assert.match(said(["equations", 4]), /not a forecast/);
    for (const k of counts(5)) {
      assert.match(said(["changes", k]), /was made up.*Real ones vary/);
    }
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\b(should|must|ought|will|government|policy|lockdown|mandates?|round)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words written on what they name.
    const under =
      /\/(stillCan|noLonger|firstTen|rBars|reasons|missing|boxBack)$/;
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
    const [x0, y0, x1, y1] = E.EPIDEMIC_BOUNDS;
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
    const why = (props: Record<string, unknown>): string => {
      const found = draw(USE, props).issues[0];
      return found === undefined ? "" : JSON.stringify(found);
    };
    assert.match(why({ step: 9 }), /goes from 0 to 4/);
    assert.match(why({ shows: "changes", time: 101 }), /0 to 100/);
    assert.match(why({ step: 1, time: 5 }), /moves the days/);
    assert.ok(STANDARD_COMPONENTS.has(USE));
  });
});
