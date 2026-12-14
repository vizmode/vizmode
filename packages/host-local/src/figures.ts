/**
 * The catalog of assets on this computer (notebooks/assets.md): the
 * anatomy figures, and whatever else the catalog comes to hold.
 *
 * An asset version is an object, named by its name and the digest of
 * its bytes, and never changes. This computer has three places for
 * them, read in order:
 *
 * - the seed: the scene package's anatomy/figures/, each figure's
 *   current version, and anatomy/kept/, versions stories pinned that
 *   have since been redrawn; it ships with VizMode, so stories draw
 *   offline;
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

const ANATOMY = new URL("../anatomy/", import.meta.resolve("@vizmode/scene"));

/** The seed's current figures. */
export const FIGURE_DIR = fileURLToPath(new URL("figures/", ANATOMY));

/** The seed's versions kept for the stories that pinned them. */
export const KEPT_DIR = fileURLToPath(new URL("kept/", ANATOMY));

/** The catalog's folder in VizMode's home. */
export function catalogDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(
    env.VIZMODE_HOME ?? path.join(os.homedir(), ".vizmode"),
    "catalog",
  );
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
  cache: string = path.join(catalogDir(), "objects"),
): string | undefined {
  if (!ASSET_NAME.test(name) || !ASSET_VERSION.test(version)) {
    return undefined;
  }
  for (const file of [
    path.join(FIGURE_DIR, `${name}.json`),
    path.join(KEPT_DIR, assetFile(name, version)),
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
export function useLocalAssets(): void {
  setAssetLoader((name, version) => {
    const text = localObject(name, version);
    return text === undefined ? undefined : (JSON.parse(text) as Asset);
  });
}
