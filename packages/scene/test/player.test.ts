import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import type { Mark } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player, SCENE_TRANSITION } from "../src/player.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { transformBox } from "../src/geometry.ts";

const shaper = await testShaper();

function center(m: Mark): [number, number] {
  const b = transformBox(m.matrix, pathBounds(m.path));
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function mark(f: { marks: readonly Mark[] }, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

function player(): Player {
  const p = new Player(shaper);
  p.push({
    id: "b1",
    library: STANDARD_COMPONENTS,
    beat: {
      params: { x: { value: -2 } },
      script: [
        {
          add: {
            id: "dot",
            use: "Dot",
            props: { at: { $: "[x, x * x / 4]" } },
          },
        },
        {
          add: {
            id: "eq",
            use: "Math",
            props: { tex: "a + b" },
            place: { at: "top" },
          },
        },
      ],
    },
  });
  p.push({
    id: "b2",
    library: STANDARD_COMPONENTS,
    beat: {
      script: [
        { say: "The dot slides along its parabola as x grows." },
        { animate: "x", to: 2 },
        { say: "And the sum becomes a difference." },
        { set: "eq", props: { tex: "a - b" } },
      ],
    },
  });
  p.push({
    id: "b3",
    library: STANDARD_COMPONENTS,
    beat: {
      scene: { name: "second", carry: ["eq"] },
      script: [
        { say: "A new scene keeps the equation." },
        { add: { id: "t", use: "Text", props: { text: "new" } } },
      ],
    },
  });
  return p;
}

void suite("player", () => {
  void test("moves what reads an animated param through every value between", () => {
    const p = player();
    const line = p.schedule(1).lines[0]!;
    const mid = p.frame(1, (line.start + line.end) / 2, "alone");
    const [x, y] = center(mark(mid, "dot/dot"));
    // Mid-way through, the dot is between the ends and still on y = x²/4.
    assert.ok(x > -2 && x < 2, `x = ${x}`);
    assert.ok(
      Math.abs(y - (x * x) / 4) < 1e-6,
      `(${x}, ${y}) is off the parabola`,
    );
  });

  void test("moves what reads a derived param, and a computed place, as a param it reads animates", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { day: { value: 0 }, g: { $: "day * 2" } },
        script: [
          { say: "The sprout grows as the days pass." },
          { add: { id: "sprout", use: "Dot", props: { at: { $: "[g, 0]" } } } },
          {
            add: { id: "tag", use: "Dot", place: { origin: { $: "[0, g]" } } },
          },
          { animate: "day", to: 2 },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    const mid = p.frame(0, (line.start + line.end) / 2, "alone");
    const [x] = center(mark(mid, "sprout/dot"));
    const [, y] = center(mark(mid, "tag/dot"));
    assert.ok(x > 0.2 && x < 3.8, `x = ${x}`);
    assert.ok(Math.abs(x - y) < 1e-6, `the two follow one g: ${x} and ${y}`);
    const end = p.end(0);
    assert.ok(Math.abs(center(mark(end, "sprout/dot"))[0] - 4) < 1e-6);
  });

  void test("morphs a changed formula, keeping the glyphs it shares", () => {
    const p = player();
    const change = p.schedule(1).changes[1]!;
    const before = p.frame(1, change.start - 0.01, "alone");
    const mid = p.frame(1, (change.start + change.end) / 2, "alone");
    const after = p.frame(1, change.end + 0.01, "alone");
    const keys = (f: { marks: readonly Mark[] }) =>
      f.marks.filter((m) => m.node === "eq").map((m) => m.key);
    assert.ok(keys(before).includes("eq/tex/u2b"), "plus before");
    assert.ok(keys(after).includes("eq/tex/u2212"), "minus after");
    // Mid-change, both signs are on screen, one going and one coming,
    // while a and b stay put.
    assert.ok(
      keys(mid).includes("eq/tex/u2b") && keys(mid).includes("eq/tex/u2212"),
    );
    assert.deepEqual(
      center(mark(mid, "eq/tex/u1d44e")),
      center(mark(after, "eq/tex/u1d44e")),
    );
  });

  void test("starts a chapter where the chapter before it ended", () => {
    const p = player();
    const endOfFirst = p.end(0);
    const startOfSecond = p.frame(1, 0, "alone");
    assert.deepEqual(
      center(mark(endOfFirst, "dot/dot")),
      center(mark(startOfSecond, "dot/dot")),
    );
  });

  void test("a replaced chapter folds every later chapter again from its new end", () => {
    const p = player();
    assert.deepEqual(center(mark(p.frame(1, 0, "alone"), "dot/dot")), [-2, 1]);
    const text = p.schedule(1).lines[0]!.text;
    const timing = {
      starts: Array.from({ length: text.length }, (_, i) => i * 0.05),
      duration: text.length * 0.05,
    };
    p.setTiming("b2", "l1", timing);
    p.setTiming("b3", "l1", timing);
    p.replace([
      {
        id: "b1",
        library: STANDARD_COMPONENTS,
        beat: {
          params: { x: { value: 0 } },
          script: [
            { add: { id: "dot", use: "Dot", props: { at: { $: "[x, 0]" } } } },
            {
              add: {
                id: "eq",
                use: "Math",
                props: { tex: "a + b" },
                place: { at: "top" },
              },
            },
          ],
        },
      },
      {
        id: "b3",
        library: STANDARD_COMPONENTS,
        beat: {
          script: [{ say: "Now only the dot." }, { remove: "eq" }],
        },
      },
    ]);
    assert.deepEqual(p.ids(), ["b1", "b2", "b3"]);
    // b2 is unchanged, but starts from where the new b1 ends, and keeps
    // the timing its narration had; b3's new lines have none yet.
    assert.deepEqual(center(mark(p.frame(1, 0, "alone"), "dot/dot")), [0, 0]);
    assert.equal(p.schedule(1).lines[0]!.spoken, true);
    assert.equal(p.schedule(2).lines[0]!.spoken, false);
    assert.equal(p.schedule(2).lines[0]!.text, "Now only the dot.");
    assert.ok(!p.end(2).marks.some((m) => m.node === "eq"));
    assert.throws(
      () =>
        p.replace([
          { id: "b9", library: STANDARD_COMPONENTS, beat: { script: [] } },
        ]),
      /no chapter b9/,
    );
  });

  void test("finds when a word of a chapter's narration comes", () => {
    const p = player();
    assert.equal(p.moment(1, "start"), 0);
    assert.equal(p.moment(1, "end"), p.schedule(1).duration);
    const [first, second] = p.schedule(1).lines;
    assert.equal(p.moment(1, "parabola"), first!.words[5]);
    assert.equal(p.moment(1, "l2:sum"), second!.words[2]);
    assert.equal(p.moment(1, "the#2"), second!.words[1]);
    assert.throws(() => p.moment(1, "ellipse"), /parabola/);
  });

  void test("pop takes the last chapter away", () => {
    const p = player();
    p.pop();
    assert.deepEqual(p.ids(), ["b1", "b2"]);
    assert.equal(p.length, 2);
  });

  void test("plays a scene cut only in sequence, carrying nodes across", () => {
    const p = player();
    assert.equal(
      p.duration(2, "sequence") - p.duration(2, "alone"),
      SCENE_TRANSITION,
    );
    const cut = p.frame(2, SCENE_TRANSITION * 0.5, "sequence");
    assert.ok(
      cut.marks.some((m) => m.node === "dot"),
      "the old scene is still leaving",
    );
    assert.ok(
      cut.marks.some((m) => m.node === "eq"),
      "the carried equation stays",
    );
    const alone = p.frame(2, 0, "alone");
    assert.ok(
      !alone.marks.some((m) => m.node === "dot"),
      "played alone, the new scene starts clean",
    );
  });

  void test("a node carried back from an earlier scene comes in with the cut and keeps its identity", () => {
    const p = new Player(shaper);
    const push = (id: string, beat: Beat) =>
      p.push({ id, library: STANDARD_COMPONENTS, beat });
    push("b1", {
      script: [
        { say: "An hourglass." },
        { add: { id: "glass", use: "Box", props: { label: "glass" } } },
      ],
    });
    push("b2", {
      scene: { name: "abstract" },
      script: [
        { say: "An abstract." },
        { add: { id: "abs", use: "Text", props: { text: "abstract" } } },
      ],
    });
    push("b3", {
      scene: { name: "both", carry: ["abs", "glass"] },
      script: [
        { say: "The hourglass in miniature." },
        { set: "glass", props: { color: "teal" }, over: "line" },
      ],
    });
    const opacity = (u: number) =>
      p
        .frame(2, u * SCENE_TRANSITION, "sequence")
        .marks.filter((m) => m.node === "glass")
        .reduce((most, m) => Math.max(most, m.opacity), 0);
    assert.equal(opacity(0), 0, "not on screen as the cut begins");
    assert.ok(opacity(0.6) > 0 && opacity(0.6) < 1, "coming in");
    assert.equal(opacity(1), 1);
    // The abstract, on screen before, stays through the cut.
    const mid = p.frame(2, SCENE_TRANSITION * 0.1, "sequence");
    assert.ok(mid.marks.some((m) => m.node === "abs" && m.opacity === 1));
    // Its keys are its own, so its change in the new scene morphs.
    const end = p.end(2);
    const keys = (f: { marks: readonly Mark[] }) =>
      f.marks
        .filter((m) => m.node === "glass")
        .map((m) => m.key)
        .sort();
    assert.deepEqual(keys(end), keys(p.end(0)));
  });

  void test("a carried node set at a new scene's opening takes its place under the cut, not on a journey after it", () => {
    const p = new Player(shaper);
    const push = (id: string, beat: Beat) =>
      p.push({ id, library: STANDARD_COMPONENTS, beat });
    push("b1", {
      script: [
        {
          add: {
            id: "panel",
            use: "Box",
            props: { label: "panel", width: 4, height: 1.4 },
            place: { at: "left", margin: 0.6 },
          },
        },
        { say: "A panel on the left." },
      ],
    });
    push("b2", {
      scene: { name: "two", carry: ["panel"] },
      script: [
        {
          add: {
            id: "body",
            use: "Box",
            props: { label: "body", width: 6, height: 2 },
            place: { at: "center" },
          },
        },
        // Placed against a node the opening adds, which is not done yet.
        {
          set: "panel",
          props: { width: 9, height: 1 },
          place: { beside: "body", side: "above", gap: 0.8 },
        },
        { say: "In the new scene, the panel heads the page." },
        { set: "panel", props: { height: 1.6 } },
      ],
    });
    const cues = p.schedule(1).changes.map((s) => s.cue);
    assert.equal(cues[1]!.cut, true, "the opening's set is done under the cut");
    assert.equal(cues[2]!.cut, undefined, "a set after a line is not");
    const box = (t: number) => {
      const m = p
        .frame(1, t, "sequence")
        .marks.find((m) => m.node === "panel" && m.key === "panel/box");
      assert.ok(m !== undefined);
      return transformBox(m.matrix, pathBounds(m.path));
    };
    const settledAt = box(SCENE_TRANSITION + p.schedule(1).changes[1]!.end);
    // From the moment the cut is over it stands where the opening sets it,
    // through the steps before the first line, rather than travel there.
    for (const t of [0, 0.1, 0.3, 0.6]) {
      const b = box(SCENE_TRANSITION + t);
      assert.ok(
        Math.abs(b.y1 - settledAt.y1) < 1e-6 &&
          Math.abs(b.x0 - settledAt.x0) < 1e-6,
        `at ${t} s into the scene, the panel's top left is ${b.x0},${b.y1}, not ${settledAt.x0},${settledAt.y1}`,
      );
    }
    // Played alone, the scene opens with it there.
    const alone = p
      .frame(1, 0.05, "alone")
      .marks.find((m) => m.key === "panel/box")!;
    assert.ok(
      Math.abs(
        transformBox(alone.matrix, pathBounds(alone.path)).y1 - settledAt.y1,
      ) < 1e-6,
    );
  });

  void test("a node pinned to the top edge keeps that edge as it travels and grows", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            add: {
              id: "panel",
              use: "Box",
              props: { label: "panel", width: 4, height: 1 },
              place: { at: "top", margin: 0.4 },
            },
          },
          { say: "The panel takes the whole top of the page as it grows." },
          {
            set: "panel",
            props: { width: 14, height: 4 },
            place: { at: "top", margin: 0.3 },
            over: "line",
          },
        ],
      },
    });
    const change = p.schedule(0).changes[1]!;
    for (const u of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const m = p
        .frame(0, change.start + u * (change.end - change.start), "alone")
        .marks.find((m) => m.key === "panel/box")!;
      const top = transformBox(m.matrix, pathBounds(m.path)).y1;
      // From 0.4 below the frame's top edge, at 4.5, to 0.3 below it.
      assert.ok(
        top <= 4.2 + 1e-6 && top >= 4.1 - 1e-6,
        `${u} of the way, its top is at ${top.toFixed(3)}, off the line it is pinned to`,
      );
    }
  });

  void test("a node whose props cannot blend still sets out from its center as it travels and changes", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            add: {
              id: "t",
              use: "Text",
              props: { text: "short", size: 0.4 },
              place: { at: "left", margin: 1 },
            },
          },
          { say: "The words change as they move across the frame." },
          {
            set: "t",
            props: { text: "a much longer line of words", size: 0.5 },
            place: { at: "top", margin: 1 },
            over: "line",
          },
        ],
      },
    });
    const change = p.schedule(0).changes[1]!;
    const mid = (t: number) => {
      const ms = p.frame(0, t, "alone").marks.filter((m) => m.node === "t");
      const bs = ms.map((m) => transformBox(m.matrix, pathBounds(m.path)));
      return [
        (Math.min(...bs.map((b) => b.x0)) + Math.max(...bs.map((b) => b.x1))) /
          2,
        (Math.min(...bs.map((b) => b.y0)) + Math.max(...bs.map((b) => b.y1))) /
          2,
      ];
    };
    const was = mid(change.start - 0.01);
    const set = mid(change.start + 0.001);
    assert.ok(
      Math.hypot(set[0]! - was[0]!, set[1]! - was[1]!) < 0.2,
      `it jumps from ${was.join(", ")} to ${set.join(", ")}`,
    );
  });

  void test("keeps a line's caption through its rest, and no other's past its end (#219)", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [{ say: "Drag it and see.", rest: true }, { say: "There." }],
      },
    });
    const [rests, next] = p.schedule(0).lines;
    const quiet = (rests!.end + next!.start) / 2;
    assert.ok(next!.start - rests!.end > 2, "a rest lies between");
    assert.deepEqual(p.frame(0, quiet, "alone").caption, {
      line: "l1",
      text: "Drag it and see.",
      word: 3,
    });
    assert.equal(p.frame(0, next!.end + 0.05, "alone").caption, null);
  });

  void test("captions the line being spoken and its current word", () => {
    const p = player();
    const line = p.schedule(1).lines[0]!;
    const f = p.frame(1, line.words[2]! + 0.01, "alone");
    assert.deepEqual(f.caption, { line: "l1", text: line.text, word: 2 });
  });

  void test("fades in a piece that appears inside a component as its props blend", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [{ add: { id: "plot", use: "Plot", props: { f: "x^2" } } }],
      },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "A point on the curve." },
          {
            set: "plot",
            props: { points: { a: { x: 1, y: 1 } } },
            over: "line",
          },
        ],
      },
    });
    const change = p.schedule(1).changes[0]!;
    const mid = p.frame(1, (change.start + change.end) / 2, "alone");
    const dot = mid.marks.find((m) => m.key.startsWith("plot/points/a/"));
    assert.ok(dot !== undefined, "the new point is drawn mid-change");
    assert.ok(
      dot.opacity < 1,
      `and is still arriving (opacity ${dot.opacity})`,
    );
  });

  void test("a pulse swells a node while it runs, and a flow sends a packet along connectors", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            add: {
              id: "a",
              use: "Box",
              props: { label: "a" },
              place: { center: [-3, 0] },
            },
          },
          {
            add: {
              id: "b",
              use: "Box",
              props: { label: "b" },
              place: { center: [3, 0] },
            },
          },
          {
            add: { id: "ab", use: "Connector", props: { from: "a", to: "b" } },
          },
          { say: "A request goes from a to b, and b is the one that matters." },
          { flow: "ab", at: "request", over: "b" },
          { pulse: "b", at: "matters" },
        ],
      },
    });
    const [flow, pulse] = p.schedule(0).changes.slice(-2);
    const mid = (c: { start: number; end: number }) => (c.start + c.end) / 2;
    const during = p.frame(0, mid(flow!), "alone");
    const packet = during.marks.find((m) => m.key.includes("/flow"));
    assert.ok(packet !== undefined, "the packet is drawn mid-flow");
    const box = (f: typeof during, id: string) => {
      const bs = f.marks
        .filter((m) => m.node === id)
        .map((m) => transformBox(m.matrix, pathBounds(m.path)));
      return (
        Math.max(...bs.map((x) => x.x1)) - Math.min(...bs.map((x) => x.x0))
      );
    };
    const after = p.end(0);
    assert.ok(
      !after.marks.some((m) => m.key.includes("/flow")),
      "and gone after",
    );
    assert.ok(
      box(p.frame(0, mid(pulse!), "alone"), "b") > box(after, "b") * 1.05,
      "b swells mid-pulse",
    );
  });
});

void suite("a lost packet", () => {
  function lostFlow(lost: unknown): Player {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            add: {
              id: "a",
              use: "Box",
              props: { label: "a" },
              place: { center: [-3, 0] },
            },
          },
          {
            add: {
              id: "b",
              use: "Box",
              props: { label: "b" },
              place: { center: [3, 0] },
            },
          },
          {
            add: { id: "ab", use: "Connector", props: { from: "a", to: "b" } },
          },
          { say: "A request leaves for b and never gets there at all." },
          { flow: "ab", lost, at: "request", over: "line" } as never,
        ],
      },
    });
    return p;
  }

  void test("stops where it is lost and fades there, and is gone by the end", () => {
    const p = lostFlow(0.5);
    const flow = p.schedule(0).changes.at(-1)!;
    const at = (share: number) => {
      const f = p.frame(
        0,
        flow.start + share * (flow.end - flow.start),
        "alone",
      );
      return f.marks.find((m) => m.key.endsWith("/core"));
    };
    const early = at(0.2)!;
    const lost = at(0.75)!;
    const later = at(0.92)!;
    assert.ok(center(early)[0] < center(lost)[0] - 0.5, "it travels first");
    assert.deepEqual(
      center(lost),
      center(later),
      "then stays where it was lost",
    );
    assert.ok(
      later.opacity < lost.opacity && lost.opacity < 1,
      `${lost.opacity} ${later.opacity}`,
    );
    assert.ok(
      !p.end(0).marks.some((m) => m.key.includes("/flow")),
      "and is gone after",
    );
  });

  void test("a share outside 0 to 1 is refused, saying what it takes", () => {
    const beat = {
      script: [
        { add: { id: "a", use: "Box", props: { label: "a" } } },
        {
          add: {
            id: "b",
            use: "Box",
            props: { label: "b" },
            place: { center: [3, 0] },
          },
        },
        { add: { id: "ab", use: "Connector", props: { from: "a", to: "b" } } },
        { say: "A request leaves." },
        { flow: "ab", lost: 1.5, at: "request" },
      ],
    } as never;
    let said: string;
    try {
      said = foldBeat(EMPTY_SCENE, beat)
        .issues.map((i) => i.message)
        .join("; ");
    } catch (e) {
      said = String(e);
    }
    assert.match(
      said,
      /"lost" is 1.5; give the share of the way the packet gets before it is lost, between 0 and 1/,
    );
  });
});

void suite("clocks", () => {
  const moon = {
    add: {
      id: "moon",
      use: "Dot",
      props: { at: { $: "[2 * cos(t), 2 * sin(t)]" } },
    },
  };
  const near = (a: [number, number], b: [number, number]) =>
    assert.ok(
      Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6,
      `[${a.join(", ")}] is not [${b.join(", ")}]`,
    );
  const orbit = (t: number): [number, number] => [
    2 * Math.cos(t),
    2 * Math.sin(t),
  ];

  void test("a clock counts the chapter's time from its value", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { t: { value: 1, clock: true } },
        script: [{ say: "The moon keeps going round." }, moon],
      },
    });
    // After the moon has arrived, so only the clock moves it.
    const settled = p.schedule(0).changes[0]!.end;
    const a = settled + 0.1;
    const b = settled + 0.6;
    near(center(mark(p.frame(0, a, "alone"), "moon/dot")), orbit(1 + a));
    near(center(mark(p.frame(0, b, "alone"), "moon/dot")), orbit(1 + b));
    assert.equal(p.clocks(0, b).t, 1 + b);
    // A view holding the end keeps the clock running past it.
    const duration = p.schedule(0).duration;
    near(center(mark(p.end(0), "moon/dot")), orbit(1 + duration));
    near(
      center(mark(p.end(0, undefined, new Map([[0, 3]])), "moon/dot")),
      orbit(1 + duration + 3),
    );
    // Nothing the user does sets a clock.
    near(
      center(mark(p.frame(0, b, "alone", { t: 0 }), "moon/dot")),
      orbit(1 + b),
    );
  });

  void test("a clock carries on through later chapters until declared again", () => {
    const p = new Player(shaper);
    const chapter = (id: string, beat: Beat) =>
      p.push({ id, library: STANDARD_COMPONENTS, beat });
    chapter("b1", {
      params: { t: { value: 0, clock: true } },
      script: [{ say: "The moon goes round." }, moon],
    });
    chapter("b2", { script: [{ say: "And round again." }] });
    chapter("b3", {
      params: { t: { value: 0, clock: true } },
      script: [{ say: "Declared again, it starts over." }],
    });
    chapter("b4", {
      scene: { name: "far", carry: ["moon"] },
      script: [{ say: "A new scene keeps it going." }],
    });
    const d = [0, 1, 2].map((i) => p.schedule(i).duration);
    assert.equal(p.clocks(1, 0.5).t, d[0]! + 0.5);
    assert.equal(p.clocks(2, 0.5).t, 0.5);
    assert.equal(p.clocks(3, 0.5).t, d[2]! + 0.5);
    // Time a viewer held an end counts, but only for a clock running
    // then: b3's clock started after b1 and b2 were held.
    const holds = new Map([
      [0, 4],
      [1, 5],
      [2, 6],
    ]);
    assert.equal(p.clocks(1, 0.5, holds).t, d[0]! + 4 + 0.5);
    assert.equal(p.clocks(2, 0.5, holds).t, 0.5);
    assert.equal(p.clocks(3, 0.5, holds).t, d[2]! + 6 + 0.5);
    // A scene cut stands the clock still: the moon rests where the
    // chapter before left it, all through the cut.
    const left = center(mark(p.end(2), "moon/dot"));
    for (const u of [0.1, 0.5, 0.9]) {
      near(
        center(mark(p.frame(3, u * SCENE_TRANSITION, "sequence"), "moon/dot")),
        left,
      );
    }
  });

  void test("an arrowhead rides the tip of its line as the line draws on", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            say: "An arrow draws on from left to right across the whole line.",
          },
          {
            add: {
              id: "a",
              use: "Arrow",
              props: { from: [-4, 0], to: [4, 0] },
            },
            at: "arrow",
            over: "line",
          },
        ],
      },
    });
    const change = p.schedule(0).changes[0]!;
    const mid = p.frame(
      0,
      change.start + (change.end - change.start) * 0.35,
      "alone",
    );
    const shaft = mid.marks.find((m) => m.key.endsWith("/shaft"))!;
    const head = mid.marks.find((m) => m.key.endsWith("/head"))!;
    const shaftEnd = transformBox(shaft.matrix, pathBounds(shaft.path)).x1;
    const headBox = transformBox(head.matrix, pathBounds(head.path));
    assert.ok(shaftEnd < 3, `the line is part drawn (to ${shaftEnd})`);
    assert.ok(
      Math.abs(headBox.x1 - shaftEnd) < 0.3,
      `the head sits at the line's tip (${headBox.x1} vs ${shaftEnd})`,
    );
    assert.equal(head.opacity, shaft.opacity, "and shows as fully as the line");
  });

  void test("a curve's end label arrives whole with the curve's drawn end", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "Her anxiety over one morning draws on across the line." },
          {
            add: {
              id: "plot",
              use: "Plot",
              props: {
                f: [{ f: "x", dash: [0.15, 0.1], label: "day one" }],
                x: [0, 6],
                y: [0, 6],
              },
            },
            at: "anxiety",
            over: "line",
            style: "draw",
          },
        ],
      },
    });
    const change = p.schedule(0).changes[0]!;
    const at = (share: number) =>
      p.frame(0, change.start + (change.end - change.start) * share, "alone");
    const done = at(1);
    const whole = done.marks.filter((m) => m.key.includes("/f0-label/"));
    assert.ok(whole.length > 0);
    // Half drawn, the label is not yet at the end it waits for.
    const half = at(0.35);
    assert.ok(mark(half, "plot/f0").path.length > 0, "the curve is drawing");
    assert.deepEqual(
      half.marks.filter((m) => m.key.includes("/f0-label/")),
      [],
    );
    // As the curve's drawing reaches its end, the label shows whole
    // glyphs, never half-traced outlines.
    const ending = at(0.68);
    const glyphs = ending.marks.filter((m) => m.key.includes("/f0-label/"));
    assert.equal(glyphs.length, whole.length);
    for (const g of glyphs) {
      const final = whole.find((w) => w.key === g.key)!;
      assert.equal(g.path, final.path);
      assert.ok(g.opacity > 0 && g.opacity <= final.opacity);
    }
  });

  void test("a text rewritten crossfades; a text edited a little morphs", () => {
    const mid = (from: string, to: string) => {
      const p = new Player(shaper);
      p.push({
        id: "b1",
        library: STANDARD_COMPONENTS,
        beat: {
          script: [
            { add: { id: "t", use: "Text", props: { text: from } } },
            { say: "Then the words change for good." },
            { set: "t", props: { text: to }, at: "change", over: "good" },
          ],
        },
      });
      const change = p.schedule(0).changes.at(-1)!;
      const at = (share: number) =>
        p.frame(0, change.start + (change.end - change.start) * share, "alone")
          .marks;
      return { before: at(0), during: at(0.5), after: at(1) };
    };
    const rewrite = mid("two triangles", "every frame redraws");
    // Every old letter fades where it was, every new one where it will
    // be: none slides through another's shape on the way.
    assert.equal(
      rewrite.during.length,
      rewrite.before.length + rewrite.after.length,
    );
    const shapes = new Set(
      [...rewrite.before, ...rewrite.after].map((m) => m.path),
    );
    assert.ok(rewrite.during.every((m) => shapes.has(m.path)));
    assert.ok(rewrite.during.every((m) => m.opacity > 0 && m.opacity < 1));
    // One letter of eleven: the rest stay put, matched letter by
    // letter, while the 2 gives way to the 3.
    const edit = mid("2 triangles", "3 triangles");
    assert.equal(edit.during.length, edit.after.length + 1);
    const kept = edit.after.filter((m) => m.glyph !== "3");
    assert.equal(kept.length, 9);
    for (const m of kept) {
      const now = edit.during.find((d) => d.key === m.key)!;
      const [x0, y0] = center(now);
      const [x1, y1] = center(m);
      assert.ok(Math.hypot(x1 - x0, y1 - y0) < 0.01, `${m.glyph} stays put`);
      assert.equal(now.opacity, 1);
    }
  });

  void test("a snap changes at once, on the word it starts at", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { k: { value: 0 } },
        script: [
          { add: { id: "d", use: "Dot", props: { at: [{ $: "k" }, 0] } } },
          { say: "Now it jumps, and stays there for the rest of the line." },
          { animate: "k", to: 3, at: "jumps", ease: "snap" },
        ],
      },
    });
    const change = p.schedule(0).changes.at(-1)!;
    const just = p.frame(0, change.start + 0.05, "alone");
    const box = transformBox(
      just.marks[0]!.matrix,
      pathBounds(just.marks[0]!.path),
    );
    assert.ok(
      Math.abs((box.x0 + box.x1) / 2 - 3) < 1e-6,
      "already at 3 just after its word",
    );
  });

  void test("a staggered list arrives item by item, laid out from the start", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "First the left box, and much later the right one." },
          {
            add: [
              { id: "a", use: "Box", props: { label: "a" } },
              { id: "b", use: "Box", props: { label: "b" } },
              { id: "row", use: "Row", props: { items: ["a", "b"] } },
            ],
            at: ["left", "right"],
            style: "fade",
          },
          { pulse: ["a", "b"], at: ["much", "right"] },
        ],
      },
    });
    const [add] = p.schedule(0).changes;
    const [first, second] = add!.items!;
    assert.deepEqual(first!.names, ["row", "a"]);
    const between = p.frame(0, (first!.end + second!.start) / 2, "alone");
    const box = (f: typeof between, node: string) =>
      f.marks.find((m) => m.node === node && m.key.endsWith("/box"));
    // The first is in, at its place in the row; the second not yet.
    const a = box(between, "a")!;
    assert.equal(a.opacity, 1);
    assert.equal(box(between, "b"), undefined);
    const end = p.end(0);
    assert.deepEqual(center(box(end, "a")!), center(a));
    // Half way through its own item, the second is half faded in.
    const half = p.frame(0, (second!.start + second!.end) / 2, "alone");
    const b = box(half, "b")!;
    assert.ok(b.opacity > 0.2 && b.opacity < 0.8, `opacity ${b.opacity}`);
    assert.deepEqual(center(b), center(box(end, "b")!));
  });

  void test("one Callouts node brings its labels in one per word", () => {
    const p = new Player(shaper);
    const label = (to: string) => ({ to, text: `the ${to}` });
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { add: { id: "ear", use: "Dot", props: { at: [-1, 1] } } },
          { add: { id: "eye", use: "Dot", props: { at: [1, 1] } } },
          { add: { id: "tail", use: "Dot", props: { at: [0, -1] } } },
          { say: "Watch the ears, then a long while later the eyes." },
          {
            add: {
              id: "parts",
              use: "Callouts",
              props: { labels: [label("ear"), label("eye")] },
            },
            at: ["ears", "eyes"],
            style: "fade",
          },
          { say: "And last of all, the tail." },
          {
            set: "parts",
            props: { labels: [label("ear"), label("eye"), label("tail")] },
            at: ["tail"],
            style: "fade",
          },
        ],
      },
    });
    // Three dots, then the two Callouts steps.
    const [add, set] = p.schedule(0).changes.slice(3);
    const [first, second] = add!.items!;
    assert.deepEqual(
      [first!.names, second!.names],
      [["parts.ear"], ["parts.eye"]],
    );
    const shown = (t: number, part: string) =>
      p
        .frame(0, t, "alone")
        .marks.filter((m) => m.key.startsWith(`parts/${part}/`))
        .reduce((most, m) => Math.max(most, m.opacity), 0);
    const between = (first!.end + second!.start) / 2;
    assert.equal(shown(between, "ear"), 1);
    assert.equal(shown(between, "eye"), 0);
    // A set brings in the labels it adds, on their words.
    assert.deepEqual(
      set!.items!.map((i) => i.names),
      [["parts.tail"]],
    );
    assert.equal(shown(set!.start - 0.01, "tail"), 0);
    assert.equal(shown(set!.end + 0.01, "tail"), 1);
  });

  void test("a node drawn from a formula follows its term through a morph", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            add: [
              {
                id: "eq",
                use: "Math",
                props: { tex: "y = \\cssId{ws}{w x}" },
              },
              { id: "br", use: "Brace", props: { to: "eq.ws" } },
            ],
          },
          { say: "Now add a bias in front of the weighted sum." },
          {
            set: "eq",
            props: { tex: "y = b + \\cssId{ws}{w x}" },
            at: "bias",
            over: "line",
          },
        ],
      },
    });
    const change = p.schedule(0).changes[1]!;
    const x = (t: number) =>
      center(mark(p.frame(0, t, "alone"), "br/brace"))[0];
    const before = x(change.start - 0.01);
    const mid = x((change.start + change.end) / 2);
    const after = x(change.end + 0.01);
    // The term moves right as the bias comes in, and the brace with it,
    // part of the way at the middle of the change, rather than at once.
    assert.ok(after - before > 0.2, `${before} -> ${after}`);
    assert.ok(
      mid > before + 0.05 && mid < after - 0.05,
      `${before} ${mid} ${after}`,
    );
  });
});

void suite("params that relax", () => {
  const relax = { to: 0, rate: 0.2 };
  const tank = {
    add: { id: "tank", use: "Dot", props: { at: { $: "[a, 0]" } } },
  } as const;
  const close = (a: number, b: number) =>
    assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

  void test("drains from its value at its rate, and stops at its resting value", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { a: { value: 1, min: 0, max: 1, relax } },
        script: [{ say: "Admiration leaks away, steadily." }, tank],
      },
    });
    close(p.levels(0, 0).a!, 1);
    close(p.levels(0, 2).a!, 0.6);
    // A frame draws it where it has drained to.
    const settled = p.schedule(0).changes[0]!.end;
    close(
      center(mark(p.frame(0, settled + 1, "alone"), "tank/dot"))[0],
      0.8 - 0.2 * settled,
    );
    // Drained dry, it rests at 0.
    close(p.levels(0, 30).a!, 0);
    // A still draws it as it stands then, with the clocks.
    close(p.timed(0, 3).a!, 0.4);
    // The user's value holds over it, as over any scripted value.
    close(center(mark(p.frame(0, 3, "alone", { a: 0.9 }), "tank/dot"))[0], 0.9);
  });

  void test("carries on across chapters, is lifted by an animate, and restarts when declared again", () => {
    const p = new Player(shaper);
    const chapter = (id: string, beat: Beat) =>
      p.push({ id, library: STANDARD_COMPONENTS, beat });
    chapter("b1", {
      params: { a: { value: 1, min: 0, max: 2, relax } },
      script: [{ say: "It leaks." }, tank],
    });
    chapter("b2", {
      script: [
        { say: "Then a compliment tops it up, all at once." },
        { animate: "a", to: 1.5, at: "compliment", over: "once" },
      ],
    });
    chapter("b3", {
      params: { a: { value: 2, min: 0, max: 2, relax } },
      script: [{ say: "Declared again, it starts over." }],
    });
    const d0 = p.schedule(0).duration;
    // b2 takes it up where b1 left it, a held end included.
    close(p.levels(1, 0).a!, Math.max(0, 1 - 0.2 * d0));
    close(
      p.levels(1, 0, new Map([[0, 1]])).a!,
      Math.max(0, 1 - 0.2 * (d0 + 1)),
    );
    // The animate lifts it from where it has drained to, and it drains
    // again from where the animate leaves it.
    const lift = p.schedule(1).changes[0]!;
    const before = p.levels(1, lift.start).a!;
    const mid = p.levels(1, (lift.start + lift.end) / 2).a!;
    assert.ok(mid > before && mid < 1.5, `${before} < ${mid} < 1.5`);
    close(p.levels(1, lift.end).a!, 1.5);
    close(p.levels(1, lift.end + 1).a!, 1.3);
    // A new declaration starts it from its new value.
    close(p.levels(2, 0).a!, 2);
  });
});
