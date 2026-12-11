import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { gauss } from "../src/integral.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { PlayFrame, UserCourse } from "../src/player.ts";
import { Player } from "../src/player.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const library = STANDARD_COMPONENTS;

function play(...beats: Beat[]): Player {
  const p = new Player(shaper);
  beats.forEach((beat, i) => {
    p.push({ id: `b${i + 1}`, library, beat });
    assert.deepEqual(p.folded(i).folded.issues, []);
  });
  return p;
}

/** When the change at step `step` (from 0) of chapter `index` starts and ends. */
function span(p: Player, step: number, index = 0) {
  const c = p.schedule(index).changes.find((s) => s.cue.step === step);
  assert.ok(c !== undefined, `no change at step ${step}`);
  return c;
}

function near(a: number, b: number, eps = 1e-9, what = ""): void {
  assert.ok(Math.abs(a - b) <= eps, `${what} ${a} is not ${b}`);
}

/** The integral of smootherstep from 0 to u. */
const smoothArea = (u: number) => u ** 6 - 3 * u ** 5 + 2.5 * u ** 4;

const issues = (beat: Beat, from: Scene = EMPTY_SCENE) =>
  foldBeat(from, beat, library).issues.map((i) => i.message);

/** Every error drawing a beat's end shows. */
function errorsOf(beat: Beat): string[] {
  const f = evaluateScene(
    foldBeat(EMPTY_SCENE, beat, library).end,
    library,
    shaper,
  );
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

const dot: SceneNode = {
  id: "e",
  use: "Dot",
  props: { at: { $: "[2 * cos(pos), 2 * sin(pos)]" } },
};

void suite("a param that integrates a rate (#197)", () => {
  void test("keeps its place when its rate steps up at once", () => {
    const p = play({
      params: { speed: { value: 0 }, pos: { value: 0, integrate: "speed" } },
      script: [
        { add: dot },
        { say: "It rests, and then the switch closes and it runs." },
        { animate: "speed", to: 2, at: "closes", ease: "snap" },
      ],
    });
    const pos = (t: number) => p.clocks(0, t).pos!;
    const closes = span(p, 2).start;
    near(pos(closes), 0);
    near(pos(closes + 1), 2, 1e-9, "a second after");
    // No jump anywhere: small steps make small moves, at most the rate's.
    for (let t = 0; t < closes + 2; t += 0.01) {
      const d = pos(t + 0.01) - pos(t);
      assert.ok(d >= 0 && d <= 0.02 + 1e-9, `jump of ${d} at ${t}`);
    }
    // And on through a held end, at the rate the script left.
    const end = p.schedule(0).duration;
    near(pos(end + 3) - pos(end), 6);
  });

  void test("accelerates smoothly under an eased rate, and slows to a stop", () => {
    const p = play({
      params: { speed: { value: 0 }, pos: { value: 1, integrate: "speed" } },
      script: [
        { add: dot },
        { say: "The switch closes and the current builds." },
        { animate: "speed", to: 2, over: "line" },
        { say: "Then it opens, and the electrons drift to a stop." },
        { animate: "speed", to: 0, at: "opens", over: "line" },
      ],
    });
    const pos = (t: number) => p.clocks(0, t).pos!;
    const up = span(p, 2);
    const down = span(p, 4);
    const L = up.end - up.start;
    // Exactly the integral of the eased rate, from its declared 1.
    for (const u of [0, 0.1, 0.37, 0.5, 0.81, 1]) {
      near(pos(up.start + u * L), 1 + 2 * L * smoothArea(u), 1e-9, `at ${u}`);
    }
    // Its speed eases in and out with no jolt: from rest, to 2, to rest.
    const speed = (t: number) => (pos(t + 1e-4) - pos(t - 1e-4)) / 2e-4;
    near(speed(up.start + 1e-3), 0, 1e-3, "speed setting out");
    near(speed(up.end + 0.05), 2, 1e-6, "speed arrived");
    near(speed(down.end + 0.05), 0, 1e-6, "speed at rest");
    // At rest it holds its place, through the end and after.
    const stopped = pos(down.end);
    near(pos(p.schedule(0).duration + 5), stopped);
  });

  void test("seeking gives what playing through gives, at any frame rate", () => {
    const beat: Beat = {
      params: {
        t: { value: 0, clock: true },
        speed: { value: 0.5 },
        pos: { value: 0, integrate: "speed * (1 + 0.3 * sin(2 * t))" },
      },
      script: [
        { add: dot },
        { say: "It speeds up, then swings to and fro, and finally it slows." },
        { animate: "speed", to: 3, at: "speeds", over: "then" },
        { animate: "speed", to: 2, at: "swings", times: 2, over: "and" },
        { animate: "speed", to: [1, 0.2], at: ["finally", "slows"] },
      ],
    };
    const end = play(beat).schedule(0).duration + 2;
    const times: number[] = [];
    for (let t = 0; t <= end; t += 1 / 60) {
      times.push(t);
    }
    const through = play(beat);
    const played = times.map((t) => through.clocks(0, t).pos!);
    // Sought in a scrambled order on a fresh player.
    const sought = play(beat);
    const order = times.map((_, i) => (i * 7919) % times.length);
    const seeks = new Map<number, number>();
    for (const i of order) {
      seeks.set(i, sought.clocks(0, times[i]!).pos!);
    }
    times.forEach((_, i) => assert.equal(seeks.get(i), played[i]));
    // Played at 24 frames a second, the moments it shares agree.
    const film = play(beat);
    for (let k = 0; k * (1 / 24) <= end; k += 1) {
      const t = k / 24;
      assert.equal(film.clocks(0, t).pos, through.clocks(0, t).pos);
    }
    // And the next turn carries on from where this one ends, held ends
    // counted, without a jump.
    const two = play(beat, { script: [{ say: "And on it goes." }] });
    const last = two.schedule(0).duration;
    near(two.clocks(1, 0).pos!, two.clocks(0, last).pos!);
    const holds = new Map([[0, 4]]);
    near(two.clocks(1, 0, holds).pos!, two.clocks(0, last + 4).pos!);
  });

  void test("integrates a rate that reads a clock as closely as its formula says", () => {
    const p = play({
      params: {
        t: { value: 0, clock: true },
        pos: { value: 0, integrate: "1 + 0.5 * sin(t)" },
      },
      script: [{ add: dot }, { say: "It surges and eases, again and again." }],
    });
    for (const t of [0.3, 1, 2.71, 6, 9.5]) {
      near(p.clocks(0, t).pos!, t - 0.5 * Math.cos(t) + 0.5, 1e-9, `at ${t}`);
    }
  });

  void test("several run at once, each at its own rate", () => {
    const p = play({
      params: {
        on: { value: false },
        speed: { value: 1 },
        fast: { value: 0, integrate: "speed" },
        slow: { value: 0, integrate: "0.3 * speed + 0.1" },
        base: { value: 2, integrate: "on ? 1.5 : 0" },
        g: { $: "speed * 2" },
        twice: { value: 0, integrate: "g" },
      },
      script: [
        { add: dot },
        {
          say: "The main loop runs fast, and when the base turns on, it runs too.",
        },
        { animate: "on", to: true, at: "turns", ease: "snap" },
      ],
    });
    const t = p.schedule(0).duration;
    const at = p.clocks(0, t);
    near(at.fast!, t);
    near(at.slow!, 0.4 * t);
    near(at.twice!, 2 * t);
    const on = span(p, 2).end;
    near(at.base!, 2 + 1.5 * (t - on));
    near(p.clocks(0, on).base!, 2);
  });

  void test("the check draws it where the viewer does", () => {
    const beat: Beat = {
      params: { speed: { value: 0 }, pos: { value: 0, integrate: "speed" } },
      script: [
        { add: dot },
        { say: "The electrons speed up, then hold their pace." },
        { animate: "speed", to: 1.7, at: "speed", over: "then" },
      ],
    };
    const p = play(beat);
    const folded = foldBeat(EMPTY_SCENE, beat, library);
    const center = (f: Frame | PlayFrame) => {
      const b = f.nodes.get("e")!.box;
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    // As a check draws the beat's end: the folded end, its clocks timed.
    const end = p.schedule(0).duration;
    const checked = evaluateScene(folded.end, library, shaper, {
      params: p.timed(0, end),
    });
    const viewed = p.end(0);
    assert.deepEqual(center(checked), center(viewed));
    assert.notDeepEqual(center(viewed), [2, 0]);
    // And mid-way, as a film or a check's "at" draws it.
    const mid = span(p, 2);
    const t = (mid.start + mid.end) / 2;
    const state = folded.states.at(-1)!;
    const midChecked = evaluateScene(state, library, shaper, {
      params: { ...p.timed(0, t), speed: p.valueAt(0, "speed", t)! },
    });
    const midViewed = p.frame(0, t, "alone");
    const [ax, ay] = center(midChecked);
    const [bx, by] = center(midViewed);
    near(ax!, bx!, 1e-9);
    near(ay!, by!, 1e-9);
  });

  void test("carries on along the user's course when they change what it reads", () => {
    const beat: Beat = {
      params: {
        on: { value: 0, min: 0, max: 1 },
        pos: { value: 0, integrate: "2 * on" },
      },
      script: [{ add: dot }, { say: "Close the switch and watch." }],
    };
    const p = play(beat);
    // The user throws "on" to 1 at 3 s, gliding there over half a second.
    const at = 3;
    const glide = 0.5;
    const course: UserCourse = {
      at,
      from: { pos: p.clocks(0, at).pos! },
      cuts: [at, at + glide],
      continuous: false,
      values: (t) => ({
        on: Math.min(1, Math.max(0, smoothStep((t - at) / glide))),
      }),
    };
    const pos = (t: number) => p.integral(0, "pos", t, undefined, course);
    near(pos(at), 0);
    near(pos(at + glide), 2 * glide * 0.5, 1e-9, "after the glide");
    near(pos(at + glide + 2), 2 * glide * 0.5 + 4, 1e-9, "running on");
    for (let t = at; t < at + 1; t += 0.01) {
      const d = pos(t + 0.01) - pos(t);
      assert.ok(d >= 0 && d <= 0.02 + 1e-9, `jump of ${d} at ${t}`);
    }
  });

  void test("counts from 0 unless it says", () => {
    const folded = foldBeat(
      EMPTY_SCENE,
      {
        params: { pos: { integrate: "1" } as unknown as ParamDef },
        script: [{ say: "Off it goes." }],
      },
      library,
    );
    assert.deepEqual(folded.issues, []);
    assert.equal((folded.end.params.pos as { value: number }).value, 0);
  });

  void test("refuses what would set it, and a rate it cannot read", () => {
    const params = {
      speed: { value: 1, min: 0, max: 2 },
      pos: { value: 0, integrate: "speed" },
    };
    assert.deepEqual(
      issues({ params, script: [{ say: "Go." }, { animate: "pos", to: 3 }] }),
      [
        `step 2 (animate "pos"): param "pos" integrates "speed" over playback by itself, so animate cannot set it. To change how fast it moves, give animate "speed", the param its rate reads`,
      ],
    );
    assert.match(
      issues({
        params,
        script: [{ say: "Go." }, { animate: "pos.rate", to: 3 }],
      })[0]!,
      /param "pos" integrates "speed" over playback by itself/,
    );
    for (const use of ["Slider", "Toggle", "Button"]) {
      assert.match(
        errorsOf({
          params,
          script: [{ add: { id: "c", use, props: { param: "pos" } } }],
        }).join("\n"),
        new RegExp(
          `param "pos" integrates "speed" over playback by itself, so a ${use} cannot set it`,
        ),
      );
    }
    const rate = (integrate: string, more: Beat["params"] = {}) =>
      errorsOf({
        params: { ...params, ...more, pos: { value: 0, integrate } },
        script: [{ add: dot }],
      }).join("\n");
    assert.match(
      rate("sped"),
      /param "pos", integrating "sped": the rate reads unknown param "sped" \(did you mean "speed"\?\)/,
    );
    assert.match(rate("pos + 1"), /the rate reads "pos" itself/);
    assert.match(
      rate("other", { other: { value: 0, integrate: "1" } }),
      /the rate reads "other", which integrates a rate as well/,
    );
    assert.match(rate("@e.x"), /reads @e, but a rate reads only params/);
    assert.match(
      rate("[1, 2]"),
      /gives \[1,2\], not a number of units a second/,
    );
  });
});

/** Smootherstep, as the "smooth" ease. */
function smoothStep(x: number): number {
  const u = Math.max(0, Math.min(1, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

void suite("a Toggle on a number param (#197)", () => {
  const draw = (
    params: NonNullable<Beat["params"]>,
    props: Record<string, unknown>,
    at?: Record<string, number | boolean>,
  ) =>
    evaluateScene(
      foldBeat(
        EMPTY_SCENE,
        {
          params,
          script: [
            {
              add: {
                id: "sw",
                use: "Toggle",
                props: { param: "lever", ...props },
              },
            },
          ],
        },
        library,
      ).end,
      library,
      shaper,
      at === undefined ? {} : { params: at },
    );
  const knob = (f: Frame) => {
    const m = f.marks.find((x) => x.key === "sw/knob");
    assert.ok(m !== undefined);
    return m.matrix[4];
  };

  void test("flips between its ends, gliding, its knob sliding as it goes", () => {
    const params = { lever: { value: 0, min: 0, max: 90, label: "switch" } };
    const off = draw(params, { glide: 0.8, ease: "out" });
    assert.deepEqual(
      off.issues.filter((i) => i.severity === "error"),
      [],
    );
    assert.deepEqual(off.nodes.get("sw")!.control, {
      kind: "toggle",
      param: "lever",
      value: false,
      label: "switch",
      ends: [0, 90],
      glide: { seconds: 0.8, ease: "out" },
    });
    const half = draw(params, {}, { lever: 45 });
    const on = draw(params, {}, { lever: 90 });
    // Half way along, the knob is half way between where it rests.
    assert.ok(knob(on) > knob(off) + 0.2);
    near(knob(half), (knob(off) + knob(on)) / 2, 1e-9);
    assert.equal(half.nodes.get("sw")!.control!.kind, "toggle");
    // With no range, 0 and 1; the glide half a second, smooth.
    const plain = draw({ lever: { value: 1 } }, {});
    assert.deepEqual(plain.nodes.get("sw")!.control, {
      kind: "toggle",
      param: "lever",
      value: true,
      label: "lever",
      ends: [0, 1],
      glide: { seconds: 0.5, ease: "smooth" },
    });
  });

  void test("a true/false param flips as it always has", () => {
    const f = draw({ lever: { value: true } }, {});
    assert.deepEqual(f.nodes.get("sw")!.control, {
      kind: "toggle",
      param: "lever",
      value: true,
      label: "lever",
    });
    const err = draw({ lever: { value: false } }, { glide: 0.4 });
    assert.match(
      err.issues.map(formatIssue).join("\n"),
      /"glide" moves a number param from one end to the other, but "lever" is true\/false, which flips at once/,
    );
  });
});

void suite("five-point Gauss–Legendre", () => {
  void test("is exact for every ease, a polynomial of degree 5 or less", () => {
    near(gauss(smoothStep, 0, 1), 0.5, 1e-15);
    near(
      gauss((x) => x ** 9, 0, 2),
      2 ** 10 / 10,
      1e-9,
    );
  });
});
