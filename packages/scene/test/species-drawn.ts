/**
 * The species' assets as the repository holds them, the versions kept
 * for the stories that pin them, and a drawing of one: what
 * species.test.ts, species-kept.test.ts and the shares of
 * species-parts.ts all read them by.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

export type Species = Asset<SpeciesBody>;

export const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

export const NAMES = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""))
  .sort();

export const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

/** Replaced versions, kept for the stories that pin them. */
const KEPT_DIR = new URL("../rigs/kept/", import.meta.url);

export const KEPT = fs
  .readdirSync(KEPT_DIR)
  .flatMap((name) =>
    fs
      .readdirSync(new URL(`${name}/`, KEPT_DIR))
      .map((f) => ({ name, version: f.replace(/\.json$/, "") })),
  );

export const keptText = (name: string, version: string): string =>
  fs.readFileSync(new URL(`${name}/${version}.json`, KEPT_DIR), "utf8");

/** Versions a test made, by name and version, beside the repository's. */
export const made = new Map<string, Asset>();

export function read(name: string, version: string): Asset | undefined {
  const own = made.get(`${name}@${version}`);
  if (own !== undefined) {
    return own;
  }
  if (!NAMES.includes(name)) {
    return undefined;
  }
  const t = KEPT.some((k) => k.name === name && k.version === version)
    ? keptText(name, version)
    : text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
}

/** Every species pinned at the repository's version, as a story pins them. */
export const PINS: AssetTable = Object.fromEntries(
  NAMES.map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

export function draw(
  use: string,
  props: Record<string, unknown>,
  assets: AssetTable = PINS,
): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use, props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets });
}

/** A drawing that waits for its species, once they have come. */
export async function drawn(
  use: string,
  props: Record<string, unknown>,
  assets: AssetTable = PINS,
): Promise<Frame> {
  await draw(use, props, assets).pending;
  return draw(use, props, assets);
}

export function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}
