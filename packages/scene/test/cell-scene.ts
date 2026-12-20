/**
 * The cells cell.test.ts and the files of its labels draw, their assets
 * pinned to the library's own, and a scene of them drawn as a story
 * would draw it.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
export const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

export const CELLS = [
  "animal_cell",
  "plant_cell",
  "e_coli",
  "budding_yeast",
  "paramecium",
  "amoeba",
  "euglena_gracilis",
  "neuron",
  "synapse",
  "red_blood_cell",
  "neutrophil",
  "lymphocyte",
];

/** What the library draws of the body's cells by other forms than Cell. */
export const OTHERS = ["muscle_fiber", "sarcomere", "intestinal_epithelium"];

const PINS: AssetTable = Object.fromEntries(
  [...CELLS, ...OTHERS, "red_fox"].map((n) => [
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

export function draw(nodes: Scene["nodes"]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
    { assets: PINS },
  );
}

export async function settled(nodes: Scene["nodes"]): Promise<Frame> {
  await draw(nodes).pending;
  return draw(nodes);
}

/** Every key a frame's marks are drawn under. */
export const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

export const asset = (name: string): Asset<SpeciesBody> =>
  JSON.parse(text(name)) as Asset<SpeciesBody>;
