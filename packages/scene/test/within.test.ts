import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { withinMade } from "../scripts/within.ts";
import { SPECIES_WITHIN } from "../src/species-within.ts";

void suite("which parts are drawn within which", () => {
  void test("is what the species draw, at rest and close up", () => {
    assert.deepEqual(
      withinMade(),
      SPECIES_WITHIN,
      "run node packages/scene/scripts/within.ts",
    );
  });

  void test("holds a flower's pieces in the flower, and a pistil's in the pistil", () => {
    const rose = SPECIES_WITHIN.dog_rose!;
    assert.deepEqual(rose.ovary, ["flower", "pistil"]);
    assert.deepEqual(rose.anther, ["flower", "stamens"]);
    assert.deepEqual(rose.petal, ["flower"]);
    assert.equal(rose.flower, undefined);
    assert.deepEqual(SPECIES_WITHIN.zebrafish!.eye, ["head"]);
  });
});
