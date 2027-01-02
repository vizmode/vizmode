/**
 * Sound and waves (sound-waves.ts, sound-physics.ts): each bit of air stays
 * about its place while the squeeze goes on; decibels, speeds and safe
 * times are those that were published; an echo, a passing siren and a wave
 * on the sea go as their laws have it; and nothing moves fast.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as W from "../src/sound-physics.ts";
import * as M from "../src/sound-waves.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "SoundWaves";
type Shown = Partial<M.SoundBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "air"];
const steps = (shows: M.SoundView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.SOUND_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.SOUND_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.SoundBuild => ({
  shows: "air",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawSound(build(p));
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
const size = (d: 0 | 1, p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), d);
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
    .join(" ")
    .replace(/\s+/g, " ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const mean = (v: readonly number[]): number =>
  v.reduce((a, b) => a + b, 0) / v.length;

void suite("sound and waves", { concurrency: false }, () => {
  void test("each bit of air goes back and forth about its place, and only the squeeze goes on", () => {
    const w = M.TALK;
    for (const x of [-3, 0, M.ONE, 4]) {
      const at = Array.from({ length: 100 }, (_, i) =>
        W.movedAt(w, x, 6 + i / 100),
      );
      assert.ok(near(mean(at), 0), String(x));
      assert.ok(near(Math.max(...at), w.swing, 1e-3));
    }
    // A squeeze is a wave's length farther on after each turn.
    for (const x of [-3, 0, 2]) {
      assert.ok(
        near(W.squeezedAt(w, x, 6.3), W.squeezedAt(w, x + w.long, 7.3)),
      );
    }
    // It is where the air is crowded: the slope of how far each has moved.
    const e = 1e-4;
    for (const x of [-4, -1.2, 0.6, 3]) {
      const slope = (W.movedAt(w, x + e, 9) - W.movedAt(w, x - e, 9)) / (2 * e);
      const all = (w.swing * 2 * Math.PI) / w.long;
      assert.ok(near(-slope / all, W.squeezedAt(w, x, 9), 1e-5), String(x));
    }
    // Ahead of the sound the air is as it was.
    assert.ok(near(W.movedAt(w, 5, 0.8), 0, 1e-12));
  });

  void test("the one bit that is followed stays between the ends of its way", () => {
    for (const { step } of steps("air", 16)) {
      if (step! < 2.6) {
        continue;
      }
      const [a, b] = span(
        shapes({ shows: "air", step: step! }, "itself").flat(),
        0,
      );
      const x = (a + b) / 2;
      assert.ok(Math.abs(x - M.ONE) <= M.TALK.swing + 0.001, String(step));
    }
  });

  void test("talk moves air about 0.000025 mm, and a milliliter holds as many molecules as is said", () => {
    assert.ok(near(W.swingOf(60, 440) * 1000, 0.000025, 1e-6));
    assert.match(written({ shows: "air", step: 3 }), /0\.000025 mm/);
    const count = (101325 / (1.380649e-23 * 293.15)) * 1e-6;
    assert.ok(near(count / 1e18, 25, 0.1));
  });

  void test("pitch is how often and loudness how hard, each alone", () => {
    const [low, high] = M.LANES;
    assert.equal(high.hertz[0] / low.hertz[0], 2);
    assert.equal(low.hard[0], high.hard[0]);
    assert.equal(low.hertz[1], high.hertz[1]);
    assert.ok(high.hard[1] > 5 * low.hard[1]);
    assert.ok(near(M.longOf(220) * M.METERS, 1.56, 0.005));
    assert.ok(near(M.longOf(220), 2 * M.longOf(440)));
    // An octave is as wide anywhere on the strip.
    const wide = M.pitchAt(40) - M.pitchAt(20);
    assert.ok(near(M.pitchAt(8000) - M.pitchAt(4000), wide));
    assert.ok(near(27.5 * 2 ** (87 / 12), 4186, 0.1));
  });

  void test("decibels count in tens, and the safe times are the World Health Organization's", () => {
    assert.ok(near(W.energyOf(10), 10) && near(W.energyOf(20), 100));
    assert.ok(near(W.energyOf(3), 2, 0.01));
    assert.ok(near(W.pushOf(0) / 101325, 2e-10, 0.05e-10));
    for (const [db, seconds] of M.SAFE) {
      const law = W.safeHours(db) * 3600;
      assert.ok(seconds / law > 0.8 && seconds / law < 1.2, `${db}`);
    }
    const p: Shown = { shows: "loud", step: 1 };
    const side = (db: number): number => size(0, p, `square${db}`);
    assert.ok(near((side(70) / side(60)) ** 2, 10, 0.01));
    assert.ok(near((side(80) / side(60)) ** 2, 100, 0.1));
    const said = written({ shows: "loud", step: 2 });
    assert.match(said, /Turn it down, move away/);
    assert.doesNotMatch(said, /deaf|disaster|terrible/i);
  });

  void test("sound goes as fast as was measured, and the lanes are to one scale", () => {
    assert.ok(near(W.SPEEDS.air, 343.2, 0.1));
    assert.ok(near(W.inAir(0), 331.3, 0.1));
    assert.ok(near(W.stiff("steel") / W.stiff("air") / 1e6, 1.92, 0.02));
    assert.ok(near(W.HEAVY.steel / W.HEAVY.air, 6520, 5));
    const p: Shown = { shows: "speed", step: 0 };
    for (const what of ["air", "water", "steel"] as const) {
      const wide = size(0, p, `${what}Lane`);
      assert.ok(near(wide * M.LANE, W.SPEEDS[what], 1), what);
    }
    assert.ok(near(W.SPEEDS.air * 3.6, 1235.5, 0.5));
    // Thunder: 3 seconds are 1.03 km, and a mile takes nearly 5.
    assert.ok(near(1609.344 / W.SPEEDS.air, 4.7, 0.02));
  });

  void test("a string's shapes hold its ends still, and the overtones add up to one wave", () => {
    for (const n of [1, 2, 3, 4]) {
      assert.ok(near(W.shapeOf(n, 0, 0), 0) && near(W.shapeOf(n, 1, 0), 0));
      // It is still at each place that parts it in `n`.
      for (let k = 1; k < n; k++) {
        assert.ok(near(W.shapeOf(n, k / n, 0.1), 0));
      }
    }
    for (const parts of [W.VIOLIN, W.FLUTE]) {
      for (const t of [0.1, 0.37, 0.8]) {
        assert.ok(near(W.together(parts, t), W.together(parts, t + 1), 1e-9));
      }
      assert.equal(Math.max(...parts.map(([much]) => much)), 1);
    }
    // The violin has far more above its fourth.
    const above = (v: readonly (readonly [number, number])[]): number =>
      v.slice(3).reduce((a, [much]) => a + much * much, 0);
    assert.ok(above(W.VIOLIN) > 15 * above(W.FLUTE));
  });

  void test("pushes in time add up, and pushes a bit too soon don't", () => {
    const { inTime, tooSoon } = M.PUSHES;
    assert.ok(inTime.every((h, i) => i === 0 || h > inTime[i - 1]!));
    assert.ok(Math.max(...tooSoon) < 2 && inTime.at(-1)! > 7);
    // It can't go past what it loses at each swing.
    assert.ok(W.swingUp(500, 1).at(-1)! <= 10 + 1e-9);
  });

  void test("the echo is back after one second, from as far behind the cliff", () => {
    const { mouth, cliff, meters } = M.ECHO;
    assert.ok(near(cliff, W.SPEEDS.air / 2, 0.1));
    const p: Shown = { shows: "echo", step: 2 };
    const [first] = span(shapes(p, "backRings").flat(), 0);
    assert.ok(near(first, mouth[0], 0.06), String(first));
    const q: Shown = { shows: "echo", step: 0 };
    const far = span(shapes(q, "outRings").flat(), 0)[1];
    assert.ok(near((far - mouth[0]) * meters, W.SPEEDS.air / 4, 2));
  });

  void test("the siren's crests are closer ahead, and its pitch is worked out from when each sound left", () => {
    const { speed, aside, hertz } = M.SIREN;
    const ahead = 1 / (1 - speed / W.SPEEDS.air);
    const behind = 1 / (1 + speed / W.SPEEDS.air);
    assert.ok(near(W.heardAt(-60, speed, aside), ahead, 1e-3));
    assert.ok(near(W.heardAt(60, speed, aside), behind, 1e-3));
    let was = Infinity;
    for (let s = -5; s <= 5; s += 0.1) {
      const now = W.heardAt(s, speed, aside);
      assert.ok(now < was, "it only ever falls");
      was = now;
    }
    // Counted instead: two crests, and when each gets there.
    const arrives = (then: number): number =>
      then + Math.hypot(speed * then, aside) / W.SPEEDS.air;
    for (const then of [-2, -0.2, 0.3, 1.5]) {
      const gap = (arrives(then + 1e-5) - arrives(then - 1e-5)) / 2e-5;
      assert.ok(
        near(W.heardAt(arrives(then), speed, aside), 1 / gap, 1e-6),
        String(then),
      );
    }
    const keys =
      12 * Math.log2(W.heardAt(-3, speed, aside) / W.heardAt(3, speed, aside));
    assert.ok(near(keys, 2.5, 0.05) && hertz === 700);
  });

  void test("water goes around a circle that is smaller the deeper, and comes back", () => {
    for (const deep of [0, 1, 2.6]) {
      const at = Array.from({ length: 64 }, (_, i) =>
        W.waterAt([1, deep], M.SEA.long, M.SEA.high, i / 64),
      );
      const far = at.map(([x, y]) => Math.hypot(x - 1, y + deep));
      assert.ok(Math.max(...far) - Math.min(...far) < 1e-9);
      assert.ok(near(mean(at.map(([x]) => x)), 1, 1e-9));
      const k = (2 * Math.PI) / M.SEA.long;
      assert.ok(near(far[0]!, M.SEA.high * Math.exp(-k * deep), 1e-9));
    }
    // Half a wave's length down, a 23rd of it is left.
    assert.ok(Math.exp(-Math.PI) < 0.05);
  });

  void test("nothing swings fast: no wave goes more than three turns in a step", () => {
    const turns = [0, ...M.TURNS];
    turns.forEach((v, i) =>
      assert.ok(i === 0 || v - turns[i - 1]! <= 3, String(i)),
    );
  });

  void test("no one is told to listen, as the picture makes no sound", () => {
    for (const p of STATES) {
      assert.doesNotMatch(written(p), /\blisten to\b|play the sound/i, name(p));
    }
  });

  void test("nothing flashes: one panel stays behind every step, and between them", () => {
    for (const shows of M.SOUND_VIEWS) {
      const rooms = steps(shows, 8).map((p) => {
        const [room, ...more] = of(p, "soundPanel");
        assert.equal(more.length, 0);
        return JSON.stringify([room!.fill, room!.opacity, room!.path]);
      });
      assert.equal(new Set(rooms).size, 1, shows);
    }
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.SOUND_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.SOUND_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.soundAnchors(build(p)))) {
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

  void test("no word touches another, or a line it isn't written on, at any whole step", () => {
    for (const p of STATES) {
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => !words.some((w) => `${m.key}/`.includes(`${w.key}/`)))
        // What words are written on: the panel, a lane, a square, the sky, the land.
        .filter(
          (m) =>
            !/\/(base|airBody|hearBar|square\d+|\w+Lane|lanesAhead|stormSky|boltGlow|stormCloud\d|farHills|nearHills|field|blackSky|echoSky|road|seaSky|bellSky|ringShade|airAbove)$/.test(
              m.key,
            ),
        )
        .flatMap((m) =>
          outlines(m).map((o) => ({ key: m.key, points: [...o] })),
        );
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
        for (const { key, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              !points.some((q, k) =>
                [0, 0.25, 0.5, 0.75].some((u) => {
                  const o = points[k + 1] ?? q;
                  const [s, t] = [
                    q[0] + (o[0] - q[0]) * u,
                    q[1] + (o[1] - q[1]) * u,
                  ];
                  return s > a.x[0] && s < a.x[1] && t > a.y[0] && t < a.y[1];
                }),
              ),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.SOUND_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.SoundWaves.absent!(
        M.SoundWaves.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.SOUND_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
