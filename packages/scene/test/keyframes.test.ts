import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { keyframes } from "../src/keyframes.ts";
import {
  STANDARD_COMPONENTS,
  VIZMODE_MODULE,
  circle,
  group,
  rect,
} from "../src/std.ts";

const shaper = await testShaper();

function near(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("keyframes", () => {
  const poses = {
    0: { skull: { at: [1, 0], rotate: 0 }, fur: { opacity: 1 } },
    1: { fur: { opacity: 0.2 } },
    2: { skull: { at: [3, 2], rotate: 90 }, fur: { opacity: 0.8 } },
  };

  void test("holds each pose at its value and before the first or past the last", () => {
    assert.deepEqual(keyframes(poses, 0), {
      skull: { at: [1, 0], rotate: 0 },
      fur: { opacity: 1 },
    });
    assert.deepEqual(keyframes(poses, -3), keyframes(poses, 0));
    assert.deepEqual(keyframes(poses, 2).skull, { at: [3, 2], rotate: 90 });
    assert.deepEqual(keyframes(poses, 9), keyframes(poses, 2));
    near(keyframes(poses, 1).fur.opacity, 0.2);
  });

  void test("blends between neighbors, a value a pose leaves out spanning the poses that give it", () => {
    const mid = keyframes(poses, 1, { ease: "linear" });
    // The skull is given at 0 and 2 only, so at 1 it is halfway.
    near(mid.skull.at[0]!, 2);
    near(mid.skull.at[1]!, 1);
    near(mid.skull.rotate, 45);
    const quarter = keyframes(poses, 0.5, { ease: "linear" });
    near(quarter.fur.opacity, 0.6);
  });

  void test("eases each stretch smoothly unless told otherwise, settling on each pose", () => {
    const smooth = keyframes({ 0: { x: 0 }, 1: { x: 1 } }, 0.1).x;
    assert.ok(smooth < 0.05, `smooth starts slowly: ${smooth}`);
    near(keyframes({ 0: { x: 0 }, 1: { x: 1 } }, 0.5).x, 0.5);
    near(
      keyframes({ 0: { x: 0 }, 1: { x: 1 } }, 0.1, { ease: "linear" }).x,
      0.1,
    );
  });

  void test("blends colors in Oklab and holds words until the next keyframe", () => {
    const c = keyframes(
      { 0: { fill: "#000000" }, 1: { fill: "#ffffff" } },
      0.5,
    );
    assert.match(c.fill, /^#[0-9a-f]{6}$/);
    assert.notEqual(c.fill, "#000000");
    assert.notEqual(c.fill, "#ffffff");
    const w = keyframes({ 0: { cap: "round" }, 1: { cap: "butt" } }, 0.99);
    assert.equal(w.cap, "round");
    assert.equal(
      keyframes({ 0: { cap: "round" }, 1: { cap: "butt" } }, 1).cap,
      "butt",
    );
  });

  void test("sorts frames keyed out of order, fractions included", () => {
    const k = keyframes({ 2: { x: 4 }, 0.5: { x: 1 } }, 1.25, {
      ease: "linear",
    });
    near(k.x, 2.5);
  });

  void test("says what is wrong with frames, naming the value", () => {
    assert.throws(
      () =>
        keyframes(
          { 0: { skull: { at: [0, 0] } }, 1: { skull: { at: [1, 1, 1] } } },
          0.5,
        ),
      /keyframes: "skull\.at" has 2 numbers at 0 but 3 at 1/,
    );
    assert.throws(
      () => keyframes({ 0: { x: 1 }, 1: { x: "wide" } }, 0.5),
      /keyframes: "x" is 1 at 0 but "wide" at 1; a number blends only with a number/,
    );
    assert.throws(() => keyframes({}, 0), /frames is empty/);
    assert.throws(
      () => keyframes({ 0: { x: 1 } }, Number.NaN),
      /a number, such as p\.stage/,
    );
    assert.throws(
      () => keyframes({ 0: { x: 1 } }, 0, { ease: "bouncy" as "smooth" }),
      /ease is "smooth", "linear", "in", "out" or "snap"/,
    );
  });

  void test("is what component code imports from vizmode", () => {
    assert.equal(VIZMODE_MODULE.keyframes, keyframes);
  });
});

function kitParts() {
  return [
    rect(1, 0.4, { key: "a", at: [0.3, 0.6], rotate: 30, fill: "blue" }),
    circle(0.3, { key: "b", at: [-0.4, 0.5], fill: "red" }),
    rect(0.5, 1.2, { key: "c", at: [0.2, -0.3], fill: "green" }),
    group({ key: "d", at: [-0.5, -0.4], rotate: -60 }, [
      rect(0.8, 0.2, { key: "bar", fill: "yellow" }),
    ]),
  ];
}

/** Four parts of different sizes, assembled in a cluster, taken apart by `t`. */
const Kit = component({
  props: z.object({
    t: z.number().default(0),
    columns: z.number().optional(),
    at: z.tuple([z.number(), z.number()]).optional(),
    rows: z.array(z.array(z.string())).optional(),
  }),
  render: (p) => [
    rect(4, 3, { key: "ground", fill: "gray-dark", stroke: null }),
    group(
      {
        key: "parts",
        explode: {
          t: p.t,
          gap: 0.5,
          ...(p.columns === undefined ? {} : { columns: p.columns }),
          ...(p.at === undefined ? {} : { at: p.at }),
          ...(p.rows === undefined ? {} : { rows: p.rows }),
        },
      },
      kitParts(),
    ),
  ],
});

/** The same parts, never taken apart. */
const Assembled = component({
  props: z.object({}),
  render: () => [
    rect(4, 3, { key: "ground", fill: "gray-dark", stroke: null }),
    group({ key: "parts" }, kitParts()),
  ],
});

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Kit", Kit],
  ["Assembled", Assembled],
]);

function run(props: Record<string, unknown>): Frame {
  const node: SceneNode = { id: "k", use: "Kit", props };
  const s: Scene = { name: "test", nodes: [node], params: {}, camera: {} };
  return evaluateScene(s, library, shaper);
}

function partBox(f: Frame, key: string): Box {
  return f.marks
    .filter((m: Mark) => m.key.startsWith(`k/parts/${key}`))
    .map(markBox)
    .reduce((a, b) => ({
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1),
    }));
}

function overlap(a: Box, b: Box): boolean {
  return (
    a.x0 < b.x1 - 1e-9 &&
    b.x0 < a.x1 - 1e-9 &&
    a.y0 < b.y1 - 1e-9 &&
    b.y0 < a.y1 - 1e-9
  );
}

void suite("an exploded group", () => {
  void test("draws its parts where they sit at 0, keys and all", () => {
    const at0 = run({ t: 0 });
    const plain = evaluateScene(
      {
        name: "test",
        nodes: [{ id: "k", use: "Assembled" }],
        params: {},
        camera: {},
      },
      library,
      shaper,
    );
    assert.deepEqual(
      at0.marks.map((m) => [m.key, m.matrix]),
      plain.marks.map((m) => [m.key, m.matrix]),
    );
  });

  void test("lays each part flat in a cell of its own at 1, none overlapping", () => {
    const f = run({ t: 1 });
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const keys = ["a", "b", "c", "d"];
    const boxes = keys.map((k) => partBox(f, k));
    for (let i = 0; i < keys.length; i++) {
      for (let j = 0; j < i; j++) {
        assert.ok(
          !overlap(boxes[i]!, boxes[j]!),
          `${keys[i]} overlaps ${keys[j]}`,
        );
      }
    }
    // Flat: the turned bar lies level, as long as it is wide.
    const d = boxes[3]!;
    near(d.x1 - d.x0, 0.8, 1e-6);
    near(d.y1 - d.y0, 0.2, 1e-6);
    // The marks keep the keys they had assembled.
    assert.ok(f.marks.some((m) => m.key === "k/parts/d/bar"));
  });

  void test("gives the top row to the parts that sit highest, each row left to right", () => {
    const f = run({ t: 1, columns: 2 });
    const mid = (k: string) => {
      const b = partBox(f, k);
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
    };
    // a and b sit highest; b is left of a.
    near(mid("a")[1], mid("b")[1], 1e-6);
    assert.ok(mid("b")[0] < mid("a")[0]);
    assert.ok(mid("a")[1] > mid("c")[1]);
    assert.ok(mid("d")[0] < mid("c")[0]);
  });

  void test("takes the rows the author names, top first, and the rest after them", () => {
    const f = run({ t: 1, rows: [["d", "a"], ["c"]] });
    const mid = (k: string) => {
      const b = partBox(f, k);
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
    };
    near(mid("d")[1], mid("a")[1], 1e-6);
    assert.ok(mid("d")[0] < mid("a")[0]);
    assert.ok(mid("c")[1] < mid("a")[1]);
    assert.ok(mid("b")[1] < mid("c")[1], "a part no row names comes after");
    // A named row is packed on its own and centered over the others.
    near((partBox(f, "d").x0 + partBox(f, "a").x1) / 2, mid("c")[0], 1e-6);
  });

  void test("centers the grid on the assembly, or at the point given", () => {
    const f = run({ t: 1, at: [5, 1] });
    const all = ["a", "b", "c", "d"].map((k) => partBox(f, k));
    const x0 = Math.min(...all.map((b) => b.x0));
    const x1 = Math.max(...all.map((b) => b.x1));
    const y0 = Math.min(...all.map((b) => b.y0));
    const y1 = Math.max(...all.map((b) => b.y1));
    // The cells are centered there; a part narrower than its column
    // sits in the middle of its cell, so the ink is centered only to
    // within that slack across, and exactly up and down here.
    near((x0 + x1) / 2, 5, 0.1);
    near((y0 + y1) / 2, 1, 1e-6);
  });

  void test("moves each part partway, turning as it goes", () => {
    const half = run({ t: 0.5 });
    const whole = run({ t: 1 });
    const start = run({ t: 0 });
    const c = (f: Frame) => {
      const b = partBox(f, "c");
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    near(c(half)[0]!, (c(start)[0]! + c(whole)[0]!) / 2, 1e-6);
    near(c(half)[1]!, (c(start)[1]! + c(whole)[1]!) / 2, 1e-6);
  });

  void test("says what is wrong with its spec, naming the group", () => {
    const Bad = component({
      props: z.object({}),
      render: () =>
        group({ key: "bones", explode: { t: 1, rows: [["skull"]] } }, [
          circle(0.2, { key: "jaw" }),
        ]),
    });
    const f = evaluateScene(
      {
        name: "test",
        nodes: [{ id: "b", use: "Bad" }],
        params: {},
        camera: {},
      },
      new Map([...library, ["Bad", Bad]]),
      shaper,
    );
    const message = f.issues.map(formatIssue).join("\n");
    assert.match(
      message,
      /group "bones": explode "rows" names "skull", which the group does not hold; its parts are "jaw"/,
    );
  });
});
