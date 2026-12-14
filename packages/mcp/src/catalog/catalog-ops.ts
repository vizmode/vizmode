/**
 * What the service does with the catalog (catalog.ts): a session's
 * search and resolution, from D1, and an object or the index, from
 * R2, for the site and the isolates. All reads; the publish script is
 * the only writer (catalog-publish.ts).
 */

import type { Catalog, CatalogDb } from "@vizmode/core/catalog";
import { sqlCatalog } from "@vizmode/core/catalog";
import { parseAssetFile } from "@vizmode/scene/catalog";
import type { Env } from "../cloudflare.ts";
import { INDEX_MAX_AGE, OBJECT_CACHE } from "./catalog.ts";
import * as CatalogR2 from "./catalog-r2.ts";

/** The read model as the catalog's SQL reads it. */
export function catalogDb(db: D1Database): CatalogDb {
  return {
    all: async (sql, params) =>
      (
        await db
          .prepare(sql)
          .bind(...params)
          .all<Record<string, unknown>>()
      ).results,
  };
}

/** The catalog a session searches and pins from: the index in D1. */
export function catalogOf(env: Pick<Env, "reads">): Catalog {
  return sqlCatalog(catalogDb(env.reads));
}

/**
 * An asset version's bytes by its file in the catalog
 * ("knee/0c2657e8715e4bbd.json"), or null for a file that names none.
 */
export async function objectOf(
  env: Pick<Env, "media">,
  file: string,
): Promise<ArrayBuffer | null> {
  const asked = parseAssetFile(file);
  return asked === undefined
    ? null
    : CatalogR2.getObject(env.media, asked.name, asked.version);
}

/** The index's entries as published, or null before the first publish. */
export function indexOf(env: Pick<Env, "media">): Promise<string | null> {
  return CatalogR2.getIndex(env.media);
}

/**
 * What the site serves at `/catalog/<file>`: an asset version, kept for
 * good, or the index, kept a few minutes; readable from any origin, as
 * the player's chunks are, since a view in Claude fetches them. Null
 * for a file there is none of.
 */
export async function served(
  env: Pick<Env, "media">,
  file: string,
): Promise<Response | null> {
  const index = file === "index.json";
  const body = index ? await indexOf(env) : await objectOf(env, file);
  if (body === null) {
    return null;
  }
  return new Response(body, {
    headers: {
      "content-type": "application/json",
      "cache-control": index
        ? `public, max-age=${INDEX_MAX_AGE}`
        : OBJECT_CACHE,
      "access-control-allow-origin": "*",
    },
  });
}
