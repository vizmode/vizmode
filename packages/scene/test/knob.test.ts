import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import type { RGBA } from "../src/color.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  formatColor,
  parseColor,
} from "../src/color.ts";
import { FAINT_CONTRAST } from "../src/contrast.ts";
import type { Look } from "../src/effects.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const library = STANDARD_COMPONENTS;

/** Three switches, off, on and half way through a glide, and a slider. */
const frame: Frame = evaluateScene(
  foldBeat(
    EMPTY_SCENE,
    {
      params: {
        off: { value: false },
        on: { value: true },
        half: { value: 0.5, min: 0, max: 1 },
        level: { value: 0.6, min: 0, max: 1 },
      },
      script: [
        {
          add: [
            { id: "off", use: "Toggle", props: { param: "off" } },
            { id: "on", use: "Toggle", props: { param: "on" } },
            { id: "half", use: "Toggle", props: { param: "half" } },
            { id: "sl", use: "Slider", props: { param: "level" } },
          ],
        },
      ],
    },
    library,
  ).end,
  library,
  shaper,
);

function mark(key: string): Mark {
  const m = frame.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no mark ${key}`);
  return m;
}

/** A mark's fill as a theme paints it. */
function painted(m: Mark, look: Look): RGBA {
  assert.ok(m.fill !== null, `${m.key} has no fill`);
  return paintFor(m, look)(m.fill);
}

const WHITE = parseColor("#ffffff");

void suite("a Toggle's knob and a Slider's thumb (#213)", () => {
  const grips = ["off/knob", "on/knob", "half/knob", "sl/thumb"];

  void test("are white in both themes, the track carrying the state", () => {
    for (const key of grips) {
      for (const look of [DARK, LIGHT]) {
        assert.equal(
          formatColor(painted(mark(key), look)),
          formatColor(WHITE),
          `${key} in the ${look.light ? "light" : "dark"} theme`,
        );
      }
    }
  });

  void test("have an edge and a shadow, dark in both themes, to read on a pale track", () => {
    for (const key of grips) {
      const knob = mark(key);
      assert.ok(knob.stroke !== null && knob.stroke[3] > 0, `${key}'s edge`);
      for (const look of [DARK, LIGHT]) {
        assert.ok(contrast(paintFor(knob, look)(knob.stroke), WHITE) > 1.5);
      }
      const shadow = mark(`${key}Shadow`);
      assert.equal(shadow.trueColor, true);
      assert.ok(shadow.fillGradient !== undefined);
      // Drawn beneath the knob, and lower, as light from above casts it.
      assert.ok(frame.marks.indexOf(shadow) < frame.marks.indexOf(knob));
      assert.ok(shadow.matrix[5] < knob.matrix[5]);
    }
  });

  void test("sit on an off track that reads as off on a light page as on a dark one", () => {
    const track = mark("off/track");
    const dark = contrast(painted(track, DARK), parseColor(BACKGROUND));
    const light = contrast(painted(track, LIGHT), parseColor(LIGHT_BACKGROUND));
    // Plainly there, not faded as a disabled control would be, and
    // standing off its page as much as it does on the dark background.
    assert.ok(light >= FAINT_CONTRAST, `the off track measures ${light}`);
    assert.ok(Math.abs(light - dark) / dark < 0.1, `${light} against ${dark}`);
    // Neutral: no trace of the "on" color.
    const [r, g, b] = painted(track, LIGHT);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 0.02);
  });

  void test("glide with the track's color blending under a white knob (#197)", () => {
    const at = (key: string) => mark(key).matrix[4];
    const fill = (key: string) => formatColor(painted(mark(key), LIGHT));
    assert.ok(at("half/knob") > at("off/knob"));
    assert.ok(at("half/knob") < at("on/knob"));
    assert.notEqual(fill("half/track"), fill("off/track"));
    assert.notEqual(fill("half/track"), fill("on/track"));
  });
});
