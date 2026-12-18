/**
 * A salmon's life and a sea turtle's: the stages from an egg to the
 * adult, each drawn as itself, in the adult's box, turning by degrees
 * once the animal is out of its egg.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { FISH_STAGES } from "../src/fish-life.ts";
import { lookBetween } from "../src/life-stages.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TURTLE_STAGES } from "../src/turtle-life.ts";

const shaper = await testShaper();

const buildOf = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: Record<string, unknown> }
  ).build;

const SALMON = buildOf("atlantic_salmon");
const TURTLE = buildOf("green_sea_turtle");

function draw(use: string, props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use, props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

const salmon = (props: Record<string, unknown>): Frame =>
  draw("Fish", { ...SALMON, ...props });
const turtle = (props: Record<string, unknown>): Frame =>
  draw("Chelonian", { ...TURTLE, ...props });

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

/** The marks under a part, by its key or by keys one inside another. */
const of = (f: Frame, ...keys: readonly string[]): Mark[] =>
  f.marks.filter((m) => {
    const at = m.key.split("/");
    return keys.every((k) => at.includes(k));
  });

/** The size of a frame's drawing, for a bound no finer than its parts. */
const boxOf = (f: Frame) => f.nodes.get("n")!.box;

/** Every mark in the box, to a hundredth of its width: a line's half width. */
function within(f: Frame, what: string): void {
  const b = boxOf(f);
  const e = 0.01 * (b.x1 - b.x0);
  for (const m of f.marks) {
    const { x0, y0, x1, y1 } = exactMarkBox(m);
    assert.ok(
      x0 >= b.x0 - e && x1 <= b.x1 + e && y0 >= b.y0 - e && y1 <= b.y1 + e,
      `${what}: ${m.key} leaves the box`,
    );
  }
}

const FISH_PARTS: Readonly<Record<string, readonly string[]>> = {
  egg: ["egg", "gravel"],
  alevin: ["yolkSac", "gravel"],
  fry: ["parrMarks"],
  parr: ["parrMarks", "redSpots"],
  smolt: [],
  adult: [],
  spawner: ["redSpots", "kype"],
};

void suite("a salmon's life", () => {
  void test("each stage shows what marks it and nothing of another, in the adult's box", () => {
    const grown = boxOf(salmon({}));
    const all = new Set(Object.values(FISH_PARTS).flat());
    for (const stage of FISH_STAGES) {
      const f = salmon({ stage });
      assert.deepEqual(errors(f), [], stage);
      for (const part of all) {
        assert.equal(
          of(f, part).length > 0,
          FISH_PARTS[stage]!.includes(part),
          `${stage}: ${part}`,
        );
      }
      // Eggs are not a fish yet.
      assert.equal(of(f, "tailFin").length > 0, stage !== "egg", stage);
      assert.deepEqual(boxOf(f), grown, stage);
      within(f, stage);
    }
  });

  void test("the adult is the build, drawn as it is with no young", () => {
    const { young: _young, ...plain } = SALMON;
    assert.deepEqual(
      salmon({ stage: "adult" }).marks,
      draw("Fish", plain).marks,
    );
  });

  void test("a parr has the bars its build says, and a spawner's jaw stands past its snout", () => {
    assert.equal(of(salmon({ stage: "parr" }), "parrMarks").length, 10);
    const f = salmon({ stage: "spawner" });
    const front = (marks: readonly Mark[]): number =>
      Math.max(...marks.map((m) => exactMarkBox(m).x1));
    assert.ok(front(of(f, "kype")) > front(of(f, "body")));
  });

  void test("its yolk is used up before it is a fry", () => {
    const size = (stage: number): number => {
      const [m] = of(salmon({ stage }), "yolkSac", "sac");
      if (m === undefined) {
        return 0;
      }
      const { x0, y0, x1, y1 } = exactMarkBox(m);
      return (x1 - x0) * (y1 - y0);
    };
    const sizes = [1, 1.25, 1.5, 1.75, 2].map(size);
    assert.deepEqual(
      sizes,
      sizes.toSorted((a, z) => z - a),
    );
    assert.ok(sizes[0]! > 0 && sizes.at(-1) === 0);
  });
});

void suite("a sea turtle's life", () => {
  void test("each stage shows what marks it and nothing of another, in the adult's box", () => {
    const parts = { egg: "nest", hatching: "hatchling" };
    for (const view of ["side", "above"]) {
      const grown = boxOf(turtle({ view }));
      for (const stage of TURTLE_STAGES) {
        const f = turtle({ stage, view });
        const what = `${stage} ${view}`;
        assert.deepEqual(errors(f), [], what);
        for (const [at, part] of Object.entries(parts)) {
          assert.equal(of(f, part).length > 0, at === stage, `${what} ${part}`);
        }
        assert.equal(
          of(f, "egg").length > 0,
          stage === "egg" || stage === "hatching",
        );
        assert.deepEqual(boxOf(f), grown, what);
        within(f, what);
      }
    }
  });

  void test("the adult is the build, drawn as it is with no young", () => {
    const { young: _young, ...plain } = TURTLE;
    assert.deepEqual(
      turtle({ stage: "adult" }).marks,
      draw("Chelonian", plain).marks,
    );
  });

  void test("a hatchling swims, and a nest does not", () => {
    const at = (stroke: number): string =>
      JSON.stringify(
        turtle({ stage: "hatchling", mood: "swimming", stroke }).marks.map(
          (m) => m.path,
        ),
      );
    assert.equal(at(1), at(0));
    assert.notEqual(at(0.3), at(0));
  });
});

void suite("a life by degrees", () => {
  void test("a look is one at each end and part way between", () => {
    const a = { color: "#000000", head: 1 };
    const z = { color: "#ffffff", head: 2 };
    assert.equal(lookBetween(a, z, 0), a);
    assert.equal(lookBetween(a, z, 1), z);
    assert.equal(lookBetween(a, z, 0.25).head, 1.25);
  });

  void test("what a stage cannot do is refused in words", () => {
    const { young: _a, ...fish } = SALMON;
    const { young: _b, ...shell } = TURTLE;
    const refused: [Frame, string, RegExp][] = [
      [draw("Fish", { ...fish, stage: 2 }), "stage", /its build gives its "y/],
      [salmon({ stage: "egg", swim: 1 }), "swim", /these are eggs/],
      [salmon({ stage: "egg", mood: "feeding" }), "mood", /"stage" 1 \(al/],
      [draw("Chelonian", { ...shell, stage: 0 }), "stage", /gives its "young"/],
      [turtle({ stage: "egg", stroke: 1 }), "stroke", /a nest of eggs/],
      [turtle({ stage: "hatching", mood: "alert" }), "mood", /tearing its egg/],
    ];
    for (const [f, prop, words] of refused) {
      const [e = ""] = errors(f);
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });
});
