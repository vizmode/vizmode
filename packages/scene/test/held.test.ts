import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { CEILING, FLOOR } from "../src/anatomy.ts";
import type { RGBA } from "../src/color.ts";
import { BACKGROUND, parseColor, toOklab } from "../src/color.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import { isHeld, trueColorOn } from "../src/held.ts";
import * as libm from "../src/libm.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { loadComponents, lazyNames } from "../src/lazy.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const L = (c: RGBA): number => toOklab(c)[0];
const hue = (c: RGBA): number => {
  const [, a, b] = toOklab(c);
  return libm.atan2(b, a);
};

void suite("held", () => {
  void test("a true color is raised to the floor on the dark ground, and only there", () => {
    const dark = trueColorOn(false);
    const light = trueColorOn(true);
    // A black claw becomes a horn brown at the floor on the dark ground,
    // and stays black on white, where it cannot be lost.
    const claw = parseColor("#15120f");
    assert.ok(Math.abs(L(dark(claw)) - FLOOR) < 0.005);
    assert.ok(Math.abs(hue(dark(claw)) - hue(claw)) < 0.2);
    assert.deepEqual(light(claw), claw);
  });

  void test("on white the lights are pressed under the ceiling in order, and only there", () => {
    const dark = trueColorOn(false);
    const light = trueColorOn(true);
    // A white petal stays white on the dark ground, and on white sits
    // under the ceiling with its paler veins still apart from it.
    const petal = parseColor("#fbfaf5");
    const vein = parseColor("#eae9e4");
    assert.deepEqual(dark(petal), petal);
    assert.ok(L(light(petal)) <= CEILING + 0.005);
    assert.ok(L(light(parseColor("#ffffff"))) <= CEILING + 0.005);
    assert.ok(L(light(petal)) - L(light(vein)) > 0.02);
    assert.ok(L(light(petal)) - L(light(vein)) < L(petal) - L(vein));
  });

  void test("a color in the palette's middle, or the dark ground's own, is painted as written", () => {
    for (const c of ["#8a6f4d", BACKGROUND].map(parseColor)) {
      assert.deepEqual(trueColorOn(false)(c), c);
    }
    assert.deepEqual(
      trueColorOn(true)(parseColor("#8a6f4d")),
      parseColor("#8a6f4d"),
    );
  });

  void test("a held mark is held for each theme's ground; an author's true color and a restated one are not", () => {
    const black = parseColor("#000000");
    const held = { trueColor: true, held: true } as Mark;
    const authors = { trueColor: true } as Mark;
    const restated = {} as Mark;
    assert.ok(L(paintFor(held, DARK)(black)) >= FLOOR - 0.005);
    assert.deepEqual(paintFor(held, LIGHT)(black), black);
    for (const look of [DARK, LIGHT]) {
      assert.deepEqual(paintFor(authors, look)(black), black);
    }
    assert.deepEqual(paintFor(restated, DARK)(black), black);
  });

  void test("a body plan's drawing is held, and a drawing with true colors of its own is not", () => {
    const drawn = (use: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [{ id: "n", use, props: {} }],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
      );
    const plan = drawn("Quadruped").marks.filter((m) => m.trueColor === true);
    assert.ok(plan.length > 0);
    assert.ok(plan.every((m) => m.held === true));
    // A retired name for a plan draws as the plan does.
    assert.ok(drawn("Dog").marks.some((m) => m.held === true));
    const own = drawn("Sun").marks.filter((m) => m.trueColor === true);
    assert.ok(own.length > 0);
    assert.ok(own.every((m) => m.held !== true));
  });

  void test("the components held are the body plans and the names retired into them", async () => {
    // The evaluator asks the component (isHeld), since the plans' parts
    // are species data the engine starts without.
    await loadComponents(lazyNames());
    const plans = Object.keys(PLAN_PARTS);
    for (const [n, c] of STANDARD_COMPONENTS) {
      assert.equal(isHeld(c), plans.includes(c.aliasOf ?? n), n);
    }
    assert.ok(plans.every((p) => STANDARD_COMPONENTS.has(p)));
  });
});
