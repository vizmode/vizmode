/**
 * A beat's warming within its bounds (warm.ts, #240): no step costs
 * more than a still page absorbs without visibly freezing, and no
 * figure keeps more drawings than a story of a dozen can hold on a
 * phone. Counted, never timed (warm-cost.ts).
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { Beat } from "../src/beat.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";
import { FIGURE_NUMBERS, STEP_NS, warmingCost } from "./warm-cost.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
const versionOf = (t: string): string =>
  createHash("sha256").update(t).digest("hex").slice(0, 16);

/**
 * Each plan's warming held to the bounds: a species, how it is shown,
 * and the prop a beat carries from rest, to 1 or, for a count, past a
 * lap.
 */
const CASES: readonly [
  string,
  string,
  Record<string, unknown>,
  string,
  number,
][] = [
  ["Annelid", "peacock_worm", {}, "withdraw", 1],
  ["Annelid", "common_earthworm", {}, "crawl", 1.3],
  ["Arachnid", "emperor_scorpion", {}, "stride", 1.3],
  ["Cephalopod", "common_octopus", {}, "crawl", 1.3],
  ["Chelonian", "green_sea_turtle", {}, "swim", 1.3],
  ["Cnidarian", "moon_jelly", {}, "flat", 1],
  ["Cnidarian", "beadlet_anemone", {}, "contract", 1],
  ["Coral", "grooved_brain_coral", {}, "extend", 1],
  ["Coral", "staghorn_coral", {}, "bleach", 1],
  ["Coral", "grooved_brain_coral", { view: "above" }, "bleach", 1],
  ["Coral", "table_coral", { view: "close" }, "bleach", 1],
  ["Coral", "staghorn_coral", { section: true }, "bleach", 1],
  ["Crustacean", "american_lobster", {}, "stride", 1.3],
  ["Gastropod", "garden_snail", {}, "glide", 1.3],
  ["Insect", "monarch_butterfly", {}, "fly", 1.3],
  ["Plant", "white_water_lily", {}, "grow", 1],
  ["Plant", "common_sunflower", { organ: "flower" }, "open", 1],
  ["Plant", "english_oak", {}, "grow", 1],
  ["Sponge", "giant_barrel_sponge", {}, "flow", 1.3],
];

const PINS: AssetTable = Object.fromEntries(
  [...new Set(CASES.map((c) => c[1]))].map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

setAssetLoader((name, version) => {
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

/** A figure added as `asset`, its `prop` carried by a param from rest to `to` over a line. */
function carried(
  id: string,
  use: string,
  props: Record<string, unknown>,
  prop: string,
  to: number,
): Beat {
  return {
    params: { e: { value: 0, min: 0, max: Math.max(1, to) } },
    script: [
      { add: { id, use, props: { ...props, [prop]: { $: "e" } } } },
      { say: "It moves." },
      { animate: "e", to, over: "line" },
    ],
  };
}

void suite("a beat's warming, within its bounds", () => {
  for (const [use, asset, show, prop, to] of CASES) {
    void test(`${asset} ${JSON.stringify(show)}, ${prop} carried`, async () => {
      const beat = carried("n", use, { asset, ...show }, prop, to);
      // The first warming loads the asset; the second is measured.
      warmingCost(beat, STANDARD_COMPONENTS, shaper, { assets: PINS });
      await new Promise((r) => setTimeout(r, 0));
      const cost = warmingCost(
        carried(`m`, use, { asset, ...show }, prop, to),
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
      assert.ok(
        cost.worst <= STEP_NS,
        `moment ${cost.worstAt} costs ${(cost.worst / 1e6).toFixed(1)} ms of the M1 Max, over ${STEP_NS / 1e6}`,
      );
      assert.ok(
        cost.held <= FIGURE_NUMBERS,
        `its parts hold ${cost.held} numbers, over ${FIGURE_NUMBERS}`,
      );
    });
  }
});
