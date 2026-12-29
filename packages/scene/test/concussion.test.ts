/**
 * What a concussion is (concussion.ts): one number moves the head, the
 * skull and the brain, which stays inside; what was found is on its day,
 * and as many beads are drawn as were counted; the scan after is the scan
 * before; what was seen in animals says so; and nothing is advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as E from "../src/concussion.ts";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Concussion";
type Shown = Partial<E.ConcussionBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "knock"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.ConcussionView, each: number): Shown[] =>
  along(0, E.LAST[shows], E.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = E.CONCUSSION_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.CONCUSSION_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.ConcussionBuild => ({
  shows: "knock",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawConcussion(build(p));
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

void suite("what a concussion is", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;

  void test("one number moves the head, the skull and the brain, and the brain stays inside", () => {
    for (const t of along(0, 3, 60)) {
      const hollow = E.skullHollow(t);
      for (const q of E.brainRim(t)) {
        assert.ok(insidePolygon(hollow, q), `${t}: ${q.join(" ")}`);
      }
      // The ball never goes into the head, and nothing moves before it touches.
      if (t <= 0.5) {
        assert.deepEqual(E.headAt(t), { turn: 0, slide: 0, twist: 0 });
      }
    }
    for (const step of along(0, 1.5, 12)) {
      const p: Shown = { shows: "knock", step };
      const face = shapes(p, "person", "face")[0]!;
      const ball = shapes(p, "ball", "round")[0]!;
      const [cx, cy] = middle(ball);
      const r = (span(ball, 0)[1] - span(ball, 0)[0]) / 2;
      const gap = Math.min(...face.map((q) => apart(q, [cx, cy]))) - r;
      assert.ok(gap > -0.06, `${step}: ${gap}`);
      if (step === 0.5) {
        assert.ok(gap < 0.08, `it touches: ${gap}`);
      }
    }
    // What is drawn is what that number gives.
    for (const step of [0, 1, 2, 3]) {
      const fluid = shapes({ shows: "knock", step }, "person", "cushion")[0]!;
      const by = E.skullHollow(step);
      assert.ok(near(span(fluid, 0)[0], span(by, 0)[0], 0.01));
      assert.ok(near(span(fluid, 1)[1], span(by, 1)[1], 0.01));
    }
  });

  void test("the brain bends one way, then the other, and its fibers with it", () => {
    /** How far the middle of a line is off the straight one from end to end. */
    const bow = (l: readonly Vec[]): number => {
      const [a, b, m] = [l[0]!, l.at(-1)!, l[Math.floor(l.length / 2)]!];
      return m[1] - (a[1] + b[1]) / 2;
    };
    const twists = [0, 1, 2, 3].map((t) => E.headAt(t).twist);
    assert.deepEqual(twists.map(Math.sign), [0, -1, 1, 0]);
    for (const step of [0, 1, 2]) {
      assert.equal(
        Math.sign(Math.round(bow(E.fiberLine(2, step)) * 100)),
        Math.sign(twists[step]!),
      );
    }
    // A line through the brain is as long after as before, and longer between.
    const long = (l: readonly Vec[]): number =>
      l.slice(1).reduce((sum, q, i) => sum + apart(q, l[i]!), 0);
    const across = along(-1.4, 1.4, 40).map((x): Vec => [x, 0.4]);
    const at = [0, 1, 2, 3].map((t) =>
      long(across.map((q) => E.inBrain(q, t))),
    );
    assert.ok(at[1]! > at[0]! * 1.02 && at[2]! > at[0]! * 1.02);
    assert.ok(near(at[3]!, at[0]!, 1e-9));
    // Afterward the brain looks the same, and the fibers don't.
    assert.deepEqual(E.brainRim(3), E.brainRim(0));
    assert.ok(long(E.fiberLine(2, 3)) > long(E.fiberLine(2, 0)) * 1.01);
    assert.match(written({ shows: "knock" }), /nerve cells in a dish/);
    assert.match(written({ shows: "knock" }), /larger and slower than life/);
  });

  void test("potassium leaves, and most is put back", () => {
    const dots = (step: number): Vec[] =>
      shapes({ shows: "cells", step }, "salt").map(middle);
    const [top, bottom] = [1.15, -0.75];
    const out = (step: number): number =>
      dots(step).filter((q) => q[1] > top || q[1] < bottom).length;
    assert.deepEqual([0, 1, 2].map(out), [3, 20, 7]);
    assert.deepEqual([0, 1, 2].map(E.saltsOut), [3, 20, 7]);
    assert.equal(dots(0).length, 28);
    // None of it leaves the picture of the cell.
    for (const step of along(0, 2, 8)) {
      for (const q of dots(step)) {
        assert.ok(q[0] > -7.3 && q[0] < 1.9 && q[1] > -2.1 && q[1] < 2.5);
      }
    }
    const bar = (key: string): number => {
      const [a, b] = span(shapes({ shows: "cells" }, "needs", key)[0]!, 0);
      return b - a;
    };
    const more = bar("bar") / bar("barUsual");
    assert.ok(more > 1.3 && more < 1.47, `${more}`);
    assert.match(written({ shows: "cells" }), /30 to 47% more, in rats/);
  });

  void test("each thing is on the day it was found", () => {
    const p: Shown = { shows: "days" };
    const on = (...keys: readonly string[]): number[] =>
      shapes(p, ...keys)
        .map((s) => (middle(s)[0] - E.dayAt(0)) / (E.dayAt(1) - E.dayAt(0)))
        .map((d) => Math.round(d * 100) / 100)
        .toSorted((a, b) => a - b);
    assert.deepEqual(on("flow", "flowLow"), [1, 7]);
    assert.deepEqual(on("flow", "flowUsual"), [30]);
    assert.deepEqual(on("marker", "markerLow"), [3]);
    assert.deepEqual([...new Set(on("marker", "markerBack"))], [15, 22]);
    assert.deepEqual(on("marker", "markerUsual"), [30]);
    const ends = (...keys: readonly string[]): number[] =>
      span(shapes(p, ...keys)[0]!, 0).map(
        (x) => Math.round(((x - E.dayAt(0)) / 0.32) * 100) / 100 + 0,
      );
    assert.deepEqual(ends("sugar", "less"), [0.25, 5]);
    assert.deepEqual(ends("sugar", "again"), [5, 10]);
    assert.deepEqual(ends("felt", "fading"), [0, 15]);
  });

  void test("as many beads as were counted", () => {
    const beads = (p: Shown, n: number, all: number, ...keys: string[]) => {
      assert.equal(count(p, ...keys, "counted"), n, keys.join(" "));
      assert.equal(count(p, ...keys, "rest"), all - n, keys.join(" "));
    };
    beads({ shows: "signs", step: 1 }, E.PASSED_OUT, 100, "passed");
    assert.match(written({ shows: "signs", step: 1 }), /About 5 of 100/);
    const r: Shown = { shows: "recovery" };
    assert.equal(count(r, "athletes", "counted"), E.ATHLETES.week);
    assert.equal(count(r, "athletes", "longer"), E.ATHLETES.month);
    assert.equal(count(r, "athletes", "between"), 15);
    beads(r, E.CHILDREN, 100, "still");
    beads(r, E.ADULTS.hurt, 100, "hurt");
    beads(r, E.ADULTS.elsewhere, 100, "elsewhere");
    for (const said of [
      /83 of 100: gone/,
      /31 of 100 still/,
      /53 of 100/,
      /38 of 100/,
    ]) {
      assert.match(written(r), said);
    }
    const a: Shown = { shows: "again" };
    const { before, after } = E.SECOND;
    assert.equal(count(a, "beforeSoon"), before.soon);
    assert.equal(count(a, "beforeLate"), before.all - before.soon);
    assert.equal(count(a, "afterSoon"), after.soon);
    assert.equal(count(a, "afterLate"), after.all - after.soon);
    // 27 is the study's 3.7 in 100, turned round, and the picture says so.
    assert.equal(Math.round((after.soon / after.all) * 1000) / 10, 3.7);
    assert.match(written(a), /worked out from 3\.7%/);
    assert.equal(count(a, "likely"), E.SWELLING.probable);
    assert.equal(
      of(a, "reported").flatMap(outlines).length % 12,
      0,
      "a ring for each of the others",
    );
    const y: Shown = { shows: "years" };
    assert.equal(count(y, "donated", "counted"), E.DONATED.cte);
    assert.equal(count(y, "donated", "without"), E.DONATED.all - E.DONATED.cte);
    assert.equal(count(y, "amateur"), E.REVIEWED.amateur);
    beads({ shows: "scan" }, E.ON_CT, 100, "found");
    // Two knocks in mice, as far apart as the days between.
    const wide = E.APART.map(({ days }) => {
      const [x0, x1] = span(shapes(a, `apart${days}`, "gap")[0]!, 0);
      return (x1 - x0) / days;
    });
    assert.ok(
      wide.every((w) => near(w, wide[0]!, 0.02)),
      wide.join(" "),
    );
  });

  void test("the scan after a concussion is the scan before it", () => {
    const p: Shown = { shows: "scan", step: 0 };
    const [before, after] = ["beforeScan", "afterScan"].map((k) => of(p, k));
    assert.equal(before!.length, after!.length);
    for (const [i, m] of before!.entries()) {
      const [a, b] = [outlines(m).flat(), outlines(after![i]!).flat()];
      assert.equal(hue(m), hue(after![i]!));
      assert.ok(a.every((q, k) => apart([q[0] + 3.1, q[1]], b[k]!) < 0.001));
    }
    assert.match(written(p), /drawings, not photographs/);
  });

  void test("a color means one thing in every view", () => {
    const MEANS: Readonly<Record<string, readonly string[]>> = {
      "#7646ad": ["potassium", "saltKey", "pours", "pumps/in"],
      "#e06a10": ["needs/bar", "sugar/more", "keyMore"],
      "#137f7b": [
        "gates",
        "pump",
        "Usual",
        "again",
        "counted",
        "after",
        "sameKey",
        "amateur",
      ],
      "#4f5fc9": ["less", "Low", "Back", "keyLess"],
      "#dccfa9": ["bone", "skullSwatch"],
      "#86c5e4": ["cushion", "fluidNameSwatch"],
    };
    const seen = new Set<string>();
    for (const p of STATES) {
      for (const m of marks(p)) {
        const c = hue(m).slice(0, 7);
        const means = MEANS[c];
        if (means !== undefined) {
          seen.add(c);
          assert.ok(
            means.some((k) => m.key.includes(k)),
            `${name(p)}: ${m.key} is ${c}`,
          );
        }
      }
    }
    assert.equal(seen.size, Object.keys(MEANS).length);
  });

  void test("what was seen in animals says so, every study is introduced, and nothing is advice", () => {
    assert.match(written({ shows: "cells", step: 1 }), /Seen in rats/);
    assert.match(written({ shows: "days", step: 0 }), /In rats/);
    assert.match(
      written({ shows: "again", step: 0 }),
      /In mice.*People may not be the same/s,
    );
    for (const [p, study] of [
      [{ shows: "cells" }, /24 athletes/],
      [{ shows: "days" }, /in 40 athletes/],
      [{ shows: "signs", step: 1 }, /544 high school athletes/],
      [{ shows: "recovery", step: 0 }, /one US study/],
      [{ shows: "recovery", step: 1 }, /emergency departments in Canada/],
      [{ shows: "recovery" }, /US trauma centers/],
      [{ shows: "again" }, /college football players 1999 to 2001/],
      [{ shows: "again" }, /17 cases had been reported by 1998/],
      [{ shows: "years" }, /202 donated brains/],
      [{ shows: "years" }, /can't show how common it is/],
      [{ shows: "years" }, /28 studies/],
      [{ shows: "scan" }, /A study in Canada looked at 3,121 adults/],
      [{ shows: "help" }, /the NHS, the UK's health service.*MedlinePlus/],
    ] satisfies [Shown, RegExp][]) {
      assert.match(written(p), study);
    }
    assert.match(written({ shows: "again" }), /Experts disagree/);
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /should|\byour?\b|\bdose|\bmg\b|paracetamol|acetaminophen|ibuprofen|commonest|return to play|\bsafe to\b/i,
    );
  });

  void test("the help list has each sign by itself, the most urgent first", () => {
    const first = written({ shows: "help", step: 0 });
    assert.match(first, /Any one of these/);
    for (const sign of [
      /hasn't woken up/,
      /can't stay awake, or keep their eyes open/,
      /a seizure/,
      /1 meter \(3 feet\) or 5 stairs/,
      /at high speed/,
      /trouble seeing or hearing/,
      /numbness or weakness/,
      /trouble walking, balancing, speaking, understanding or writing/,
      /clear fluid from the ears or nose/,
      /blood from the ears, or a bruise behind them/,
      /a black eye, though the eye wasn't hit/,
      /something in the wound, or a dent in the head/,
      /acting differently/,
      /throwing up again and again\*/,
      /pupils of different sizes\*/,
      /confusion that doesn't go away\*/,
    ]) {
      assert.match(first, sign);
    }
    assert.equal(count({ shows: "help", step: 0 }, "urgentDots"), 8);
    assert.equal(count({ shows: "help", step: 0 }, "moreDots"), 8);
    assert.match(
      written({ shows: "help", step: 1 }),
      /under 1: .*bruise.*under 5/,
    );
    assert.match(
      written({ shows: "help" }),
      /throwing up dizziness.*thinned.*alcohol or drugs/,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of E.CONCUSSION_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.CONCUSSION_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.concussionAnchors(build(p)))) {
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
    /** What a word may lie over: the paper of a card, and the ground of the cell. */
    const GROUND = ["paper", "paperRim", "inside", "outside"];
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
        .filter(({ keys }) => !GROUND.includes(keys.at(-1)!))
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
    for (const shows of E.CONCUSSION_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.Concussion.absent!(
        E.Concussion.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(knock|cells|days|signs|help|recovery|again|years|scan)"/.exec(
            how,
          )![1] as E.ConcussionView;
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
