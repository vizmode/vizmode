/**
 * Skin (skin.ts): that its layers are as thick as measured beside one
 * another, that the enlarged layer is the block's own, that a cell rises
 * through every layer in its turn, that it keeps the names and colors
 * Healing and Fever give skin, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import {
  APOCRINE,
  BURN_DEPTH,
  BURN_STEPS,
  DERMIS,
  ECCRINE,
  ENLARGED,
  HORNY,
  INK_STEPS,
  LIVING,
  MM,
  RISE_STEPS,
  SKIN_BOUNDS,
} from "../src/skin.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>, use = "Skin"): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [{ id: "t", use, props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const marksOf = (f: Frame, key: string) =>
  f.marks.filter((m) => `${m.key}/`.includes(`/${key}/`));
const boxOf = (f: Frame, key: string) => {
  const all = marksOf(f, key).map((m) => markBox(m));
  assert.ok(all.length > 0, key);
  return {
    x0: Math.min(...all.map((b) => b.x0)),
    x1: Math.max(...all.map((b) => b.x1)),
    y0: Math.min(...all.map((b) => b.y0)),
    y1: Math.max(...all.map((b) => b.y1)),
  };
};
const near = (a: number, b: number, by: number, what: string) =>
  assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);

void suite("skin", () => {
  void test("has its layers as thick as measured, beside one another", () => {
    const f = draw({});
    const tall = (key: string) => {
      const b = boxOf(f, key);
      return (b.y1 - b.y0) / MM;
    };
    // The ridges under it and the waves of the fat are the slack.
    near(tall("epidermis/body"), HORNY + LIVING, 0.02, "the epidermis");
    near(tall("dermis/body"), DERMIS, 0.1, "the dermis");
    assert.ok(tall("epidermis/body") < tall("dermis/body") / 12);
    const across = (key: string) => {
      const b = boxOf(f, key);
      return (b.x1 - b.x0) / MM;
    };
    near(across("sweatGland"), ECCRINE.coil, 0.06, "the eccrine coil");
    const scent = boxOf(f, "apocrineGland");
    near((boxOf(f, "dermis").x0 - scent.x0) / MM, -0.1, 0.06, "its left side");
    assert.ok(APOCRINE.tube > 2 * ECCRINE.tube);
  });

  void test("enlarges that same layer, every part of it alike", () => {
    const f = draw({});
    const dead = boxOf(f, "hornyLayer/body");
    near((dead.y1 - dead.y0) / (MM * ENLARGED), HORNY, 0.002, "the dead cells");
    const living = boxOf(f, "basalLayer/body").y0;
    const top = boxOf(f, "grainyLayer/body").y1;
    near((top - living) / (MM * ENLARGED), LIVING, 0.015, "the living cells");
    // From the bottom: the basal layer, the spiny, the grainy, the horny.
    const mid = (k: string) => {
      const b = boxOf(f, `${k}/body`);
      return (b.y0 + b.y1) / 2;
    };
    const order = ["basalLayer", "spinyLayer", "grainyLayer", "hornyLayer"];
    assert.deepEqual(
      order.toSorted((a, b) => mid(a) - mid(b)),
      order,
    );
    const pigment = boxOf(f, "melanocyte/body");
    const bottom = boxOf(f, "basalLayer/body");
    assert.ok(pigment.y0 > bottom.y0 && pigment.y1 < bottom.y1 + 0.05);
  });

  void test("has nothing wrong at any count, within its box", () => {
    const [x0, y0, x1, y1] = SKIN_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    assert.equal(RISE_STEPS.length, 3);
    for (const props of [
      ...[0, 0.4, 0.9, 1, 1.5, 1.9, 2].map((rise) => ({ rise })),
      ...[0.3, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((burn) => ({ burn })),
      ...[0.5, 1, 1.5, 2, 2.5, 3].map((ink) => ({ ink })),
    ]) {
      const f = draw(props);
      assert.deepEqual(f.issues.map(formatIssue), []);
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
          `${JSON.stringify(props)} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("a cell rises from the bottom, flattens, loses its nucleus and leaves", () => {
    const at = (rise: number) => boxOf(draw({ rise }), "risingCell/body");
    const shape = (rise: number) => {
      const b = at(rise);
      return (b.x1 - b.x0) / (b.y1 - b.y0);
    };
    const f = draw({});
    assert.ok(at(0).y1 < boxOf(f, "spinyLayer/body").y1);
    assert.ok(shape(0) < 1 && shape(1) > 3 && shape(2) > 10);
    const living = boxOf(f, "hornyLayer/body");
    assert.ok(at(1).y1 < living.y0 + 0.05);
    assert.ok(at(1.5).y0 > living.y0 && at(1.5).y1 < living.y1);
    assert.ok(at(2).y0 > living.y1);
    const alive = (rise: number) =>
      marksOf(draw({ rise }), "risingCell/nucleus").length > 0;
    assert.ok(alive(0) && alive(0.8) && !alive(1.1) && !alive(2));
    let last = -Infinity;
    for (let rise = 0; rise <= 2; rise += 0.1) {
      const y = at(rise).y0;
      assert.ok(y >= last - 1e-6, `down at ${rise}`);
      last = y;
    }
  });

  void test("a burn goes a layer deeper at each count, in both drawings", () => {
    assert.equal(BURN_STEPS.length, BURN_DEPTH.length);
    const whole = draw({});
    for (const key of ["burned", "burnedCells", "blister"]) {
      assert.equal(marksOf(whole, key).length, 0, key);
    }
    const top = boxOf(whole, "epidermis/body").y1;
    const floor = (burn: number) =>
      (top - boxOf(draw({ burn }), "burned/body").y0) / MM;
    for (const [k, depth] of BURN_DEPTH.entries()) {
      if (k > 0) {
        near(floor(k), depth, 0.05, BURN_STEPS[k]!);
      }
    }
    // The nerve's free ends are reached at 1 and the hair's root never.
    const dermis = boxOf(whole, "dermis/body");
    assert.ok(floor(3) < (top - dermis.y0) / MM && floor(4) > 1.25);
    const bulb = boxOf(whole, "hairFollicle/bulb");
    assert.ok(boxOf(draw({ burn: 4 }), "burned/body").y0 > bulb.y1 - 0.1);
    // The enlarged epidermis burns with it, and no more than it at 1.
    const cells = boxOf(draw({ burn: 1 }), "burnedCells/body");
    near(cells.y0, boxOf(whole, "basalLayer/body").y0, 0.02, "its base");
    assert.ok(marksOf(draw({ burn: 2 }), "blister").length > 0);
    assert.equal(marksOf(draw({ burn: 4 }), "blister").length, 0);
  });

  void test("a tattoo's ink is shed from the epidermis and kept in the dermis", () => {
    assert.equal(INK_STEPS.length, 4);
    const whole = draw({});
    for (const key of ["ink", "looseInk", "inkCells"]) {
      assert.equal(marksOf(whole, key).length, 0, key);
    }
    const top = boxOf(whole, "epidermis/body").y1;
    const down = (ink: number) => {
      const b = boxOf(draw({ ink }), "ink");
      return [(top - b.y1) / MM, (top - b.y0) / MM] as const;
    };
    const [fresh, healed, old] = [down(1), down(2), down(3)];
    assert.ok(fresh[0] < HORNY, "ink at the surface when just done");
    assert.ok(healed[0] > HORNY + LIVING, "none in the epidermis once healed");
    assert.ok(old[1] > healed[1] + 0.05, "deeper decades on");
    assert.ok(old[1] < HORNY + LIVING + DERMIS, "and still in the dermis");
    assert.equal(marksOf(draw({ ink: 2 }), "looseInk").length, 0);
    // The cells that hold it lie where they were seen, 0.07 to 0.095 mm down.
    const cells = boxOf(draw({ ink: 2 }), "inkCells/nuclei");
    const surface = boxOf(whole, "hornyLayer/body").y1;
    const k = MM * ENLARGED;
    assert.ok(
      (surface - cells.y1) / k > 0.068 && (surface - cells.y0) / k < 0.095,
    );
  });

  // A pigment cell's arms end against the cells it hands its color to, so
  // a leader to the tip of one names the cell beside it.
  void test("a label to a cell with arms, or to a branching nerve, ends on its body", () => {
    const held = {
      melanocyte: "melanocyte/body",
      immuneCell: "immuneCell/body",
      nerveEndings: "nerveEndings/body",
      hairFollicle: "hairFollicle/body",
    };
    for (const side of ["auto", "left", "right", "above", "below"]) {
      const f = evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "t", use: "Skin", props: {}, place: [{ center: [0, 0] }] },
            {
              id: "labels",
              use: "Callouts",
              props: {
                labels: Object.keys(held).map((k) => ({
                  to: `t.${k}`,
                  text: k,
                  side,
                })),
              },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
      );
      for (const [key, body] of Object.entries(held)) {
        const dot = boxOf(f, `${key}/dot`);
        const [x, y] = [(dot.x0 + dot.x1) / 2, (dot.y0 + dot.y1) / 2];
        const b = boxOf(f, body);
        assert.ok(
          x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1,
          `${key}, its label ${side}: its leader ends at ${x}, ${y}`,
        );
      }
    }
  });

  void test("keeps the names and colors Healing and Fever give skin", () => {
    const f = draw({});
    const fill = (g: Frame, key: string) =>
      JSON.stringify(
        marksOf(g, key).map((m) => (m as { fill?: unknown }).fill)[0],
      );
    const healing = draw({ heal: 0 }, "Healing");
    for (const key of ["epidermis/body", "dermis/body"]) {
      assert.equal(fill(f, key), fill(healing, key), key);
    }
    for (const key of [
      "epidermis",
      "dermis",
      "fat",
      "skinVessels",
      "hairFollicle",
      "sweatGland",
    ]) {
      assert.ok(marksOf(healing, key).length > 0, `Healing's ${key}`);
      assert.ok(marksOf(f, key).length > 0, key);
    }
    const fever = draw({}, "Fever");
    for (const key of ["epidermis", "dermis", "skinVessels", "sweatGland"]) {
      assert.ok(marksOf(fever, key).length > 0, `Fever's ${key}`);
    }
  });

  void test("refuses a count there is none of, in words", () => {
    assert.match(
      draw({ ink: -1 }).issues.map(formatIssue).join(" "),
      /"ink" takes a tattoo from 0, none, to 3/,
    );
    assert.match(
      draw({ burn: 5 }).issues.map(formatIssue).join(" "),
      /"burn" counts how deep a burn goes, from 0/,
    );
    assert.match(
      draw({ rise: 3 }).issues.map(formatIssue).join(" "),
      /"rise" follows one cell up the outer layer, from 0/,
    );
  });
});
