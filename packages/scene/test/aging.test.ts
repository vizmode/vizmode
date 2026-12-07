import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { aging, ageBetween } from "../src/aging.ts";
import { ADULT, CHILD } from "../src/biped.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { personRig } from "../src/person.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const person = (props: Record<string, unknown>): SceneNode => ({
  id: "p",
  use: "Person",
  props,
});

function run(
  props: Record<string, unknown>,
  blend?: { from: Record<string, unknown>; t: number },
): Frame {
  return evaluateScene(
    { name: "t", nodes: [person(props)], params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
    blend === undefined ? {} : { blend: new Map([["p", blend]]) },
  );
}

/** The drawing, its box and anchors, as one comparable value. */
function drawing(f: Frame): string {
  const n = f.nodes.get("p")!;
  return JSON.stringify({ marks: f.marks, box: n.box, anchors: n.anchors });
}

function marksOf(f: Frame, part: string): Mark[] {
  return f.marks.filter((m) => m.key.split("/").includes(part));
}

function boxOf(marks: readonly Mark[]): Box {
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

void suite("Person's age in years (vizmode#151)", () => {
  void test("the words keep their drawings, and the years that match them draw the same", () => {
    const base = { pose: "wave", mood: "happy", hair: "long", label: "Ana" };
    const none = drawing(run(base));
    assert.equal(drawing(run({ ...base, age: "adult" })), none);
    for (const years of [18, 25, 30]) {
      assert.equal(drawing(run({ ...base, age: years })), none, `${years}`);
    }
    assert.equal(
      drawing(run({ ...base, age: 7 })),
      drawing(run({ ...base, age: "child" })),
    );
    assert.equal(aging("adult").build, ADULT);
    assert.equal(aging("child").build, CHILD);
    assert.equal(aging(7).build, CHILD);
  });

  void test("grows from a toddler to its full height, and settles a little shorter when old", () => {
    const tall = (years: number) => {
      const b = run({ age: years }).nodes.get("p")!.box;
      return b.y1 - b.y0;
    };
    const heights = [2, 5, 7, 10, 14, 18].map(tall);
    for (let i = 1; i < heights.length; i++) {
      assert.ok(heights[i]! > heights[i - 1]!, heights.join(", "));
    }
    assert.ok(tall(90) < tall(40));
    assert.ok(tall(90) > tall(40) * 0.9, "a little, not much");
    // Under two draws as two.
    assert.equal(tall(0), tall(2));
  });

  void test("each sign of age comes in smoothly with the years, and none before thirty", () => {
    for (const key of [
      "temples",
      "gray",
      "white",
      "lines",
      "recede",
      "stoop",
    ] as const) {
      assert.equal(aging(30)[key], 0, key);
      let last = 0;
      for (let y = 30; y <= 100; y += 0.5) {
        const v = aging(y)[key];
        assert.ok(v >= last - 1e-12 && v <= 1, `${key} at ${y}`);
        // No jump between neighboring half years.
        assert.ok(v - last < 0.06, `${key} jumps at ${y}`);
        last = v;
      }
      assert.equal(aging(100)[key], 1, key);
    }
    // At 45, gray at the temples and the first lines; no stoop.
    const a = aging(45);
    assert.ok(a.temples > 0.6 && a.gray < 0.1 && a.lines > 0.1);
    assert.equal(a.stoop, 0);
  });

  void test("grays the hair, lines the face and adds no part younger", () => {
    const young = run({ age: 25, hairColor: "brown" });
    const old = run({ age: 80, hairColor: "brown" });
    for (const part of ["crowL", "bagL", "foldL", "forehead1"]) {
      assert.equal(marksOf(young, part).length, 0, part);
      assert.ok(marksOf(old, part).length > 0, part);
    }
    // The hair is lighter, and the same keyed part.
    const cap = (f: Frame) => marksOf(f, "hairCap")[0]!;
    const light = (m: Mark) => {
      const fill = m.fill!;
      return fill[0] + fill[1] + fill[2];
    };
    assert.ok(light(cap(old)) > light(cap(young)));
    // Temples gray first: at 45 the cap is a gradient, lighter at its edge.
    assert.ok(cap(run({ age: 45 })).fillGradient !== undefined);
    assert.equal(cap(young).fillGradient, undefined);
  });

  void test("stoops forward in profile, either way it faces, and stands on the ground", () => {
    for (const facing of ["right", "left"] as const) {
      const dir = facing === "right" ? 1 : -1;
      const young = personRig({ age: 30, facing });
      const old = personRig({ age: 90, facing });
      assert.equal(young.lean, 0);
      assert.ok(dir * (old.headCenter[0] - old.pelvis[0]) > 0.2, facing);
      // The knees give, forward.
      for (const leg of [old.legL, old.legR]) {
        const along =
          leg.root[0] +
          ((leg.mid[1] - leg.root[1]) / (leg.end[1] - leg.root[1])) *
            (leg.end[0] - leg.root[0]);
        assert.ok(dir * (leg.mid[0] - along) > 0.02, `${facing} knee`);
      }
    }
    for (const age of [2, 8, 45, 90]) {
      for (const facing of ["front", "right"]) {
        const f = run({ age, facing });
        const box = f.nodes.get("p")!.box;
        const feet = boxOf([...marksOf(f, "footL"), ...marksOf(f, "footR")]);
        assert.ok(
          Math.abs(feet.y0 - box.y0) < 0.06,
          `${age} ${facing}: feet at ${feet.y0}, ground ${box.y0}`,
        );
      }
    }
    // Lying down, it shows no stoop.
    const lying = personRig({ age: 90, pose: "lie", facing: "right" });
    const lyingYoung = personRig({ age: 30, pose: "lie", facing: "right" });
    assert.equal(lying.lean, lyingYoung.lean);
  });

  void test("a set from one age to another draws every year between, by key", () => {
    // Halfway from 20 to 45 is 32.5, drawn as that age is.
    assert.equal(
      drawing(run({ age: 45 }, { from: { age: 20 }, t: 0.5 })),
      drawing(run({ age: 32.5 })),
    );
    // From a word: "adult" is 30, so halfway to 70 is 50.
    assert.equal(
      drawing(
        run(
          { age: 70, facing: "right" },
          { from: { age: "adult", facing: "right" }, t: 0.5 },
        ),
      ),
      drawing(run({ age: 50, facing: "right" })),
    );
    // Each end is its own drawing.
    assert.equal(
      drawing(run({ age: 45 }, { from: { age: 20 }, t: 1 })),
      drawing(run({ age: 45 })),
    );
    assert.equal(ageBetween(20, 45, 0), 20);
    assert.equal(ageBetween("adult", "adult", 0.5), "adult");
    // The figure's parts keep their keys throughout: a part of the
    // young figure is a part of every older one.
    const keys = (f: Frame) => new Set(f.marks.map((m) => m.key));
    const at20 = keys(run({ age: 20 }));
    for (const t of [0.25, 0.5, 0.75]) {
      const mid = keys(run({ age: 85 }, { from: { age: 20 }, t }));
      for (const k of at20) {
        assert.ok(mid.has(k), `${k} at ${t}`);
      }
    }
    // A pose and an age set together both blend.
    const both = run(
      { age: 80, pose: "wave", facing: "right" },
      { from: { age: 20, pose: "stand", facing: "right" }, t: 0.5 },
    );
    assert.deepEqual(errors(both), []);
  });

  void test("brows and the lines of age stay on the face, at every age and facing", () => {
    const face = /^(brow[LR]|crow[LR]|bag[LR]|fold[LR]|forehead\d)$/;
    for (const facing of ["front", "right", "left"]) {
      for (const hair of ["short", "long", "curly", "none"]) {
        for (const age of [32, 45, 60, 70, 80, 90, 100]) {
          const f = run({ age, facing, hair });
          const head = boxOf(marksOf(f, "head"));
          for (const m of f.marks) {
            const part = m.key.split("/").at(-1)!;
            if (!face.test(part)) {
              continue;
            }
            const b = markBox(m);
            assert.ok(
              b.x0 >= head.x0 &&
                b.x1 <= head.x1 &&
                b.y0 >= head.y0 &&
                b.y1 <= head.y1,
              `${part} at ${age} ${facing} ${hair}: ${JSON.stringify(b)} outside ${JSON.stringify(head)}`,
            );
          }
        }
      }
    }
  });

  void test("turned, gray hair frames the head rather than ringing it", () => {
    for (const [facing, dir] of [
      ["right", 1],
      ["left", -1],
    ] as const) {
      for (const age of [45, 70, 90]) {
        const f = run({ age, facing, hair: "long" });
        const head = boxOf(marksOf(f, "head"));
        const middle = (head.x0 + head.x1) / 2;
        // The long hair hangs behind the head, not under its chin: it
        // reaches no further forward than a third of the way to the face.
        const back = boxOf(marksOf(f, "hairBack"));
        const front = dir > 0 ? back.x1 : -back.x0;
        assert.ok(
          front <= dir * middle + 0.35 * ((head.x1 - head.x0) / 2),
          `${facing} ${age}: the hair reaches ${front} past ${dir * middle}`,
        );
        // No shine: the cap is one color, its temples streaks of silver.
        assert.equal(marksOf(f, "hairCap")[0]!.fillGradient, undefined);
      }
      assert.ok(marksOf(run({ age: 45, facing }), "temple1").length > 0);
      assert.ok(marksOf(run({ age: 80, facing }), "strand1").length > 0);
    }
  });

  void test("stooped in profile, the arms hang from the shoulders, never swinging out", () => {
    for (const facing of ["right", "left"] as const) {
      for (const age of [70, 90, 100]) {
        const g = personRig({ age, facing });
        for (const [name, arm] of [
          ["armL", g.armL],
          ["armR", g.armR],
        ] as const) {
          const tilt =
            (Math.atan2(arm.end[0] - arm.root[0], arm.root[1] - arm.end[1]) *
              180) /
            Math.PI;
          // Facing right, positive is forward: near straight down, as a
          // young figure's arms hang, or a little ahead as the elbows give.
          const forward = facing === "right" ? tilt : -tilt;
          assert.ok(
            forward > -6 && forward < 14,
            `${facing} ${age} ${name}: ${forward.toFixed(1)} degrees`,
          );
        }
      }
    }
  });

  void test("an age it cannot draw is an error that says what it takes", () => {
    for (const [age, message] of [
      [
        150,
        /node "p": prop "age": "age" is 150; give years from 0 to 120, such as 8, 45 or 80, or "adult" or "child"/,
      ],
      [-3, /prop "age": "age" is -3; give years from 0 to 120/],
      [
        "old",
        /prop "age": "age" is years, such as 8, 45 or 80, or "adult" or "child"/,
      ],
    ] as const) {
      assert.match(errors(run({ age })).join("\n"), message, String(age));
    }
  });
});
