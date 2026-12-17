/**
 * A beat's drawings made before it plays (warm.ts, #240): what its
 * frames will draw, drawn while no one sees, so that played at 60
 * frames a second no frame draws a part kept apart, nor adds to one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import type { RenderCost } from "../src/memo.ts";
import { keepWarm, memoStats, withCosts } from "../src/memo.ts";
import { Player } from "../src/player.ts";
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

/**
 * Plays chapter 0 at `fps` frames a second, and gives the most numbers
 * a frame added to `part`, the worm's crowns, after the first that held
 * it, and the parts drawn meanwhile.
 */
function played(
  p: Player,
  part = "crowns",
  fps = 60,
): { grew: number; drawn: number } {
  const drawn = memoStats.partsDrawn;
  let was: number | undefined;
  let grew = 0;
  const end = p.duration(0, "alone");
  for (let t = 0; t <= end; t += 1 / fps) {
    const costs: RenderCost[] = [];
    withCosts(
      (c) => costs.push(c),
      () => p.frame(0, t, "alone"),
    );
    const kept = costs.find((c) => c.part === part);
    if (kept !== undefined) {
      grew = Math.max(grew, kept.size - (was ?? kept.size));
      was = kept.size;
    }
  }
  return { grew, drawn: memoStats.partsDrawn - drawn };
}

void suite("a beat's drawings made before it plays", () => {
  void test("unmade, a fan worm withdrawn draws a crown in a frame, past a phone's 4 ms", () => {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: withdrawn("cold") });
    // 12,500 numbers are a phone's 4 ms (core's frame-cost.ts).
    assert.ok(played(p).grew > 12_500);
  });

  void test("made first, no frame draws a part or adds to one", () => {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: withdrawn("warm") });
    p.warmAll(0);
    assert.equal(p.warm(0), false);
    assert.deepEqual(played(p), { grew: 0, drawn: 0 });
  });

  void test("a coral bleaching, kept at points of bleach in its own shapes, is made first and taken as played", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { g: { value: 0, min: 0, max: 1 } },
        script: [
          {
            add: {
              id: "coral",
              use: "Coral",
              props: { form: "plate", bleach: { $: "g" } },
            },
          },
          { say: "The coral pales as it loses its algae." },
          { animate: "g", to: 1, over: "line" },
        ],
      },
    });
    p.warmAll(0);
    // Measuring what a frame holds walks every drawing kept: 15 a second.
    assert.deepEqual(played(p, "colony", 15), { grew: 0, drawn: 0 });
  });

  void test("draws each state, then each motion at eighths where a part reads what it moves, then the steps a part says", () => {
    const folded = foldBeat(
      EMPTY_SCENE,
      withdrawn("count"),
      STANDARD_COMPONENTS,
    );
    // The worm holds the part in every moment, as far withdrawn as w,
    // reading `reads` of its props.
    const kindsWith = (reads: string[]) => {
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
      let state = 0;
      while (r.done !== true) {
        const m = r.value;
        kinds.push(
          "step" in m ? "step" : m.params === undefined ? "state" : "way",
        );
        if ("step" in m) {
          m.step();
        }
        const w = "step" in m ? 0 : (m.params?.w ?? state++);
        r = moments.next(
          "step" in m
            ? []
            : [
                {
                  use: "Annelid",
                  node: "count",
                  props: { withdraw: w },
                  parts: [
                    { part: "p", drawing: part as never, reads, params: [] },
                  ],
                },
              ],
        );
      }
      return { kinds, ranges, steps };
    };
    const reading = kindsWith(["withdraw"]);
    assert.deepEqual(reading.kinds, [
      "state",
      "state",
      ...Array<string>(9).fill("way"),
      "step",
      "step",
    ]);
    assert.deepEqual(reading.ranges, [[0, 1], undefined]);
    assert.deepEqual(reading.steps, ["a", "b"]);
    assert.ok(reading.kinds.length <= WARM_MOMENTS);
    // A part that reads nothing the motion moves is the same along it:
    // the motion is not drawn, and the part's steps still are.
    const apart = kindsWith(["form"]);
    assert.deepEqual(apart.kinds, ["state", "state", "step", "step"]);
    assert.deepEqual(apart.ranges, [[0, 1], undefined]);
  });
});
