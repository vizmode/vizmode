/**
 * Electricity (src/electricity.ts, src/electric-model.ts): the drift is
 * worked out again from constants, the bulbs obey Ohm's and Kirchhoff's
 * laws, every electron that goes in comes out, the cell's atoms and
 * electrons match, a high voltage loses less, and nothing flashes.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as M from "../src/electric-model.ts";
import * as E from "../src/electricity.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Electricity";
type At = readonly [E.ElectricView, number, number?];
const every = (per: number): At[] =>
  E.ELECTRIC_VIEWS.flatMap((shows) =>
    counts(E.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const ALL: readonly At[] = [
  ...every(8),
  ...STEPS.map(([v, s]): At => [v, s, 37]),
  ...STEPS.map(([v, s]): At => [v, s, 100]),
];
const frameAt = ([shows, step, time = 0]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step, time });
const elsAt = ([shows, step, time = 0]: At): Element[] =>
  E.drawElectricity({ shows, step, time });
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

void suite("electricity", () => {
  void test("electrons drift as slowly as copper's density and an electron's charge make them", () => {
    // Half an amp in 0.826 square mm: amperes over charge in a meter of it.
    const atoms = (8.89 / 63.546) * 6.02214076e23 * 1e6;
    const inAMeter = atoms * 1.602176634e-19 * (0.00128 * 645.16e-6);
    assert.ok(near(M.drift(0.5) / (0.5 / inAMeter), 1, 1e-9));
    assert.ok(near(M.IN_AN_HOUR, (0.5 / inAMeter) * 3.6e5, 1e-6));
    assert.match(said(["moves", 2]), /about 16 cm \(6 inches\) in an hour/);
    // On the ruler it stands at that many centimeters.
    const [dot] = loops(["moves", 2], "oneOfThem", "dark").map(middle);
    const ticks = loops(["moves", 2], "ticks").map(middle);
    const [zero, one] = [ticks[0]![0], ticks[1]![0]];
    assert.ok(near((dot![0] - zero) / (one - zero), M.IN_AN_HOUR, 0.02));
    // 3 meters at the speed of light.
    assert.ok(near(M.atLeast(3), 10.007, 0.001));
  });

  void test("on alternating current an electron swings less than a thousandth of a millimeter", () => {
    // By adding up a half cycle of drift, in small steps.
    const peak = M.drift(M.LAMP) * Math.SQRT2;
    let far = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      far += (peak * Math.sin((Math.PI * (i + 0.5)) / n)) / (2 * 60 * n);
    }
    assert.ok(near(M.SWING, far * 1e6, 1e-6));
    assert.match(said(["grid", 2]), /about 0\.0003 mm/);
  });

  void test("bulbs obey Ohm's law, and the currents and volts add up", () => {
    for (const kind of ["one", "row", "side"] as const) {
      for (const out of [false, true]) {
        const l = M.lit(kind, out);
        for (const b of l.bulbs) {
          assert.ok(near(b.volts, b.amperes * M.OHMS));
          assert.ok(near(b.watts, b.volts * b.amperes));
        }
        const sum = (k: "volts" | "amperes" | "watts"): number =>
          l.bulbs.reduce((s, b) => s + b[k], 0);
        if (kind === "side") {
          assert.ok(near(sum("amperes"), l.all));
        } else if (l.all > 0) {
          assert.ok(near(sum("volts"), M.VOLTS));
        }
        // All the battery gives is taken by the bulbs.
        assert.ok(near(sum("watts"), M.VOLTS * l.all));
      }
    }
    const [one, row, side] = (["one", "row", "side"] as const).map((k) =>
      M.lit(k),
    );
    assert.ok(near(row!.bulbs[0]!.watts, one!.bulbs[0]!.watts / 4));
    assert.ok(near(side!.bulbs[0]!.watts, one!.bulbs[0]!.watts));
    assert.ok(near(side!.all, 2 * one!.all));
    assert.equal(M.lit("row", true).bulbs[0]!.watts, 0);
    assert.ok(near(M.lit("side", true).bulbs[0]!.watts, one!.bulbs[0]!.watts));
  });

  void test("each bulb is as bright as its power, and a dark one gives no light", () => {
    const light = (at: At, board: string, bulb: string): number => {
      const [m] = of(at, board, bulb, "light");
      const stops = m?.fillGradient?.stops ?? [];
      return Math.max(0, ...stops.map((s) => s.color[3]));
    };
    const full = light(["circuits", 1], "first", "bulb1");
    assert.ok(full > 0.9);
    for (const b of ["bulb1", "bulb2"]) {
      assert.ok(near(light(["circuits", 2], "row", b), full / 4, 0.01));
      assert.ok(near(light(["circuits", 3], "side", b), full, 0.01));
      assert.equal(light(["circuits", 4], "rowOut", b), 0);
    }
    assert.ok(near(light(["circuits", 4], "sideOut", "bulb1"), full, 0.01));
    assert.equal(light(["circuits", 4], "sideOut", "bulb2"), 0);
    assert.equal(light(["circuits", 0], "first", "bulb1"), 0);
    // Against a water loop: 3, 12 and 6 watts of 12.
    for (const [step, share] of [
      [0, 0.25],
      [1, 1],
      [2, 0.5],
    ] as const) {
      assert.ok(
        near(light(["ohm", step], "loop", "bulb1"), 0.95 * share, 0.02),
        `${step}`,
      );
    }
    assert.match(said(["ohm", 1]), /12 volts ÷ 12 ohms = 1 amp/);
    assert.match(said(["ohm", 2]), /12 volts ÷ 24 ohms = 0\.5 amps/);
  });

  void test("electrons go as fast as their current, stay evenly apart, and none is lost", () => {
    const base = { at: [0, 0] as Vec, w: 6.8, h: 8 * E.APART, k: 1 };
    for (const kind of ["one", "row", "side"] as const) {
      const moved = (time: number, out = false): Vec[] =>
        E.onBoard({ ...base, kind, out, time });
      for (const time of counts(100, 1 / 10)) {
        const at = moved(time);
        assert.ok(
          Math.abs(at.length - moved(0).length) <= 2,
          `${kind} ${time}`,
        );
        // Each has a neighbor one space off, or around a corner.
        for (const [i, p] of at.entries()) {
          // The loop's two ends meet inside the battery, out of sight.
          if (p[1] < 0.01 && Math.abs(p[0] - base.w / 2) < 1) {
            continue;
          }
          const gaps = at
            .filter((_, k) => k !== i)
            .map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]));
          const least = Math.min(...gaps);
          // Where two ways part, the streams slow to half, each in turn.
          // There they only mustn't touch: a dot is 0.15 wide.
          const fork =
            kind === "side" &&
            Math.abs(p[1] - base.h / 2) < 0.3 &&
            Math.min(p[0], base.w - p[0]) < 0.3;
          assert.ok(
            least > (fork ? 0.16 : 0.55 * E.APART) && least < 1.02 * E.APART,
            `${kind} ${time}: ${least}`,
          );
        }
      }
    }
    // Half the current, half as far.
    const first = (kind: M.Kind, time: number): number =>
      Math.min(
        ...E.onBoard({ ...base, kind, time })
          .filter(([x, y]) => y < 0.01 && x < 3.4)
          .map(([x]) => 3.4 - x),
      );
    const t = 4;
    assert.ok(near(first("one", t), (t / 100) * E.RUN, 1e-6));
    assert.ok(near(first("row", t), (t / 100) * E.RUN * 0.5, 1e-6));
    // With a gap, nothing moves.
    assert.deepEqual(
      E.onBoard({ ...base, kind: "one", shut: 0.3, time: 80 }),
      E.onBoard({ ...base, kind: "one", shut: 0.3, time: 0 }),
    );
  });

  void test("the meters before and after the bulb show the same, and so do the electrons", () => {
    const needle = (k: string): Vec[] => loops(["usedUp", 1], k, "needle")[0]!;
    const turn = (l: Vec[]): number =>
      Math.atan2(l.at(-1)![1] - l[0]![1], l.at(-1)![0] - l[0]![0]);
    assert.ok(near(turn(needle("meter1")), turn(needle("meter2"))));
    const all = [...wordsAt(["usedUp", 1]).entries()].filter(([k]) =>
      k.includes("amps"),
    );
    assert.ok(all.every(([, s]) => s === "0.5 amps"));
    // The volts come back to where they were, and drop by all the battery gives.
    assert.equal(E.HILL[0]![1], E.HILL.at(-1)![1]);
    assert.equal(Math.max(...E.HILL.map(([, v]) => v)), M.VOLTS);
  });

  void test("each zinc atom gives two electrons, each copper takes two, and it ends with none left", () => {
    for (const step of counts(3, 20)) {
      const c = M.cellAt(E.usedAt(step));
      assert.ok(near(c.zinc, c.copper));
      assert.ok(near(c.electrons, 2 * (M.ATOMS - c.zinc), 1e-9));
    }
    assert.ok(near(M.CELL, 1.1, 1e-9));
    for (const [step, left] of [
      [0, 12],
      [1, 9],
      [2, 6],
      [3, 0],
    ] as const) {
      const w = wordsAt(["battery", step]);
      assert.equal(w.get("zincLeft"), `${left}`);
      assert.equal(w.get("copperLeft"), `${left}`);
      assert.equal(w.get("through"), `${2 * (12 - left)}`);
      const beads = (k: string): Vec[] =>
        loops(["battery", step], k, "dark").map(middle);
      assert.equal(beads("zincParticles").length, 12);
      // Those that have left the zinc are off the plate, and as many
      // copper ones are on theirs, and as many sulfates over the wall.
      const wall = -2.8;
      const off = beads("zincParticles").filter(([x]) => x > -4.95).length;
      const on = beads("copperParticles").filter(([x]) => x > -0.45).length;
      const over = beads("sulfates").filter(([x]) => x < wall).length;
      assert.deepEqual([off, on, over], [12 - left, 12 - left, 12 - left]);
    }
  });

  void test("rubbing moves electrons and makes none, and a spark carries half across", () => {
    const many = (step: number, k: string): number =>
      loops(["static", step], k, "mid").length;
    for (const step of [0, 0.5, 1]) {
      assert.equal(
        many(step, "balloonElectrons") +
          many(step, "woolElectrons") +
          many(step, "rubbedOff"),
        many(step, "balloonPlus") + many(step, "woolPlus"),
        `${step}`,
      );
    }
    const onBalls = loops(["static", 3], "onTheBalls", "mid").map(middle);
    assert.equal(onBalls.length, E.ON_BALL);
    assert.equal(onBalls.filter(([x]) => x > 0).length, E.ON_BALL / 2);
    assert.match(said(["static", 3]), /about 34,000 volts for each cm/);
  });

  void test("ten times the voltage loses a hundredth, and the bars show it", () => {
    const [low, high] = M.SENDING.map((v) => M.lost(v));
    assert.ok(near(low!.share / high!.share, 100, 1e-6));
    assert.ok(near(low!.amperes * M.SENDING[0], M.SENT));
    for (const [i, l] of [low!, high!].entries()) {
      const [a, b] = span(loops(["grid", 1], `arrives${i}`), 0);
      const [c, d] = span(loops(["grid", 1], `lost${i}`), 0);
      assert.ok(near(b, c, 1e-6));
      assert.ok(near((d - c) / (d - a), l.share, 1e-3));
    }
    assert.match(said(["grid", 1]), /0\.5% here, and not 50%/);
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
    for (const shows of E.ELECTRIC_VIEWS) {
      walk(counts(E.LAST[shows], 60).map((s): At => [shows, s, 20]));
    }
    for (const at of [
      ["circuits", 3],
      ["usedUp", 1],
      ["grid", 2],
      ["ohm", 1],
    ] as const) {
      walk(counts(100).map((t): At => [at[0], at[1], t]));
    }
  });

  void test("a spark is drawn once and stays, and a lamp on alternating current doesn't blink", () => {
    let drawn = 0;
    for (const step of counts(1, 100)) {
      const long = loops(["static", 2 + step], "spark").reduce(
        (sum, l) => sum + l.length,
        0,
      );
      assert.ok(long >= drawn, `${step}`);
      drawn = long;
    }
    assert.ok(drawn > 0);
    const light = (t: number): string =>
      JSON.stringify(
        of(["grid", 2, t], "acLamp").map((m) => [m.fill, m.fillGradient]),
      );
    for (const t of counts(100, 1 / 5)) {
      assert.equal(light(t), light(0));
    }
  });

  void test("what to do is in a red bar, whole, with where it is from", () => {
    const [bar] = of(["safety", 0], "rightNow", "bar");
    const [red, green, blue] = bar!.fill!;
    assert.ok(red > 2 * green && red > 2 * blue);
    assert.match(E.FIRST, /Don't touch\. Call for emergency help\./);
    const cards = E.CARDS.map((c) => c.says.join(" ")).join(" ");
    assert.match(cards, /at least 35 feet \(11 m\) from it/);
    assert.match(cards, /Don't touch them: you could be shocked too/);
    assert.ok(11 >= 35 * 0.3048);
    assert.match(said(["safety", 0]), /go by your own country's advice/);
    for (const step of counts(2, 8)) {
      assert.equal(of(["grid", step], "rightNow", "bar")[0]!.opacity, 1);
    }
    const all = `${STEPS.map(said).join(" ")} ${cards}`;
    assert.doesNotMatch(
      all,
      /\b(deadly|deaths?|die[sd]?|kill\w*|round|In truth|likelier)\b/i,
    );
    for (const at of STEPS) {
      const note = wordsAt(at).get("note");
      assert.ok(note !== undefined && note.length > 8, at.join(" "));
    }
  });

  void test("no word touches another, and no shape lies on one", () => {
    const LINES = /^(title|said|saidToo|urgent|first|note|name|line\d)$/;
    const under =
      /\/(sky|hills|ground|bar|paper|ruler|metal|gloss|plaster|light|fail\d|guess\d|arrives\d|lost\d)$/;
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
    const [x0, y0, x1, y1] = E.ELECTRIC_BOUNDS;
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
    assert.match(why({ shows: "safety", step: 1 }), /is only 0/);
  });
});
