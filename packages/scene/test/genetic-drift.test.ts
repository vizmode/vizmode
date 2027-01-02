/**
 * Genetic drift (genetic-drift.ts): the runs play the same every time and
 * favor neither version; what the words say of beetles, vials, runs and
 * islands is counted here from what is drawn; and the square's areas are
 * the counts it gives.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as E from "../src/genetic-drift.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "GeneticDrift";
type Shown = Partial<E.DriftBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "luck"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.DriftView, each: number): Shown[] =>
  along(0, E.LAST[shows], E.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = E.DRIFT_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.DRIFT_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.DriftBuild => ({
  shows: "luck",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawGeneticDrift(build(p));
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
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

void suite("genetic drift", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  /** The numbers a drawing's words give, in order. */
  const numbers = (said: string): number[] =>
    [...said.replace(/(\d),(\d{3})/g, "$1$2").matchAll(/\d+(?:\.\d+)?/g)].map(
      ([n]) => Number(n),
    );

  void test("plays the same every time, each young with a copy from each of two parents", () => {
    for (const plan of [E.SMALL, E.LARGE, { ...E.SMALL, gain: E.GAIN }]) {
      const [a, b] = [E.history(1, plan), E.history(1, plan)];
      assert.deepEqual(a, b);
      assert.notDeepEqual(a, E.history(2, plan));
      assert.equal(E.blues(a[0]!), plan.blue);
      for (const [g, now] of a.entries()) {
        assert.equal(now.blue.length, plan.animals * 2);
        for (const [i, from] of now.from.entries()) {
          assert.equal(now.blue[i], a[g - 1]!.blue[from]);
          assert.ok(i % 2 === 0 || from >> 1 !== now.from[i - 1]! >> 1);
        }
      }
    }
  });

  void test("favors neither version: over many runs the shares even out, and one that is gone stays gone", () => {
    const runs = E.runsOf(2000, { ...E.SMALL, generations: 10 });
    const mean = runs.reduce((sum, r) => sum + r.at(-1)!, 0) / runs.length / 20;
    assert.ok(Math.abs(mean - 0.5) < 0.02, String(mean));
    for (const r of runs) {
      for (const [g, n] of r.entries()) {
        assert.ok(
          g === 0 || (r[g - 1] !== 0 && r[g - 1] !== 20) || n === r[g - 1],
        );
      }
    }
  });

  void test("says of the beetles what is drawn", () => {
    for (const step of [0, 1, 2]) {
      const p: Shown = { shows: "luck", step };
      assert.equal(count(p, "parents", "heads"), 10);
      assert.equal(count(p, "parents", "blue"), 10);
      assert.equal(count(p, "parents", "gold"), 10);
    }
    const told = numbers(written({ shows: "luck" }, "Said"));
    assert.deepEqual(told.slice(0, 2), [
      count({ shows: "luck" }, "parents", "blue"),
      20,
    ]);
    assert.deepEqual(told.slice(2, 4), [
      count({ shows: "luck" }, "young", "blue"),
      20,
    ]);
    // Parents that pass on nothing are those no line leaves.
    const starts = shapes({ shows: "luck" }, "passed").map((l) => l[0]![0]);
    const without = shapes({ shows: "luck" }, "parents", "heads").filter(
      (h) => {
        const [x] = middle(h);
        return !starts.some((s) => Math.abs(s - x) < 0.4);
      },
    );
    assert.equal(starts.length, 20);
    assert.equal(told[4], without.length);
    for (const step of [0, 0.5, 1, 1.7, 2, 3, 4]) {
      const p: Shown = { shows: "sizes", step };
      for (const [side, animals] of [
        ["few", 10],
        ["many", 200],
      ] as const) {
        assert.equal(count(p, side, "heads"), animals);
        const blue = count(p, side, "beetles", "blue");
        assert.equal(blue + count(p, side, "beetles", "gold"), animals * 2);
        assert.deepEqual(numbers(written(p, `${side}Said`)), [
          blue,
          animals * 2,
        ]);
      }
    }
  });

  void test("tells what every run came to, as its line ends", () => {
    const check = (p: Shown, group: string, side: string): void => {
      const [low, , high] = shapes(p, side, "levels").map((l) => l[0]![1]);
      const runs = of(p, group, side)
        .filter((m) => m.key.endsWith("Runs"))
        .flatMap((m) => outlines(m).map((l) => l.at(-1)![1]));
      assert.equal(runs.length, E.RUNS, `${name(p)} ${side}`);
      const at = (y: number): number =>
        runs.filter((e) => near(e, y, 1e-4)).length;
      const [blue, gold] = [at(high!), at(low!)];
      const told = texts(els(p))
        .filter(
          ([k]) =>
            k.endsWith(`${side}Fates1`) &&
            (group === "told" || k.includes(`/${group}/`)),
        )
        .map(([, s]) => s)[0]!;
      assert.deepEqual(
        numbers(told),
        [blue, gold, E.RUNS - blue - gold],
        `${name(p)} ${side}: ${told}`,
      );
    };
    for (const side of ["few", "many"]) {
      check({ shows: "runs", step: 2 }, "told", side);
      check({ shows: "selection", step: 0 }, "driftAlone", side);
      check({ shows: "selection", step: 1 }, "withPull", side);
    }
    // Selection pulls one way, and in a small population luck can still win.
    const won = (gain: number, plan: E.Plan): number[] =>
      ["blue", "gold"].map((f) =>
        E.tally(
          E.runsOf(E.RUNS, gain === 0 ? plan : { ...plan, gain }).map((r) =>
            E.fateOf(r.at(-1)!, plan.animals * 2),
          ),
          f as E.Fate,
        ),
      );
    const [few, many] = E.PULLED.map(([, plan]) => plan);
    assert.ok(won(E.GAIN, few!)[0]! > won(0, few!)[0]!);
    assert.ok(won(E.GAIN, few!)[1]! > 0);
    assert.ok(
      E.runsOf(E.RUNS, { ...many!, gain: E.GAIN }).every(
        (r) => r.at(-1)! > 300,
      ),
    );
  });

  void test("fills each of 107 vials by its share, and counts those with one version left", () => {
    for (const [step, g] of E.VIAL_STOPS.entries()) {
      const p: Shown = { shows: "vials", step };
      assert.equal(E.vialGeneration(step), g);
      const glass = shapes(p, "glass").map((o) => span(o, 0)[0]);
      assert.equal(glass.length, E.VIALS);
      const [blue, gold] = [
        shapes(p, "vials", "blue"),
        shapes(p, "vials", "gold"),
      ];
      const both = blue.length + gold.length - E.VIALS;
      assert.deepEqual(numbers(written(p, "vialSaid")), [
        g,
        E.VIALS - gold.length,
        E.VIALS - blue.length,
        both,
      ]);
      const tall = (o: readonly Vec[]): number => span(o, 1)[1] - span(o, 1)[0];
      const sum = (all: readonly Vec[][]): number =>
        all.reduce((n, o) => n + tall(o), 0);
      const copies = E.runsOf(E.VIALS, E.VIAL).reduce((n, r) => n + r[g]!, 0);
      assert.ok(
        near(
          sum(blue) / (sum(blue) + sum(gold)),
          copies / (E.VIALS * 32),
          1e-3,
        ),
      );
    }
  });

  void test("a version takes over as often as its share now, give or take luck", () => {
    const p: Shown = { shows: "odds" };
    for (const [i, key] of ["fresh", "even", "common"].entries()) {
      const start = E.ODDS[i]!;
      assert.equal(count(p, key, "beganBlue"), start);
      assert.equal(count(p, key, "beganBlue") + count(p, key, "beganGold"), 20);
      const blue = count(p, key, "endedBlue");
      assert.equal(blue + count(p, key, "endedGold"), 100);
      assert.deepEqual(numbers(written(p, `${key}Said`)), [blue]);
      assert.deepEqual(numbers(written(p, `${key}Start`)), [
        start,
        20,
        start * 5,
      ]);
      const share = start / 20;
      assert.ok(
        Math.abs(blue / 100 - share) <
          2.5 * Math.sqrt((share * (1 - share)) / 100),
      );
      assert.ok(E.winners(100, 10, start).every((f) => f !== "both"));
      const many = E.winners(3000, 10, start);
      assert.ok(Math.abs(E.tally(many, "blue") / 3000 - share) < 0.03, key);
    }
  });

  void test("draws the seals left, those now, and the letters that differ", () => {
    assert.equal(
      count({ shows: "bottleneck", step: 0 }, "beforehand", "seals"),
      20,
    );
    assert.equal(
      count({ shows: "bottleneck", step: 1 }, "fewLeft", "seals"),
      E.SEALS.left,
    );
    assert.equal(
      count({ shows: "bottleneck", step: 2 }, "cameBack", "seals") *
        E.SEALS.each,
      E.SEALS.now,
    );
    assert.equal(
      count({ shows: "bottleneck" }, "variety", "before"),
      E.SEALS.before,
    );
    assert.equal(
      count({ shows: "bottleneck" }, "variety", "after"),
      E.SEALS.after,
    );
    assert.ok(
      near(E.SEALS.before, 0.00142 * 1e5, 0.5) &&
        near(E.SEALS.after, 0.000176 * 1e5, 0.5),
    );
  });

  void test("puts a pair on each of seven islands, from the large one's lizards, and counts their copies", () => {
    const p: Shown = { shows: "founders", step: 1 };
    const isles = shapes(p, "smallIslands");
    assert.equal(isles.length, E.ISLANDS);
    assert.equal(count(p, "pairs", "heads"), 2 * E.ISLANDS);
    const { source, pairs } = E.pickedPairs();
    assert.equal(new Set(pairs.flat()).size, 2 * E.ISLANDS);
    assert.equal(source.length, 32);
    const mixes = isles.map((isle, i) => {
      const x = span(isle, 0);
      const inside = (part: string): number =>
        shapes(p, "pairs", part).filter(
          (o) => middle(o)[0] > x[0] && middle(o)[0] < x[1],
        ).length;
      assert.equal(inside("blue") + inside("gold"), 4);
      assert.deepEqual(numbers(written(p, `share${i}`)), [inside("blue"), 4]);
      return inside("blue");
    });
    assert.ok(new Set(mixes).size > 1);
  });

  void test("the square's areas are the counts it gives, beside 93 people", () => {
    const p: Shown = { shows: "square" };
    const c = E.EARWAX.group;
    const { people, p: blue, q: gold, expected } = E.square(c);
    assert.equal(people, 93);
    assert.equal(count(p, "people", "blue"), 2 * c.both + c.mixed);
    assert.equal(count(p, "people", "gold"), 2 * c.none + c.mixed);
    assert.ok(near(blue + gold, 1));
    assert.ok(near(expected.both + expected.mixed + expected.none, people));
    const area = (...keys: readonly string[]): number =>
      shapes(p, "areas", ...keys).reduce((n, o) => {
        const [x, y] = [span(o, 0), span(o, 1)];
        return n + (x[1] - x[0]) * (y[1] - y[0]);
      }, 0);
    const [b, m, g] = ["bothBlue", "oneOfEach", "bothGold"].map((k) => area(k));
    const all = b! + m! + g!;
    for (const [drawn, says] of [
      [b, expected.both],
      [m, expected.mixed],
      [g, expected.none],
    ] as const) {
      assert.ok(near((drawn! / all) * people, says, 1e-3));
    }
    assert.deepEqual(numbers(written(p, "expectedSaid")), [
      19.9,
      46.2,
      26.9,
      c.both,
      c.mixed,
      c.none,
    ]);
    const copies: Shown = { shows: "square", step: 1 };
    assert.deepEqual(numbers(written(copies, "copiesSaid")), [
      count(copies, "copies", "blueCopies") +
        count(copies, "copies", "goldCopies"),
      count(copies, "copies", "blueCopies"),
      count(copies, "copies", "goldCopies"),
    ]);
  });

  void test("the bars are as long as the people they stand for, and all as one group miss the square", () => {
    const p: Shown = { shows: "yardstick" };
    const all = E.square(E.EARWAX.all);
    assert.equal(all.people, 2504);
    const wide = (key: string): number => {
      const [x0, x1] = span(shapes(p, "pooled", key)[0]!, 0);
      return x1 - x0;
    };
    const unit = wide("counted0") / E.EARWAX.all.both;
    for (const [i, k] of (["both", "mixed", "none"] as const).entries()) {
      assert.ok(near(wide(`counted${i}`), unit * E.EARWAX.all[k], 1e-4));
      assert.ok(near(wide(`bySquare${i}`), unit * all.expected[k], 1e-4));
    }
    assert.ok(all.expected.mixed - E.EARWAX.all.mixed > 400);
    assert.deepEqual(numbers(written(p, "bySquare")), [1224, 1054, 227]);
    const still: Shown = { shows: "yardstick", step: 0 };
    const cuts = [0, 1, 2, 3].map(
      (g) => span(shapes(still, `blueShare${g}`)[0]!, 0)[1],
    );
    assert.ok(cuts.every((x) => near(x, cuts[0]!)));
    assert.equal(E.CONDITIONS.length, 5);
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of E.DRIFT_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.DRIFT_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.driftAnchors(build(p)))) {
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
    type Box = Readonly<Record<"x" | "y", readonly [number, number]>>;
    const within = ({ x, y }: Box, q: Vec): boolean =>
      q[0] > x[0] && q[0] < x[1] && q[1] > y[0] && q[1] < y[1];
    /** A line's points, no two further apart than a word is high. */
    const walked = (line: readonly Vec[]): Vec[] =>
      line.slice(1).flatMap((q, i) => {
        const from = line[i]!;
        const n = Math.max(1, Math.ceil(apart(from, q) / 0.05));
        return along(0, 1, n).map((u): Vec => [
          from[0] + (q[0] - from[0]) * u,
          from[1] + (q[1] - from[1]) * u,
        ]);
      });
    /** What a word may lie over: a card, an island, and the square's areas. */
    const GROUND = [
      "paper",
      "paperRim",
      "Island",
      "Islands",
      "bothBlue",
      "oneOfEach",
      "bothGold",
    ];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => m.glyph === undefined)
        .map((m) => ({ m, keys: m.key.split("/") }))
        .filter(({ keys }) => !GROUND.some((g) => keys.at(-1)!.endsWith(g)))
        .flatMap(({ m, keys }) =>
          outlines(m).map((points) => ({
            key: keys.at(-1)!,
            line: m.fill === null,
            points,
          })),
        );
      for (const [i, a] of boxes.entries()) {
        // On a card, a word keeps clear of its sides.
        for (const card of shapes(p, "paper")) {
          const [x, y] = [span(card, 0), span(card, 1)];
          if (
            a.x[0] > x[0] &&
            a.x[0] < x[1] &&
            a.y[0] > y[0] &&
            a.y[1] < y[1]
          ) {
            assert.ok(
              a.x[1] < x[1] - 0.12,
              `${name(p)}: ${a.key} reaches the edge of its card`,
            );
          }
        }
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
        for (const { key, line, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A line is on a word where it runs through it, and a shape also where it holds it.
          assert.ok(
            !over ||
              !(line
                ? walked(points).some((q) => within(a, q))
                : points.some((q) => within(a, q)) ||
                  insidePolygon(points, [
                    (a.x[0] + a.x[1]) / 2,
                    (a.y[0] + a.y[1]) / 2,
                  ])),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of E.DRIFT_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.GeneticDrift.absent!(
        E.GeneticDrift.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(luck|sizes|runs|vials|odds|bottleneck|founders|square|yardstick|selection)"/.exec(
            how,
          )![1] as E.DriftView;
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
