import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { parseColor, toOklab } from "../src/color.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { envelope, swing } from "../src/motion.ts";
import { pathBounds, pointAt, transformPath } from "../src/path.ts";
import type { PlayFrame } from "../src/player.ts";
import { Player } from "../src/player.ts";
import type { Place, Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE, clockRate, paramValue } from "../src/scene.ts";
import { DEFAULT_DURATION } from "../src/schedule.ts";
import { STANDARD_COMPONENTS, group, line, rect } from "../src/std.ts";

const shaper = await testShaper();

/** A drawing with a groove to ride and a brush that can be put away. */
const Toilet = component({
  props: z.object({}),
  render: () => [
    rect(4, 1, { key: "bowl", fill: "blue-dark" }),
    line([-2, 0], [2, 0], { key: "groove", opacity: 0 }),
    group({ key: "brush" }, [line([1.5, 0.5], [1.5, 1.5], { width: 0.08 })]),
  ],
});

const library = new Map([...STANDARD_COMPONENTS, ["Toilet", Toilet]]);

function play(...beats: Beat[]): Player {
  const p = new Player(shaper);
  beats.forEach((beat, i) => p.push({ id: `b${i + 1}`, library, beat }));
  return p;
}

function center(box: { x0: number; y0: number; x1: number; y1: number }) {
  return [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2] as const;
}

function nodeCenter(f: PlayFrame | Frame, id: string): readonly number[] {
  const info = f.nodes.get(id);
  assert.ok(info !== undefined, `no node ${id}`);
  return center(info.box);
}

function markCenter(m: Mark): readonly number[] {
  return center(transformBox(m.matrix, pathBounds(m.path)));
}

/** When the change at step `step` (from 0) of chapter 0 starts and ends. */
function span(p: Player, step: number): { start: number; end: number } {
  const c = p.schedule(0).changes.find((s) => s.cue.step === step);
  assert.ok(c !== undefined, `no change at step ${step}`);
  return c;
}

function issues(beat: Beat, from: Scene = EMPTY_SCENE): string[] {
  return foldBeat(from, beat, library).issues.map((i) => i.message);
}

const dotAt = (expr: string): SceneNode => ({
  id: "dot",
  use: "Dot",
  props: { at: { $: expr } },
});

void suite("there and back (#13)", () => {
  const beat: Beat = {
    params: { lick: { value: 0 } },
    script: [
      { add: dotAt("[lick, 0]") },
      { say: "The dog gives a quick flick, then rests." },
      { animate: "lick", to: 1, times: 3, at: "flick" },
    ],
  };

  void test("goes out and home each time, and ends where it began", () => {
    const p = play(beat);
    const { start, end } = span(p, 2);
    // Three swings at their natural pace, not stretched over the line.
    assert.ok(Math.abs(end - start - 1.2) < 1e-9, `${end - start}`);
    const x = (t: number) => nodeCenter(p.frame(0, t, "alone"), "dot")[0]!;
    const swingLength = (end - start) / 3;
    for (let k = 0; k < 3; k++) {
      const out = start + (k + 0.5) * swingLength;
      const home = start + (k + 1) * swingLength;
      assert.ok(Math.abs(x(out) - 1) < 1e-6, `swing ${k} out: ${x(out)}`);
      assert.ok(Math.abs(x(home)) < 1e-6, `swing ${k} home: ${x(home)}`);
    }
    assert.equal(x(end + 0.5), 0);
    assert.equal(paramValue(p.params(0).lick), 0);
  });

  void test("back alone is one swing; over sets how long they take", () => {
    const one = play({
      ...beat,
      script: [
        ...beat.script.slice(0, 2),
        { animate: "lick", to: 1, back: true },
      ],
    });
    const s = span(one, 2);
    assert.ok(Math.abs(s.end - s.start - 0.9) < 1e-9);
    const over = play({
      ...beat,
      script: [
        ...beat.script.slice(0, 2),
        { animate: "lick", to: 1, times: 2, over: "line" },
      ],
    });
    const line = over.schedule(0).lines[0]!;
    assert.equal(span(over, 2).end, line.end);
  });

  void test("each half of a swing eases", () => {
    assert.equal(swing("smooth", 0.5, 1), 1);
    assert.equal(swing("smooth", 0.25, 1), 0.5);
    assert.equal(swing("linear", 0.125, 1), 0.25);
    assert.equal(swing("smooth", 1 / 6, 3), 1);
    assert.equal(swing("smooth", 1, 3), 0);
  });

  void test("only a number goes there and back", () => {
    assert.deepEqual(
      issues({
        params: { on: { value: false } },
        script: [{ say: "Blink." }, { animate: "on", to: true, back: true }],
      }),
      [
        `step 2 (animate "on"): param "on" is a boolean; only a number goes there and back`,
      ],
    );
  });
});

void suite("through several values (#52)", () => {
  const script = (
    step: Beat["script"][number],
    say = "Turn it, fold to the edge, then the other side.",
  ): Beat => ({
    params: { k: { value: 0 } },
    script: [{ add: dotAt("[k, 0]") }, { say }, step],
  });

  void test("each value is reached from its own word, eased on its own", () => {
    const p = play(
      script({ animate: "k", to: [1, 2, 3], at: ["turn", "edge", "other"] }),
    );
    const line = p.schedule(0).lines[0]!;
    const word = (w: string) =>
      line.words[line.text.toLowerCase().split(/\W+/).indexOf(w)]!;
    const change = p.schedule(0).changes.find((c) => c.cue.step === 2)!;
    assert.deepEqual(
      change.stages!.map((s) => s.start),
      [word("turn"), word("edge"), word("other")],
    );
    // The last runs to the line's end, and on past it when the rest of
    // the line is shorter than a change given no span (#152).
    assert.equal(
      change.stages!.at(-1)!.end,
      Math.max(line.end, word("other") + DEFAULT_DURATION),
    );
    const x = (t: number) => nodeCenter(p.frame(0, t, "alone"), "dot")[0]!;
    assert.ok(Math.abs(x(word("edge")) - 1) < 1e-6);
    assert.ok(Math.abs(x(word("other")) - 2) < 1e-6);
    // Halfway through a stage, a smooth ease is halfway between.
    const mid = (word("edge") + word("other")) / 2;
    assert.ok(Math.abs(x(mid) - 1.5) < 1e-6, `${x(mid)}`);
    assert.equal(paramValue(p.params(0).k), 3);
  });

  void test("with one word, the values share the span evenly", () => {
    const p = play(script({ animate: "k", to: [1, 2], over: "line" }));
    const line = p.schedule(0).lines[0]!;
    const change = p.schedule(0).changes.find((c) => c.cue.step === 2)!;
    assert.deepEqual(
      change.stages!.map((s) => [s.start, s.end]),
      [
        [line.start, (line.start + line.end) / 2],
        [(line.start + line.end) / 2, line.end],
      ],
    );
  });

  void test("says what is wrong with the words and the values", () => {
    assert.deepEqual(
      issues(script({ animate: "k", to: [1, 2], at: ["edge", "turn"] })),
      [
        `step 3 (animate "k"): "at" names "turn" for value 2, but it is said before "edge", the word for value 1; the values are reached in the order their words are said`,
      ],
    );
    assert.deepEqual(
      issues(script({ animate: "k", to: [1, 2, 3], at: ["turn", "edge"] })),
      [
        `step 3 (animate "k"): "at" lists 2 words for 3 values of "to"; give one word per value, in the same order, or one word and "over" to spread them evenly`,
      ],
    );
    assert.deepEqual(issues(script({ animate: "k", to: [1, 2], times: 2 })), [
      `step 3 (animate "k"): "to" lists values to go through in turn, so it cannot also go there and back; to return, end the list where it started, [3, 4, 3]`,
    ]);
  });
});

void suite("a clock's rate (#35)", () => {
  const slow: Beat = {
    params: { t: { value: 0, clock: true } },
    script: [
      { say: "Watch it slow right down, and then it stops dead." },
      { animate: "t.rate", to: 0.1, at: "slow", over: "down" },
      { animate: "t.rate", to: 0, at: "stops", ease: "snap" },
    ],
  };

  void test("slows continuously, then freezes, and stays frozen", () => {
    const p = play(slow);
    const clock = (t: number) => p.clocks(0, t).t!;
    const down = span(p, 1);
    const stop = span(p, 2);
    // Real time before the slowing starts.
    assert.ok(Math.abs(clock(down.start) - down.start) < 1e-9);
    // A tenth as fast once slowed, until it stops.
    const a = down.end + 0.05;
    assert.ok(Math.abs(clock(a + 0.2) - clock(a) - 0.02) < 1e-6);
    // Frozen once stopped, through the end and any hold after it.
    const frozen = clock(stop.start + 0.01);
    assert.ok(Math.abs(clock(stop.start + 3) - frozen) < 1e-9);
    // No jump anywhere: small steps make small changes.
    for (let t = 0; t < stop.start + 1; t += 0.01) {
      assert.ok(clock(t + 0.01) - clock(t) <= 0.0100001, `jump at ${t}`);
      assert.ok(clock(t + 0.01) >= clock(t), `back at ${t}`);
    }
    assert.equal(clockRate(p.params(0).t), 0);
  });

  void test("the next turn carries on at the rate this one left", () => {
    const p = play(slow, {
      script: [
        { say: "And time runs again." },
        { animate: "t.rate", to: 1, at: "runs", ease: "snap" },
      ],
    });
    const endOfFirst = p.clocks(0, p.schedule(0).duration).t!;
    // Frozen across the boundary and through a held end.
    assert.ok(Math.abs(p.clocks(1, 0).t! - endOfFirst) < 1e-9);
    assert.ok(
      Math.abs(p.clocks(1, 0, new Map([[0, 5]])).t! - endOfFirst) < 1e-9,
    );
    const runs = p.schedule(1).changes[0]!.start;
    assert.ok(Math.abs(p.clocks(1, runs + 1).t! - endOfFirst - 1) < 1e-6);
  });

  void test("only a clock has a rate, and a clock is slowed by its rate", () => {
    assert.deepEqual(
      issues({
        params: { x: { value: 0 } },
        script: [{ say: "Slow." }, { animate: "x.rate", to: 0.5 }],
      }),
      [
        `step 2 (animate "x.rate"): "x.rate" is the rate of a clock, but param "x" is not a clock; animate "x" itself, or declare it {"value": 0, "clock": true}`,
      ],
    );
    const [refusal] = issues({
      params: { t: { value: 0, clock: true } },
      script: [{ say: "Slow." }, { animate: "t", to: 0.5 }],
    });
    assert.match(refusal!, /animate its rate instead: \{"animate": "t.rate"/);
  });
});

void suite("shake and flash (#37, #13)", () => {
  const box: SceneNode = {
    id: "box",
    use: "Box",
    props: { label: "hit" },
    place: { center: [0, 0] },
  };
  const at = (step: Beat["script"][number]): Beat => ({
    script: [{ add: box }, { say: "It hits hard, and then rests." }, step],
  });

  void test("a shaken node rattles about its place and comes to rest", () => {
    const p = play(at({ shake: "box", at: "hits" }));
    const { start, end } = span(p, 2);
    const rest = p.frame(0, end + 0.1, "alone");
    const restAt = markCenter(rest.marks.find((m) => m.key === "box/box")!);
    let moved = 0;
    for (let t = start + 0.02; t < end; t += 0.03) {
      const m = p.frame(0, t, "alone").marks.find((x) => x.key === "box/box")!;
      const c = markCenter(m);
      const d = Math.hypot(c[0]! - restAt[0]!, c[1]! - restAt[1]!);
      assert.ok(d <= 0.08 + 1e-9, `${d} at ${t}`);
      moved = Math.max(moved, d);
    }
    assert.ok(moved > 0.03, `${moved}`);
    // It changes nothing: the node is where it was.
    assert.deepEqual(
      rest.nodes.get("box")!.box,
      p.end(0).nodes.get("box")!.box,
    );
  });

  void test("a shake of the whole picture moves the view", () => {
    const p = play(at({ shake: true, amount: 0.3, at: "hits" }));
    const { start, end } = span(p, 2);
    const view = (t: number) => p.frame(0, t, "alone").view.center;
    assert.ok(Math.hypot(...view(start + 0.08)) > 0.01);
    assert.deepEqual(view(end + 0.1), [0, 0]);
  });

  void test("a jolt dies away; a shake over a span lasts it", () => {
    assert.equal(envelope(0.5, 1, true), 1);
    assert.equal(envelope(0.5, 1, false), 0.25);
    assert.equal(envelope(1, 1, true), 0);
    assert.equal(envelope(0, 1, false), 0);
  });

  void test("a flashed node takes the color and gives it back", () => {
    const p = play(at({ flash: "box", color: "red", at: "hits" }));
    const { start, end } = span(p, 2);
    const stroke = (t: number) =>
      p.frame(0, t, "alone").marks.find((m) => m.key === "box/box")!.stroke!;
    const red = toOklab(parseColor("red"));
    const away = (t: number) => {
      const c = toOklab(stroke(t));
      return Math.hypot(c[0] - red[0], c[1] - red[1], c[2] - red[2]);
    };
    assert.ok(away(start + 0.08) < away(end + 0.1) / 2);
    assert.deepEqual(stroke(end + 0.1), stroke(start - 0.1));
  });

  void test("a flash of the whole picture covers it in screen space", () => {
    const p = play(at({ flash: true, at: "hits" }));
    const { start, end } = span(p, 2);
    const sheet = (t: number) =>
      p.frame(0, t, "alone").marks.find((m) => m.node === "$flash");
    const during = sheet(start + 0.08);
    assert.ok(during !== undefined && during.fixed && during.opacity > 0.5);
    assert.equal(sheet(end + 0.1), undefined);
  });

  void test("names what it cannot shake", () => {
    assert.deepEqual(issues(at({ shake: "bxo" })), [
      `step 3 (shake "bxo"): there is no node "bxo" to shake (did you mean "box"?)`,
    ]);
  });
});

void suite("riding a path (#12)", () => {
  const scene = (s: number, track: Partial<SceneNode> = {}): Scene => ({
    name: "t",
    params: { s: { value: s } },
    camera: {},
    nodes: [
      { id: "toilet", use: "Toilet", place: { origin: [1, 1] }, ...track },
      {
        id: "brush",
        use: "Dot",
        place: { along: "toilet.groove", param: "s", orient: true },
      },
    ],
  });
  const at = (s: number, track?: Partial<SceneNode>) =>
    nodeCenter(evaluateScene(scene(s, track), library, shaper), "brush");

  void test("puts the node's origin as far along the path as the param says", () => {
    const close = (a: readonly number[], b: readonly number[]) =>
      assert.ok(
        Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) < 1e-6,
        `${a.join(", ")} is not ${b.join(", ")}`,
      );
    close(at(0), [-1, 1]);
    close(at(0.5), [1, 1]);
    close(at(1), [3, 1]);
    // An open path stops at its ends.
    close(at(1.4), [3, 1]);
  });

  void test("stays on the path as the other node turns, and faces along it", () => {
    const f = evaluateScene(scene(1, { rotate: 90 }), library, shaper);
    // The groove's end, wherever the turned toilet now draws it.
    const groove = f.marks.find((x) => x.key === "toilet/groove")!;
    const end = pointAt(transformPath(groove.path, groove.matrix), 1)!;
    const c = nodeCenter(f, "brush");
    assert.ok(Math.hypot(c[0]! - end[0], c[1]! - end[1]) < 1e-6, c.join());
    // Turned a quarter, the groove runs straight up.
    const start = pointAt(transformPath(groove.path, groove.matrix), 0)!;
    assert.ok(Math.abs(end[0] - start[0]) < 1e-6 && end[1] - start[1] > 3.9);
    const m = f.marks.find((x) => x.node === "brush")!.matrix;
    assert.ok(Math.abs(Math.atan2(m[1], m[0]) - Math.PI / 2) < 1e-3);
  });

  void test("follows the other node as it travels", () => {
    const p = play(
      {
        params: { s: { value: 1 } },
        script: [{ add: scene(1).nodes }],
      },
      {
        script: [
          { say: "The bowl slides over to the left." },
          { set: "toilet", place: { center: [-3, 1] }, over: "line" },
        ],
      },
    );
    const line = p.schedule(1).lines[0]!;
    const f = p.frame(1, (line.start + line.end) / 2, "alone");
    const bowl = nodeCenter(f, "toilet");
    const brush = nodeCenter(f, "brush");
    assert.ok(bowl[0]! > -3 && bowl[0]! < 1, `${bowl[0]}`);
    assert.ok(Math.abs(brush[0]! - (bowl[0]! + 2)) < 1e-6);
  });

  void test("goes round a closed path again past 1", () => {
    const ring = (s: number) => {
      const f = evaluateScene(
        {
          name: "t",
          params: { s: { value: s } },
          camera: {},
          nodes: [
            {
              id: "ring",
              use: "Shape",
              props: {
                points: [
                  [0, 0],
                  [2, 0],
                  [2, 2],
                  [0, 2],
                ],
                closed: true,
              },
            },
            { id: "bead", use: "Dot", place: { along: "ring", param: "s" } },
          ],
        },
        library,
        shaper,
      );
      return nodeCenter(f, "bead");
    };
    assert.deepEqual(
      ring(1.25).map((v) => +v.toFixed(6)),
      ring(0.25).map((v) => +v.toFixed(6)),
    );
    assert.deepEqual(
      ring(0.25).map((v) => +v.toFixed(6)),
      [2, 0],
    );
  });

  void test("says what it cannot ride", () => {
    const errors = (place: unknown) =>
      evaluateScene(
        {
          ...scene(0),
          nodes: [
            scene(0).nodes[0]!,
            { id: "brush", use: "Dot", place: place as Place },
          ],
        },
        library,
        shaper,
      )
        .issues.filter((i) => i.severity === "error")
        .map(formatIssue);
    assert.deepEqual(errors({ along: "toilet.center", param: "s" }), [
      `node "brush": place "along" follows a drawn path, but "toilet.center" is an anchor, a single point; name a keyed element that draws the path, as a line or curve keyed "groove", or a list of points to join, such as ["toilet.a", "toilet.b"]`,
    ]);
    assert.deepEqual(errors({ along: "toilet.groove", param: "q" }), [
      `node "brush": place "along" reads unknown param "q"`,
    ]);
  });
});

void suite("parts that come and go (#14)", () => {
  const first: Beat = {
    script: [{ add: { id: "toilet", use: "Toilet" } }],
  };

  void test("a remove takes a part away and an add brings it back", () => {
    const p = play(
      first,
      {
        script: [
          { say: "Put the brush away." },
          { remove: "toilet.brush", at: "away" },
        ],
      },
      { script: [{ say: "And out again." }, { add: "toilet.brush" }] },
    );
    const brush = (f: PlayFrame) =>
      f.marks.filter((m) => m.key.startsWith("toilet/brush"));
    assert.equal(brush(p.end(0)).length, 1);
    assert.equal(brush(p.end(1)).length, 0);
    assert.equal(brush(p.end(2)).length, 1);
    // The node keeps its box, so nothing placed against it moves.
    assert.deepEqual(
      p.end(1).nodes.get("toilet")!.box,
      p.end(0).nodes.get("toilet")!.box,
    );
    // Partway, it fades.
    const { start, end } = p.schedule(1).changes[0]!;
    const [mid] = brush(p.frame(1, (start + end) / 2, "alone"));
    assert.ok(mid !== undefined && mid.opacity > 0 && mid.opacity < 1);
  });

  void test("a leaving part follows its node as it turns", () => {
    const p = play(first, {
      script: [
        { say: "Tip it over and the brush goes." },
        { set: "toilet", rotate: 90, at: "tip", over: "line" },
        { remove: "toilet.brush", at: "tip", over: "line" },
      ],
    });
    const { start, end } = p.schedule(1).changes[0]!;
    const f = p.frame(1, (start + end) / 2, "alone");
    const angle = (key: string) => {
      const m = f.marks.find((x) => x.key.startsWith(key))!.matrix;
      return Math.atan2(m[1], m[0]);
    };
    assert.ok(angle("toilet/bowl") > 0.3, `${angle("toilet/bowl")}`);
    assert.ok(Math.abs(angle("toilet/brush") - angle("toilet/bowl")) < 1e-6);
  });

  void test("says what it cannot take away or bring back", () => {
    const end = foldBeat(EMPTY_SCENE, first, library).end;
    assert.deepEqual(
      issues(
        {
          script: [
            { say: "Twice." },
            { remove: "toilet.brush" },
            { remove: "toilet.brush" },
          ],
        },
        end,
      ),
      [
        `step 3 (remove "toilet.brush"): "toilet.brush" is removed already; {"add": "toilet.brush"} brings it back`,
      ],
    );
    assert.deepEqual(
      issues({ script: [{ say: "Back." }, { add: "toilet.mop" }] }, end),
      [
        `step 2 (add "toilet.mop"): "toilet.mop" was not removed, so there is nothing to bring back; an add of a name brings back a part a remove took away`,
      ],
    );
    assert.deepEqual(
      issues({ script: [{ say: "Back." }, { add: "toilet" }] }, end),
      [
        `step 2 (add "toilet"): add takes nodes like {"id": "ball", "use": "Dot", "props": {…}}; a name, as "toilet" is, brings back a part a remove took away, written "node.part"`,
      ],
    );
  });
});

void suite("a value that travels (#8)", () => {
  const diagram: Beat = {
    script: [
      {
        add: [
          {
            id: "m0",
            use: "Box",
            props: { label: "m0" },
            place: { center: [-4, 0] },
          },
          {
            id: "reg",
            use: "Box",
            props: { label: "A" },
            place: { center: [4, 0] },
          },
          {
            id: "bus",
            use: "Connector",
            props: { from: "m0", to: "reg", double: true },
          },
        ],
      },
    ],
  };

  void test("carries its value on a tag, the way the route runs", () => {
    const p = play(diagram, {
      script: [
        { say: "The register's value goes back out to memory." },
        { flow: ["reg", "bus", "m0"], label: "A9", over: "line" },
      ],
    });
    const { start, end } = p.schedule(1).changes[0]!;
    const xs: number[] = [];
    for (let k = 1; k < 10; k++) {
      const f = p.frame(1, start + ((end - start) * k) / 10, "alone");
      const tag = f.marks.filter((m) => m.key.includes("/flow1/"));
      assert.deepEqual(
        tag.flatMap((m) => (m.glyph === undefined ? [] : [m.glyph])),
        ["A", "9"],
      );
      xs.push(markCenter(tag[0]!)[0]!);
    }
    // From the register to memory, against the connector's own
    // direction, without doubling back along it.
    for (let k = 1; k < xs.length; k++) {
      assert.ok(xs[k]! < xs[k - 1]! + 1e-9, xs.join(", "));
    }
  });
});

void suite("rolling a changed value (#11)", () => {
  void test("rolls only the digits that change, up into place", () => {
    const p = play(
      {
        script: [
          {
            add: {
              id: "reg",
              use: "Box",
              props: { label: "$05" },
              place: { center: [0, 0] },
            },
          },
        ],
      },
      {
        script: [
          { say: "It becomes eight." },
          { set: "reg", props: { label: "$08" }, style: "roll", at: "eight" },
        ],
      },
    );
    const { start, end } = p.schedule(1).changes[0]!;
    const glyph = (f: PlayFrame, g: string) =>
      f.marks.find((m) => m.node === "reg" && m.glyph === g);
    const before = p.end(0);
    const after = p.end(1);
    const mid = p.frame(1, (start + end) / 2, "alone");
    const y = (m: Mark | undefined) => markCenter(m!)[1]!;
    // The new digit comes up from below, the old one goes on up.
    assert.ok(y(glyph(mid, "8")) < y(glyph(after, "8")) - 0.05);
    assert.ok(y(glyph(mid, "5")) > y(glyph(before, "5")) + 0.05);
    // What stays the same stays on its line, sliding only as far as the
    // label centers itself again.
    const zero = [before, mid, after].map((f) => markCenter(glyph(f, "0")!));
    assert.ok(Math.abs(zero[1]![1]! - zero[0]![1]!) < 1e-9);
    assert.ok(Math.abs(zero[1]![0]! - zero[0]![0]!) < 0.02);
  });
});

void suite("motion composes with sound and expressions", () => {
  void test("a Tone follows its param through several values", () => {
    const p = play({
      params: { f: { value: 220 } },
      script: [
        { add: { id: "hum", use: "Tone", props: { freq: { $: "f" } } } },
        { say: "It rises a fifth, then an octave, and holds." },
        { animate: "f", to: [330, 440], at: ["fifth", "octave"] },
      ],
    });
    const change = p.schedule(0).changes.find((c) => c.cue.step === 2)!;
    const freq = (t: number) =>
      p.frame(0, t, "alone").tones!.find((x) => x.node === "hum")!.freq;
    assert.ok(Math.abs(freq(change.stages![1]!.start) - 330) < 1e-6);
    const mid = (change.stages![0]!.start + change.stages![1]!.start) / 2;
    assert.ok(Math.abs(freq(mid) - 275) < 1e-6, `${freq(mid)}`);
    assert.equal(freq(p.schedule(0).duration), 440);
  });

  void test("a node shakes while a note sounds and pulses it", () => {
    const p = play({
      script: [
        {
          add: {
            id: "bell",
            use: "Box",
            props: { label: "bell" },
            place: { center: [0, 0] },
          },
        },
        { say: "Strike the bell, and it rings." },
        { play: { notes: ["C5"], pulse: "bell" }, at: "strike" },
        { shake: "bell", at: "strike" },
      ],
    });
    const { start } = span(p, 3);
    const rest = markCenter(p.end(0).marks.find((m) => m.key === "bell/box")!);
    const f = p.frame(0, start + 0.08, "alone");
    assert.deepEqual(f.notes, ["C5"]);
    const now = markCenter(f.marks.find((m) => m.key === "bell/box")!);
    assert.ok(Math.hypot(now[0]! - rest[0]!, now[1]! - rest[1]!) > 0.005);
  });

  void test("a node rides a path by a derived param, which reads its source", () => {
    const f = evaluateScene(
      {
        name: "t",
        params: { u: { value: 2 }, s: { $: "u / 4" } },
        camera: {},
        nodes: [
          { id: "toilet", use: "Toilet", place: { origin: [1, 1] } },
          {
            id: "brush",
            use: "Dot",
            place: { along: "toilet.groove", param: "s" },
          },
        ],
      },
      library,
      shaper,
    );
    const c = nodeCenter(f, "brush");
    assert.ok(Math.hypot(c[0]! - 1, c[1]! - 1) < 1e-6, c.join());
    // Animating u moves the brush, so the viewer knows u is read.
    assert.ok(f.paramsRead.has("u"));
  });

  void test("a haloed letter's halo rolls with it, behind the same window", () => {
    const p = play(
      {
        script: [
          {
            add: {
              id: "count",
              use: "Text",
              props: { text: "$05", halo: true },
              place: { center: [0, 0] },
            },
          },
        ],
      },
      {
        script: [
          { say: "It becomes eight." },
          { set: "count", props: { text: "$08" }, style: "roll", at: "eight" },
        ],
      },
    );
    const { start, end } = p.schedule(1).changes[0]!;
    const mid = p.frame(1, (start + end) / 2, "alone");
    for (const g of ["5", "8"]) {
      const letter = mid.marks.find(
        (m) => m.node === "count" && m.glyph === g,
      )!;
      const halo = mid.marks.find(
        (m) => m.halo === true && m.key === `${letter.key}~halo`,
      );
      assert.ok(halo !== undefined, `no halo for ${g}`);
      assert.deepEqual(halo.matrix, letter.matrix);
      assert.equal(halo.clip?.at(-1)?.key, letter.clip?.at(-1)?.key);
    }
  });
});
