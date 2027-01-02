/**
 * Machines (src/machines.ts, src/machine-model.ts): every machine gives out
 * the work put in, as drawn and as worked out, a rope keeps its length, a
 * bicycle has the teeth it says and goes as far as they make it, the car
 * and the pendulum keep their energy and go by Newton's law, and nothing
 * jumps.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/machine-model.ts";
import * as E from "../src/machines.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Machines";
type At = readonly [E.MachineView, number, number?];
const every = (per: number): At[] =>
  E.MACHINE_VIEWS.flatMap((shows) =>
    counts(E.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const ALL: readonly At[] = [
  ...every(8),
  ...STEPS.map(([v, s]): At => [v, s, 0]),
  ...STEPS.map(([v, s]): At => [v, s, 100]),
];
const frameAt = ([shows, step, time = 60]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step, time });
const elsAt = ([shows, step, time = 60]: At): Element[] =>
  E.drawMachines({ shows, step, time });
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

const size = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [x[1] - x[0], y[1] - y[0]];
};
const long = (l: readonly Vec[]): number =>
  l.reduce(
    (sum, p, i) =>
      i === 0 ? 0 : sum + Math.hypot(p[0] - l[i - 1]![0], p[1] - l[i - 1]![1]),
    0,
  );
/** The two rectangles of a picture, as areas. */
const rectangles = (at: At, ...keys: readonly string[]): number[] =>
  keys.map((k) => {
    const [w, h] = size(loops(at, "sameWork", k, "whole")[0]!);
    return w * h;
  });

void suite("machines", () => {
  void test("the work put in is the work that comes out, in numbers and as drawn", () => {
    for (const [step, b] of M.PIVOTS.entries()) {
      const put = M.pushOn(b);
      assert.ok(near(M.workOf(put), 210 * 0.2, 1e-9));
      // By turning about the pivot: the two turning pushes balance.
      assert.ok(near(put.force * (2 - b), 210 * b, 1e-9));
      const [out, into] = rectangles(["trade", step], "workOut", "workIn");
      assert.ok(near(out! / into!, 1, 1e-3), `trade ${step}`);
    }
    for (const at of [
      ["ramp", 1],
      ["wheel", 0],
      ["wheel", 1],
      ["wheel", 2],
      ["pulley", 0],
      ["pulley", 1],
      ["pulley", 2],
    ] as const) {
      const [out, into] = rectangles(at, "workOut", "workIn");
      assert.ok(near(out! / into!, 1, 1e-3), at.join(" "));
    }
    const [walk, run] = rectangles(["power", 0], "walking", "running");
    assert.ok(near(walk! / run!, 1, 1e-3));
    // The ramp by the weight's part along the slope.
    const slope = Math.atan(1 / 12);
    assert.ok(near(M.upRamp.force, 80 * 9.80665 * Math.sin(slope), 1e-9));
    assert.ok(near(M.workOf(M.upRamp), 80 * 9.80665 * 0.5, 1e-9));
  });

  void test("the plank turns about its pivot, and its ends go as far as it says", () => {
    for (const b of [...M.PIVOTS, 0.7, 0.4]) {
      const [from, to] = [E.plankAt(b, 0), E.plankAt(b, 1)];
      const k = 3.1;
      assert.ok(near(to.stone[1] - from.stone[1], 0.2 * k, 1e-9));
      assert.ok(near(from.push[1] - to.push[1], M.pushOn(b).far * k, 1e-9));
      for (const t of [0, 0.3, 0.8, 1]) {
        const p = E.plankAt(b, t);
        const far = (q: Vec): number =>
          Math.hypot(q[0] - p.on[0], q[1] - p.on[1]) / k;
        assert.ok(
          near(far(p.stone), b, 1e-9) && near(far(p.push), 2 - b, 1e-9),
        );
      }
    }
  });

  void test("each lever balances, and the arm pulls harder than it holds", () => {
    for (const l of [M.SEESAW, M.CROWBAR, M.SCISSORS, M.FOREARM]) {
      assert.ok(near(l.load * l.loadArm, M.effortOf(l) * l.effortArm, 1e-9));
    }
    assert.ok(M.effortOf(M.FOREARM) > M.FOREARM.load);
    assert.ok(M.effortOf(M.CROWBAR) < M.CROWBAR.load);
    // The two people are twice as far apart as they are heavy.
    const people = ["nearArm", "farArm"].map(
      (k) => size(loops(["lever", 0], "seesaw", k).flat())[0],
    );
    assert.ok(near(people[1]! / people[0]!, 2, 0.02));
    // Arrows of one picture are on one scale.
    const tall = (at: At, k: string): number => size(loops(at, k).flat())[1];
    assert.ok(
      near(
        tall(["lever", 1], "holdsDown") / tall(["lever", 1], "yourPush"),
        12,
        0.05,
      ),
    );
    assert.ok(
      near(
        tall(["lever", 3], "musclePull") / tall(["lever", 3], "weight"),
        7,
        0.05,
      ),
    );
  });

  void test("a paper ramp winds into a thread that climbs as far as the ramp does", () => {
    const at = (t: number): number[] =>
      loops(["ramp", 2, t], "winding", "paperRamp").map((l) => size(l)[0]);
    const base = 3 * 2 * Math.PI * M.WOUND.radius;
    for (const t of [0, 25, 50, 80]) {
      const wide = at(t)[0]!;
      assert.ok(near(wide, base * (1 - t / 100), 1e-3), `${t}`);
    }
    assert.equal(at(100).length, 0);
    const thread = loops(["ramp", 2, 100], "winding", "thread").flat();
    const [low, high] = span([thread], 1);
    assert.ok(near(high - low, M.WOUND.tall, 0.6) && high - low < M.WOUND.tall);
    // The bolt: a turn of the hand against a turn of the thread.
    assert.ok(near(M.SQUEEZE, (2 * Math.PI * 200) / 1.25, 1e-9));
    // Whatever keeps a screw from undoing itself takes over half.
    for (const steep of [0.02, 0.0553, 0.3]) {
      for (const more of [1, 1.5, 4]) {
        assert.ok(M.screwGives(steep, steep * more) < 0.5);
      }
    }
    assert.ok(M.screwGives(0.3, 0.05) > 0.5);
  });

  void test("the bicycle has the teeth it says, and goes as far as they make it", () => {
    for (const [step, front, back, far] of [
      [1, 39, 26, 1.5 * 2 * Math.PI * 0.344],
      [2, 52, 13, 4 * 2 * Math.PI * 0.344],
    ] as const) {
      for (const [k, n] of [
        ["frontRing", front],
        ["backCog", back],
      ] as const) {
        const [rim] = loops(["wheel", step], k, "teeth");
        const c = middle(rim!);
        const far2 = rim!.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
        const mid = (Math.max(...far2) + Math.min(...far2)) / 2;
        const ups = far2.filter(
          (r, i) => r > mid && far2.at(i - 1)! <= mid,
        ).length;
        assert.equal(ups, n, `${k} ${step}`);
      }
      const gear = { front, back };
      assert.ok(near(M.alongRoad(gear), far, 1e-9));
      // The push on the road by what is put in over a turn.
      assert.ok(near(M.onRoad(gear) * far, 300 * 2 * Math.PI * 0.17, 1e-6));
    }
    // Sheldon Brown's own number for 52 and 13.
    assert.ok(near(M.alongRoad(M.HIGH), 8.64, 0.01));
  });

  void test("a pulley's rope keeps its length, and as many parts hold the load as it says", () => {
    for (const ropes of [1, 2, 4]) {
      const whole = long(E.ropeAt(ropes, 0, 0).line);
      for (const t of [0.2, 0.6, 1]) {
        const p = E.ropeAt(ropes, t, 0);
        assert.ok(near(long(p.line), whole, 1e-9), `${ropes} at ${t}`);
        const first = E.ropeAt(ropes, 0, 0);
        assert.ok(
          near(
            first.hand[1] - p.hand[1],
            ropes * (p.hook[1] - first.hook[1]),
            1e-9,
          ),
        );
      }
      // Cut across just over the load: the parts there are those that hold it.
      const { line, hook, hand } = E.ropeAt(ropes, 0.1, 0);
      const y = hook[1] + 0.6;
      const cuts = line.filter(
        (p, i) => i > 0 && (p[1] - y) * (line[i - 1]![1] - y) < 0,
      ).length;
      assert.equal(cuts - (hand[1] < y ? 1 : 0), ropes);
    }
  });

  void test("what rubs away is worked out wheel by wheel, and nothing gives back more than it gets", () => {
    const pulls = [0.95, 0.95 ** 2, 0.95 ** 3, 0.95 ** 4];
    const sum = pulls.reduce((a, b) => a + b, 0);
    assert.ok(near(M.realPull().force, 400 / sum, 1e-9));
    assert.ok(near(M.TACKLE_GIVES, sum / 4, 1e-12));
    const wide = (k: string): number => size(loops(["losses", 0], k)[0]!)[0];
    assert.ok(near(wide("gotOut") + wide("toHeat"), wide("putIn"), 1e-6));
    assert.ok(near(wide("gotOut") / wide("putIn"), M.TACKLE_GIVES, 1e-3));
    for (const k of ["chainGives", "tackleGives", "boltGives", "carGives"]) {
      const all = loops(["losses", 1], k).map((l) => span([l], 0)[1]);
      assert.ok(all.length > 0);
      assert.ok(
        span(loops(["losses", 1], k, "lost"), 0)[1] <= E.GIVES.x1 + 1e-6,
      );
    }
  });

  void test("the car's energies always add up, and it goes as Newton's law moves it", () => {
    for (const rubs of [false, true]) {
      let heat = 0;
      for (const t of counts(200)) {
        const has = M.carAt(M.carTo(t / 200, rubs), rubs);
        assert.ok(near(has.height + has.speed + has.heat, M.TOTAL, 1e-6));
        assert.ok(has.speed >= -1e-6 && has.heat >= heat - 1e-6);
        heat = has.heat;
      }
      assert.equal(heat > 0, rubs);
      // Step by step, by the pull along the slope and what rubs.
      const end = rubs ? 115 : 129;
      let [x, v, time] = [0, 3, 0];
      const d = 1e-3;
      const slope = (u: number): number =>
        (M.trackAt(u + 1e-4) - M.trackAt(u - 1e-4)) / 2e-4;
      while (x < end) {
        const c = 1 / Math.hypot(1, slope(Math.max(1e-3, x)));
        const s = slope(Math.max(1e-3, x)) * c;
        v += (-9.80665 * s - (rubs ? 0.05 * 9.80665 * c : 0)) * d;
        x += v * c * d;
        time += d;
      }
      const all = M.rideTime(rubs);
      assert.ok(near(M.carTo(time / all, rubs), x, 0.35), `${rubs}: ${x}`);
    }
    // At the end of the second ride all but the last height is heat.
    const end = M.carAt(M.carTo(1, true), true);
    assert.ok(near(end.speed, 0, 1) && end.heat > 0.9 * M.TOTAL);
  });

  void test("the two bars of the picture fill one column to its top, always", () => {
    for (const at of [
      ["energy", 0],
      ["energy", 1],
      ["energy", 2],
    ] as const) {
      for (const t of counts(10, 1 / 10)) {
        const all = ["byHeight", "bySpeed", "byHeat"]
          .flatMap((k) => loops([...at, t], "adding", k))
          .map((l) => size(l)[1])
          .reduce((a, b) => a + b, 0);
        const [, whole] = size(loops([...at, t], "adding", "wholeOfIt").flat());
        assert.ok(near(all, whole, 0.03), `${at.join(" ")} ${t}`);
        const says = wordsAt([...at, t]);
        const number = (k: string): number =>
          Number(/[\d.]+/.exec(says.get(k) ?? "0")![0]);
        const parts = ["byHeightHas", "bySpeedHas", "byHeatHas"].map(number);
        assert.ok(
          near(
            parts.reduce((x, y) => x + y, 0),
            number("totalIs"),
            1e-6,
          ),
          `${at.join(" ")} ${t}: ${parts.join(" ")}`,
        );
      }
    }
  });

  void test("a pendulum swings in the time the law gives, and is highest where it is stillest", () => {
    // The period by a long sum for a wide swing: 2π√(L/g)(1 + θ²/16 + 11θ⁴/3072 + …).
    const a = Math.PI / 3;
    const wide =
      1 + a ** 2 / 16 + (11 * a ** 4) / 3072 + (173 * a ** 6) / 737280;
    const period = 2 * Math.PI * Math.sqrt(1 / 9.80665) * wide;
    assert.ok(near(M.swingTime(), period, 1e-3));
    assert.ok(near(M.swingAt(0), a, 1e-9) && near(M.swingAt(0.5), -a, 1e-5));
    for (const t of counts(40)) {
      const now = M.swingAt(t / 40);
      const h = 1e-4;
      const w =
        (M.swingAt(t / 40 + h) - M.swingAt(t / 40 - h + 1)) /
        (2 * h * M.swingTime());
      const has = M.swingHas(now);
      assert.ok(near(has.speed, (w * w) / 2, 0.02), `${t}`);
    }
  });

  void test("things stand on the scale of ten where their energy puts them", () => {
    const at = (k: string): number =>
      middle(loops(["forms", 1], k, "spot").flat())[0];
    const decade = (E.SCALE.x1 - E.SCALE.x0) / 8;
    for (const [k, joules] of [
      ["stairsHas", 70 * 9.80665 * 3],
      ["batteryHas", 2.9 * 1.2 * 3600],
      ["candyHas", 210 * 4184],
      ["tankHas", 15 * 114102 * 1055.056],
    ] as const) {
      const want = E.SCALE.x0 + decade * (Math.log10(joules) - 3);
      assert.ok(near(at(k), want, 0.01), k);
    }
    assert.match(said(["forms", 1]), /880,000 J/);
    assert.match(said(["forms", 1]), /1\.8 billion J/);
  });

  void test("the runner and the walker do the same work, in a third of the time", () => {
    assert.ok(near(M.CLIMB, 70 * 9.80665 * 3, 1e-9));
    assert.ok(near(E.climbed(100 / 3, M.STAIRS.run), 1, 1e-9));
    assert.ok(near(E.climbed(100 / 3, M.STAIRS.walk), 1 / 3, 1e-9));
    assert.match(said(["power", 0]), /3 times the power/);
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\b(deadly|deaths?|die[sd]?|kill\w*|round|In truth|likelier)\b/i,
    );
  });

  void test("nothing flashes or jumps: light, color and place change little by little", () => {
    const walk = (at: readonly At[]): void => {
      let before = new Map<string, Mark>();
      for (const [i, a] of at.entries()) {
        const now = new Map(frameAt(a).marks.map((m) => [m.key, m]));
        for (const [key, m] of now) {
          const was = before.get(key);
          const what = `${a.join(" ")} ${key}`;
          if (was === undefined) {
            if (i > 0 && m.glyph === undefined) {
              const light = Math.max(
                0,
                ...(m.fillGradient?.stops.map((s) => s.color[3]) ?? [1]),
              );
              const size = span(outlines(m), 0);
              assert.ok(
                m.opacity * light < 0.25 || size[1] - size[0] < 0.3,
                `${what} comes at once`,
              );
            }
            continue;
          }
          assert.ok(Math.abs(m.opacity - was.opacity) < 0.17, what);
          for (const c of [0, 1, 2]) {
            const by = Math.abs((m.fill?.[c] ?? 0) - (was.fill?.[c] ?? 0));
            assert.ok(by < 0.06, `${what}: its color moves by ${by}`);
          }
          const [g, h] = [m.fillGradient, was.fillGradient];
          for (const [k, s] of (g?.stops ?? []).entries()) {
            for (const c of [0, 1, 2, 3]) {
              const by = Math.abs(s.color[c]! - h!.stops[k]!.color[c]!);
              assert.ok(by < 0.11, `${what}: its light moves by ${by}`);
            }
          }
        }
        before = now;
      }
    };
    for (const shows of E.MACHINE_VIEWS) {
      walk(counts(E.LAST[shows], 60).map((s): At => [shows, s, 20]));
    }
    for (const at of STEPS) {
      walk(counts(100).map((t): At => [at[0], at[1], t]));
    }
  });

  void test("no word touches another, and no shape lies on one", () => {
    const LINES = /^(title|said|saidToo|urgent|first|note|name|line\d)$/;
    const under = /\/(paper|whole|done|lost|always|atBest)$/;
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
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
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
      for (const m of frame) {
        if (under.test(`/${m.key}`) || isText(m)) {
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
    const [x0, y0, x1, y1] = E.MACHINE_BOUNDS;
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
    assert.match(why({ step: 9 }), /goes from 0 to 2/);
    assert.match(why({ shows: "power", step: 1 }), /is only 0/);
  });
});
