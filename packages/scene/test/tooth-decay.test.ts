/**
 * How a tooth decays (tooth-decay.ts): the measured points are where the
 * chart draws them, and the minutes worked out from them are the minutes
 * said; minerals that leave come back, and leave from under the surface;
 * less leaves with fluoride; a white spot's surface is whole and a hole's
 * isn't; nothing is felt before the dentin is open; and one color means
 * one thing throughout.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as T from "../src/tooth-decay.ts";
import { DECAY_STEPS } from "../src/tooth.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { covers, draw, inside, issues, outlines } from "./drawn.ts";

const USE = "ToothDecay";
type Shown = Partial<T.DecayBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => T.LAST[p.shows ?? "stages"];
const steps = (shows: T.DecayView, each: number): Shown[] =>
  along(0, T.LAST[shows], T.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = T.DECAY_VIEWS.flatMap((v) => steps(v, 1));
const ALL = T.DECAY_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): T.DecayBuild => ({
  shows: "stages",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => T.drawToothDecay(build(p));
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
const middles = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).map(middle);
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

void suite("how a tooth decays", { concurrency: false }, () => {
  void test("the measured points lie where the axes say, and the minutes said are those worked out from them", () => {
    const tick = (key: string): Vec =>
      middle(shapes({ shows: "acid" }, key).flat());
    const [x0, x40] = [tick("m00")[0], tick("m400")[0]];
    const [y7, y5] = [tick("high0")[1], tick("low0")[1]];
    const at = middles({ shows: "acid" }, "measured");
    assert.equal(at.length, T.MEASURED.length);
    for (const [i, [m, pH]] of T.MEASURED.entries()) {
      assert.ok(near(at[i]![0], x0 + ((x40 - x0) * m) / 40, 0.03), `${m}`);
      assert.ok(
        near(at[i]![1], y5 + ((y7 - y5) * (pH - 5)) / 2, 0.03),
        `${pH}`,
      );
    }
    // Straight from 7.0 to 5.1 in 7 minutes passes 5.5 at 5.53.
    assert.ok(near(T.FALLS, (7 * 1.5) / 1.9));
    assert.ok(near(T.BELOW, 12 - (7 * 1.5) / 1.9));
    assert.match(written({ shows: "often" }), /about 6½ minutes/);
    assert.match(written({ shows: "often" }), /about 39 minutes in all/);
    assert.equal(Math.round(T.BELOW * T.SIPS), 39);
    assert.match(
      written({ shows: "often", step: 0 }),
      /Worked out .*not measured/,
    );
  });

  void test("the time spent acid is as wide as the minutes, once at once and six times in sips", () => {
    const wide = (part: string): number[] =>
      shapes({ shows: "often" }, part, "spell").map((o) => {
        const [a, b] = span(o, 0);
        return b - a;
      });
    const [once, sips] = [wide("atOnce"), wide("inSips")];
    assert.equal(once.length, 1);
    assert.equal(sips.length, T.SIPS);
    const day = span(shapes({ shows: "often" }, "atOnce", "field")[0]!, 0);
    for (const w of [...once, ...sips]) {
      assert.ok(near(w / (day[1] - day[0]), T.BELOW / (12 * 60), 1e-6));
    }
  });

  void test("minerals leave from under the first row, all of them come back, and acid is there while they leave", () => {
    const at = (step: number, k: string): Vec[] =>
      middles({ shows: "film", step }, "minerals", k);
    const [rest, out, back] = [
      at(1, "moving"),
      at(2, "moving"),
      at(3, "moving"),
    ];
    assert.ok(rest.length >= 15);
    const top = Math.max(...at(1, "kept").map((p) => p[1]));
    assert.ok(rest.every((p) => p[1] < top - 0.2));
    assert.ok(out.every((p) => p[1] > 1.95));
    assert.ok(back.every((p, i) => apart(p, rest[i]!) < 1e-6));
    for (const step of [0, 1, 2, 3]) {
      const here = drawnKeys(els({ shows: "film", step }));
      assert.equal(here.has("acid"), step === 1 || step === 2, `${step}`);
      assert.equal(here.has("sugar"), step === 1, `${step}`);
    }
    // Afloat, no two lie over each other.
    for (const [i, a] of out.entries()) {
      assert.ok(out.slice(i + 1).every((b) => apart(a, b) > 0.19));
    }
  });

  void test("with fluoride less leaves and more comes back, and what comes back has fluoride by it", () => {
    const p = (step: number): Shown => ({ shows: "fluoride", step });
    const gone = (step: number, side: string): number =>
      middles(p(step), side, "moving").filter((q) => q[1] > 1.6).length;
    assert.equal(gone(0, "without") + gone(0, "with"), 0);
    assert.ok(gone(1, "without") > 3 * gone(1, "with"));
    assert.ok(gone(1, "with") > 0);
    assert.ok(
      gone(2, "without") > 0 && gone(2, "without") < gone(1, "without"),
    );
    assert.equal(gone(2, "with"), 0);
    const by = middles(p(2), "with", "fluorides");
    for (const q of middles(p(2), "with", "moving")) {
      assert.ok(by.some((f) => apart(f, q) < 0.16));
    }
    assert.equal(shapes(p(2), "without", "fluorides").length, 0);
  });

  void test("a white spot is under a whole surface, a hole breaks it, and only the spot has a way back", () => {
    const p: Shown = { shows: "turn" };
    const top = (part: string): Vec[] => {
      const all = middles(p, part, "kept");
      const y = Math.max(...all.map((q) => q[1]));
      return all.filter((q) => q[1] > y - 0.01);
    };
    assert.equal(top("whiteSpot").length, top("sound").length);
    assert.ok(top("openHole").length < top("sound").length - 4);
    assert.equal(shapes(p, "sound", "places").length, 0);
    assert.ok(shapes(p, "whiteSpot", "places").length > 12);
    const way = (part: string): number => {
      const [a, b] = shapes(p, part, "way");
      const tip = b![Math.floor(b!.length / 2)]!;
      return tip[0] - middle(a!)[0];
    };
    assert.ok(
      way("spotForms") > 0 && way("heals") < 0 && way("turningPoint") > 0,
    );
    // Nothing that is left lies in the hole.
    const hole = of(p, "openHole", "inside")[0]!;
    assert.ok(middles(p, "openHole", "kept").every((q) => !covers(hole, q)));
  });

  void test("the tooth is sound, spotted, then holed, and the pulp grows red only at the last step", () => {
    const flesh = (step: number): string =>
      hue(of({ step }, "pulp", "flesh")[0]!);
    assert.equal(T.LAST.stages, DECAY_STEPS.length - 1);
    assert.equal(flesh(0), flesh(3));
    assert.notEqual(flesh(3), flesh(4));
    for (const step of [0, 1, 2, 3, 4]) {
      const here = drawnKeys(els({ step }));
      assert.equal(here.has("spot"), step === 1, `${step}`);
      assert.equal(here.has("decay"), step >= 2, `${step}`);
      assert.equal(here.has("turningPoint"), step >= 2, `${step}`);
    }
    // The hole at 2 is in the enamel alone, at 3 in the dentin, at 4 in the pulp.
    const low = (step: number): Vec => {
      const o = shapes({ step }, "rot").flat();
      return o.reduce((a, b) => (b[1] < a[1] ? b : a));
    };
    const over = (step: number, part: string, up: number): boolean =>
      covers(of({ step }, part)[0]!, [low(step)[0], low(step)[1] + up]);
    assert.ok(over(3, "dentinBody", 0.02) && !over(3, "flesh", 0.02));
    assert.ok(over(4, "flesh", 0.02));
    assert.ok(!over(2, "dentinBody", 0.05));
  });

  void test("nothing is felt before the dentin is open, and each kind of pain comes with its own arrows", () => {
    for (const step of [0, 1, 2]) {
      const here = drawnKeys(els({ shows: "pain", step }));
      assert.equal(here.has("shift"), step === 1);
      assert.equal(here.has("pressure"), step === 2);
    }
    const low = (step: number): number =>
      span(shapes({ shows: "pain", step }, "rot").flat(), 1)[0];
    const [, top] = span(shapes({ shows: "pain" }, "dentinBody").flat(), 1);
    const [, pulp] = span(shapes({ shows: "pain" }, "flesh").flat(), 1);
    assert.ok(low(0) > top + 0.2);
    assert.ok(low(1) < top - 0.2 && low(1) > pulp + 1);
    assert.ok(near(low(2), pulp, 0.05));
  });

  void test("a color means one thing in every view", () => {
    const MEANS: Readonly<Record<string, readonly string[]>> = {
      "#3f72b8": ["kept", "moving", "Kept", "leaving", "entering", "k0", "k2"],
      "#e0781e": ["drops", "spell", "limits", "k1"],
      "#a2479b": ["fluorides", "k2"],
      "#4f8f4a": ["rings", "k0"],
      "#1f8f93": ["fluid", "way"],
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

  void test("it hedges where its sources do, says what is worked out, and advises nothing", () => {
    assert.match(
      written({ shows: "acid", step: 2 }),
      /somewhere from 5\.0 to 5\.5/,
    );
    assert.match(
      written({ shows: "acid", step: 2 }),
      /No one level fits everybody/,
    );
    assert.match(
      written({ shows: "acid", step: 1 }),
      /measured averages.*drawn between/,
    );
    assert.match(written({ shows: "often" }), /if each sip does the same/);
    assert.match(written({ shows: "often" }), /may be chance/);
    assert.match(written({ shows: "fluoride", step: 0 }), /isn't a count/);
    assert.match(written({ shows: "turn" }), /19 in 100 did.*32 in 100/);
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /you should|your dentist|brush|floss|twice|must|normal|treat|\bround\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of T.DECAY_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, T.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = T.DECAY_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(T.decayAnchors(build(p)))) {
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
      "kept",
      "moving",
      "places",
      "cells",
      "drops",
      "fluorides",
      "rings",
      "joined",
      "unmeasured",
      "measured",
      "axis",
      "spell",
      "rot",
      "chalk",
      "chalkRim",
      "enamelRim",
      "dentinRim",
      "square",
      "way",
      "wall",
      "fluid",
      "fibers",
      "push",
      "leaving",
      "entering",
      "ruleLeft",
      "ruleRight",
      "limits",
    ];
    /** Words that belong on what they lie over. */
    const ON: readonly (readonly [string, string])[] = [];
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
    for (const shows of T.DECAY_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = T.ToothDecay.absent!(
        T.ToothDecay.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(stages|film|acid|often|fluoride|turn|pain)"/.exec(
          how,
        )![1] as T.DecayView;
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
