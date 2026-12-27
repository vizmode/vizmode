/**
 * The words drawings carry are large enough to read when a drawing has
 * the frame to itself, as large as a story can make it without a closer
 * camera. One species of each component is drawn, at rest and in every
 * state that `PLAN_SHOWS` lists.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { PLAN_SHOWS } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const SPECS = new URL("../rigs/specs/", import.meta.url);

/**
 * Those with a label still too small. The list is only to shrink: a
 * drawing whose labels are fixed comes off it, and no new one goes on.
 */
const TOO_SMALL: ReadonlySet<string> = new Set([
  "ApoptosisPathways",
  "Atp",
  "CambrianExplosion",
  "Cloning",
  "Complement",
  "CoralReef",
  "Dialysis",
  "Digestion",
  "Dna",
  "Endocytosis",
  "FattyLiver",
  "Fermentation",
  "Gastrulation",
  "Glaucoma",
  "Gluconeogenesis",
  "GutBrain",
  "Heartworm",
  "Homology",
  "Inheritance",
  "KidneyStone",
  "LoopOfHenle",
  "MassExtinctions",
  "Migration",
  "NaturalSelection",
  "Osteoporosis",
  "Oxygenation",
  "Placenta",
  "ReflexArc",
  "Ribosome",
  "Sepsis",
  "SickleCell",
  "Sleep",
  "Smell",
  "StomachAcid",
  "Taste",
  "Tooth",
  "VentilationPerfusion",
  "WesternBlot",
]);

void suite("the words in drawings", () => {
  void test("can be read when a drawing has the frame to itself", async () => {
    const shaper = await testShaper();
    const small = new Map<string, string>();
    const seen = new Set<string>();
    for (const file of fs.readdirSync(SPECS).toSorted()) {
      const { plan, build } = JSON.parse(
        fs.readFileSync(new URL(file, SPECS), "utf8"),
      ) as { plan: string; build: Record<string, unknown> };
      if (seen.has(plan)) {
        continue;
      }
      seen.add(plan);
      for (const state of [{}, ...(PLAN_SHOWS[plan] ?? [])]) {
        const frame = evaluateScene(
          {
            name: "alone",
            params: {},
            camera: {},
            nodes: [
              {
                id: "it",
                use: plan,
                props: { ...build, ...state },
                place: [{ at: "center" }, { fit: true }],
              },
            ],
          },
          STANDARD_COMPONENTS,
          shaper,
        );
        const issue = frame.issues.find((i) =>
          i.message.includes("under the legible minimum"),
        );
        if (issue !== undefined) {
          small.set(plan, `${plan} ${JSON.stringify(state)}: ${issue.message}`);
          break;
        }
      }
    }
    assert.ok(seen.size > 100, "the specs were read");
    assert.deepEqual(
      [...small].filter(([plan]) => !TOO_SMALL.has(plan)).map(([, m]) => m),
      [],
      "make the label larger",
    );
    assert.deepEqual(
      [...TOO_SMALL].filter((plan) => !small.has(plan)),
      [],
      "its labels can be read now: take it off the list",
    );
  });
});
