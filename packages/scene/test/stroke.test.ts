/**
 * What happens in a stroke (stroke.ts): as many dots are drawn as the
 * shares and counts come to; what is lost grows with the hours, in step
 * with the bar beside it, and never past what is starved; each half of
 * the brain ends at the other side's hand; a TIA leaves nothing starved
 * or lost; one color means one thing throughout; and the call for help
 * is there, and no time that is safe to wait.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as S from "../src/stroke.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { covers, draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Stroke";
type Shown = Partial<S.StrokeBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => S.LAST[p.shows ?? "kinds"];
const steps = (shows: S.StrokeView, each: number): Shown[] =>
  along(0, S.LAST[shows], S.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = S.STROKE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = S.STROKE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): S.StrokeBuild => ({
  shows: "kinds",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => S.drawStroke(build(p));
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

/** The ground an outline covers. */
const ground = (ps: readonly Vec[]): number =>
  Math.abs(
    ps.reduce((sum, [x, y], i) => {
      const [u, v] = ps[(i + 1) % ps.length]!;
      return sum + (x * v - u * y) / 2;
    }, 0),
  );

void suite("what happens in a stroke", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;

  void test("the dots are as many as the shares and the counts", () => {
    assert.equal(count({}, "byClot"), S.BLOCKED);
    assert.equal(count({}, "byBleed"), 100 - S.BLOCKED);
    assert.match(written({}, "are"), /about 65 are blocked and 35 are bleeds/);
    const p: Shown = { shows: "tia" };
    const { all, two, ninety } = S.AFTER_TIA;
    assert.equal(count(p, "within2"), two);
    assert.equal(count(p, "within90"), ninety - two);
    assert.equal(count(p, "after", "without"), all - ninety);
    assert.match(written(p, "after"), /24 had .*2 days, and 23 more/);
    for (const [part, share] of [
      ["neck", S.CAUSES.plaque],
      ["heartRoom", S.CAUSES.heart],
      ["smallArtery", S.CAUSES.small],
    ] as const) {
      assert.match(
        written({ shows: "source" }, part),
        new RegExp(`${share} in 100`),
      );
    }
  });

  void test("what is lost grows with the hours, as the bar does, and is never more than what is starved", () => {
    const p = (step: number): Shown => ({ shows: "minutes", step });
    const fed = ground(shapes(p(0), "starved")[0]!);
    const bar = (step: number): number => {
      const wide = (k: string): number => {
        const [a, b] = span(shapes(p(step), k)[0]!, 0);
        return b - a;
      };
      return wide("gone") / wide("all");
    };
    for (const [step, share] of [
      [1, 0.1],
      [2, 0.3],
      [3, 1],
      [4, 0.1],
    ] as const) {
      assert.ok(near(bar(step), share, 0.02), `bar at ${step}`);
      const lost = shapes(p(step), "timed", "lost")[0]!;
      assert.ok(near(ground(lost) / fed, share, 0.02), `area at ${step}`);
    }
    assert.equal(count(p(0), "timed", "lost"), 0);
    assert.deepEqual([0, 1, 2, 3].map(S.hoursAt), [...S.HOURS]);
    assert.ok(near(S.TYPICAL.minute * 60, S.TYPICAL.hour, 7e6));
    for (const [step, says] of [
      [0, /none yet/],
      [1, /120 million/],
      [2, /360 million/],
      [3, /1\.2 billion/],
      [4, /120 million/],
    ] as const) {
      assert.match(written(p(step), "cells"), says);
    }
    // The measured bars are as long as their milliliters.
    const long = S.GROWTH.map((_, i) => {
      const [a, b] = span(shapes(p(4), `bar${i}`)[0]!, 0);
      return b - a;
    });
    for (const [i, v] of S.GROWTH.entries()) {
      assert.ok(near(long[i]! / long[2]!, v / S.GROWTH[2], 1e-3));
    }
    // With the blood back nothing is starved, and the arteries are red again.
    const here = drawnKeys(els(p(4)));
    assert.ok(!here.has("starved") && !here.has("clot"));
  });

  void test("the clot travels from the plaque and from the heart up into the brain", () => {
    const brain = (at: Vec): boolean => at[1] < -270;
    for (const way of [S.FROM_NECK, S.FROM_HEART]) {
      assert.ok(!brain(way[0]!) && brain(way.at(-1)!));
      // It goes up the whole way once it has left the heart.
      const top = way.slice(way.findIndex(([, y]) => y < 0));
      assert.ok(top.every((q, i) => i === 0 || q[1] <= top[i - 1]![1] + 2));
    }
  });

  void test("each half of the brain ends at the other side's hand and mouth, and only that side sinks", () => {
    const x = (step: number, key: string): [number, number] => {
      const all = shapes({ shows: "sides", step }, key).flat();
      return [span(all, 0)[0], span(all, 0)[1]];
    };
    const mid = middle(
      shapes({ shows: "sides", step: 0 }, "halvesRim").flat(),
    )[0];
    const hand = (step: number, side: "right" | "left"): Vec => {
      const all = shapes(
        { shows: "sides", step },
        `${side === "right" ? "right" : "left"}ArmWay`,
      ).flat();
      return all.reduce((a, b) =>
        Math.abs(b[0] - mid) > Math.abs(a[0] - mid) ? b : a,
      );
    };
    // Facing us, their right is on our left.
    assert.ok(hand(0, "right")[0] < mid - 2 && hand(0, "left")[0] > mid + 2);
    // Each starts in the half across from where it ends.
    assert.ok(x(0, "rightArmWay")[1] > mid + 0.2);
    assert.ok(x(0, "leftArmWay")[0] < mid - 0.2);
    const tone = (step: number, key: string): string =>
      hue(of({ shows: "sides", step }, key)[0]!);
    for (const [step, weak, fit, struck] of [
      [1, "right", "left", "leftStroke"],
      [2, "left", "right", "rightStroke"],
    ] as const) {
      const sinks = (side: "right" | "left"): number =>
        S.armLine(side, 0)[2]![1] - S.armLine(side, 1)[2]![1];
      assert.ok(sinks(weak) > 1);
      for (const part of ["Arm", "Face"]) {
        assert.equal(
          tone(step, `${fit}${part}Way`),
          tone(0, `${fit}${part}Way`),
        );
        assert.notEqual(
          tone(step, `${weak}${part}Way`),
          tone(0, `${weak}${part}Way`),
        );
      }
      const at = middle(shapes({ shows: "sides", step }, struck, "hit")[0]!);
      assert.ok(weak === "right" ? at[0] > mid : at[0] < mid, struck);
    }
  });

  void test("each sign comes with the part of the brain behind it, on the brain", () => {
    for (const s of S.SIGNS) {
      const p: Shown = { shows: "signs", step: s.from };
      assert.ok(drawnKeys(els(p)).has(s.key), s.key);
      if (s.from > 0) {
        assert.ok(
          !drawnKeys(els({ ...p, step: s.from - 1 })).has(s.key),
          s.key,
        );
      }
      const whole = of(p, "map", "brain");
      const spot = middle(shapes(p, `${s.key}Leads`, "spot")[0]!);
      assert.ok(
        whole.some((m) => covers(m, spot)),
        s.key,
      );
    }
  });

  void test("a TIA leaves nothing starved and nothing lost, and the signs go", () => {
    const p = (step: number): Shown => ({ shows: "tia", step });
    assert.ok(count(p(1), "brief", "starved") > 0);
    for (const step of [0, 2, 3]) {
      assert.equal(count(p(step), "brief", "starved"), 0);
      assert.equal(count(p(step), "brief", "clot"), 0);
    }
    for (const step of [0, 1, 2, 3]) {
      assert.equal(count(p(step), "brief", "lost"), 0);
    }
    assert.match(written(p(1), "now"), /signs of a stroke/);
    assert.match(written(p(2), "now"), /are gone/);
  });

  void test("getting better goes fast at first and then slows", () => {
    const by = (a: number, b: number): number => S.betterAt(b) - S.betterAt(a);
    assert.ok(by(0, 1) > by(1, 3) && by(1, 3) > by(3, 6));
    assert.ok(by(0, 3) > 0.85 * by(0, 6));
  });

  void test("a color means one thing in every view", () => {
    const MEANS: Readonly<Record<string, readonly string[]>> = {
      "#f0a92e": ["starved", "hit", "dot"],
      "#453f4d": ["lost", "gone", "bar", "ground", "scar", "dot"],
      "#6b35a3": ["lump", "byClot", "within2", "dot2", "bit"],
      "#981626": ["leaked", "byBleed"],
      "#1f9e6e": ["drug"],
      "#2a8fb0": ["spots", "dot"],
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
            means.some((k) => m.key.includes(k)),
            `${name(p)}: ${m.key} (${key}) is ${c}`,
          );
        }
      }
    }
    assert.equal(seen.size, Object.keys(MEANS).length);
  });

  void test("it says to call at once, hedges where its sources do, and gives no dose or safe time", () => {
    assert.match(
      written({ shows: "signs" }, "call"),
      /Call the emergency number at once, even if the signs go away/,
    );
    assert.match(written({ shows: "tia", step: 1 }), /So call at once/);
    const minutes = written({ shows: "minutes" });
    assert.match(minutes, /worked out for a typical large stroke/);
    assert.match(minutes, /an estimate.*Nobody counted the cells/);
    assert.match(minutes, /isn't the same for everyone.*measured by/);
    assert.match(minutes, /The areas are an example/);
    assert.match(minutes, /no safe time to wait/);
    assert.match(written({ shows: "source" }), /cause isn't settled/);
    assert.match(written({ shows: "recovery" }), /in the way isn't settled/);
    assert.match(
      written({ shows: "recovery" }),
      /differs from person to person/,
    );
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /you should|your doctor|within \d+ hours|eligible|aspirin|alteplase|dose|\bmg\b|normal|commonest|\bround\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of S.STROKE_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, S.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = S.STROKE_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(S.strokeAnchors(build(p)))) {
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
      "brain",
      "brainRim",
      "trunk",
      "lump",
      "byClot",
      "byBleed",
      "leaked",
      "skinRim",
      "heartRim",
      "neckArteries",
      "wayUp",
      "frameRim",
      "leads",
      "ring",
      "tile",
      "groundRim",
      "all",
      "bar0Rim",
      "bar1Rim",
      "bar2Rim",
      "dot",
      "dot2",
      "dot90",
      "without",
      "within2",
      "armLine",
      "faceLine",
      "halvesRim",
      "shirt",
      "skullRim",
      "half0",
      "half1",
      "axes",
      "rest",
      "here",
    ];
    /** Words that belong on what they lie over. */
    const ON: readonly (readonly [string, string])[] = [
      ["call", "groundRim"],
      // Between the axes, which are drawn as one bent line.
      ["way/shape", "axes"],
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
    for (const shows of S.STROKE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = S.Stroke.absent!(S.Stroke.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(kinds|source|minutes|signs|sides|tia|hospital|recovery)"/.exec(
            how,
          )![1] as S.StrokeView;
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
