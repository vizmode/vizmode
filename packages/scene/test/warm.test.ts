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

/** A jellyfish pulsing once over a line, by "p" from 0 to 1. */
function pulsing(id: string): Beat {
  return {
    params: { p: { value: 0, min: 0, max: 1 } },
    script: [
      {
        add: {
          id,
          use: "Cnidarian",
          props: {
            form: "jellyfish",
            tentacles: 16,
            pulse: { $: "p" },
          },
        },
      },
      { say: "The bell squeezes, and the tentacles trail behind it." },
      { animate: "p", to: 1, over: "line" },
    ],
  };
}

/**
 * Plays chapter 0 at `fps` frames a second, and gives the most numbers a
 * frame added to the worm's crowns after the first that held them, and
 * the parts drawn meanwhile.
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
    const crowns = costs.find((c) => c.part === part);
    if (crowns !== undefined) {
      grew = Math.max(grew, crowns.size - (was ?? crowns.size));
      was = crowns.size;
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

  void test("a jellyfish's tentacles and arms, kept at 64 points of a pulse's lap, are made first and taken as played", () => {
    const cold = new Player(shaper);
    cold.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: pulsing("cold"),
    });
    assert.ok(played(cold, "hanging").grew > 0);
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: pulsing("warm") });
    p.warmAll(0);
    assert.deepEqual(played(p, "hanging"), { grew: 0, drawn: 0 });
  });

  void test("a coral bleaching, kept at quarters of bleach and blended between, is made first and taken as played", () => {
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
    assert.deepEqual(played(p, "bleached 0.5", 15), { grew: 0, drawn: 0 });
  });

  void test("a mussel opening, kept at points of its gape, is made first and taken as played", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { g: { value: 0, min: 0, max: 1 } },
        script: [
          {
            add: {
              id: "mussel",
              use: "Bivalve",
              props: { form: "mussel", gape: { $: "g" } },
            },
          },
          { say: "The mussel opens its valves to feed." },
          { animate: "g", to: 1, over: "line" },
        ],
      },
    });
    p.warmAll(0);
    // Measuring what a frame holds walks every point kept: 15 a second.
    assert.deepEqual(played(p, "bivalve", 15), { grew: 0, drawn: 0 });
  });

  void test("an urchin raising its spines, kept at points of its drives, is made first and taken as played", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { g: { value: 0, min: 0, max: 1 } },
        script: [
          {
            add: {
              id: "urchin",
              use: "Echinoderm",
              props: { form: "urchin", erect: { $: "g" } },
            },
          },
          { say: "The urchin raises its spines." },
          { animate: "g", to: 1, over: "line" },
        ],
      },
    });
    p.warmAll(0);
    assert.deepEqual(played(p, "echinoderm", 15), { grew: 0, drawn: 0 });
  });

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
