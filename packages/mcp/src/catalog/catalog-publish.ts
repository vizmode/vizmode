/**
 * Publishing assets (catalog.ts): what the publish script does
 * (scripts/catalog.ts), against production through Cloudflare's API,
 * or against a test's bindings. It is the catalog's only writer.
 *
 * Each asset version is checked against the contract (scene's
 * assetProblems) and named by the digest of its bytes; its object is
 * put in R2 unless already there, since the same name is the same
 * bytes for good; its row is kept in CatalogVersion; and a current
 * version becomes its asset's entry, indexed for search. Then the
 * index's entries are written for the site to serve. All of it may be
 * done again, or broken off and done again, with nothing the worse:
 * objects go first, so no entry names an object that is not there.
 *
 * A new version keeps every part key of the one it follows, since a
 * story names parts by key and a story told to take the newest
 * versions (core's "newest") must find each part it names. One that
 * drops a key is refused, naming it: a part that goes is a new asset.
 */

import type { CatalogEntry } from "@vizmode/core/catalog";
import {
  entryOf,
  publishStatements,
  schemaStatements,
} from "@vizmode/core/catalog";
import type { Asset } from "@vizmode/scene/catalog";
import { assetProblems } from "@vizmode/scene/catalog";
import { INDEX_KEY, objectKey } from "./catalog.ts";

/** One statement and its parameters. */
export interface Stmt {
  readonly sql: string;
  readonly params: readonly (string | number)[];
}

/** Where a publish writes: the read model and the bucket. */
export interface PublishTarget {
  /**
   * Runs statements in order. Not as one transaction: a publish broken
   * off part way leaves no entry unindexed for long, since the next
   * writes again any entry whose words are not indexed.
   */
  run(statements: readonly Stmt[]): Promise<void>;
  all(
    sql: string,
    params: readonly (string | number)[],
  ): Promise<readonly Record<string, unknown>[]>;
  hasObject(key: string): Promise<boolean>;
  putObject(key: string, text: string, type: string): Promise<void>;
}

/** An asset version to publish: its file's text, and whether it is the current one. */
export interface AssetFile {
  readonly text: string;
  /**
   * The asset's current version, which search finds and a story takes
   * when it first draws it; else one kept for the stories pinned to it.
   */
  readonly current: boolean;
  /** Where it came from, for errors. */
  readonly from: string;
}

/** What a publish did. */
export interface Published {
  /** Assets whose current version changed, "knee 0c2657e8715e4bbd". */
  readonly current: readonly string[];
  /** Objects put in the bucket. */
  readonly uploaded: number;
  /** Versions already published, left alone. */
  readonly unchanged: number;
  /** Assets in the index's entries. */
  readonly indexed: number;
}

/** An asset version's name: the first 16 hex digits of its bytes' SHA-256. */
export async function versionOf(text: string): Promise<string> {
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );
  return Array.from(hash.subarray(0, 8), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Checks every file and works out what publishing them changes, without
 * writing: the errors, each naming its file, or what to write.
 */
async function plan(
  target: PublishTarget,
  files: readonly AssetFile[],
): Promise<
  | { readonly errors: readonly string[] }
  | {
      readonly versions: readonly {
        readonly asset: Asset;
        readonly text: string;
        readonly version: string;
        readonly current: boolean;
      }[];
    }
> {
  const errors: string[] = [];
  const versions: {
    asset: Asset;
    text: string;
    version: string;
    current: boolean;
  }[] = [];
  const currents = new Map<string, string>();
  for (const f of files) {
    let value: unknown;
    try {
      value = JSON.parse(f.text);
    } catch {
      errors.push(`${f.from}: not JSON`);
      continue;
    }
    const problems = assetProblems(value, { pinned: !f.current });
    if (problems.length > 0) {
      errors.push(...problems.map((p) => `${f.from}: ${p}`));
      continue;
    }
    const asset = value as Asset;
    if (f.current) {
      const had = currents.get(asset.name);
      if (had !== undefined) {
        errors.push(
          `${f.from}: "${asset.name}" is also ${had}; an asset has one current version`,
        );
        continue;
      }
      currents.set(asset.name, f.from);
    }
    versions.push({
      asset,
      text: f.text,
      version: await versionOf(f.text),
      current: f.current,
    });
  }
  // A new current version keeps every part key of the one it follows.
  const names = [...currents.keys()];
  for (let i = 0; i < names.length; i += 50) {
    const some = names.slice(i, i + 50);
    const rows = await target.all(
      `SELECT name, version, entry FROM CatalogAsset WHERE name IN (${some.map(() => "?").join(", ")})`,
      some,
    );
    for (const r of rows) {
      const was = JSON.parse(String(r.entry)) as CatalogEntry;
      const now = versions.find((v) => v.current && v.asset.name === was.name);
      if (now === undefined || now.version === was.version) {
        continue;
      }
      const keys = new Set(now.asset.parts.map((p) => p.key));
      const gone = [...was.parts.map((p) => p.key), ...(was.kept ?? [])].filter(
        (k) => !keys.has(k),
      );
      if (gone.length > 0) {
        errors.push(
          `${currents.get(was.name)!}: the new version of "${was.name}" has no ${gone.map((k) => `"${k}"`).join(", ")}, which the current one (${was.version}) has; a story names parts by key, so a version keeps every key of the one it follows, and a part that goes makes a new asset`,
        );
      }
    }
  }
  return errors.length > 0 ? { errors } : { versions };
}

/**
 * Publishes asset files: throws an Error listing every file refused,
 * with nothing written; else writes and says what it did. `now` is the
 * moment it publishes, as an ISO date.
 */
export async function publishCatalog(
  target: PublishTarget,
  files: readonly AssetFile[],
  now: string,
): Promise<Published> {
  for (const sql of schemaStatements()) {
    await target.run([{ sql, params: [] }]);
  }
  const planned = await plan(target, files);
  if ("errors" in planned) {
    throw new Error(
      `the catalog was not published:\n  ${planned.errors.join("\n  ")}`,
    );
  }
  let uploaded = 0;
  let unchanged = 0;
  const current: string[] = [];
  for (const v of planned.versions) {
    const key = objectKey(v.asset.name, v.version);
    if (!(await target.hasObject(key))) {
      await target.putObject(key, v.text, "application/json");
      uploaded += 1;
    }
    const bytes = new TextEncoder().encode(v.text).length;
    const entry = entryOf(v.asset, v.version, bytes);
    const statements = publishStatements(entry, now);
    if (!v.current) {
      // Kept for the stories pinned to it, and no longer current.
      await target.run([statements[0]!]);
      continue;
    }
    // The same entry, with its words indexed, is left alone; one whose
    // words a publish broken off left out is written again.
    const rows = await target.all(
      "SELECT a.entry AS entry, s.rowid AS indexed FROM CatalogAsset a LEFT JOIN CatalogSearch s ON s.rowid = a.rowid WHERE a.name = ?",
      [entry.name],
    );
    if (
      rows[0] !== undefined &&
      rows[0].indexed !== null &&
      String(rows[0].entry) === JSON.stringify(entry)
    ) {
      unchanged += 1;
      continue;
    }
    await target.run(statements);
    current.push(`${entry.name} ${entry.version}`);
  }
  const entries = await target.all(
    "SELECT entry FROM CatalogAsset WHERE standing != 'retired' ORDER BY name",
    [],
  );
  const index = `{"format":1,"entries":[${entries.map((r) => String(r.entry)).join(",")}]}\n`;
  await target.putObject(INDEX_KEY, index, "application/json");
  return { current, uploaded, unchanged, indexed: entries.length };
}

/**
 * What a publish needs of a Worker's bindings, D1's and R2's, as the
 * scripts see them without the Workers' types.
 */
interface Bound {
  bind(...values: unknown[]): Bound;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface PublishBindings {
  readonly reads: {
    prepare(sql: string): Bound;
  };
  readonly media: {
    head(key: string): Promise<unknown>;
    put(
      key: string,
      value: string,
      options: { httpMetadata: { contentType: string } },
    ): Promise<unknown>;
  };
}

/** A publish target over a Worker's bindings: a test's, or local development's. */
export function bindingsTarget(env: PublishBindings): PublishTarget {
  return {
    // One statement at a time, as through Cloudflare's API: a publish
    // broken off part way is put right by the next (publishCatalog).
    run: async (statements) => {
      for (const s of statements) {
        await env.reads
          .prepare(s.sql)
          .bind(...s.params)
          .run();
      }
    },
    all: async (sql, params) =>
      (
        await env.reads
          .prepare(sql)
          .bind(...params)
          .all<Record<string, unknown>>()
      ).results,
    hasObject: async (key) => (await env.media.head(key)) !== null,
    putObject: async (key, text, type) => {
      await env.media.put(key, text, { httpMetadata: { contentType: type } });
    },
  };
}
