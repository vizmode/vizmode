/**
 * A beat's drawings made before it plays (warm.ts, #240): what its
 * frames will draw, drawn while no one sees, so that played at 60
 * frames a second no frame draws a part kept apart, nor adds to one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { keepWarm } from "../src/memo.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { WARM_MOMENTS, warming } from "../src/warm.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

/** A fan worm drawn back into its tube over a line, by "w" from 0 to 1. */
function withdrawn(id: string): Beat {
  return {
    params: { w: { value: 0, min: 0, max: 1 } },
    script: [
      {
        add: {
          id,
          use: "Annelid",
          props: { form: "fanworm", withdraw: { $: "w" } },
        },
      },
      { say: "Touched, the fan worm pulls its crown back into its tube." },
      { animate: "w", to: 1, over: "line" },
    ],
  };
}

void suite("a beat's drawings made before it plays", () => {
  void test("draws each state, then each motion at eighths, then the steps a part says", () => {
    const folded = foldBeat(
      EMPTY_SCENE,
      withdrawn("count"),
      STANDARD_COMPONENTS,
    );
    const part: object = [];
    const steps: string[] = [];
    const ranges: (readonly [number, number] | undefined)[] = [];
    keepWarm(part, (range) => {
      ranges.push(range("withdraw"), range("other"));
      return [() => steps.push("a"), () => steps.push("b")];
    });
    const moments = warming(folded);
    const kinds: string[] = [];
    let r = moments.next();
    while (r.done !== true) {
      const m = r.value;
      kinds.push(
        "step" in m ? "step" : m.params === undefined ? "state" : "way",
      );
      if ("step" in m) {
        m.step();
      }
      // The worm holds the part at each eighth, as far withdrawn as w.
      r = moments.next(
        "step" in m || m.params === undefined
          ? []
          : [
              {
                use: "Annelid",
                node: "count",
                props: { withdraw: m.params.w },
                parts: [{ part: "p", drawing: part as never }],
              },
            ],
      );
    }
    assert.deepEqual(kinds, [
      "state",
      "state",
      ...Array<string>(9).fill("way"),
      "step",
      "step",
    ]);
    assert.deepEqual(ranges, [[0, 1], undefined]);
    assert.deepEqual(steps, ["a", "b"]);
    assert.ok(kinds.length <= WARM_MOMENTS);
  });
});
