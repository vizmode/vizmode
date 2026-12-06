import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { Beat, SceneNode } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  FONT_FILES,
  STANDARD_COMPONENTS,
  createShaper,
  foldBeat,
} from "@vizmode/scene";
import { checkBeatShape } from "../src/beat-shape.ts";
import { validateStates } from "../src/validate.ts";

const fonts = new URL("../../scene/fonts/", import.meta.url);
const shaper = await createShaper({
  fonts: Object.fromEntries(
    Object.entries(FONT_FILES).map(([face, file]) => [
      face,
      new Uint8Array(fs.readFileSync(new URL(file, fonts))),
    ]),
  ),
});

const code: SceneNode = {
  id: "code",
  use: "Code",
  props: { source: "let a = 1;\nlet b = 2;" },
};

async function check(script: Beat["script"]) {
  const folded = foldBeat({ ...EMPTY_SCENE, nodes: [code] }, { script });
  return validateStates(folded, STANDARD_COMPONENTS, shaper);
}

void suite("validating parts", () => {
  void test("a pulse on a part that exists passes", async () => {
    const { errors } = await check([
      { say: "Here is b." },
      { pulse: "code.b", at: "b" },
    ]);
    assert.deepEqual(errors, []);
  });

  void test("a pulse on a part that does not exist is rejected, saying what there is", async () => {
    const { errors } = await check([
      { say: "Here is c." },
      { pulse: "code.c", at: "c" },
    ]);
    assert.equal(errors.length, 1);
    assert.match(
      errors[0]!,
      /^step 2 \(pulse "code.c"\): pulse: "code" has no part or keyed element "c"; it has parts l1, l2, a, b;/,
    );
  });

  void test("a focus on a missing part is rejected after its step", async () => {
    const { errors } = await check([
      { say: "Look." },
      { focus: "code.l9", at: "start" },
    ]);
    assert.match(
      errors.join("\n"),
      /after step 2 \(focus "code.l9"\): focus: "code" has no part or keyed element "l9"/,
    );
  });
});

void suite("node shape", () => {
  void test("rotate is a number of degrees, on a node or a set", () => {
    const shape = (script: unknown[]) => {
      const r = checkBeatShape({ script });
      return "errors" in r ? r.errors : [];
    };
    assert.deepEqual(
      shape([
        { add: { id: "a", use: "Box", rotate: 30 } },
        { set: "a", rotate: -15 },
      ]),
      [],
    );
    assert.deepEqual(shape([{ add: { id: "a", use: "Box", rotate: "30" } }]), [
      "script[0].add.rotate: degrees to tilt the node, counter-clockwise, as a number",
    ]);
    assert.deepEqual(shape([{ set: "a", rotate: null }]), [
      "script[0].rotate: degrees to tilt the node, counter-clockwise, as a number",
    ]);
  });
});

void suite("validating timing", () => {
  void test("a change whose span runs in a blink is warned of", async () => {
    const blink = await check([
      { say: "Watch the value climb all the way to the top." },
      { pulse: "code", at: "top", over: "line" },
    ]);
    assert.match(
      blink.warnings.join("\n"),
      /step 2 .*runs 0\.\d s over "line", too quick to follow; start it at an earlier word, or let it run over a later one/,
    );
    const slow = await check([
      { say: "Watch the value climb all the way to the top." },
      { pulse: "code", at: "Watch", over: "line" },
    ]);
    assert.doesNotMatch(slow.warnings.join("\n"), /too quick/);
  });
});
