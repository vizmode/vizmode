/**
 * How a volcano erupts (volcano.ts): how thick magma is and how many
 * bubbles it has are the published formulas', and drawn as such; one
 * number moves an eruption of either kind, a little at a time; the
 * chamber is mostly crystals; four volcanoes are their measured heights;
 * and what to do is all there at every step.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as M from "../src/volcano.ts";
import { drawnKeys } from "../src/unseen.ts";
import { PROFILES } from "../src/volcano-shapes.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Volcano";
type Shown = Partial<M.VolcanoBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "inside"];
const steps = (shows: M.VolcanoView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.VOLCANO_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.VOLCANO_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.VolcanoBuild => ({
  shows: "inside",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawVolcano(build(p));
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
const area = (o: readonly Vec[]): number =>
  Math.abs(
    o.reduce((a, [x, y], i) => {
      const [u, v] = o[(i + 1) % o.length]!;
      return a + x * v - u * y;
    }, 0) / 2,
  );

void suite("how a volcano erupts", { concurrency: false }, () => {
  void test("how thick magma is comes from the published formula, and each change is one thing", () => {
    // The worked example in the paper's table 2: an andesite at 1273 K.
    const example: M.Melt = {
      oxides: {
        SiO2: 62.4,
        TiO2: 0.55,
        Al2O3: 20.01,
        FeO: 0.03,
        MnO: 0.02,
        MgO: 3.22,
        CaO: 9.08,
        Na2O: 3.52,
        K2O: 0.93,
        P2O5: 0.12,
      },
      celsius: 1273 - 273.15,
      water: 2,
    };
    assert.ok(near(M.thickness(example), 3.67, 0.01));
    const [a, silica, cooler, wet, dry] = M.CHANGES.map((c) => c.melt) as [
      M.Melt,
      M.Melt,
      M.Melt,
      M.Melt,
      M.Melt,
    ];
    assert.deepEqual(a, M.KILAUEA);
    assert.deepEqual({ ...silica, oxides: a.oxides }, a);
    assert.deepEqual({ ...cooler, celsius: silica.celsius }, silica);
    assert.deepEqual({ ...wet, water: cooler.water }, cooler);
    assert.deepEqual(wet, M.HELENS);
    assert.deepEqual({ ...dry, water: wet.water }, wet);
    // More silica and less heat thicken it; water thins it; losing it
    // leaves the thickest of all.
    const by = M.CHANGES.map((c) => M.thicker(c.melt));
    assert.ok(by[0] === 0 && by[1]! > 2 && by[2]! > by[1]! + 1.5);
    assert.ok(by[3]! < by[2]! - 2 && by[3]! > 1 && by[4]! > by[2]!);
    // The water left at the end is what such magma holds at the vent.
    assert.ok(near(M.holds(M.pressureAt(0), 930), dry.water, 0.02));
    assert.equal(Math.round(M.silicaOf(M.KILAUEA)), 51);
    assert.equal(Math.round(M.silicaOf(M.HELENS)), 72);
    const said = written({ shows: "sticky" });
    for (const w of [
      "51 parts of silica, 1,146 °C, 0.3 of water",
      "72 parts",
      "930 °C",
      "4.6 parts",
      "about 200",
      "about 30,000",
      "about 30",
      "about 100,000",
      "Worked out",
    ]) {
      assert.ok(said.includes(w), w);
    }
    for (const [i, { key }] of M.CHANGES.entries()) {
      const wide = size(0, { shows: "sticky" }, key, "thickBar");
      assert.ok(near(wide, Math.max(0.06, by[i]! * M.BARS.per), 1e-3), key);
    }
  });

  void test("the bubbles drawn at a depth are as many as the magma has there", () => {
    assert.equal(M.bubblesAt(8).share, 0);
    for (const [km, share] of [
      [3, 0.2],
      [1.4, 0.5],
      [M.BREAKS, 0.75],
    ] as const) {
      assert.ok(near(M.bubblesAt(km).share, share, 0.03), `${km}`);
    }
    // The higher, the more of them.
    for (let km = 0; km < 8; km += 0.1) {
      assert.ok(M.bubblesAt(km).share >= M.bubblesAt(km + 0.1).share);
    }
    const rows = new Map<number, number[]>();
    const all = M.froth(M.BREAKS);
    const bottom = M.PIPE.top - M.PIPE.deep * M.PIPE.perKm;
    for (const [x, y, r] of all) {
      assert.ok(x - r > M.PIPE.x0 - 1e-9 && x + r < M.PIPE.x1 + 1e-9);
      const row = Math.floor((y - bottom) / M.CELL);
      rows.set(row, [...(rows.get(row) ?? []), Math.PI * r * r]);
    }
    for (const [row, areas] of rows) {
      const y = bottom + (row + 0.5) * M.CELL;
      const km = (M.PIPE.top - y) / M.PIPE.perKm;
      const part =
        areas.reduce((a, b) => a + b, 0) / (M.CELL * (M.PIPE.x1 - M.PIPE.x0));
      // The row under the magma's top is still swelling.
      const top = M.PIPE.top - M.BREAKS * M.PIPE.perKm;
      if (top - y > M.CELL) {
        assert.ok(near(part, M.bubblesAt(km).share, 1e-6), `${km}`);
      }
    }
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(i + 1)) {
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > a[2] + b[2] - 1e-9);
      }
    }
    // None is drawn above the magma, whose top only rises.
    for (let t = 0; t <= 3; t += 0.1) {
      const y = M.PIPE.top - M.topKm(t) * M.PIPE.perKm;
      assert.ok(M.froth(M.topKm(t)).every((b) => b[1] <= y + M.CELL / 2));
      assert.ok(t === 0 || M.topKm(t) <= M.topKm(t - 0.1));
    }
    const said = written({ shows: "gas" });
    for (const w of ["no bubbles", "a fifth", "half", "three quarters"]) {
      assert.ok(said.includes(w), w);
    }
    assert.match(said, /worked out/);
    // The cap is on the bottle at first, and off once there are bubbles.
    assert.ok(!has({ shows: "gas", step: 0 }, "fizz"));
    assert.ok(has({ shows: "gas", step: 1 }, "fizz"));
  });

  void test("one number moves the magma, its bubbles, what comes out and the new layer, in both kinds", () => {
    const top = (p: Shown, ...k: string[]): number =>
      span(shapes(p, ...k).flat(), 1)[1];
    for (const [shows, side] of [
      ["inside", "volcanoDrawn"],
      ["kinds", "hawaiiKind"],
      ["kinds", "helensKind"],
    ] as const) {
      const at = (step: number): Shown => ({ shows, step });
      assert.ok(!has(at(0), "rising") && !has(at(0), "bubbles"), side);
      assert.ok(
        top(at(2), side, "rising") > top(at(1), side, "rising") + 0.1,
        side,
      );
      // Bubbles higher up are larger.
      const round = shapes(at(2), side, "bubbles")
        .map((o) => ({ y: span(o, 1)[0], wide: span(o, 0)[1] - span(o, 0)[0] }))
        .sort((a, b) => a.y - b.y);
      assert.ok(round.at(-4)!.wide > round[2]!.wide * 1.5, side);
    }
    // Sticky magma throws ash and runny magma runs, never the other way.
    const two = { shows: "kinds", step: 2 } as const;
    assert.ok(shapes(two, "helensKind", "ashCloud").length > 0);
    assert.ok(shapes(two, "hawaiiKind", "lavaRuns").length > 0);
    assert.equal(shapes(two, "hawaiiKind", "ashCloud").length, 0);
    assert.equal(shapes(two, "helensKind", "lavaRuns").length, 0);
    // Nothing comes out before the magma is on its way out.
    for (const step of [0, 0.5, 1]) {
      assert.ok(!has({ step }, "comesOut"), `${step}`);
    }
    // Afterward there is a layer more, outside all the old ones.
    assert.ok(!has({ step: 2 }, "newest"));
    for (const d of [0, 1] as const) {
      const [lo, hi] = span(shapes({ step: 3 }, "newest").flat(), d);
      const [a, b] = span(shapes({ step: 3 }, "old0").flat(), d);
      assert.ok(hi > b && (d === 1 || lo < a));
    }
  });

  void test("a magma chamber is mostly crystals", () => {
    const whole = shapes({ step: 0 }, "hotLiquid").map(area)[0]!;
    const solid = shapes({ step: 0 }, "crystals")
      .map(area)
      .reduce((a, b) => a + b, 0);
    assert.ok(solid / whole > 0.5 && solid / whole < 0.9, `${solid / whole}`);
    assert.match(written({}), /mostly crystals/);
    assert.match(written({}), /far deeper than drawn/);
  });

  void test("nothing jolts: what moves goes a little at a time", () => {
    const each = 0.05;
    for (const shows of ["inside", "kinds"] as const) {
      for (const key of ["rising", "ashCloud", "lavaRuns", "hotAsh"]) {
        let before: [number, number, number, number] | undefined;
        for (let n = 0; n <= M.LAST[shows] / each; n++) {
          const all = shapes({ shows, step: n * each }, key).flat();
          const now =
            all.length === 0
              ? undefined
              : ([...span(all, 0), ...span(all, 1)] as [
                  number,
                  number,
                  number,
                  number,
                ]);
          if (now !== undefined && before !== undefined) {
            for (const [i, v] of now.entries()) {
              assert.ok(
                Math.abs(v - before[i]!) < 0.75,
                `${shows} ${key} at ${n * each}: ${v - before[i]!}`,
              );
            }
          }
          before = now;
        }
      }
    }
  });

  void test("the four volcanoes are their measured heights, to one scale both ways", () => {
    const p = { shows: "shapes" } as const;
    for (const [key, shape] of [
      ["maunaLoa", "shieldShape"],
      ["rainier", "coneShape"],
      ["crater", "basinShape"],
      ["sunset", "speckShape"],
    ] as const) {
      const { km, m } = PROFILES[key];
      const foot = key === "maunaLoa" ? 0 : Math.min(...m);
      assert.ok(near(size(0, p, shape), km / M.KM, 1e-3), key);
      assert.ok(
        near(size(1, p, shape), (Math.max(...m) - foot) / 1000 / M.KM, 1e-3),
        key,
      );
    }
    assert.ok(
      near(size(0, p, "cinderShape"), 10 * size(0, p, "speckShape"), 1e-2),
    );
    assert.ok(near(size(0, p, "tenKm"), 10 / M.KM, 0.1));
    // The heights read are the mountains' known ones, within their line.
    for (const [key, m] of [
      ["maunaLoa", 4169],
      ["rainier", 4392],
    ] as const) {
      const high = Math.max(...PROFILES[key].m);
      assert.ok(high <= m && high > m - 60, key);
    }
    // The lake fills the basin and stays below its rim.
    const lake = shapes(p, "lake").flat();
    assert.ok(near((span(lake, 0)[1] - span(lake, 0)[0]) * M.KM, 9, 1.5));
    assert.ok(near(size(1, p, "lake"), M.DEPTH / 1000 / M.KM, 1e-3));
  });

  void test("how far each thing goes is measured along the scale, lava first and ash last", () => {
    for (const r of M.REACHES) {
      const wide = size(0, { shows: "reach" }, r.key, "farBar");
      assert.ok(near(wide, M.farX(r.km) - M.AXIS.x0, 1e-3), r.key);
    }
    assert.ok(near(M.farX(100) - M.farX(10), M.farX(10) - M.farX(1), 1e-9));
    assert.equal(Math.max(...M.REACHES.map((r) => r.km)), M.REACHES.at(-1)!.km);
    assert.match(
      written({ shows: "reach", step: 0 }),
      /under 1 km an hour.*Lava is the slowest/,
    );
    assert.match(written({ shows: "reach" }), /Ash goes the farthest/);
  });

  void test("what is known of warnings is said with what isn't, and the cooling is to scale", () => {
    const all = written({ shows: "watch" });
    assert.match(all, /3 days to 3 weeks ahead/);
    assert.match(all, /hasn't erupted/);
    assert.match(all, new RegExp(`194 eruptions.*about ${M.WARNED} in 100`));
    assert.match(all, /no sign at all/);
    assert.ok(near(size(1, { shows: "cooling" }, "coolBar"), 1.7, 1e-3));
    const cool = written({ shows: "cooling" });
    assert.match(cool, /about half a degree at the most/);
    assert.match(cool, /don't cause today's warming/);
  });

  void test("what to do is all there at every step, and the urgent line is under each picture of danger", () => {
    const full = texts(els({ shows: "act" }));
    const faint = (all: readonly Element[], dim = 1): number[] =>
      all.flatMap((e) =>
        e.kind === "group"
          ? faint(e.children, dim * ((e as { opacity?: number }).opacity ?? 1))
          : e.kind === "text"
            ? [dim]
            : [],
      );
    for (const p of steps("act", 4)) {
      assert.deepEqual(texts(els(p)), full, name(p));
      assert.ok(faint(els(p)).every((o) => o === 1));
    }
    const all = written({ shows: "act" });
    assert.match(all, /Told to leave\? Leave now\..*local emergency number/);
    assert.match(all, /Go up to high ground/);
    assert.match(all, /Not told to leave\? Stay in\./);
    for (const shows of ["inside", "reach", "watch"] as const) {
      for (const p of steps(shows, 1)) {
        assert.ok(written(p).includes(M.LEAVE), name(p));
      }
    }
    for (const p of steps("reach", 1)) {
      assert.ok(written(p).includes(M.UP));
    }
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\bdie[sd]?\b|\bdeaths?\b|\bdead\b|kill|victim|destroy|disaster|terrible|deadly/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.VOLCANO_VIEWS.filter((v) => v !== "act")) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.VOLCANO_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.volcanoAnchors(build(p)))) {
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
        // What words are written on: the rock, a bar, the sky, a card.
        .filter(
          (m) =>
            !/\/(thickBar|earthDisc|airBand|mistBand|bar|paper|paperRim)$/.test(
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
    for (const shows of M.VOLCANO_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Volcano.absent!(M.Volcano.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.VOLCANO_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
