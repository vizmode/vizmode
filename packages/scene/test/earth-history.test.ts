/**
 * How old the Earth is, and its story (earth-history.ts): the age is the
 * slope of Patterson's own numbers, and Kelvin's sum is his; every
 * million years has a square; the lands are where the published model has
 * them; each date has its doubt; and what comes next is worked out.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as M from "../src/earth-history.ts";
import { drawnKeys } from "../src/unseen.ts";
import { PIECES } from "../src/earth-history-shapes.ts";
import { toUnit } from "../src/sphere.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "EarthHistory";
type Shown = Partial<M.EarthHistoryBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "age"];
const steps = (shows: M.EarthView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.EARTH_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.EARTH_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.EarthHistoryBuild => ({
  shows: "age",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawEarthHistory(build(p));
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
const size = (d: 0 | 1, p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), d);
  return b - a;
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
    .join(" ")
    .replace(/\s+/g, " ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);
/** When `f` comes to `to` between two times, for an `f` that only grows. */
const when = (
  f: (x: number) => number,
  to: number,
  lo: number,
  hi: number,
): number => {
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (f(m) < to) {
      lo = m;
    } else {
      hi = m;
    }
  }
  return lo;
};

void suite(
  "how old the Earth is, and its story",
  { concurrency: false },
  () => {
    void test("the meteorites' lead falls on one line, and its slope is the age", () => {
      const age = when(M.slopeAt, M.SLOPE, 1e9, 6e9) / 1e9;
      // Inside what Patterson allowed, 4.55 give or take 0.07.
      assert.ok(age > 4.45 && age < 4.62, `${age}`);
      for (const [key, x, y] of M.LEAD) {
        assert.ok(near(y, M.onLine(x), 0.45), key);
      }
      // So does the Earth's, from mud of the deep sea.
      const [a, b] = M.SEA_LEAD;
      assert.ok(near(b, M.onLine(a), 0.6));
      // They are drawn where they are measured.
      const at = shapes({ step: 3 }, "meteorites").map((o) => [
        (span(o, 0)[0] + span(o, 0)[1]) / 2,
        (span(o, 1)[0] + span(o, 1)[1]) / 2,
      ]);
      for (const [key, x, y] of M.LEAD) {
        const [u, v] = M.leadAt(x, y);
        assert.ok(
          at.some((q) => near(q[0]!, u, 1e-3) && near(q[1]!, v, 1e-3)),
          key,
        );
      }
      assert.ok(M.slopeAt(4e9) < M.SLOPE && M.slopeAt(5e9) > M.SLOPE);
      const said = written({});
      for (const w of [
        "4.03 billion",
        "4.4 billion",
        "4.55 billion",
        "4.54 billion",
      ]) {
        assert.ok(said.includes(w), w);
      }
    });

    void test("Kelvin's sum comes out as his did, and is far off by the Earth's true age", () => {
      assert.ok(near(M.erf(1), 0.842701, 1e-6) && M.erf(0) < 1e-6);
      const ma = M.kelvinAge();
      assert.ok(near(ma, 96, 1.5), `${ma}`);
      // That long after, it gets hotter by what he knew of mines.
      assert.ok(near(M.heatAt(0.1, ma) / 0.1, M.KELVIN.slope * 1000, 0.1));
      assert.ok(near(M.KELVIN.slope * 1000, 36, 0.6));
      assert.ok(ma > M.KELVIN.from && ma < M.KELVIN.to);
      assert.equal(Math.round(M.heatAt(0.1, M.AGE) / 0.1), 5);
      const p = { shows: "guesses" } as const;
      const bar = (key: string): number => size(0, p, key, "guessBar");
      assert.ok(
        near(bar("pattersonSaid") / bar("rocksSaid"), 4550 / 2000, 1e-2),
      );
      assert.match(written(p), /96 million years.*John Perry/);
    });

    void test("every square is there, and a life, writing and people are to scale", () => {
      const count = (step: number, key: string): number[] =>
        shapes({ shows: "squares", step }, key).length === 0
          ? []
          : [0, 1, 2, 3, 4, 5].map(
              (i) => shapes({ shows: "squares", step }, key, `hue${i}`).length,
            );
      const first = count(0, "millions");
      assert.deepEqual(first, [509, 1531, 1961, 287, 186, 66]);
      assert.equal(
        first.reduce((a, b) => a + b, 0),
        M.AGE,
      );
      const said = written({ shows: "squares", step: 0 });
      for (const n of first) {
        assert.ok(said.includes(n.toLocaleString("en-US")), `${n}`);
      }
      assert.deepEqual(count(1, "thousands").slice(0, 3), [685, 310, 5]);
      assert.deepEqual(count(2, "years").slice(0, 2), [920, 80]);
      assert.equal(Math.round(1e6 / M.SPANS.life), 12500);
      // Squares are square, and a thousand fit in one.
      for (const level of [0, 1, 2] as const) {
        const { n } = M.LEVELS[level];
        const [x0, y0, x1, y1] = M.cellOf(level, n - 1);
        assert.ok(near(x1 - x0, y1 - y0) && y0 >= -1e-9 && x1 <= 1 + 1e-9);
        assert.ok(M.cellOf(level, 0)[3] === 1);
      }
      assert.ok(near(M.FRAME[2] - M.FRAME[0], M.FRAME[3] - M.FRAME[1]));
      // Nothing is drawn outside the frame on the way.
      for (const step of [0.25, 0.5, 0.75, 1.5, 1.8]) {
        for (const key of ["millions", "thousands", "years"]) {
          for (const q of shapes({ shows: "squares", step }, key).flat()) {
            assert.ok(
              q[0] >= M.FRAME[0] - 1e-6 &&
                q[0] <= M.FRAME[2] + 1e-6 &&
                q[1] >= M.FRAME[1] - 1e-6 &&
                q[1] <= M.FRAME[3] + 1e-6,
              `${step} ${key}`,
            );
          }
        }
      }
    });

    void test("the lands are where the published model has them", () => {
      // By the GPlates web service, for the same model.
      const KNOWN = [
        [
          "north",
          [-95, 45],
          {
            100: [-44.9, 47.0],
            200: [-26.4, 19.0],
            300: [-22.3, 6.7],
            500: [-142.8, -0.8],
          },
        ],
        [
          "africa",
          [20, -25],
          {
            100: [7.5, -38.6],
            200: [6.5, -42.3],
            300: [-32.0, -61.1],
            500: [-179.6, -40.2],
          },
        ],
        [
          "south",
          [-55, -10],
          {
            100: [-20.2, -11.6],
            200: [-11.2, -18.0],
            300: [-27.9, -32.6],
            500: [-141.7, -53.2],
          },
        ],
        [
          "india",
          [78, 18],
          {
            100: [51.9, -38.7],
            200: [50.3, -29.4],
            300: [51.9, -61.7],
            500: [130.4, -41.4],
          },
        ],
        [
          "australia",
          [134, -25],
          {
            100: [133.7, -58.4],
            200: [98.0, -44.8],
            300: [134.5, -55.8],
            500: [126.1, -1.3],
          },
        ],
      ] as const;
      for (const [land, at, then] of KNOWN) {
        const found = PIECES.some(
          (p, i) =>
            p.land === land &&
            Object.entries<readonly [number, number]>(then).every(
              ([ma, [lon, lat]]) => {
                const [a, b] = [
                  toUnit(...M.placeThen(i, toUnit(at[0], at[1]), Number(ma))),
                  toUnit(lon, lat),
                ];
                return (
                  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.006
                );
              },
            ),
        );
        assert.ok(found, land);
      }
      for (const [i, p] of PIECES.entries()) {
        assert.ok(
          p.turns.length % 3 === 0 && p.from <= (p.turns.length * 50) / 3,
        );
        // Today each is where it is.
        const u = toUnit(10, 20);
        const [lon, lat] = M.placeThen(i, u, 0);
        assert.ok(near(lon, 10, 1e-6) && near(lat, 20, 1e-6));
        for (const ma of [0, 130, 275, 600]) {
          assert.ok(near(Math.hypot(...M.turnBack(p, ma)), 1, 1e-9));
        }
      }
      // 300 million years ago one side holds nearly all of the land.
      const side = (step: number, key: string): number =>
        shapes({ shows: "continents", step }, key)
          .filter((o) => o.length > 2)
          .reduce(
            (a, o) =>
              a +
              Math.abs(
                o.reduce((b, [x, y], k) => {
                  const [u, v] = o[(k + 1) % o.length]!;
                  return b + x * v - u * y;
                }, 0) / 2,
              ),
            0,
          ) -
        Math.PI * 2.33 * 2.33;
      assert.ok(side(1, "oneSide") > 5 * side(1, "otherSide"));
      assert.match(written({ shows: "continents" }), /CC BY 4\.0/);
      assert.deepEqual(
        [0, 1, 2, 3, 4].map((n) => Math.round(M.whenAt(n))),
        [500, 300, 200, 100, 0],
      );
    });

    void test("each part of the story has its time on the scale, and how sure it is", () => {
      let before = Infinity;
      for (const [step, e] of M.STORY.entries()) {
        const p = { shows: "story", step } as const;
        assert.ok(e.from >= e.to && e.from < before, e.key);
        before = e.from;
        const [x0, x1] = span(shapes(p, "rangeMark").flat(), 0);
        assert.ok(near(x0, Math.min(7.38, M.stripAt(e.from)), 1e-3), e.key);
        assert.ok(x1 >= M.stripAt(e.to) - 1e-3 || e.to === 0, e.key);
        const said = written(p);
        assert.ok(said.includes(e.when) && said.includes("How sure?"), e.key);
        assert.ok(e.sure.length > 0);
      }
      // The Moon comes after the blow, and the ice covers all but once.
      assert.ok(!has({ shows: "story", step: 0 }, "moonDisc"));
      assert.ok(has({ shows: "story", step: 1 }, "moonDisc"));
      assert.ok(has({ shows: "story", step: 5 }, "iceDisc"));
      assert.ok(!has({ shows: "story", step: 6 }, "iceDisc"));
    });

    void test("the ages are to scale, and follow on one another", () => {
      const p = { shows: "names" } as const;
      for (const e of M.ERAS) {
        assert.ok(
          near(
            size(0, p, `${e.key}Era`),
            (14.9 * (e.from - e.to)) / 538.8,
            1e-3,
          ),
        );
        assert.ok(M.PERIODS.some(([, from]) => from === e.from));
      }
      assert.equal(M.EONS.at(-1)!.to, M.ERAS[0].from);
      for (const [i, [name, from]] of M.PERIODS.entries()) {
        assert.ok(i === 0 || from < M.PERIODS[i - 1]![1], name);
        assert.ok(written(p).includes(name), name);
      }
      assert.ok(near(538.8 / M.AGE, 1 / 8, 0.01));
    });

    void test("what comes next is worked out from the Sun's light, and isn't near", () => {
      assert.ok(
        near(M.sunAt(0), 1, 1e-12) && near(M.sunAt(-4.57), 0.714, 1e-3),
      );
      assert.ok(near(M.sunAt(0.1) - 1, 0.01, 0.002));
      const [a, b] = M.LOSES.map(M.whenSun) as [number, number];
      assert.ok(a > 0.95 && a < 1.1 && b > 1.7 && b < 2);
      const [x0, x1] = span(shapes({ shows: "next" }, "rangeBand").flat(), 0);
      assert.ok(near(x0, M.sunPoint(a)[0], 1e-3));
      assert.ok(near(x1, M.sunPoint(b)[0], 1e-3));
      assert.ok(M.OXYGEN.mean < b);
      const said = written({ shows: "next" });
      assert.match(said, /in 1 to 2 billion/);
      assert.match(said, /None of this is near/);
      assert.ok(near(1e6 / M.SPANS.people, 3000, 250));
      assert.doesNotMatch(said, /doom|destroy|disaster|terrible|boil/i);
    });

    void test("nothing is out of place, and every state has words of its own", () => {
      for (const p of ALL) {
        assert.deepEqual(issues(draw(USE, p)), [], name(p));
      }
      for (const shows of M.EARTH_VIEWS) {
        const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
        assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
      }
    });

    void test("every state stays in its bounds, with an anchor on each part it has", () => {
      const [x0, y0, x1, y1] = M.EARTH_HISTORY_BOUNDS;
      for (const p of ALL) {
        for (const m of marks(p)) {
          const box = markBox(m);
          assert.ok(
            box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
            `${name(p)}: ${m.key}`,
          );
        }
        const here = drawnKeys(els(p));
        for (const [part, at] of Object.entries(
          M.earthHistoryAnchors(build(p)),
        )) {
          assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
          const close = Math.min(
            ...shapes(p, part)
              .flat()
              .map((q) => Math.hypot(q[0] - at[0], q[1] - at[1])),
          );
          assert.ok(
            close < 0.25 || of(p, part).some((m) => inside(m, at)),
            `${name(p)}: ${part} has no ink there`,
          );
        }
      }
    });

    void test("no word touches another, or a line it isn't written on, at any whole step", () => {
      for (const p of STATES) {
        const words = texts(els(p)).map(([key]) => {
          const ps = marks(p)
            .filter((m) => `${m.key}/`.includes(`${key}/`))
            .flatMap((m) => outlines(m).flat());
          assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
          return { key, x: span(ps, 0), y: span(ps, 1) };
        });
        const loose = marks(p)
          .filter((m) => !words.some((w) => `${m.key}/`.includes(`${w.key}/`)))
          // What words are written on: the chart, a bar, a band.
          .filter(
            (m) =>
              !/\/(chartPaper|heatPaper|sunPaper|guessBar|\w+Bar|\w+Era)$/.test(
                m.key,
              ),
          )
          .flatMap((m) =>
            outlines(m).map((o) => ({ key: m.key, points: [...o] })),
          );
        for (const [i, a] of words.entries()) {
          for (const b of words.slice(i + 1)) {
            assert.ok(
              a.x[1] + 0.1 < b.x[0] ||
                b.x[1] + 0.1 < a.x[0] ||
                a.y[1] < b.y[0] ||
                b.y[1] < a.y[0],
              `${name(p)}: ${a.key} touches ${b.key}`,
            );
          }
          for (const { key, points } of loose) {
            const [x, y] = [span(points, 0), span(points, 1)];
            assert.ok(
              a.x[1] < x[0] ||
                a.x[0] > x[1] ||
                a.y[1] < y[0] ||
                a.y[0] > y[1] ||
                // A bent line has room within its own box.
                !points.some((q, k) =>
                  [0, 0.25, 0.5, 0.75].some((u) => {
                    const o = points[k + 1] ?? q;
                    const [s, t] = [
                      q[0] + (o[0] - q[0]) * u,
                      q[1] + (o[1] - q[1]) * u,
                    ];
                    return s > a.x[0] && s < a.x[1] && t > a.y[0] && t < a.y[1];
                  }),
                ),
              `${name(p)}: ${a.key} lies over ${key}`,
            );
          }
        }
      }
    });

    void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
      for (const shows of M.EARTH_VIEWS) {
        for (const n of [-0.1, last({ shows }) + 0.1]) {
          const [why = ""] = issues(draw(USE, { shows, step: n }));
          assert.match(why, /prop "step"/);
          assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
        }
      }
      for (const p of STATES) {
        const here = drawnKeys(els(p));
        const absent = M.EarthHistory.absent!(
          M.EarthHistory.props.parse(p),
          {} as never,
        );
        for (const [part, how] of Object.entries(absent)) {
          assert.ok(!here.has(part), `${name(p)} ${part}`);
          const shows = M.EARTH_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
  },
);
