import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { motionsMade } from "../scripts/motions.ts";
import { PLAN_MOTIONS } from "../src/plan-motions.ts";
import { MOTION_WORDS, SPECIES_MOTIONS } from "../src/species-motions.ts";
import { BUILD_PROPS } from "../src/species.ts";

void suite("what species can do", () => {
  void test("every body plan says what it does, and each motion is one of some species", () => {
    assert.deepEqual(
      Object.keys(PLAN_MOTIONS).toSorted(),
      Object.keys(BUILD_PROPS).toSorted(),
    );
    for (const [plan, motions] of Object.entries(PLAN_MOTIONS)) {
      for (const [i, m] of motions.entries()) {
        assert.ok(
          Object.values(SPECIES_MOTIONS).some(
            ([p, ...takes]) => p === plan && takes.includes(i),
          ),
          `${plan}: no species takes ${JSON.stringify(m.set)}`,
        );
      }
    }
  });

  void test("is what the species draw: a bird that can't fly doesn't, and a plant cell never divides", () => {
    assert.deepEqual(
      motionsMade(),
      { words: MOTION_WORDS, species: SPECIES_MOTIONS },
      "run node packages/scene/scripts/motions.ts",
    );
    const takes = (name: string): string[] => {
      const [plan, ...is] = SPECIES_MOTIONS[name] ?? [""];
      return is.map((i) => MOTION_WORDS[plan]![i]![0]);
    };
    assert.ok(takes("bald_eagle").includes("flap"));
    assert.ok(!takes("emperor_penguin").includes("flap"));
    assert.ok(takes("red_eyed_tree_frog").includes("hop"));
    assert.ok(takes("animal_cell").includes("divide"));
    // It only loses its water: limp, and drawn in from its wall.
    assert.deepEqual([...new Set(takes("plant_cell"))], ["osmosis"]);
  });
});
