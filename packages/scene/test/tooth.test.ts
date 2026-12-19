/**
 * Tooth (tooth.ts): that its sizes are those measured, that a cavity goes
 * through each layer in its turn, that the treatment takes out what it
 * says and leaves the rest, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  CROWN,
  DECAY_STEPS,
  MM,
  ROOT,
  TOOTH_BOUNDS,
  TREAT_STEPS,
  WIDE,
} from "../src/tooth.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [{ id: "t", use: "Tooth", props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const boxOf = (f: Frame, key: string) => {
  const all = f.marks
    .filter((m) => m.key.includes(`/${key}`))
    .map((m) => markBox(m));
  assert.ok(all.length > 0, key);
  return {
    x0: Math.min(...all.map((b) => b.x0)),
    x1: Math.max(...all.map((b) => b.x1)),
    y0: Math.min(...all.map((b) => b.y0)),
    y1: Math.max(...all.map((b) => b.y1)),
  };
};
const has = (f: Frame, key: string) =>
  f.marks.some((m) => m.key.includes(`/${key}`));
const near = (a: number, b: number, by: number, what: string) =>
  assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);

void suite("a tooth", () => {
  void test("is drawn to the sizes measured", () => {
    const f = draw({});
    const [enamel, dentin] = [boxOf(f, "enamel"), boxOf(f, "dentin")];
    near((enamel.x1 - enamel.x0) / MM, WIDE, 0.3, "the crown's width");
    near((enamel.y1 - enamel.y0) / MM, CROWN, 0.3, "the crown's height");
    near((enamel.y0 - dentin.y0) / MM, ROOT, 0.3, "the roots' length");
  });

  void test("has nothing wrong at any count, within its box", () => {
    // Placed by its middle, so the box is half its size each way.
    const [x0, y0, x1, y1] = TOOTH_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    assert.equal(DECAY_STEPS.length, 5);
    assert.equal(TREAT_STEPS.length, 5);
    for (const props of [
      ...[0, 0.5, 1, 1.5, 2, 2.6, 3, 3.5, 4].map((decay) => ({ decay })),
      ...[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((treat) => ({ decay: 4, treat })),
    ]) {
      const f = draw(props);
      assert.deepEqual(
        f.issues.filter((i) => i.severity === "error").map(formatIssue),
        [],
      );
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
          `${JSON.stringify(props)} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("a cavity goes through the enamel, then the dentin, then to the pulp", () => {
    assert.ok(!has(draw({}), "decay"));
    const pulp = boxOf(draw({}), "pulp");
    const floor = (decay: number) => boxOf(draw({ decay }), "decay");
    // In the enamel it is narrow; in the softer dentin it spreads.
    const [one, two, three] = [floor(1), floor(2), floor(3)];
    assert.ok(one.x1 - one.x0 < (two.x1 - two.x0) / 1.8);
    assert.ok(one.y0 > two.y0 && two.y0 > three.y0);
    // At 2 it is short of the pulp's roof at its middle, 1.6; at 3 past it.
    const roof = pulp.y0 + (1.6 + ROOT) * MM;
    assert.ok(two.y0 > roof && three.y0 < roof, `${two.y0} ${three.y0}`);
    assert.ok(!has(draw({ decay: 3 }), "abscess"));
    assert.ok(has(draw({ decay: 4 }), "abscess"));
  });

  void test("the treatment takes the decay and the pulp, and leaves the tooth", () => {
    const at = (treat: number) => draw({ decay: 4, treat });
    const parts = (treat: number) =>
      [
        "decay",
        "pulp",
        "opening",
        "cleanCanals",
        "filling",
        "plug",
        "crown",
        "abscess",
      ].filter((k) => has(at(treat), k));
    assert.deepEqual(parts(0), ["decay", "pulp", "abscess"]);
    assert.deepEqual(parts(1), ["pulp", "opening", "abscess"]);
    assert.deepEqual(parts(2), ["opening", "cleanCanals", "abscess"]);
    assert.deepEqual(parts(3), ["filling", "plug", "abscess"]);
    assert.deepEqual(parts(4), ["filling", "plug", "crown"]);
    for (const k of ["enamel", "dentin", "ligament", "nerve"]) {
      assert.ok(has(at(4), k), k);
    }
  });

  void test("refuses a count there is none of, in words", () => {
    for (const [props, words] of [
      [{ decay: 5 }, /"decay" counts a cavity's stages, from 0/],
      [{ treat: -1 }, /"treat" counts a root canal treatment, from 0/],
    ] as const) {
      assert.match(draw(props).issues.map(formatIssue).join(" "), words);
    }
  });
});
