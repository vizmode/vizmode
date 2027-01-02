/**
 * Storms (src/storms.ts, src/storm-model.ts): the bubble obeys the laws of
 * rising air; the cone, the categories and the misses are the records';
 * lightning is drawn once and never flashes; what to do stays readable;
 * and nobody is hurt or frightened.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as M from "../src/storm-model.ts";
import { WOUND, onBand } from "../src/storm-cloud.ts";
import * as S from "../src/storms.ts";

const USE = "Storms";
type At = readonly [S.StormView, number];
const every = (per: number): At[] =>
  S.STORM_VIEWS.flatMap((shows) =>
    counts(S.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const ALL = every(8);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] => S.drawStorms({ shows, step });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const said = (at: At): string => [...wordsAt(at).values()].join(" ");
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const l of ls) {
    for (const p of l) {
      low = Math.min(low, p[d]);
      high = Math.max(high, p[d]);
    }
  }
  return [low, high];
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );

void suite("storms", () => {
  void test("dry air cools by 9.8 °C for each km, and stops where it matches the air around", () => {
    // 33 less 9.8 for each km meets 30 less 7 for each km.
    assert.ok(near(M.DRY_TOP, 3 / (9.8 - 7), 0.011));
    for (const l of M.DRY_WAY) {
      assert.ok(near(l.c, 33 - 9.8 * l.km, 1e-6));
      assert.equal(l.drops, 0);
    }
  });

  void test("damp air cools less once drops form, never gains vapor, and keeps its energy", () => {
    const start = M.mostVapor(M.DAY.dew, 1000);
    // By a well-known rule, a cloud begins 125 m up for each °C between
    // the air and its dew point.
    assert.ok(near(M.BASE, 0.125 * (M.DAY.warmed - M.DAY.dew), 0.05));
    let before = M.DAMP_WAY[0]!;
    for (const l of M.DAMP_WAY.slice(1)) {
      const less = (before.c - l.c) / (l.km - before.km);
      assert.ok(less > 0 && less < M.DRY + 1e-6, `${l.km}: ${less}`);
      assert.ok(l.drops >= before.drops);
      if (l.km < M.TOP) {
        assert.ok(l.c >= M.around(l.km));
      }
      before = l;
    }
    // Heat, height and vapor in kJ for each kg: what it has at the bottom,
    // it has all the way up, give or take what the sum leaves out.
    const energy = (l: M.Lifted): number =>
      1.004 * l.c + 9.81 * l.km + 2500 * start * (1 - l.drops);
    const [first, last] = [M.DAMP_WAY[0]!, M.DAMP_WAY.at(-1)!];
    assert.ok(Math.abs(energy(last) - energy(first)) < 8);
    assert.ok(M.TOP > M.STORM_TOP && M.TOP < 16);
    assert.ok(M.TOP > 12 * M.DRY_TOP);
  });

  void test("the bubble is where the model has it, and turns its vapor to drops", () => {
    for (const step of counts(3, 4)) {
      const km = S.riseAt(step);
      const [dot] = loops(["rise", step], "nowDot").map(middle);
      const l = M.bubbleAt(M.DAMP_WAY, km);
      assert.ok(near(dot![0], S.degreeAt(l.c), 1e-3));
      assert.ok(near(dot![1], S.upAt(km), 1e-3));
      const many = (key: string): number =>
        loops(["rise", step], "dampBubble", key).length;
      assert.equal(many("vapor") + many("drops"), 26);
      assert.equal(many("drops"), Math.round(l.drops * 26));
    }
    assert.match(said(["rise", 2]), /up to about 14 km/);
    assert.match(said(["rise", 3]), /stops at about 1 km/);
  });

  void test("air goes up first, then up and down, then down", () => {
    const has = (step: number, key: string): boolean =>
      of(["thunder", step], key).length > 0;
    assert.deepEqual(
      [0, 1, 2].map((s) => [has(s, "updraft"), has(s, "sinkingAir")]),
      [
        [true, false],
        [true, true],
        [false, true],
      ],
    );
    assert.ok(!has(0, "rain") && has(1, "rain") && has(2, "rain"));
    const tall = (s: number): number =>
      span(loops(["thunder", s], "highTowers"), 1)[1];
    assert.ok(tall(0) < tall(0.5) && tall(0.5) < tall(1));
  });

  void test("lightning is drawn once, from the cloud down, and stays: nothing flashes", () => {
    const fine = counts(3, 100);
    let drawn = 0;
    for (const step of fine) {
      const at: At = ["lightning", step];
      // One sky, always there, always as bright.
      const [sky] = of(at, "sky");
      assert.equal(sky!.opacity, 1);
      const bolt = of(at, "bolt");
      const long = bolt
        .flatMap(outlines)
        .reduce(
          (sum, l) =>
            sum +
            l
              .slice(1)
              .reduce(
                (s, p, i) => s + Math.hypot(p[0] - l[i]![0], p[1] - l[i]![1]),
                0,
              ),
          0,
        );
      assert.ok(long >= drawn - 1e-6, `${step}: ${long} after ${drawn}`);
      // And it comes a little at a time.
      assert.ok(long - drawn < 0.25, `${step}: ${long - drawn} at once`);
      if (long > 0) {
        assert.equal(bolt[0]!.opacity, 1);
        assert.ok(bolt[0]!.width < 0.1);
      }
      drawn = long;
    }
    assert.ok(drawn > 5);
  });

  void test("in every view, no part comes and goes more than once", () => {
    for (const shows of S.STORM_VIEWS) {
      const last = S.LAST[shows];
      const seen = new Map<string, number[]>();
      const steps = counts(last, 20);
      for (const [i, step] of steps.entries()) {
        for (const m of frameAt([shows, step]).marks) {
          const key = m.key.replace(/(words|note)\d/, "$1");
          const l = seen.get(key) ?? steps.map(() => 0);
          l[i] = Math.max(l[i]!, m.opacity);
          seen.set(key, l);
        }
      }
      for (const [key, l] of seen) {
        if (/words|note/.test(key)) {
          continue;
        }
        let [rose, fell] = [0, 0];
        for (let i = 1; i < l.length; i++) {
          const by = l[i]! - l[i - 1]!;
          rose +=
            by > 0.01 && (i === 1 || l[i - 1]! - l[i - 2]! <= 0.01) ? 1 : 0;
          fell +=
            by < -0.01 && (i === 1 || l[i - 1]! - l[i - 2]! >= -0.01) ? 1 : 0;
        }
        assert.ok(rose <= 1 && fell <= 1, `${shows} ${key}: ${l.join(" ")}`);
      }
    }
  });

  void test("a cloud stays one cloud: as the step moves, nothing in it jumps, and nothing new comes at once", () => {
    for (const shows of ["rise", "thunder", "tornado", "hurricane"] as const) {
      let before = new Map<string, Mark>();
      for (const step of counts(S.LAST[shows], 60)) {
        const now = new Map(
          frameAt([shows, step]).marks.map((m) => [m.key, m]),
        );
        for (const [key, m] of now) {
          const was = before.get(key);
          const what = `${shows} ${step} ${key}`;
          if (was === undefined) {
            if (step > 0 && /stormCloud|supercell|eyewall|Band/.test(key)) {
              assert.ok(m.opacity < 0.2, `${what} comes at ${m.opacity}`);
            }
            continue;
          }
          assert.ok(Math.abs(m.opacity - was.opacity) < 0.16, what);
          if (!/stormCloud|supercell|eyewall|Band|sheet/.test(key)) {
            continue;
          }
          const [a, b] = [was.path, m.path];
          assert.equal(a.length, b.length, what);
          for (const [i, sub] of b.entries()) {
            assert.equal(a[i]!.pts.length, sub.pts.length, what);
            for (const [k, n] of sub.pts.entries()) {
              assert.ok(Math.abs(n - a[i]!.pts[k]!) < 0.2, `${what}: ${k}`);
            }
          }
          for (const c of [0, 1, 2]) {
            const by = Math.abs((m.fill?.[c] ?? 0) - (was.fill?.[c] ?? 0));
            assert.ok(by < 0.04, `${what}: its color moves by ${by}`);
          }
        }
        before = now;
      }
    }
  });

  void test("the cloud is lit from the upper left, dark at its foot, and light enough to draw", () => {
    const at: At = ["thunder", 1];
    const light = (m: Mark): number =>
      (m.fill![0] + m.fill![1] + m.fill![2]) / 3;
    // The lit tone of each mass, by where the mass is.
    const lit = of(at, "stormCloud")
      .filter((m) => /m\d+t1$/.test(m.key))
      .map((m) => ({ at: middle(outlines(m)[0]!), light: light(m) }));
    const mean = (l: readonly { readonly light: number }[]): number =>
      l.reduce((sum, m) => sum + m.light, 0) / l.length;
    const x = S.stormAt(1).x;
    assert.ok(
      mean(lit.filter((m) => m.at[0] < x - 0.5)) >
        mean(lit.filter((m) => m.at[0] > x + 0.8)) + 0.1,
    );
    assert.ok(
      mean(lit.filter((m) => m.at[1] > 0.6)) >
        mean(lit.filter((m) => m.at[1] < -1)) + 0.1,
    );
    for (const step of STEPS) {
      const art = frameAt(step).marks.filter((m) =>
        /Cloud|supercell|eyewall|Band|northern|southern|averageStorm/.test(
          m.key,
        ),
      );
      const curves = art.reduce(
        (sum, m) =>
          sum + m.path.reduce((n, sub) => n + (sub.pts.length - 2) / 6, 0),
        0,
      );
      assert.ok(curves < 6500, `${step.join(" ")}: ${curves} curves`);
    }
  });

  void test("sound takes 5 seconds a mile, and is drawn that far", () => {
    assert.ok(near(1609.344 / 343, M.PER_MILE, 0.35));
    const waves = loops(["lightning", 3], "sound");
    assert.equal(waves.length, 3);
    for (const [i, w] of waves.entries()) {
      const far = span([w], 0)[1] - S.FOOT[0];
      assert.ok(near(far, S.MILE * (i + 1), 0.02));
      assert.match(
        said(["lightning", 3]),
        new RegExp(`${5 * (i + 1)} seconds`),
      );
    }
    assert.match(said(["lightning", 3]), /3 miles \(4\.8 km\)/);
    assert.equal(S.sinceAt(2), 0);
  });

  void test("charge parts as the pictures say: crystals positive, hail negative", () => {
    const layer = (key: string): number =>
      middle(loops(["lightning", 1], key).flat())[1];
    assert.ok(layer("highCharge") > layer("middleCharge"));
    assert.ok(layer("middleCharge") > layer("groundCharge"));
    assert.equal(
      loops(["lightning", 0], "hailChargeDots").length,
      loops(["lightning", 0], "hail").length,
    );
    assert.equal(
      loops(["lightning", 0], "crystalChargeDots").length,
      loops(["lightning", 0], "crystals").length,
    );
  });

  void test("the rolling air is tipped upright, and two storms of ten make a tornado", () => {
    const shape = (step: number): number => {
      const l = loops(["tornado", step], "rollingAir");
      const [x, y] = [span(l, 0), span(l, 1)];
      return (y[1] - y[0]) / (x[1] - x[0]);
    };
    assert.ok(shape(0) < 0.5 && shape(1) > 1.2);
    const ten: At = ["tornado", 3];
    const keys = new Set(
      frameAt(ten).marks.map((m) => m.key.split("/").at(-2)),
    );
    const storms = [...keys].filter((k) => /^supercell\d$/.test(k ?? ""));
    assert.equal(storms.length, 10);
    const funnels = frameAt(ten).marks.filter((m) => /funnel\d$/.test(m.key));
    assert.equal(funnels.length, 2);
    // The funnel reaches the ground, and no lower.
    const [low] = span(loops(["tornado", 2], "funnel"), 1);
    assert.ok(near(low, -2.3, 1e-3));
  });

  void test("a hurricane turns counterclockwise in the north, and clockwise in the south", () => {
    for (const [key, way] of [
      ["northernAir", 1],
      ["southernAir", -1],
    ] as const) {
      const all = loops(["hurricane", 2], key);
      assert.equal(all.length, 3);
      const c = middle(all.flat());
      for (const l of all) {
        // From the arrow's tail to its tip, which is nearest the middle.
        const far = (p: Vec): number => Math.hypot(p[0] - c[0], p[1] - c[1]);
        const tail = l.reduce((a, b) => (far(b) > far(a) ? b : a));
        const tip = l.reduce((a, b) => (far(b) < far(a) ? b : a));
        const turn =
          (tail[0] - c[0]) * (tip[1] - c[1]) -
          (tail[1] - c[1]) * (tip[0] - c[0]);
        assert.equal(Math.sign(turn), way, key);
      }
    }
    for (const t of counts(1, 10)) {
      const [a, b] = [onBand(1, 0.3, 1, 2 * t), onBand(-1, 0.3, 1, 2 * t)];
      assert.ok(near(a[0], b[0]) && near(a[1], -b[1]));
      // A true spiral: it crosses each circle at the same angle.
      const next = onBand(1, 0.3, 1, 2 * t + 1e-4);
      const out = Math.hypot(...next) - Math.hypot(...a);
      const on = Math.hypot(next[0] - a[0], next[1] - a[1]);
      assert.ok(near(out / on, WOUND / Math.hypot(1, WOUND), 1e-3));
    }
  });

  void test("the categories are the Hurricane Center's, and leave no gap", () => {
    for (const [i, c] of S.CATEGORIES.entries()) {
      const at: At = ["hurricane", 3];
      const [x0, x1] = span(loops(at, `category${c.n}`), 0);
      assert.ok(near(x0, S.windAt(c.mph[0]), 1e-3));
      const next = S.CATEGORIES[i + 1];
      if (next !== undefined) {
        assert.equal(c.mph[1]! + 1, next.mph[0]);
        assert.equal(c.kmh[1]! + 1, next.kmh[0]);
        assert.ok(near(x1, S.windAt(next.mph[0]), 1e-3));
      }
      assert.ok(near(c.mph[0] * 1.609, c.kmh[0], 3));
    }
    assert.match(said(["hurricane", 3]), /only wind/);
    assert.match(said(["hurricane", 4]), /Water does most of the harm/);
  });

  void test("the sea rises above its usual height, and over land the storm loses its fuel", () => {
    const level = (step: number): number =>
      span(loops(["hurricane", step], "pushedSea"), 1)[1];
    assert.ok(
      near(level(3.7), S.USUAL, 1e-3) && near(level(4), S.PUSHED, 1e-3),
    );
    const has = (step: number, key: string): boolean =>
      of(["hurricane", step], key).length > 0;
    assert.ok(has(0, "dampAirIn") && !has(1, "dampAirIn"));
    assert.ok(has(1, "eyewallRain1") && has(1, "land"));
  });

  void test("the cone is as wide as the Hurricane Center has it, and narrower than the storm at first", () => {
    for (const [h, nautical] of M.CONE.slice(1)) {
      const c = S.middleAt(h);
      const all = loops(["forecast", 0], "mayGo");
      const mine = all.find((l) => {
        const m = middle(l);
        const r = (span([l], 0)[1] - span([l], 0)[0]) / 2;
        return (
          Math.hypot(m[0] - c[0], m[1] - c[1]) < 2e-3 &&
          near(r, nautical * S.MAP, 2e-3)
        );
      });
      assert.ok(mine !== undefined, `${h} hours`);
    }
    const r = S.WIDE_STORM;
    assert.ok(near(r * 1.15078, 170, 0.01));
    assert.ok(r > 2 * M.coneAt(48));
    const [storm] = loops(["forecast", 1], "stormSize", "veil");
    assert.ok(near(span([storm!], 0)[1] - S.middleAt(48)[0], r * S.MAP, 2e-3));
  });

  void test("forecasts missed by less each ten years, and the words say by how much", () => {
    for (const d of [0, 1, 2] as const) {
      const at = loops(["forecast", 2], `ahead${d + 1}Dots`).map(middle);
      for (const [i, m] of M.MISSES.entries()) {
        const want = S.missAt(i, m.days[d]);
        assert.ok(
          near(at[i]![0], want[0], 1e-3) && near(at[i]![1], want[1], 1e-3),
        );
        if (i > 0) {
          assert.ok(m.days[d] < M.MISSES[i - 1]!.days[d]);
        }
      }
    }
    assert.match(said(["forecast", 2]), /442 miles off in the 1970s, and 100/);
  });

  void test("what to do is in each storm's view at every moment, whole and large", () => {
    for (const at of every(16)) {
      const urgent = S.URGENT[at[0]];
      if (urgent === undefined) {
        continue;
      }
      assert.ok([...wordsAt(at).values()].includes(urgent), at.join(" "));
      for (const m of of(at, "urgent")) {
        assert.equal(m.opacity, 1);
      }
    }
    const first = S.TO_DO.map((l) => l.first);
    assert.match(first[0]!, /^When thunder roars, go indoors/);
    assert.match(first[1]!, /^Go now to a basement, or an inside room/);
    assert.match(first[2]!, /^If you are told to leave, leave at once/);
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text" && /^(do\d|first)/.test(e.key ?? "")
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    for (const step of [0, 1, 2]) {
      assert.ok(Math.min(...sizes(elsAt(["safety", step]))) >= 0.32);
    }
  });

  void test("keeps calm, gives no death counts, and says whose each thing is", () => {
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\b(killed|deadly|deaths?|died|victims?|injur\w*|destroy\w*|devastat\w*|terrif\w*|horr\w*|wreck\w*|round|In truth|likelier)\b/i,
    );
    for (const at of STEPS) {
      const note = wordsAt(at).get("note");
      assert.ok(note !== undefined && note.length > 8, at.join(" "));
    }
    for (const k of S.KNOWN) {
      assert.ok(wordsAt(["climate", 0]).get(`${k.key}Sure`) === k.sure);
    }
  });

  void test("no word touches another", () => {
    const LINES = /^(title|said|saidToo|urgent|note|do\d.*)$/;
    for (const at of ALL) {
      const frame = frameAt(at).marks.filter((m) => m.opacity > 0.05);
      const all = textKeys(elsAt(at)).flatMap((k) => {
        const l = frame
          .filter((m) => `/${m.key}/`.includes(`${k}/`))
          .flatMap(outlines);
        return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
      });
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.test(k.split("/").at(-1)!),
          );
          const gap = both ? 0 : 0.03;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${at.join(" ")}: ${a.k} close to ${b.k}`,
          );
        }
      }
    }
  });

  void test("no shape lies on a word but what the word is written on", () => {
    const under =
      /\/(sky|gloom|hills|bar|seaFromAbove|averageStorm\/\w+|ground|sea|warmSea|land|pushedSea|shore|coast|mapSea|insideRoom|insideRoomPlan\/walls|dot\d|heavierRain|strongerStorms|moreMajor|howMany|hailAndWind)$/;
    for (const at of ALL) {
      const frame = frameAt(at).marks.filter((m) => m.opacity > 0.05);
      const keys = textKeys(elsAt(at));
      const isText = (m: Mark): boolean =>
        keys.some((k) => `/${m.key}/`.includes(`${k}/`));
      const boxes = keys.flatMap((k) => {
        const l = frame
          .filter((m) => `/${m.key}/`.includes(`${k}/`))
          .flatMap(outlines);
        return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
      });
      for (const m of frame) {
        // What is laid on a cloud's shade is cut to the cloud's outline.
        if (under.test(`/${m.key}`) || /\/shade\//.test(m.key) || isText(m)) {
          continue;
        }
        const l = outlines(m);
        const by = m.width / 2;
        const [mx, my] = [span(l, 0), span(l, 1)];
        for (const b of boxes) {
          if (
            mx[0] - by > b.x[1] ||
            mx[1] + by < b.x[0] ||
            my[0] - by > b.y[1] ||
            my[1] + by < b.y[0]
          ) {
            continue;
          }
          for (const u of counts(1, 8)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
              ];
              assert.ok(!covers(m, p), `${at.join(" ")}: ${m.key} on ${b.k}`);
            }
          }
        }
      }
    }
  });

  void test("no word is drawn smaller than 0.24, and all of it is inside its bounds", () => {
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = S.STORM_BOUNDS;
    for (const at of ALL) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });

  void test("refuses a step that isn't there, in words for its author", () => {
    const why = (props: Record<string, unknown>): string =>
      JSON.stringify(draw(USE, props).issues[0] ?? "");
    assert.match(why({ step: 9 }), /goes from 0 to 3/);
    assert.match(why({ shows: "climate", step: 1 }), /is only 0/);
  });
});
