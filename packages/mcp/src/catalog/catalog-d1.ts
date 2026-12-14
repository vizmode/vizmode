/**
 * The catalog's index as D1 holds it, in the read model: the shape the
 * catalog's SQL (@vizmode/core/catalog) reads, over a D1 database.
 */

import type { CatalogDb } from "@vizmode/core/catalog";

/** The read model as the catalog's SQL reads it. */
export function db(reads: D1Database): CatalogDb {
  return {
    all: async (sql, params) =>
      (
        await reads
          .prepare(sql)
          .bind(...params)
          .all<Record<string, unknown>>()
      ).results,
  };
}
