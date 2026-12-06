import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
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
    const dot = mid.marks.find((m) => m.key.startsWith("plot/points/point-a/"));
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
