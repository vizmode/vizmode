import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const STROKES = ["intake", "compression", "power", "exhaust"];

function dial(props: Record<string, unknown>): Frame {
  const node: SceneNode = {
    id: "engine",
    use: "Dial",
    props: { stages: STROKES, ...props },
  };
  const scene: Scene = { name: "t", nodes: [node], params: {}, camera: {} };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

/** How bright a stage's band is: the fill's mean channel. */
function brightness(f: Frame, stage: string): number {
  const fill = mark(f, `engine/${stage}/band`).fill!;
  return (fill[0] + fill[1] + fill[2]) / 3;
}

void suite("Dial", () => {
  void test("each stage is a part named by its label, and the hand's tip an anchor", () => {
    const f = dial({ value: 0.1 });
    assert.deepEqual(errors(f), []);
    for (const name of STROKES) {
      mark(f, `engine/${name}/band`);
    }
    const tip = f.nodes.get("engine")!.anchors.tip!;
    // A tenth of a turn clockwise from the top: up and to the right.
    assert.ok(tip[0] > 0 && tip[1] > 0);
  });

  void test("lights the stage the hand is in, and only that one", () => {
    const f = dial({ value: 0.6 });
    const power = brightness(f, "power");
    for (const other of ["intake", "compression", "exhaust"]) {
      assert.ok(power > brightness(f, other) + 0.05, `power over ${other}`);
    }
    // Resting on a boundary, as a whole turn does, the stage reached
    // is lit alone.
    const whole = dial({ value: 1 });
    assert.ok(
      brightness(whole, "intake") > brightness(whole, "exhaust") + 0.05,
    );
    assert.equal(
      brightness(whole, "exhaust"),
      brightness(dial({ value: 0.35 }), "exhaust"),
      "the stage left is unlit",
    );
  });

  void test("counts turns: a later turn draws as the first, and the box holds still", () => {
    const a = dial({ value: 0.35 });
    const b = dial({ value: 2.35 });
    const [ax, ay] = a.nodes.get("engine")!.anchors.tip!;
    const [bx, by] = b.nodes.get("engine")!.anchors.tip!;
    assert.ok(Math.abs(ax - bx) < 1e-9 && Math.abs(ay - by) < 1e-9);
    const box = (v: number) => dial({ value: v }).nodes.get("engine")!.box;
    assert.deepEqual(box(0), box(0.4));
    assert.deepEqual(box(0), box(0.9));
  });

  void test("uneven spans give uneven arcs", () => {
    const f = dial({
      stages: [
        { label: "G1", span: 11 },
        { label: "S", span: 8 },
        { label: "G2", span: 4 },
        { label: "M", span: 1 },
      ],
      value: 0.5,
    });
    assert.deepEqual(errors(f), []);
    // Halfway round is 12 of 24 hours: one hour into S.
    assert.ok(brightness(f, "S") > brightness(f, "G1") + 0.05);
  });

  void test("refuses two stages by one name, or a name the dial uses", () => {
    assert.match(
      errors(dial({ stages: ["spring", "spring"] })).join("\n"),
      /two stages are named "spring"; give each its own "name"/,
    );
    assert.match(
      errors(dial({ stages: [{ label: "a", name: "hand" }, "b"] })).join("\n"),
      /the name "hand" is taken by a piece the dial draws itself/,
    );
    // A label that is not a word is named by its place.
    const f = dial({ stages: ["late summer", "autumn"] });
    mark(f, "engine/s1/band");
    mark(f, "engine/autumn/band");
  });

  void test("stages can arrive one by one, by their names", () => {
    const dialC = STANDARD_COMPONENTS.get("Dial")!;
    assert.deepEqual(
      dialC.arrivals?.({
        stages: [
          "spring",
          { label: "high summer" },
          { label: "x", name: "fall" },
        ],
      }),
      ["spring", "s2", "fall"],
    );
  });

  void test("draws its colors from the palette, or one given", () => {
    const f = dial({ stages: [{ label: "hot", color: "#ff0000" }, "cold"] });
    assert.deepEqual(errors(f), []);
    const stroke = mark(f, "engine/hot/band").stroke!;
    assert.ok(stroke[0] > stroke[1], "red stays red");
    assert.ok(parseColor("teal")[2] > 0);
  });
});
