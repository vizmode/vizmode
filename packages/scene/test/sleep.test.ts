/**
 * Sleep (sleep.ts): that the night drawn is laid to what is measured of
 * a night's sleep, that each stage's waves have the frequency and size
 * measured for it, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import {
  CYCLES,
  HOURS,
  K_COMPLEX,
  SAWTOOTH,
  SECONDS,
  SLEEP_BOUNDS,
  SPINDLE,
  STRETCHES,
  Sleep,
  type Stage,
  eeg,
  stageAt,
} from "../src/sleep.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [{ id: "t", use: "Sleep", props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    new Map([...STANDARD_COMPONENTS, ["Sleep", Sleep]]),
    shaper,
  );

/** Minutes of the night in a stage. */
const minutesIn = (stage: Stage, from = 0, to = HOURS * 60): number =>
  STRETCHES.filter((s) => s.stage === stage).reduce(
    (sum, s) => sum + Math.max(0, Math.min(s.to, to) - Math.max(s.from, from)),
    0,
  );

/** A trace of a stage over a stretch, 1000 samples a second (µV). */
const samples = (stage: Stage, from = 0, to = SECONDS): number[] =>
  Array.from({ length: Math.round((to - from) * 1000) }, (_, i) =>
    eeg(stage, from + i / 1000),
  );

/** The frequency with the most power in a trace, from 0.25 Hz in steps of 0.25 (Hz). */
function strongest(xs: readonly number[], up = 40): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  let best = [0, 0];
  for (let f = 0.25; f <= up; f += 0.25) {
    let [re, im] = [0, 0];
    for (const [i, x] of xs.entries()) {
      const a = (2 * Math.PI * f * i) / 1000;
      re += (x - mean) * Math.cos(a);
      im += (x - mean) * Math.sin(a);
    }
    const power = re * re + im * im;
    if (power > best[1]!) {
      best = [f, power];
    }
  }
  return best[0]!;
}
const span = (xs: readonly number[]): number =>
  Math.max(...xs) - Math.min(...xs);

void suite("sleep", () => {
  void test("has nothing wrong at any hour, within its box", () => {
    const [x0, y0, x1, y1] = SLEEP_BOUNDS;
    for (const hour of [undefined, 0, 1, 2.5, 4, 6.5, 8]) {
      const f = draw(hour === undefined ? {} : { hour });
      assert.deepEqual(f.issues.map(formatIssue), []);
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= x0 - 1e-6 &&
            b.x1 <= x1 + 1e-6 &&
            b.y0 >= y0 - 1e-6 &&
            b.y1 <= y1 + 1e-6,
          `hour ${hour} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("lays the night to what is measured", () => {
    const night = HOURS * 60;
    assert.equal(STRETCHES.at(-1)!.to, night);
    const asleep = night - minutesIn("awake");
    const share = (stage: Stage) => minutesIn(stage) / asleep;
    // Merck Manual, professional version; Frontiers in Psychiatry, 2026.
    assert.ok(share("n1") >= 0.02 && share("n1") <= 0.05, `N1 ${share("n1")}`);
    assert.ok(share("n2") >= 0.45 && share("n2") <= 0.55, `N2 ${share("n2")}`);
    assert.ok(share("n3") >= 0.13 && share("n3") <= 0.23, `N3 ${share("n3")}`);
    assert.ok(
      share("rem") >= 0.2 && share("rem") <= 0.25,
      `REM ${share("rem")}`,
    );
    // Deep sleep, 70 to 90 minutes a night, mostly in its first half.
    assert.ok(minutesIn("n3") >= 70 && minutesIn("n3") <= 90);
    assert.ok(minutesIn("n3", 0, night / 2) >= 0.8 * minutesIn("n3"));
    // Asleep within 20 minutes; the first REM about 70 minutes after.
    const onset = STRETCHES.find((s) => s.stage !== "awake")!.from;
    assert.ok(onset < 20);
    const rems = STRETCHES.filter((s) => s.stage === "rem");
    assert.ok(Math.abs(rems[0]!.from - onset - 70) <= 10);
    // Four to six cycles of 70 to 120 minutes, the middle two longer
    // than the first and the fourth.
    assert.ok(CYCLES.length >= 4 && CYCLES.length <= 6);
    const long = CYCLES.map(([a, b]) => b - a);
    for (const l of long) {
      assert.ok(l >= 70 && l <= 120, `${long}`);
    }
    assert.ok(Math.min(long[1]!, long[2]!) > Math.max(long[0]!, long[3]!));
    // REM lengthens toward morning, from about 15 minutes to 25 or 30.
    const lengths = rems.map((s) => s.to - s.from);
    for (const [i, l] of lengths.slice(1).entries()) {
      assert.ok(l > lengths[i]!, `${lengths}`);
    }
    assert.ok(lengths[0]! <= 15 && lengths.at(-1)! >= 25);
    assert.equal(stageAt(0), "awake");
    assert.equal(stageAt(rems.at(-1)!.from + 1), "rem");
  });

  void test("draws each stage's waves as they are measured", () => {
    // Awake, eyes shut: alpha, 8 to 12 Hz.
    const awake = strongest(samples("awake"));
    assert.ok(awake >= 8 && awake <= 12, `awake ${awake}`);
    // N1: theta, 4 to 7 Hz.
    const n1 = strongest(samples("n1"));
    assert.ok(n1 >= 4 && n1 <= 7, `N1 ${n1}`);
    // N2: a K-complex, its negative peak over 100 µV (negative up, so
    // the trace's largest value), and a spindle of 11 to 16 Hz lasting
    // 0.5 to 1.5 s.
    const k = samples("n2", K_COMPLEX, K_COMPLEX + 1);
    assert.ok(-Math.min(...k) > 100, `K-complex ${Math.min(...k)}`);
    const [from, long] = SPINDLE;
    assert.ok(long >= 0.5 && long <= 1.5);
    const spindle = strongest(samples("n2", from, from + long));
    assert.ok(spindle >= 11 && spindle <= 16, `spindle ${spindle}`);
    // N3: delta under 2 Hz, over 75 µV from peak to peak.
    const n3 = samples("n3");
    assert.ok(strongest(n3) < 2, `N3 ${strongest(n3)}`);
    assert.ok(span(n3) > 75);
    // REM: small and mixed, with sawtooth waves of 2 to 6 Hz.
    const rem = samples("rem");
    assert.ok(span(rem) < span(n3) / 2);
    const saw = strongest(
      samples("rem", SAWTOOTH[0], SAWTOOTH[0] + SAWTOOTH[1]),
      8,
    );
    assert.ok(saw >= 2 && saw <= 6, `sawtooth ${saw}`);
    // All of it within the 10 to 100 µV of a scalp EEG, but N3 and the
    // K-complex, which are larger.
    for (const stage of ["awake", "n1", "rem"] as const) {
      const s = span(samples(stage)) / 2;
      assert.ok(s >= 10 && s <= 100, `${stage} ${s}`);
    }
  });

  void test("picks out the stage the hour is in", () => {
    const opacity = (f: Frame, part: string) =>
      f.marks.find((m) => m.key.includes(`/${part}/`))!.opacity;
    const rem = STRETCHES.filter((s) => s.stage === "rem").at(-1)!;
    const f = draw({ hour: (rem.from + 5) / 60 });
    assert.ok(opacity(f, "remWaves") > 0.9);
    assert.ok(opacity(f, "deltaWaves") < 0.5);
    const whole = draw({});
    assert.ok(opacity(whole, "deltaWaves") > 0.9);
  });

  void test("says why a part isn't drawn, and refuses an hour it doesn't draw", () => {
    const why = (props: Record<string, unknown>) =>
      Sleep.absent!(Sleep.props.parse(props), {} as never);
    assert.match(why({})["now"]!, /"hour"/);
    assert.deepEqual(why({ hour: 3 }), {});
    for (const hour of [-1, 9]) {
      assert.match(
        draw({ hour }).issues.map(formatIssue).join("\n"),
        /"hour" goes from 0/,
      );
    }
  });
});
