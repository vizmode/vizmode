/**
 * The catalog of assets, hosted (notebooks/assets.md): the anatomy
 * figures, and whatever families follow them, each version an
 * immutable object named by the digest of its bytes (scene's
 * catalog.ts).
 *
 * - The objects live in R2, in the media bucket under `catalog/`
 *   (catalog-r2.ts), and the site serves each at
 *   `/catalog/<name>/<version>.json`, cached for good.
 * - The index lives in the read model's D1 (core's CATALOG_SCHEMA:
 *   CatalogAsset, CatalogVersion and the full-text CatalogSearch), and
 *   a copy of its entries in R2 (`catalog/index.json`), which a
 *   computer's own VizMode fetches to search offline.
 * - Its one writer is the publish script (scripts/catalog.ts), which
 *   the deploy runs before it deploys the Workers (catalog-publish.ts).
 *   No Durable Object is on its path: the engine reads an object from
 *   R2 through a binding, and a session searches and resolves names in
 *   D1 (catalog-ops.ts).
 */

import { CATALOG_PATH, assetFile } from "@vizmode/scene/catalog";

/** Where the bucket keeps an asset version. */
export function objectKey(name: string, version: string): string {
  return `catalog/${assetFile(name, version)}`;
}

/** Where the bucket keeps the index's entries, as the site serves them. */
export const INDEX_KEY = "catalog/index.json";

/** Where the site serves the index. */
export const INDEX_PATH = `${CATALOG_PATH}index.json`;

/** How long a browser or the edge keeps the index, in seconds. */
export const INDEX_MAX_AGE = 300;

/** How an asset version is served: it never changes. */
export const OBJECT_CACHE = "public, max-age=31536000, immutable";
