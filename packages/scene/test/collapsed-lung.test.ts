/**
 * A collapsed lung (collapsed-lung.ts), read back from the drawing: the
 * space, the lung and the breath are one state; air is only where the
 * lung has left room; the veins and the heart give way to the pressure;
 * the film has no lung lines past the lung's edge; and the counts are
 * the studies' own, each with its group.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { inside } from "../src/cell-geom.ts";
import * as C from "../src/collapsed-lung.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "CollapsedLung";
type Shown = Partial<C.LungBuild>;
const steps = (shows: C.LungView, each: number): Shown[] =>
  Array.from({ length: C.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = C.LUNG_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  C.drawCollapsedLung({ shows: "leak", step: 0, ...p });
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
  drawn.set(name(p), had);
  return had;
};
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  marks(p)
    .filter((m) => {
      const keys = m.key.split("/");
      return within.every((k) => keys.includes(k));
    })
    .flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const long = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const middle = (l: readonly Vec[]): Vec => [
  l.reduce((n, p) => n + p[0], 0) / l.length,
  l.reduce((n, p) => n + p[1], 0) / l.length,
];
const texts = (
  all: readonly Element[],
  at = "",
  plain = 1,
): [string, string, number][] =>
  all.flatMap((e): [string, string, number][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    const seen = plain * (e.opacity ?? 1);
    if (e.kind === "group") {
      return texts(e.children, key, seen);
    }
    return e.kind === "text" ? [[key, String(e.text), seen]] : [];
  });
const written = (p: Shown, under = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(under))
    .map(([, s]) => s)
    .join(" ");
/** The one text of this key. */
const exactly = (p: Shown, key: string): string =>
  texts(els(p)).find(([k]) => k.endsWith(`/${key}`))![1];
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

void suite("a collapsed lung", { concurrency: false }, () => {
  void test("the space, the lung and the breath are one state, and the sizes written are the ones drawn", () => {
    const all = steps("leak", 10);
    const rest = C.areaOf(shapes(all[0]!, "rightLung", "body")[0]!);
    for (const p of all) {
      const lung = shapes(p, "rightLung", "body")[0]!;
      const other = shapes(p, "leftLung", "body")[0]!;
      const room = shapes(p, "space", "room").toSorted(
        (a, b) => middle(a)[0] - middle(b)[0],
      )[0]!;
      const size = (l: readonly Vec[]): number => (100 * C.areaOf(l)) / rest;
      const said = (key: string): number => Number(exactly(p, `sizes/${key}N`));
      assert.ok(near(said("right"), size(lung), 0.6), name(p));
      assert.ok(near(said("left"), size(other), 0.6), name(p));
      assert.ok(near(said("around"), size(room) - size(lung), 0.6), name(p));
      // Every bar is as long as its number.
      for (const key of ["right", "left", "around"]) {
        const bar = long(shapes(p, "sizes", key).flat(), 0);
        assert.ok(near(bar / C.ROW.per, said(key), 0.6), `${name(p)} ${key}`);
      }
      // The lung stays in its space.
      for (const q of lung) {
        assert.ok(inside(room, q), `${name(p)}: the lung leaves its space`);
      }
    }
  });

  void test("both lungs breathe alike until the hole opens, and then one shrinks and stops following", () => {
    const at = (t: number): C.Sizes => C.sizesOf(C.chestAt(C.leakAt(t)));
    for (let t = 0; t <= C.OPENS; t += 0.05) {
      assert.ok(near(at(t).right, at(t).left, 1e-6), `${t}`);
    }
    assert.ok(at(0.5).right > 1.05 * at(0).right);
    let last = at(C.OPENS);
    for (let t = C.OPENS + 0.5; t <= C.SETTLES + 0.4; t += 0.5) {
      const now = at(t);
      assert.ok(now.right < last.right, `${t}`);
      last = now;
    }
    const moves = (key: "right" | "left"): number => at(5.5)[key] - at(5)[key];
    assert.ok(moves("left") > 5);
    assert.ok(Math.abs(moves("right")) < 0.1);
    assert.ok(at(6).around > 5 * at(0).around);
    // The close-up opens with it.
    const gap = (t: number): number => {
      const p = { shows: "leak", step: t } as const;
      return (
        span(shapes(p, "closeUp", "tissue").flat(), 0)[0] -
        span(shapes(p, "closeUp", "room").flat(), 0)[0]
      );
    };
    assert.ok(gap(1) === gap(0) && gap(3) > 2 * gap(1) && gap(6) > gap(3));
  });

  void test("air lies only in the space, never in the lung or the wall, and only once there is a hole", () => {
    assert.ok(!drawnKeys(els({ step: 1.9 })).has("airAround"));
    for (const p of [
      { shows: "leak", step: 3.5 },
      { shows: "leak", step: 6 },
      { shows: "tension", step: 3 },
    ] as const) {
      const lung = shapes(p, "rightLung", "body")[0]!;
      const room = shapes(p, "space", "room").toSorted(
        (a, b) => middle(a)[0] - middle(b)[0],
      )[0]!;
      const beads = shapes(p, "airAround", "beads").map(middle);
      assert.ok(beads.length > 40, name(p));
      for (const b of beads) {
        assert.ok(inside(room, b) && !inside(lung, b), name(p));
      }
      const [hole] = shapes(p, "hole", "gap").map(middle);
      assert.ok(
        lung.some((q) => Math.hypot(q[0] - hole![0], q[1] - hole![1]) < 0.1),
        "the hole is on the lung's edge",
      );
    }
  });

  void test("as the pressure climbs the heart is pushed over, the veins narrow and less blood comes back", () => {
    const all = steps("tension", 4);
    const heart = (p: Shown): number =>
      middle(shapes(p, "heart", "muscle").flat())[0];
    const vein = (p: Shown): number =>
      long(shapes(p, "bigVeins", "tubes")[0]!, 0);
    assert.ok(near(heart(all[0]!), heart(all[4]!)));
    for (const [i, p] of all.entries()) {
      const before = all[i - 1];
      if (before !== undefined && p.step! > 1) {
        assert.ok(heart(p) > heart(before), name(p));
        assert.ok(vein(p) < vein(before), name(p));
      }
      const m = C.metersAt(p.step!);
      const bar = (key: string): number =>
        long(shapes(p, "meters", key).flat(), 0);
      for (const { key } of C.METERS) {
        assert.ok(near(bar(key), 4 * m[key]!, 1e-3), `${name(p)} ${key}`);
      }
      assert.ok(near(vein(p) / vein(all[0]!), m.veinWidth!, 1e-3));
    }
    const said = written(all.at(-1)!);
    assert.match(said, /emergency/);
    assert.match(said, /example, not measured/);
    // It says why, and never how to let the air out.
    assert.doesNotMatch(said, /rib space|collarbone|insert|gauge|\bcm\b/i);
  });

  void test("the film has lung lines to the edge and none past it, and says it is drawn", () => {
    const p = { shows: "film", step: 2 } as const;
    const lungs = shapes(p, "picture", "lungsOnFilm").toSorted(
      (a, b) => middle(a)[0] - middle(b)[0],
    );
    const chest = shapes(p, "picture", "airInChest").toSorted(
      (a, b) => middle(a)[0] - middle(b)[0],
    );
    const mid = C.FILM_X.collapsed;
    const lines = shapes(p, "picture", "markings").filter((l) =>
      l.every((q) => q[0] < mid),
    );
    assert.ok(lines.length > 8);
    const [left, right] = span(lungs[0]!, 0);
    for (const q of lines.flat()) {
      assert.ok(
        q[0] > left - 0.02 && q[0] < right + 0.1,
        "a line past the lung",
      );
    }
    assert.ok(span(chest[0]!, 0)[0] < left - 0.3);
    // The widths drawn are 8 parts of 10, and the cube of that is written.
    const [lung, gap] = ["lungWide", "gapWide"].map((k) =>
      long(shapes(p, "widths", k).flat(), 0),
    );
    const ends = lung! / (lung! + gap!);
    assert.ok(near(ends, C.FILM_WIDTH, 0.02), `${ends}`);
    assert.ok(near(C.emptyAt(0.5), 87.5));
    assert.match(written(p), /about 49 of 100/);
    for (const q of steps("film", 1)) {
      assert.match(written(q, "/note"), /Drawn, and not anyone's X-ray/);
    }
  });

  void test("a card's words are at full strength at every step, and only its picture waits", () => {
    for (const p of steps("causes", 4)) {
      const said = texts(els(p)).filter(([k]) =>
        /\/(blister|wound|procedure)\//.test(k),
      );
      assert.ok(said.length > 15);
      for (const [key, , seen] of said) {
        assert.equal(seen, 1, `${name(p)} ${key}`);
      }
    }
  });

  void test("each count is the study's own and names its group", () => {
    const [watched, trial, again] = steps("care", 1);
    const line = shapes(watched!, "watching", "line").flat();
    const [start, end] = [C.onDays(0, C.STARTS), C.onDays(30 / 2.2, 0)];
    assert.ok(near(span(line, 1)[1], start[1], 0.05));
    assert.ok(near(span(line, 0)[1], end[0], 0.05));
    assert.ok(near(C.leftAt(5, C.CLEARS.mean), 19));
    assert.match(written(watched!), /about 14 days/);
    assert.match(written(watched!), /88 collapses in 57 people.*Kelly 2006/);
    for (const g of C.TRIAL) {
      const n = (100 * g.open) / g.of;
      const full = long(shapes(trial!, `${g.key}Whole`).flat(), 0);
      const bar = long(shapes(trial!, "trial", g.key).flat(), 0);
      assert.ok(near(bar / full, n / 100, 1e-3));
      assert.ok(exactly(trial!, `${g.key}N`).startsWith(`${Math.round(n)} of`));
    }
    assert.match(written(trial!), /316 people aged 14 to 50.*Brown 2020/);
    assert.match(written(trial!), /82\.5 and 93\.5.*modest/);
    for (const g of C.AGAIN) {
      assert.equal(shapes(again!, g.key, "body").length, g.n);
      assert.equal(shapes(again!, g.key, "not").length, 100 - g.n);
    }
    assert.match(written(again!), /can't be compared/);
    assert.match(written(again!), /no lung disease.*Walker 2018/);
    assert.match(written(again!), /England.*Hallifax 2018/);
    const causes = written({ shows: "causes", step: 0 });
    assert.match(causes, /61 of 100 people in the hospital/);
    assert.match(causes, /15 of 100 needle samples/);
    assert.match(causes, /can't be compared/);
  });

  void test("atelectasis has no air around it, and the first picture names it too", () => {
    const p = { shows: "other", step: 1 } as const;
    assert.ok(shapes(p, "airOutside", "beads").length > 40);
    assert.equal(shapes(p, "atelectasis", "beads").length, 0);
    const patch = shapes(p, "airless", "patch").flat();
    const lung = shapes(p, "atelectasis", "rightLung", "body")[0]!;
    assert.ok(patch.every((q) => inside(lung, q)));
    assert.match(written({ step: 0 }), /atelectasis/);
    assert.match(written(p), /People call both a collapsed lung/);
  });

  void test("every picture says when to call, no words touch, and nothing runs past the edge", () => {
    for (const p of STATES) {
      assert.match(
        written(p, "/getHelp"),
        /Severe chest pain or trouble breathing\? Call the emergency number at once/,
      );
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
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
      }
      if (p.shows === "causes") {
        for (const key of ["blister", "wound", "procedure"]) {
          const card = shapes(p, key, "paper").flat();
          for (const w of words.filter((v) => v.key.includes(`/${key}/`))) {
            assert.ok(
              w.x[1] < span(card, 0)[1] - 0.05 &&
                w.y[0] > span(card, 1)[0] + 0.05,
              `${w.key} leaves its card`,
            );
          }
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of C.LUNG_VIEWS) {
      for (const n of [-0.1, C.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${C.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = C.CollapsedLung.absent!(
        C.CollapsedLung.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as C.LungView;
        const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
        assert.ok(
          drawnKeys(els({ shows, step: n })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
