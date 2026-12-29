/**
 * Sleep apnea (sleep-apnea.ts), read back from the drawing: at every
 * moment the throat up close, the throat in the head, the breath's line,
 * the oxygen's line, the arrows and the words say one thing. Counts and
 * bars are the numbers given, and nothing drawn reads as advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as M from "../src/sleep-apnea.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "SleepApnea";
type Shown = Partial<M.ApneaBuild>;
const steps = (shows: M.ApneaView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.APNEA_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.APNEA_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.ApneaBuild => ({ shows: "night", step: 0, ...p });
const els = (p: Shown): Element[] => M.drawSleepApnea(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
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
const wide = (ps: readonly Vec[]): number => {
  const [a, b] = span(ps, 0);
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

/** The height of a line, given by its points from left to right, at an x. */
const heightAt = (line: readonly Vec[], x: number): number => {
  const i = line.findIndex((p, k) => k > 0 && p[0] >= x);
  assert.ok(i > 0, `the line reaches ${x}`);
  const [a, b] = [line[i - 1]!, line[i]!];
  return b[0] === a[0]
    ? b[1]
    : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
};
/** The highest a shape reaches at an x, or nothing where it isn't. */
const topAt = (shape: readonly Vec[], x: number): number =>
  Math.max(
    ...shape.flatMap((b, i) => {
      const a = shape.at(i - 1)!;
      return a[0] !== b[0] &&
        Math.min(a[0], b[0]) <= x &&
        Math.max(a[0], b[0]) >= x
        ? [a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])]
        : [];
    }),
  );
/**
 * How wide the way through is, up close: from the tongue or the soft
 * palate, whichever is nearer, to the throat's back wall, which is as far
 * over what is behind it as its lining is deep.
 */
const gapIn = (p: Shown): number => {
  const behind = shapes(p, "closeUp", "behind")[0]!;
  return Math.min(
    ...["tongue", "softPalate"].flatMap((k) =>
      shapes(p, "closeUp", k)
        .flat()
        .map(([x, y]) => y - topAt(behind, x) - M.WALL_LIES)
        .filter(Number.isFinite),
    ),
  );
};
/** A line of the whole night, as drawn at its end. */
const night = { shows: "night", step: M.LAST.night } as const;
const lineOf = (key: string): Vec[] => shapes(night, "traces", key)[0]!;
const xOf = (t: number): number => M.TRACE.x + t * M.TRACE.per;

void suite("sleep apnea", { concurrency: false }, () => {
  void test("the oxygen falls whenever the throat is closed, and rises whenever it is open, at every moment", () => {
    const oxygen = lineOf("oxygenLine");
    const breath = lineOf("breathLine");
    let [closed, open] = [0, 0];
    for (let i = 1; i < M.LAST.night * 20; i++) {
      const t = i / 20;
      const gap = gapIn({ step: t });
      const by = 0.02;
      const slope =
        heightAt(oxygen, xOf(t + by)) - heightAt(oxygen, xOf(t - by));
      const moves = Math.max(
        ...[-2, -1, 0, 1, 2].map((k) =>
          Math.abs(heightAt(breath, xOf(t + k * 0.012)) - M.TRACE.breath),
        ),
      );
      // Where it is just closing or opening, a moment holds some of both.
      const near = M.PAUSES.some((p) => p.some((e) => Math.abs(e - t) < 0.06));
      const says = written({ step: t }, "/readout/");
      const keys = drawnKeys(els({ step: t }));
      if (M.openAt(t) === 0) {
        assert.ok(gap <= 0, `${t}: a closed throat has no way through`);
        assert.match(says, /throat closed breath stopped/);
        assert.ok(keys.has("stopped") && !keys.has("passing"), `${t}`);
        if (!near) {
          closed += 1;
          assert.ok(slope < -1e-3, `${t}: closed, and the oxygen falls`);
          assert.ok(moves < 1e-3, `${t}: closed, and no breath`);
        }
      } else {
        assert.ok(gap > 0, `${t}: an open throat has a way through`);
        assert.doesNotMatch(says, /closed|stopped/);
        assert.ok(!keys.has("stopped"), `${t}`);
        if (!near) {
          open += 1;
          assert.ok(slope > -1e-9, `${t}: open, and the oxygen never falls`);
          assert.ok(moves > 0.01, `${t}: open, and breath goes in or out`);
        }
      }
    }
    assert.ok(closed > 60 && open > 60);
  });

  void test("it is open awake, narrower asleep, and closed; and a snore is only for a narrow one", () => {
    const gaps = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((step) => gapIn({ step }));
    assert.ok(gaps[1]! > 0.05 && gaps[1]! < 0.7 * gaps[0]!);
    for (const t of [2, 3, 6, 7]) {
      assert.ok(gaps[t]! <= 0, `${t}`);
    }
    assert.ok(near(gaps[4]!, gaps[0]!, 1e-6) && near(gaps[8]!, gaps[0]!, 1e-6));
    assert.ok(near(gaps[5]!, gaps[1]!, 1e-6));
    for (const { step = 0 } of steps("night", 10)) {
      const snores = drawnKeys(els({ step })).has("snore");
      assert.equal(snores, /snoring/.test(written({ step }, "/readout/")));
      if (snores) {
        assert.equal(M.stateOf(M.openAt(step)), "narrowed");
      }
    }
    // Its eye is open awake and shut from then on, the rousings too.
    assert.ok(drawnKeys(els({ step: 0 })).has("iris"));
    for (const step of [1, 2, 3, 4, 5, 8]) {
      assert.ok(drawnKeys(els({ step })).has("lashes"), `${step}`);
    }
  });

  void test("the head and the close-up are one throat at two sizes", () => {
    for (const step of [0, 1, 2, 4.8]) {
      for (const k of ["tongue", "softPalate", "lid"]) {
        const small = shapes({ step }, "airway", k)[0]!;
        const large = shapes({ step }, "closeUp", k)[0]!;
        const by = M.ZOOM / M.K;
        assert.equal(small.length, large.length);
        const [a, b] = [small[0]!, large[0]!];
        small.forEach((p, i) => {
          const q = large[i]!;
          assert.ok(near(q[0] - b[0], by * (p[0] - a[0]), 1e-6), k);
          assert.ok(near(q[1] - b[1], by * (p[1] - a[1]), 1e-6), k);
        });
      }
    }
  });

  void test("the oxygen that is written is the oxygen that is drawn", () => {
    const oxygen = lineOf("oxygenLine");
    for (const { step = 0 } of steps("night", 5)) {
      const said = Number(/(\d+)%/.exec(written({ step }, "/readout/"))![1]);
      const y = step === 0 ? oxygen[0]![1] : heightAt(oxygen, xOf(step) - 1e-9);
      const read = 100 - (M.TRACE.full - y) / M.TRACE.each;
      assert.ok(Math.abs(read - said) <= 0.51, `${step}: ${read}, ${said}`);
    }
    M.PAUSES.forEach(([a, b], i) => {
      const bars = shapes(night, "pauses");
      assert.ok(near(wide(bars[i]!), (b - a) * M.TRACE.per, 1e-6));
      assert.match(written(night, `/pause${i + 1}/`), /30 seconds/);
      assert.equal(Math.round((b - a) * M.SECONDS), M.PAUSE);
    });
    assert.ok(M.PAUSE >= 10, "long enough to be counted");
    for (const p of steps("night", 1)) {
      assert.match(written(p, "/example"), /One example\..*differ/);
    }
  });

  void test("the brain rouses at the end of each pause, before it opens, and only then", () => {
    for (const { step = 0 } of steps("night", 10)) {
      const lit = drawnKeys(els({ step })).has("glow");
      const due = M.PAUSES.some(([, b]) => step > b - 0.31 && step < b + 1.01);
      assert.ok(!lit || due, `${step}`);
    }
    for (const [, b] of M.PAUSES) {
      assert.ok(M.rousedAt(b) === 1);
    }
  });

  void test("an hour has as many marks as it says, each as long as a pause, in the range it is named for", () => {
    const p = { shows: "hour", step: 3 } as const;
    const { x0, x1 } = M.HOUR;
    M.GRADES.forEach((g, i) => {
      const at = shapes(p, g.key, "times");
      assert.equal(at.length, g.n, g.key);
      assert.ok(g.n >= g.from && g.n < (M.GRADES[i + 1]?.from ?? Infinity));
      for (const one of at) {
        assert.ok(near(wide(one), ((x1 - x0) * M.PAUSE) / 3600, 1e-6));
        assert.ok(span(one, 0)[0] >= x0 - 1e-9 && span(one, 0)[1] <= x1 + 1e-9);
      }
      const sorted = at.map((o) => span(o, 0)).toSorted((a, b) => a[0] - b[0]);
      sorted.slice(1).forEach((s, k) => assert.ok(s[0] > sorted[k]![1], g.key));
      assert.match(written(p, `/${g.key}/`), new RegExp(`here ${g.n} in`));
    });
    assert.match(written(p), /mild: 5 to 14 .*moderate: 15 to 29 .*30 or more/);
  });

  void test("with the air on the throat is never narrower than awake, and the breath and oxygen hold", () => {
    const p = { shows: "cpap", step: 2 } as const;
    assert.ok(gapIn({ shows: "cpap", step: 0 }) <= 0);
    assert.ok(gapIn(p) >= gapIn({ step: 0 }));
    const [low, high] = span(shapes(p, "with", "oxygenLine").flat(), 1);
    assert.ok(near(low, high, 1e-6));
    const without = span(shapes(p, "without", "oxygenLine").flat(), 1);
    assert.ok(without[1] - without[0] > 0.5);
    assert.ok(!drawnKeys(els({ shows: "cpap", step: 0 })).has("mask"));
    assert.ok(
      drawnKeys(els(p)).has("mask") && drawnKeys(els(p)).has("pressure"),
    );
    assert.match(written(p, "/subtitle"), /1981.*five people/);
  });

  void test("bars and dots are the shares each study found, and each study is introduced", () => {
    const p = { shows: "who", step: 2 } as const;
    for (const r of [...M.SHARES, ...M.LAUSANNE]) {
      assert.ok(near(wide(shapes(p, r.key, "bar")[0]!), r.n * M.PER, 1e-6));
      assert.match(
        written(p, `/${r.key}/n`),
        new RegExp(`^${Math.round(r.n)}$`),
      );
    }
    for (const r of M.UNKNOWN) {
      assert.equal(shapes(p, r.key, "untold").length, r.n);
      assert.equal(shapes(p, r.key, "told").length, 100 - r.n);
    }
    assert.match(written({ shows: "who", step: 0 }), /Wisconsin, US: 1,520/);
    assert.match(written({ shows: "who", step: 1 }), /Lausanne.*2,121 people/);
    assert.match(written(p), /4,925 working adults.*1,090/);
  });

  void test("nothing drawn is advice, and no medicine or pressure to set is named", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\bavoid|healthier|\bsafe|cm H|\bdose|\bpill/i,
    );
    assert.match(all, /central sleep apnea.*throat is open.*no signal/i);
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
    }
    for (const shows of M.APNEA_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.APNEA_BOUNDS;
    for (const p of ALL) {
      const all = marks(p)
        .filter((m) => !m.key.includes("/pane/"))
        .flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.sleepApneaAnchors(build(p)))) {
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
    for (const p of STATES) {
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter(
          (m) =>
            !m.key.includes("/pane/") &&
            !words.some((w) => `${m.key}/`.includes(`${w.key}/`)),
        )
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
          const crosses = points.some(
            (q, k) =>
              k > 0 &&
              Array.from({ length: 9 }, (_, j) => j / 8).some((u) => {
                const o = points[k - 1]!;
                const x = o[0] + (q[0] - o[0]) * u;
                const y = o[1] + (q[1] - o[1]) * u;
                return (
                  x > a.x[0] - 0.02 &&
                  x < a.x[1] + 0.02 &&
                  y > a.y[0] - 0.02 &&
                  y < a.y[1] + 0.02
                );
              }),
          );
          assert.ok(!crosses, `${name(p)}: ${a.key} lies over ${key}`);
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.APNEA_VIEWS) {
      for (const n of [-0.1, M.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${M.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.SleepApnea.absent!(
        M.SleepApnea.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(night|hour|cpap|who)"/.exec(how)![1] as M.ApneaView;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(els({ shows, step: Number(n ?? 0) })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
