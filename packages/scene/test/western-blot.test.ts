/**
 * The Western blot (western-blot.ts): how far anything runs comes from its
 * size by one rule; the same proteins keep their heights from the gel to the
 * membrane to the band; and dividing by the loading control gives the same
 * answer however the lanes were loaded.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import * as W from "../src/western-blot.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "WesternBlot";
type Shown = Partial<W.BlotBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const FINE = along(0, W.LAST_OF.steps, 7000);
const ALL: readonly Shown[] = [
  ...along(0, W.LAST_OF.steps, 42).map((step): Shown => ({ step })),
  ...W.LOADS.flatMap((load) =>
    along(0, W.LAST_OF.lanes, 8).map((step): Shown => ({
      shows: "lanes",
      load,
      step,
    })),
  ),
  ...along(0, W.LAST_OF.limits, 8).map((step): Shown => ({
    shows: "limits",
    step,
  })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): W.BlotBuild => ({
  shows: "steps",
  step: W.LAST_OF[p.shows ?? "steps"],
  load: "equal",
  ...p,
});
const els = (p: Shown): Element[] => W.drawBlot(build(p));
/** Each state is drawn once, and asked about many times. */
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const key = said(p);
  const had = drawn.get(key) ?? draw(USE, p).marks;
  drawn.set(key, had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const all = ps.map((p) => p[d]);
  return [Math.min(...all), Math.max(...all)];
};
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const area = (ps: readonly Vec[]): number =>
  Math.abs(
    ps.reduce((sum, a, i) => {
      const b = ps[(i + 1) % ps.length]!;
      return sum + a[0] * b[1] - b[0] * a[1];
    }, 0),
  ) / 2;
const lines = (all: readonly Element[], at = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    if (e.kind === "group") {
      return lines(e.children, key);
    }
    return e.kind === "text" ? [[key, String(e.text)]] : [];
  });
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" ");
const gap = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (a: number, b: number, by: number, why: string): void =>
  assert.ok(Math.abs(a - b) <= by, `${why}: ${a} and ${b}`);

void suite("the Western blot", () => {
  void test("how far each runs comes from its size by one rule, and the size read off the ladder is the size drawn", () => {
    // Even ratios of size are even distances.
    near(W.runOf(100) - W.runOf(50), W.runOf(50) - W.runOf(25), 1e-12, "even");
    near(W.runOf(28) - W.runOf(56), W.runOf(42) - W.runOf(84), 1e-12, "even");
    for (const k of [...W.LADDER, ...W.PROTEINS.map((p) => p.kDa)]) {
      near(W.sizeAt(W.runOf(k)), k, 1e-9, "the rule read back");
      assert.ok(W.runOf(k) > 0 && W.runOf(k) < 1, `${k} runs off the gel`);
      // The smaller of two always gets farther.
      assert.ok(W.runOf(k * 0.9) > W.runOf(k));
    }
    // Reading the picture as a person would, between the two bands beside it.
    const bands = shapes({}, "face", "ladder");
    assert.equal(bands.length, W.LADDER.length);
    const at = W.LADDER.map((kDa, i) => ({ kDa, y: middle(bands[i]!)[1] }));
    const y = middle(shapes({}, "result", "band").flat())[1];
    const over = at.findLast((b) => b.y > y)!;
    const under = at.find((b) => b.y < y)!;
    assert.deepEqual([over.kDa, under.kDa], [35, 25]);
    const share = (over.y - y) / (over.y - under.y);
    const read = over.kDa * (under.kDa / over.kDa) ** share;
    near(read, W.TARGET, 0.2, "read off the ladder");
    assert.match(written({}), new RegExp(`about ${W.TARGET} kDa`));
    // Each size is written beside its own band.
    for (const b of at) {
      near(
        middle(shapes({}, "sizes", `size${b.kDa}`).flat())[1],
        b.y,
        0.06,
        `${b.kDa}`,
      );
    }
  });

  void test("the same proteins keep their places, from the gel to the membrane to the band", () => {
    for (const step of [2, 2.6, 3, 3.5, 4, 5, 6, 7]) {
      for (const c of W.stepsAt(step).chains) {
        const y = W.yOf(W.runOf(c.of.kDa));
        near(c.at[1], y, 1e-9, `${c.of.id} at ${step}`);
        const key = c.of.id === "target" ? ["target"] : ["others", c.of.id];
        const ink = shapes({ step }, ...key, "chain").flat();
        near(middle(ink)[1], y, 0.02, `${c.of.id} drawn at ${step}`);
      }
    }
    const y = middle(shapes({}, "target", "chain").flat())[1];
    near(middle(shapes({}, "result").flat())[1], y, 0.02, "the band");
    // None jumps, is lost or changes its size on the way.
    let before = W.stepsAt(0).chains;
    for (const step of FINE.slice(1)) {
      const now = W.stepsAt(step).chains;
      assert.deepEqual(
        now.map((c) => c.of),
        W.PROTEINS,
      );
      for (const [i, c] of now.entries()) {
        assert.ok(gap(c.at, before[i]!.at) < 0.12, `${c.of.id} at ${step}`);
        assert.ok(c.open >= before[i]!.open, `${c.of.id} folds at ${step}`);
      }
      before = now;
    }
  });

  void test("all are coated alike, a minus for as much of each, and the small ones lead all the way down", () => {
    for (const c of W.stepsAt(1).chains) {
      const key = c.of.id === "target" ? ["target"] : ["others", c.of.id];
      const minuses = shapes({ step: 1 }, ...key, "minuses").length;
      assert.equal(minuses, c.of.kDa / W.TURN, c.of.id);
      const x = span(shapes({ step: 1 }, ...key, "chain").flat(), 0);
      near(x[1] - x[0], W.lengthOf(c.of.kDa), 0.09, `${c.of.id}'s length`);
    }
    // Before it, some have a plus of their own; after, none has.
    assert.ok(of({ step: 0 }, "ownPlus").length > 0);
    assert.equal(of({ step: 1 }, "ownPlus").length, 0);
    for (const step of along(1.45, 2, 20)) {
      const s = W.stepsAt(step);
      const ys = s.chains.map((c) => c.at[1]);
      assert.deepEqual(
        ys,
        ys.toSorted((a, b) => b - a),
        `${step}`,
      );
      // The ladder runs beside them, by the same rule.
      const ladder = shapes({ step }, "face", "ladder");
      for (const [i, kDa] of W.LADDER.entries()) {
        const y = W.yOf(W.runOf(kDa) * s.run);
        near(middle(ladder[i]!)[1], y, 0.01, `${kDa} at ${step}`);
      }
    }
  });

  void test("what was bare is covered, and no protein is", () => {
    const beads = W.coverAt().map(([, y]) => y);
    const held = W.PROTEINS.map((p) => W.yOf(W.runOf(p.kDa)));
    for (const y of along(-2.4, 2.25, 200)) {
      const by = (ys: readonly number[]): number =>
        Math.min(...ys.map((v) => Math.abs(v - y)));
      assert.ok(by(beads) < 0.13 || by(held) < 0.27, `bare at ${y}`);
      assert.ok(by(held) > 0.09 || by(beads) > 0.08, `covered at ${y}`);
    }
    assert.equal(of({ step: 3 }, "cover").length, 0);
    assert.ok(of({ step: 5 }, "cover").length > 0);
  });

  void test("the first antibody holds only the one protein, the second only the first, and the light is where the band is", () => {
    const held = W.endOf(W.TARGET);
    for (const step of along(4.95, 7, 10)) {
      const a = W.antibodiesAt(W.stepsAt(step));
      assert.ok(gap(a.first.tips[0], held) < 1e-6, `${step}`);
      for (const p of W.PROTEINS.filter((q) => q.kDa !== W.TARGET)) {
        const chain = shapes({ step }, "others", p.id, "chain").flat();
        const ab = [
          ...shapes({ step }, "first", "line"),
          ...(step > 5.95 ? shapes({ step }, "second") : []),
        ].flat();
        const apart = Math.min(
          ...ab.flatMap((u) => chain.map((v) => gap(u, v))),
        );
        assert.ok(apart > 0.12, `${p.id} is touched at ${step}: ${apart}`);
      }
    }
    const a = W.antibodiesAt(W.stepsAt(7));
    assert.ok(gap(a.second.tips[0], a.first.stem) < 1e-6);
    assert.ok(gap(a.second.stem, a.enzyme) < 0.2);
    near(a.enzyme[1], held[1], 1e-9, "the light and the protein");
    // The sample's lane is empty until then.
    for (const step of along(0, 6, 30)) {
      assert.equal(of({ step }, "result").length, 0, `${step}`);
    }
    assert.equal(shapes({}, "result", "band").length, 1);
  });

  void test("a band's area is its amount, and dividing by the control gives the same answer however the lanes were loaded", () => {
    const bars = (p: Shown): number[] =>
      shapes(p, "chart", "bars").map((b) => {
        const y = span(b, 1);
        return y[1] - y[0];
      });
    const next = (all: readonly number[]): number[] =>
      all.map((n) => n / all[0]!);
    for (const load of W.LOADS) {
      const lanes = W.lanesOf(load);
      const p: Shown = { shows: "lanes", load };
      const areas = (part: string): number[] =>
        lanes.map((l) => area(shapes(p, part, `band${l.id}`).flat()));
      const [target, control] = [areas("result"), areas("control")];
      for (const [i, l] of lanes.entries()) {
        near(target[i]! / target[0]!, l.target, 0.02, `${load} ${l.id}`);
        near(control[i]! / control[0]!, l.control, 0.02, `${load} ${l.id}`);
        near(l.divided, W.SAMPLES[i]!.has, 1e-9, `${load} ${l.id} divided`);
        near(next(bars({ ...p, step: 0 }))[i]!, l.alone, 0.02, "alone");
        near(next(bars({ ...p, step: 2 }))[i]!, l.divided, 0.02, "divided");
      }
    }
    const of_ = (load: W.Load, by: "alone" | "divided"): number[] =>
      W.lanesOf(load).map((l) => l[by]);
    // Loaded alike, the plain reading is right. If not, it hides one difference and makes up another.
    assert.deepEqual(of_("equal", "alone"), of_("equal", "divided"));
    assert.deepEqual(of_("unequal", "alone"), [1, 2, 2, 2]);
    assert.deepEqual(of_("unequal", "divided"), [1, 2, 4, 1]);
    assert.match(
      W.LANE_STEPS.unequal[0]!,
      /B, C and D look alike, each twice as strong/,
    );
    assert.match(W.LANE_STEPS.unequal[1]!, /C .*half .*D with twice/);
    assert.match(
      W.LANE_STEPS.unequal[2]!,
      /C has four times as much as A, and D has no more than A/,
    );
    assert.match(
      W.LANE_STEPS.equal[0]!,
      /B's is twice .* C's four times. D's is the same/,
    );
  });

  void test("the two blots are alike until the check, and then only the right one is empty where there is no protein", () => {
    const [a, b] = W.BLOTS;
    const seen = (step: number, id: string): Vec[] =>
      shapes({ shows: "limits", step }, id).flat();
    const [one, two] = [seen(0, a.id), seen(0, b.id)];
    assert.equal(one.length, two.length);
    for (const [i, p] of one.entries()) {
      assert.ok(gap([p[0] + b.x - a.x, p[1]], two[i]!) < 1e-6);
    }
    for (const step of [1, 2]) {
      const bands = (id: string): number =>
        shapes({ shows: "limits", step }, id, "band").length;
      assert.deepEqual([bands(a.id), bands(b.id)], [1, 2], `${step}`);
    }
    // The bands are all at one size, so the size can't tell them apart.
    const ys = shapes({ shows: "limits" }, "band").map((s) => middle(s)[1]);
    assert.ok(Math.max(...ys) - Math.min(...ys) < 1e-6);
    assert.match(written({ shows: "limits" }), /doesn't count molecules/);
  });

  void test("it is the idea, and no recipe: no amounts, times or volts", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\d\s?(%|mg|µg|ml|µl|mM|volts?|V|minutes?|min|hours?|seconds?|°)\b|milk|buffer|overnight/,
        said(p),
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = W.BLOT_BOUNDS;
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, at] of Object.entries(W.blotAnchors(build(p)))) {
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => gap(q, at)),
        );
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.2, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another, or a line or a band, at any whole step", () => {
    for (const p of ALL.filter((q) => Number.isInteger(q.step ?? 0))) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = ["chain", "line", "enzyme", "rays", "band", "pull"].flatMap(
        (k) =>
          shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a step outside its view's range is refused by name, and an absent part says what draws it", () => {
    for (const shows of W.BLOT_VIEWS) {
      const last = W.LAST_OF[shows];
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`"${shows}".*to ${last}.*not ${n}`));
      }
    }
    for (const p of [
      { step: 0 },
      {},
      { shows: "lanes" },
      { shows: "limits" },
    ] as Shown[]) {
      const here = drawnKeys(els(p));
      const absent = W.WesternBlot.absent!(
        W.WesternBlot.props.parse(p),
        {} as never,
      );
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"(steps|lanes|limits)"/.exec(why)![1] as W.BlotView;
        const step = / step (\d)/.exec(why)?.[1];
        const there: Shown = {
          shows,
          ...(step === undefined ? {} : { step: Number(step) }),
        };
        assert.ok(drawnKeys(els(there)).has(part), `${part}: ${why}`);
      }
    }
  });
});
