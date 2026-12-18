/**
 * The catalog of assets on this computer (notebooks/assets.md): the
 * anatomy figures, the species, and whatever else the catalog comes to
 * hold.
 *
 * An asset version is an object, named by its name and the digest of
 * its bytes, and never changes. This computer has three places for
 * them, read in order:
 *
 * - the seed: the scene package's anatomy/figures/ and rigs/species/,
 *   each asset's current version, and anatomy/kept/ and rigs/kept/,
 *   versions stories pinned that have since been redrawn; it ships with
 *   VizMode, so stories draw offline;
 * - the cache, `$VIZMODE_HOME/catalog/objects/<name>/<version>.json`,
 *   every version fetched from the site;
 * - the site's asset endpoint, `<site>/catalog/<name>/<version>.json`,
 *   where `catalogFromEnv()` says one may be reached (VIZMODE_SITE, as
 *   scene_new copies stories from), checked against its digest before
 *   it is kept.
 *
 * The index searched, and the fetching, are catalog.ts's.
 *
 * The engine's process reads objects from the seed and the cache alone
 * (`useLocalAssets`), never the network: a version a story draws is
 * fetched into the cache before the engine is asked to draw it, when
 * the story pins it (resolve) or is copied here (fork.ts).
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Asset } from "@vizmode/scene/catalog";
import { ASSET_NAME, ASSET_VERSION, assetFile } from "@vizmode/scene/catalog";
import { setAssetLoader } from "@vizmode/scene";

const SCENE = new URL("../", import.meta.resolve("@vizmode/scene"));

/** The seed's current figures. */
export const FIGURE_DIR = fileURLToPath(new URL("anatomy/figures/", SCENE));

/** The seed's current species. */
export const SPECIES_DIR = fileURLToPath(new URL("rigs/species/", SCENE));

/** The seed's folders of current versions, one a family. */
export const SEED_DIRS: readonly string[] = [FIGURE_DIR, SPECIES_DIR];

/** The seed's versions kept for the stories that pinned them. */
export const KEPT_DIRS: readonly string[] = [
  fileURLToPath(new URL("anatomy/kept/", SCENE)),
  fileURLToPath(new URL("rigs/kept/", SCENE)),
];

/**
 * The seed's current versions, every family's, by file name, sorted:
 * an asset's name is unique across families, so its file is too.
 */
export function seedFiles(): {
  readonly name: string;
  readonly file: string;
}[] {
  const out: { name: string; file: string }[] = [];
  for (const dir of SEED_DIRS) {
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (name.endsWith(".json")) {
        out.push({ name, file: path.join(dir, name) });
      }
    }
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** Whether the seed keeps a version as one that another replaced. */
export function isKept(name: string, version: string): boolean {
  return KEPT_DIRS.some((dir) =>
    fs.existsSync(path.join(dir, assetFile(name, version))),
  );
}

/** The catalog's folder in VizMode's home. */
export function catalogDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(
    env.VIZMODE_HOME ?? path.join(os.homedir(), ".vizmode"),
    "catalog",
  );
}

/** Where the versions fetched from the site are kept, in VizMode's home. */
export function objectsDir(): string {
  return path.join(catalogDir(), "objects");
}

/** An asset version's name: the first 16 hex digits of its bytes' SHA-256. */
export function assetVersion(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 16);
}

function readIf(file: string): string | undefined {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

/**
 * An asset version's bytes, from the seed or the cache, or undefined
 * where neither has it. Bytes whose digest is not the version are not
 * it, wherever they lie.
 */
export function localObject(
  name: string,
  version: string,
  cache: string = objectsDir(),
): string | undefined {
  if (!ASSET_NAME.test(name) || !ASSET_VERSION.test(version)) {
    return undefined;
  }
  for (const file of [
    ...SEED_DIRS.map((dir) => path.join(dir, `${name}.json`)),
    ...KEPT_DIRS.map((dir) => path.join(dir, assetFile(name, version))),
    path.join(cache, assetFile(name, version)),
  ]) {
    const text = readIf(file);
    if (text !== undefined && assetVersion(text) === version) {
      return text;
    }
  }
  return undefined;
}

/** Draws assets from the seed and the cache from now on (the engine's). */
export function useLocalAssets(cache?: string): void {
  setAssetLoader((name, version) => {
    const text = localObject(name, version, cache);
    return text === undefined ? undefined : (JSON.parse(text) as Asset);
  });
}
