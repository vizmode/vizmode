/**
 * Iron in the body (body-iron.ts): as many beads are drawn as the
 * milligrams come to; a day's iron goes along each belt in a day, and
 * what it leaves is where the next begins; the stores fall first and the
 * red cells last; the example's sums are its beads counted; and one color
 * means one thing throughout.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as I from "../src/body-iron.ts";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "BodyIron";
type Shown = Partial<I.IronBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => I.LAST[p.shows ?? "stages"];
const steps = (shows: I.IronView, each: number): Shown[] =>
  along(0, I.LAST[shows], I.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = I.IRON_VIEWS.flatMap((v) => steps(v, 1));
const ALL = I.IRON_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): I.IronBuild => ({
  shows: "stages",
  step: last(p),
  days: 0,
  ...p,
});
const els = (p: Shown): Element[] => I.drawBodyIron(build(p));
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

const hue = (m: Mark): string => formatColor(m.fill ?? m.stroke!).toLowerCase();

void suite("iron in the body", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;

  void test("a bead is 25 milligrams, and as many are drawn as the amounts come to", () => {
    const p: Shown = { shows: "body" };
    assert.equal(count(p, "inCells", "iron"), 100);
    assert.equal(count(p, "inStores", "men"), 31);
    assert.equal(count(p, "inStores", "women"), 12);
    assert.equal(count(p, "inTissues", "iron"), 12);
    // The speck is an eighth of a bead, by its area.
    const wide = (o: readonly Vec[]): number => span(o, 0)[1] - span(o, 0)[0];
    const ratio =
      wide(shapes(p, "inPlasma", "iron")[0]!) /
      wide(shapes(p, "inTissues", "iron")[0]!);
    assert.ok(near(1 / (ratio * ratio), I.BEAD / I.HELD.moving, 0.05));
    assert.match(written(p, "inPlasma"), /an eighth of a bead/);
    const q: Shown = { shows: "causes" };
    assert.equal(count(q, "womenHold"), 12);
    assert.equal(count(q, "menHold"), 31);
    assert.equal(count(q, "givenTakes"), 9);
    assert.equal(count(q, "pregnancyTakes"), 40);
    assert.equal(count(q, "periodsTake"), I.PERIODS);
    assert.equal(I.PERIODS, 7);
    assert.match(written(q, "periods"), /worked out/);
    assert.match(written(q, "month"), /worked out/);
    // Red cells hold the two thirds to three quarters the source gives.
    const { cells, men, tissues, moving } = I.HELD;
    const share = cells / (cells + men + tissues + moving);
    assert.ok(share > 2 / 3 && share < 3 / 4);
  });

  void test("each belt holds a day's iron, and moves it from one end to the other in a day", () => {
    const p: Shown = { shows: "around" };
    for (const [key, b] of Object.entries(I.BELTS)) {
      assert.equal(count(p, key, "iron"), I.AGAIN, key);
      const [now, then] = [I.onBelt(b, 0), I.onBelt(b, 1)];
      assert.ok(
        now.every((q, i) => apart(q, then[i]!) < 1e-9),
        key,
      );
      // An eleventh of a day takes each row on by one place, the way the belt goes.
      const next = I.onBelt(b, 1 / 11);
      assert.ok(apart(next[0]!, now[2]!) < 1e-9, key);
      assert.ok(apart(now[2]!, b.to) < apart(now[0]!, b.to), key);
    }
    const [low, high] = I.DAILY.again;
    assert.ok(I.AGAIN >= low && I.AGAIN <= high);
    assert.equal(count(p, "in", "iron"), 2);
    assert.equal(count(p, "out", "iron"), 2);
    // Around: blood, those that eat old cells, the carriers, the marrow.
    const { toBlood, toEaters, toCarriers, toMarrow } = I.BELTS;
    const round = [toBlood!, toEaters!, toCarriers!, toMarrow!];
    for (const [i, b] of round.entries()) {
      assert.ok(apart(b.to, round[(i + 1) % 4]!.from) < 1.3);
    }
    assert.match(written(p, "lost"), /no controlled way/);
    for (const step of [0, 1, 2, 3]) {
      const here = drawnKeys(els({ ...p, step }));
      assert.equal(here.has("letIn"), step >= 1);
      assert.equal(here.has("lost"), step >= 2);
      assert.equal(here.has("control"), step >= 3);
    }
  });

  void test("the stores run out first, then what is on the move, and the red cells last", () => {
    const parts = ["enough", "first", "second", "third"];
    const held = (row: string): number[] =>
      parts.map((c) => count({}, c, row, "iron"));
    assert.deepEqual(held("stores"), [28, 1, 0, 0]);
    assert.deepEqual(held("moving"), [4, 4, 1, 1]);
    const drawnCells = parts.map((c) =>
      shapes({}, c, "redCells", "body").map(
        (o) => span(o, 0)[1] - span(o, 0)[0],
      ),
    );
    assert.deepEqual(
      drawnCells.map((c) => c.length),
      [7, 7, 7, 5],
    );
    // As usual in the first two, a few small ones in the next, and all small in the last.
    const usual = drawnCells[0]![0]!;
    const less = drawnCells.map((c) => c.filter((w) => w < usual * 0.9).length);
    assert.deepEqual(less, [0, 0, 2, 5]);
    // The test that falls is named where its own row first falls.
    for (const [part, row, says] of [
      ["first", "stores", /ferritin/],
      ["second", "moving", /saturation/],
      ["third", "redCells", /hemoglobin/],
    ] as const) {
      assert.match(written({}, `${part}/falls`), says);
      const y = middle(shapes({}, part, "falls", "down").flat())[1];
      const [low, high] = span(shapes({}, part, row).flat(), 1);
      assert.ok(y < low + 0.2 && y > low - (high - low), part);
    }
    // Short of iron and not anemic yet spans the first two stages alone.
    const [a, b] = span(shapes({}, "notYet", "span").flat(), 0);
    const mid = (part: string): number =>
      middle(shapes({}, part, "frame").flat())[0];
    assert.ok(mid("enough") < a && mid("first") > a);
    assert.ok(mid("second") < b && mid("third") > b);
  });

  void test("the example's sums are its beads, and the heart makes up only part", () => {
    const { usual, less } = I.EXAMPLE;
    const p: Shown = { shows: "tired" };
    assert.equal(count(p, "usual", "oxygen"), usual.liters * usual.oxygen);
    assert.equal(count(p, "less", "oxygen"), less.liters * less.oxygen);
    assert.match(written(p, "sums"), /4 liters: 48 shares 5 liters: 40 shares/);
    assert.ok(near(less.oxygen / usual.oxygen, 2 / 3));
    const share = (less.liters * less.oxygen) / (usual.liters * usual.oxygen);
    assert.ok(share > 2 / 3 && share < 1);
    assert.match(
      written({ ...p, step: 0 }),
      /An example, and not a measurement/,
    );
    assert.equal(count({ ...p, step: 1 }, "less", "oxygen"), less.oxygen);
  });

  void test("each of hemoglobin's four irons holds one oxygen, of two balls", () => {
    const p: Shown = { shows: "job" };
    assert.equal(count(p, "molecule", "iron"), 4);
    assert.equal(count(p, "held", "oxygen"), 8);
    assert.equal(count({ ...p, step: 1 }, "held", "oxygen"), 0);
    const [plenty, scarce] = ["plenty", "scarce"].map((k) =>
      count(p, k, "molecules"),
    );
    assert.ok(plenty! > 3 * scarce!);
  });

  void test("only too little iron makes cells small and pale, and too little B12 makes them large", () => {
    const wide = (part: string): number => {
      const all = shapes({ shows: "kinds" }, part, "body").map(
        (o) => span(o, 1)[1] - span(o, 1)[0],
      );
      return all.reduce((a, b) => a + b, 0) / all.length;
    };
    const tone = (part: string): string =>
      hue(of({ shows: "kinds" }, part, "body")[0]!);
    assert.ok(wide("lowIron") < 0.8 * wide("usual"));
    assert.ok(wide("bigCells") > 1.2 * wide("usual"));
    assert.ok(near(wide("illness"), wide("usual"), 1e-3));
    assert.notEqual(tone("lowIron"), tone("usual"));
    for (const part of ["sickled", "bigCells", "illness"]) {
      assert.equal(tone(part), tone("usual"), part);
      assert.ok(
        count({ shows: "kinds" }, part, "body") <
          count({ shows: "kinds" }, "usual", "body"),
      );
    }
  });

  void test("a color means one thing in every view", () => {
    const MEANS: Readonly<Record<string, readonly string[]>> = {
      "#a8431a": [
        "iron",
        "men",
        "women",
        "Hold",
        "Take",
        "monthBrings",
        "orTwo",
      ],
      "#ffe36e": ["oxygen"],
      "#3f9c9a": ["carrier"],
      "#c9b8e4": ["shell"],
      "#d2434a": ["body", "molecules", "globe", "blood"],
      "#5b6bc0": ["holds"],
    };
    const seen = new Set<string>();
    for (const p of STATES) {
      for (const m of marks(p)) {
        const c =
          m.fill === null && m.stroke === null ? "" : hue(m).slice(0, 7);
        const means = MEANS[c];
        if (means !== undefined) {
          seen.add(c);
          const key = m.key.split("/").at(-1)!;
          assert.ok(
            means.some((k) => key.includes(k)),
            `${name(p)}: ${m.key} is ${c}`,
          );
        }
      }
    }
    assert.equal(seen.size, Object.keys(MEANS).length);
  });

  void test("it hedges where its sources do, names no level, and advises nothing", () => {
    assert.match(written({}), /the order, and not a count.*steps overlap/);
    assert.match(
      written({}),
      /ferritin can look usual even when iron is short/,
    );
    assert.match(written({ shows: "tired" }), /many other causes/);
    assert.match(
      written({ shows: "causes" }),
      /finding the cause is part of the care/,
    );
    assert.match(written({ shows: "kinds" }), /takes tests to find out/);
    assert.match(written({ shows: "kinds" }), /Too much iron does harm/);
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /you should|your doctor|supplement|pill|tablet|must|normal|treat|dose|g\/d?L|\bround\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of [...ALL, { shows: "around", days: 0.37 } as Shown]) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of I.IRON_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, I.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = I.IRON_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(I.ironAnchors(build(p)))) {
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
    const LOOSE = [
      "iron",
      "men",
      "women",
      "womenHold",
      "menHold",
      "givenTakes",
      "periodsTake",
      "pregnancyTakes",
      "monthBrings",
      "orTwo",
      "oxygen",
      "rim",
      "shellRim",
      "carrier",
      "globe",
      "way",
      "heads",
      "placeRim",
      "wallRim",
      "liverRim",
      "heartRim",
      "holds",
      "down",
      "span",
      "rules",
      "glassRim",
      "lines",
      "out",
    ];
    /** Words that belong inside what they lie over. */
    const ON: readonly (readonly [string, string])[] = [
      ["letIn/gut", "wallRim"],
    ];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = LOOSE.flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, points: s })),
      );
      for (const [i, a] of boxes.entries()) {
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
        for (const { key, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A slanted or curved line has room within its own box, and a rim within itself.
          assert.ok(
            !over ||
              ON.some(([w, k]) => k === key && a.key.includes(w)) ||
              (!points.some(
                (q) =>
                  q[0] > a.x[0] &&
                  q[0] < a.x[1] &&
                  q[1] > a.y[0] &&
                  q[1] < a.y[1],
              ) &&
                (key.endsWith("Rim") ||
                  !insidePolygon(points, [
                    (a.x[0] + a.x[1]) / 2,
                    (a.y[0] + a.y[1]) / 2,
                  ]))),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of I.IRON_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = I.BodyIron.absent!(I.BodyIron.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(stages|job|body|around|tired|causes|kinds)"/.exec(
          how,
        )![1] as I.IronView;
        const n = /(?:at|from|up to) steps? (\d)/.exec(how)?.[1];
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
