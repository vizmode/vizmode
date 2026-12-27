/**
 * Ketosis (ketosis.ts): what leaves one place comes to another, a fatty
 * acid's carbons are all in the ketones made of it, bars and marks are
 * as long or as many as the numbers beside them, ketoacidosis climbs
 * where ketosis settles, and nothing drawn reads as advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as K from "../src/ketosis.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Ketosis";
type Shown = Partial<K.KetoBuild>;
const last = (p: Shown): number => K.LAST[p.shows ?? "made"];
const steps = (shows: K.KetoView, each: number): Shown[] =>
  Array.from({ length: K.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = K.KETO_VIEWS.flatMap((v) => steps(v, 1));
const ALL = K.KETO_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): K.KetoBuild => ({
  shows: "made",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => K.drawKetosis(build(p));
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
const wide = (p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), 0);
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
    .join(" ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

void suite("ketosis", { concurrency: false }, () => {
  void test("what leaves one place comes to another, and four ketones come of one fatty acid", () => {
    const acids = (place: "blood" | "liver" | "muscle", step: number) =>
      K.countAt("acid", place, step);
    assert.equal(acids("blood", 0), 0);
    const out = acids("blood", 1);
    assert.equal(acids("liver", 2) + acids("muscle", 2) + K.TURNED, out);
    const made = K.countAt("ketone", "liver", 2);
    assert.equal(made, K.TURNED * K.CHAIN.ketones);
    for (const step of [3, 4]) {
      const at = (["liver", "blood", "brain", "muscle"] as const).map((p) =>
        K.countAt("ketone", p, step),
      );
      assert.equal(
        at.reduce((a, b) => a + b),
        made,
      );
      assert.equal(at[0], 0, "the liver keeps none, since it can't use them");
      assert.ok(at[2]! > 0);
      // Fatty acids never get to the brain.
      assert.equal(K.countAt("acid", "brain", step), 0);
    }
    assert.equal(K.CHAIN.ketones * K.CHAIN.each, K.CHAIN.carbons);
    assert.ok(K.countAt("sugar", "brain", 4) > 0);
    // As many are drawn as are counted.
    for (const p of steps("made", 1)) {
      const sum = (kind: "sugar" | "acid" | "ketone"): number =>
        (["blood", "liver", "muscle", "brain"] as const).reduce(
          (n, place) => n + K.countAt(kind, place, p.step!),
          0,
        );
      for (const [key, kind] of [
        ["sugar", "sugar"],
        ["fattyAcids", "acid"],
        ["ketones", "ketone"],
      ] as const) {
        assert.equal(shapes(p, key, "marks").length, sum(kind), name(p));
      }
      const beads = (k: string): number => shapes(p, k, "beads").length;
      const there = p.step! >= 2 ? K.CHAIN.carbons : 0;
      assert.equal(beads("chain"), there, name(p));
      assert.equal(beads("fours"), there, name(p));
    }
  });

  void test("insulin falls before fat is let out in number, and never to none", () => {
    assert.ok(K.INSULIN.every((n, i) => n > 0 && n <= (K.INSULIN[i - 1] ?? 1)));
    const tall = (step: number): number => {
      const [a, b] = span(
        shapes({ shows: "made", step }, "insulinLevel", "fill").flat(),
        1,
      );
      return b - a;
    };
    assert.ok(near(tall(1) / tall(0), K.INSULIN[1] / K.INSULIN[0], 1e-3));
  });

  void test("each level's bar lies where the scale puts its numbers, and a tenfold is one length", () => {
    const p = { shows: "levels" } as const;
    assert.ok(
      near(K.acrossTo(1) - K.acrossTo(0.1), K.acrossTo(10) - K.acrossTo(1)),
    );
    for (const l of K.LEVELS) {
      const [a, b] = span(shapes(p, l.key, "bar").flat(), 0);
      assert.ok(near(a, K.acrossTo(l.from), 1e-3), l.key);
      assert.ok(near(b, K.acrossTo(l.to), 1e-3), l.key);
      assert.ok(
        written(p, `/${l.key}/`).includes(`${l.from} to ${l.to} mmol/L`),
      );
    }
    assert.match(written(p, "/note"), /log scale.*not targets/);
    // The ranges do overlap, and it is said what tells them apart.
    const by = Object.fromEntries(K.LEVELS.map((l) => [l.key, l]));
    assert.ok(by["ketoacidosis"]!.from < by["weeks"]!.to);
    assert.match(written(p, "/subtitle"), /ranges overlap.*acid/);
  });

  void test("the brain's marks and bars are the shares written", () => {
    for (const [i, s] of K.SHARES.entries()) {
      const p = { shows: "brain", step: i } as const;
      const n = Math.round((K.MARKS * s.share) / 100);
      assert.equal(K.marksAt(i), n);
      assert.equal(shapes(p, "ketoneMarks", "marks").length, n, s.key);
      assert.equal(shapes(p, "glucoseMarks", "marks").length, K.MARKS - n);
      const [part, whole] = ["ketones", "glucose"].map((k) =>
        wide(p, `${s.key}Share`, k),
      );
      assert.ok(near(part! / whole!, s.share / 100, 1e-3), s.key);
      assert.equal(parseInt(/\d+/.exec(s.said)![0], 10), s.share);
    }
    // Glucose is never gone.
    assert.ok(K.SHARES.every((s) => s.share < 100));
  });

  void test("with some insulin ketones settle, and with too little they climb and the blood turns acid", () => {
    const { some, none } = K.COURSE;
    assert.equal(some.ketones[0], none.ketones[0]);
    assert.equal(some.fat[0], none.fat[0]);
    assert.equal(new Set(some.ketones.slice(1)).size, 1);
    assert.ok(some.ph.every((v) => v === 7.4));
    assert.ok(none.ketones.every((n, i) => n > (none.ketones[i - 1] ?? 0)));
    assert.ok(some.fat.at(-1)! < none.fat.at(-1)!);
    assert.ok(none.ph.at(-1)! < 7.3);
    assert.ok(K.HAS.none > 0 && K.HAS.none < K.HAS.some);
    assert.ok(K.HAS.some < K.PLACES / 2, "insulin is low in both");
    for (const p of steps("acid", 1)) {
      for (const [key, c] of [
        ["ketosis", some],
        ["ketoacidosis", none],
      ] as const) {
        const n = c.ketones[p.step!]!;
        assert.equal(shapes(p, key, "itsKetones", "marks").length, n);
        assert.equal(written(p, `/${key}/level`), `${n} mmol/L`);
        assert.equal(
          shapes(p, key, "onTheWay", "marks").length,
          c.fat[p.step!],
        );
      }
      // Neither row is full, and there is more insulin in ketosis.
      const filled = (key: string): number =>
        shapes(p, key, "itsInsulin", "filled").reduce(
          (n, o) => n + span(o, 0)[1] - span(o, 0)[0],
          0,
        ) /
        (span(shapes(p, key, "itsInsulin", "filled").flat(), 1)[1] -
          span(shapes(p, key, "itsInsulin", "filled").flat(), 1)[0]);
      assert.ok(near(filled("ketosis"), K.HAS.some, 1e-3), name(p));
      assert.ok(near(filled("ketoacidosis"), K.HAS.none, 1e-3), name(p));
      const places = shapes(p, "ketosis", "itsInsulin", "places").length;
      assert.equal(places, K.PLACES, name(p));
      assert.match(written(p, "/ketosis/fullRow"), /a meal fills all 5$/);
      // The example turns acid late, so it is said that others do sooner.
      const from = K.LEVELS.find((l) => l.key === "ketoacidosis")!.from;
      const sooner = new RegExp(`In others .*acid.* from about ${from} mmol/L`);
      assert.equal(sooner.test(written(p, "/noBrake/")), p.step! >= 2, name(p));
      const emergency = /emergency/.test(written(p, "/subtitle"));
      assert.equal(emergency, p.step === 3, name(p));
    }
    const end = written({ shows: "acid" });
    assert.match(end, /Mostly in type 1 diabetes.*type 2 as well/);
    assert.match(end, /vomiting.*belly pain.*deep breathing/);
    assert.match(end, /shown in mice/);
  });

  void test("the weight's pieces make the whole, and each bar is as long as its grams", () => {
    const p = { shows: "weight" } as const;
    for (const d of K.LOST) {
      const { water, fat, protein } = d.of;
      assert.ok(near(water + fat + protein, 100));
      for (const k of ["water", "fat", "protein"] as const) {
        const grams = (d.grams * d.of[k]) / 100;
        assert.ok(near(wide(p, d.key, k), grams * K.PER_GRAM, 1e-3), k);
        assert.ok(
          written(p, `/${d.key}/`).includes(`${k} ${Math.round(grams)} g`),
        );
      }
    }
    const [keto, mixed] = K.LOST.map((d) => ({
      water: (d.grams * d.of.water) / 100,
      fat: (d.grams * d.of.fat) / 100,
      all: d.grams,
    }));
    assert.ok(Math.abs(keto!.fat - mixed!.fat) < 5, "the fat is the same");
    assert.ok(keto!.water - mixed!.water > 0.9 * (keto!.all - mixed!.all));
    for (const r of K.LATER) {
      const [a, b] = span(shapes(p, r.key, "interval").flat(), 0);
      assert.ok(a <= K.kgAt(r.from) && a > K.kgAt(r.from) - 0.05, r.key);
      assert.ok(b >= K.kgAt(r.to) && b < K.kgAt(r.to) + 0.05, r.key);
      assert.ok(r.from < r.kg && r.kg < r.to);
    }
    assert.match(written(p), /probably little to no difference/);
    assert.match(written(p), /calls it more weight lost/);
  });

  void test("seizures are drawn against those before, one dot for each child", () => {
    const p = { shows: "epilepsy", step: 0 } as const;
    const [line] = span(shapes(p, "before", "line").flat(), 0);
    for (const s of K.SEIZURES) {
      assert.equal(shapes(p, s.key, "each").length, s.children);
      const [a, b] = span(shapes(p, s.key, "bar").flat(), 0);
      assert.ok(near(b - a, s.percent * K.PER_PERCENT, 1e-3));
      assert.equal(b > line, s.percent > 100);
    }
    const end = written({ shows: "epilepsy" });
    assert.match(end, /In adults that is uncertain/);
    assert.match(end, /low to very low/);
    assert.match(end, /given by a medical team/);
  });

  void test("nothing drawn is advice, or a level to aim for", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\baim\b|optimal|healthier|\bsafe|recipe|benefit/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of K.KETO_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, K.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = K.KETO_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(K.ketoAnchors(build(p)))) {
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

  void test("no word touches another, or a line or shape it isn't written on, at any whole step", () => {
    /** Words written on a bar, on purpose. */
    const ON = /\/(water|fat)Said$/;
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
        .flatMap((m) =>
          outlines(m).map((points) => ({ key: m.key, points: [...points] })),
        );
      for (const [i, a] of words.entries()) {
        for (const b of words.slice(i + 1)) {
          assert.ok(
            a.x[1] + 0.13 < b.x[0] ||
              b.x[1] + 0.13 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, points } of loose) {
          if (ON.test(a.key) && /\/(water|fat)$/.test(key)) {
            continue;
          }
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/brake\/line$/.test(key) &&
                !points.some(
                  (q) =>
                    q[0] > a.x[0] &&
                    q[0] < a.x[1] &&
                    q[1] > a.y[0] &&
                    q[1] < a.y[1],
                )),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of K.KETO_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = K.Ketosis.absent!(K.Ketosis.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(made|levels|brain|acid|weight|epilepsy)"/.exec(
          how,
        )![1] as K.KetoView;
        const n = /^[^,]*(?:, the default,)? (?:at|from) step (\d)/.exec(
          how,
        )?.[1];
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
