/**
 * The catalog on this computer (figures.ts says where its objects
 * lie): the index searched, and the versions fetched from the site.
 *
 * The index is the seed's assets, with the site's index
 * (`<site>/catalog/index.json`, kept for a day) over them where there
 * is a site and it has a version newer than the seed's, in SQLite, ranked by core's catalog.ts as the hosted
 * service's D1 is. It is kept on disk, `index-<key>.sqlite`, named by
 * a digest of what it is built from: the index's format, the seed's
 * files (seedDigest) and the site's index as kept. A process opens the one that
 * matches, and builds it only when none does, so the catalog's size
 * costs a start nothing until the seed or the site's index changes
 * (notebooks/assets.md).
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  Candidate,
  Catalog,
  CatalogDb,
  CatalogEntry,
  SearchOptions,
} from "@vizmode/core";
import {
  entryOf,
  publishStatements,
  schemaStatements,
  sqlCatalog,
} from "@vizmode/core";
import type { Asset, AssetPin } from "@vizmode/scene/catalog";
import { CONDITIONS_AT, CONDITION_NAMES } from "@vizmode/scene/conditions";
import { FMA_CLASSES, FMA_CLASS_NAMES } from "@vizmode/scene/fma-classes";
import { FMA_REGIONS, FMA_SYSTEMS } from "@vizmode/scene/fma-filed";
import { GO_CLASSES } from "@vizmode/scene/go-classes";
import { HOSTS } from "@vizmode/scene/hosts";
import {
  ASSET_NAME,
  ASSET_VERSION,
  CATALOG_PATH,
  assetFile,
  assetProblems,
} from "@vizmode/scene/catalog";
import { MOTION_WORDS, SPECIES_MOTIONS } from "@vizmode/scene/species-motions";
import { TAXA, TAXON_NAMES } from "@vizmode/scene/taxa";
import { WAYS, WAY_WORDS } from "@vizmode/scene/ways";
import { SPECIES_WITHIN } from "@vizmode/scene/species-within";
import {
  assetVersion,
  catalogDir,
  isKept,
  localObject,
  seedFiles,
} from "./figures.ts";
import { siteOrigin } from "./fork.ts";

/**
 * Whether an entry of the site's index has what the index and its
 * answers read; one that has not is left out, never searched.
 */
function isEntry(value: unknown): value is CatalogEntry {
  const e = value as Partial<CatalogEntry> | null;
  return (
    typeof e === "object" &&
    e !== null &&
    typeof e.name === "string" &&
    ASSET_NAME.test(e.name) &&
    typeof e.version === "string" &&
    ASSET_VERSION.test(e.version) &&
    typeof e.title === "string" &&
    typeof e.family === "string" &&
    typeof e.standing === "string" &&
    Array.isArray(e.views) &&
    Array.isArray(e.parts) &&
    Array.isArray(e.terms) &&
    Array.isArray(e.sources)
  );
}

/** How long the site's index is kept before it is asked for again. */
const INDEX_AGE = 24 * 60 * 60 * 1000;

/** How long a request to the site may take, in milliseconds. */
const SITE_LIMIT = 10_000;

/**
 * What an index on disk holds, beyond the schema: raise it when the
 * rows publishStatements writes for an entry change, so that every
 * index kept is built again. 3: each part's classes (scene's
 * fma-classes.ts), whose table is in the key too, so a table made
 * again builds the index again. 4: species, each with the words of its
 * taxa (scene's taxa.ts, in the key as well) and the component that
 * draws it. 5: no classes for the bones other systems are drawn on.
 * 6: what commonly goes wrong with each part (scene's conditions.ts, in
 * the key too). 7: the seed's own entry over the site's for a version
 * the seed has, or has replaced. 8: where each species lives and how it
 * feeds (scene's ways.ts, in the key too). 9: what each species can do
 * (scene's species-motions.ts) and the classes of a cell's parts
 * (go-classes.ts), in the key with the rest. 10: a species' part filed
 * under the parts it is drawn within (scene's species-within.ts, in the
 * key too). 11: what a germ infects, and its signs (scene's hosts.ts, in
 * the key too). 12: what a part's name says of it in brackets is filed
 * with what is said of it, not with its name (core's nameAndClause).
 */
const INDEX_FORMAT = 12;

/** The seed's current assets, as the index holds them. */
export function seedEntries(): CatalogEntry[] {
  return seedFiles().map(({ file }) => {
    const text = fs.readFileSync(file, "utf8");
    return entryOf(
      JSON.parse(text) as Asset,
      assetVersion(text),
      Buffer.byteLength(text),
    );
  });
}

/**
 * A digest of the seed's files, their names and bytes. Reading every
 * file is the cost of a start that grows with the seed (a second at
 * 10,000 figures), so the digest is kept beside the index (seed.json)
 * with the files' names, sizes and times it was taken over, and taken
 * again only when one of those changed.
 */
function seedDigest(indexDir: string): string {
  const files = seedFiles();
  const listed = createHash("sha256");
  for (const { name, file } of files) {
    const st = fs.statSync(file);
    listed.update(`${name}\0${st.size}\0${st.mtimeMs}\0`);
  }
  const stats = listed.digest("hex");
  const memo = path.join(indexDir, "seed.json");
  try {
    const kept = JSON.parse(fs.readFileSync(memo, "utf8")) as {
      stats?: unknown;
      digest?: unknown;
    };
    if (kept.stats === stats && typeof kept.digest === "string") {
      return kept.digest;
    }
  } catch {
    // None kept yet, or unreadable: taken again.
  }
  const h = createHash("sha256");
  for (const { name, file } of files) {
    const bytes = fs.readFileSync(file);
    h.update(`${name}\0${bytes.length}\0`);
    h.update(bytes);
  }
  const digest = h.digest("hex");
  try {
    fs.mkdirSync(indexDir, { recursive: true });
    fs.writeFileSync(
      `${memo}.${process.pid}.part`,
      JSON.stringify({ stats, digest }),
    );
    fs.renameSync(`${memo}.${process.pid}.part`, memo);
  } catch {
    // Taken again at the next start.
  }
  return digest;
}

/** The digest an index on disk is named by: what it is built from. */
function indexKey(seed: string, site: string | undefined): string {
  const h = createHash("sha256");
  h.update(`format ${INDEX_FORMAT}\0${schemaStatements().join("\0")}\0`);
  h.update(`${JSON.stringify([FMA_CLASS_NAMES, FMA_CLASSES])}\0`);
  h.update(`${JSON.stringify([FMA_SYSTEMS, FMA_REGIONS])}\0`);
  h.update(`${JSON.stringify([CONDITION_NAMES, CONDITIONS_AT])}\0`);
  h.update(`${JSON.stringify(GO_CLASSES)}\0`);
  h.update(`${JSON.stringify([TAXON_NAMES, TAXA])}\0`);
  h.update(`${JSON.stringify([WAY_WORDS, WAYS])}\0`);
  h.update(`${JSON.stringify([MOTION_WORDS, SPECIES_MOTIONS])}\0`);
  h.update(`${JSON.stringify(SPECIES_WITHIN)}\0`);
  h.update(`${JSON.stringify(HOSTS)}\0`);
  h.update(`seed\0${seed}\0site\0${site ?? ""}`);
  return h.digest("hex").slice(0, 16);
}

export interface LocalCatalogOptions {
  /**
   * The site to fetch assets and their index from, or none: a catalog
   * of the seed alone, which reaches no other computer.
   */
  readonly site?: string;
  /**
   * The catalog's folder, catalogDir() unless given; with none given,
   * its index is kept in the system's temporary folder, so a catalog
   * of the seed alone writes nothing in VizMode's home.
   */
  readonly dir?: string;
}

/** The catalog on this computer. */
export class LocalCatalog implements Catalog {
  readonly #site: string | undefined;
  readonly #dir: string;
  readonly #indexDir: string;
  #db: Promise<CatalogDb> | undefined;
  #open: DatabaseSync | undefined;
  #built = 0;

  constructor(o: LocalCatalogOptions = {}) {
    this.#site = o.site;
    this.#dir = o.dir ?? catalogDir();
    this.#indexDir = o.dir ?? path.join(os.tmpdir(), "vizmode-catalog");
  }

  get objects(): string {
    return path.join(this.#dir, "objects");
  }

  async resolve(
    names: readonly string[],
  ): Promise<Readonly<Record<string, AssetPin>>> {
    const pins = await sqlCatalog(await this.#index()).resolve(names);
    // Each version pinned is here before a beat draws it.
    await this.fetchAll(pins);
    return pins;
  }

  async search(
    query: string,
    options?: SearchOptions,
  ): Promise<readonly Candidate[]> {
    return sqlCatalog(await this.#index()).search(query, options);
  }

  /**
   * An asset version's bytes: from the seed or the cache, or else
   * fetched from the site and kept. Undefined where none has it; throws
   * where the site could not be reached.
   */
  async object(name: string, version: string): Promise<string | undefined> {
    const here = localObject(name, version, this.objects);
    if (here !== undefined || this.#site === undefined) {
      return here;
    }
    const url = `${this.#site}${CATALOG_PATH}${assetFile(name, version)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(SITE_LIMIT) });
    if (res.status === 404) {
      return undefined;
    }
    if (!res.ok) {
      throw new Error(`${url} answered ${res.status}`);
    }
    const text = await res.text();
    if (assetVersion(text) !== version) {
      throw new Error(`${url} is not the version it names`);
    }
    const problems = assetProblems(JSON.parse(text), { pinned: true });
    if (problems.length > 0) {
      throw new Error(`${url} is not an asset: ${problems[0]}`);
    }
    const file = path.join(this.objects, assetFile(name, version));
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(`${file}.part`, text);
    await fs.promises.rename(`${file}.part`, file);
    return text;
  }

  /** Makes sure each version pinned is on this computer, where it can be. */
  async fetchAll(pins: Readonly<Record<string, AssetPin>>): Promise<void> {
    await Promise.all(
      Object.entries(pins).map(async ([name, pin]) => {
        try {
          await this.object(name, pin.version);
        } catch {
          // Said when a beat draws it: the figure could not be found.
        }
      }),
    );
  }

  /** The index, built once, and again once the site's is a day old. */
  #index(): Promise<CatalogDb> {
    if (
      this.#db === undefined ||
      (this.#site !== undefined && Date.now() - this.#built > INDEX_AGE)
    ) {
      this.#built = Date.now();
      const building = this.#build();
      // A failure is not kept: the next call builds again.
      building.catch(() => {
        if (this.#db === building) {
          this.#db = undefined;
        }
      });
      this.#db = building;
    }
    return this.#db;
  }

  /**
   * The index this seed and this site's index make: the one on disk
   * named by their digest, else built there; in memory where the disk
   * cannot keep one.
   */
  async #build(): Promise<CatalogDb> {
    const site = this.#site === undefined ? undefined : await this.#siteText();
    let db: DatabaseSync;
    try {
      const file = path.join(
        this.#indexDir,
        `index-${indexKey(seedDigest(this.#indexDir), site)}.sqlite`,
      );
      if (!fs.existsSync(file)) {
        await this.#write(file, site);
      }
      db = new DatabaseSync(file, { readOnly: true });
    } catch {
      db = new DatabaseSync(":memory:");
      fill(db, site);
    }
    this.#open?.close();
    this.#open = db;
    return {
      all: (sql, params) =>
        Promise.resolve(
          db.prepare(sql).all(...params) as Record<string, unknown>[],
        ),
    };
  }

  /**
   * Builds the index into `file`, beside it first and then put in
   * place, so another process never opens half of one; the indexes it
   * replaces go.
   */
  async #write(file: string, site: string | undefined): Promise<void> {
    await fs.promises.mkdir(this.#indexDir, { recursive: true });
    const part = `${file}.${process.pid}.part`;
    try {
      const db = new DatabaseSync(part);
      try {
        fill(db, site);
      } finally {
        db.close();
      }
      await fs.promises.rename(part, file);
    } finally {
      await fs.promises.rm(part, { force: true });
    }
    const name = path.basename(file);
    for (const old of await fs.promises.readdir(this.#indexDir)) {
      if (/^index-[0-9a-f]{16}\.sqlite$/.test(old) && old !== name) {
        await fs.promises.rm(path.join(this.#indexDir, old), { force: true });
      }
    }
  }

  /**
   * The site's index as kept, its text: kept for a day, then asked for
   * again, and the copy kept if the site is out of reach.
   */
  async #siteText(): Promise<string | undefined> {
    const file = path.join(this.#dir, "index.json");
    let kept: string | undefined;
    let age = Infinity;
    try {
      kept = await fs.promises.readFile(file, "utf8");
      age = Date.now() - (await fs.promises.stat(file)).mtimeMs;
    } catch {
      kept = undefined;
    }
    if (kept !== undefined && age < INDEX_AGE) {
      return kept;
    }
    try {
      const res = await fetch(`${this.#site}${CATALOG_PATH}index.json`, {
        signal: AbortSignal.timeout(SITE_LIMIT),
      });
      if (!res.ok) {
        throw new Error(`the site's catalog answered ${res.status}`);
      }
      const text = await res.text();
      if (siteEntries(text) === undefined) {
        throw new Error("the site's catalog is not one this VizMode reads");
      }
      await fs.promises.mkdir(this.#dir, { recursive: true });
      await fs.promises.writeFile(`${file}.part`, text);
      await fs.promises.rename(`${file}.part`, file);
      return text;
    } catch {
      return kept;
    }
  }
}

/**
 * The entries of the site's index, as `/catalog/index.json` serves it;
 * undefined for one this VizMode cannot read. An entry without what the
 * index and its answers read is left out, never searched.
 */
function siteEntries(text: string): CatalogEntry[] | undefined {
  try {
    const index = JSON.parse(text) as { format?: unknown; entries?: unknown };
    return index.format === 1 && Array.isArray(index.entries)
      ? (index.entries as unknown[]).filter(isEntry)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Writes the index: the newer of the seed's entry and the site's for
 * each asset. A version the seed has, or keeps as one it replaced, is no
 * newer than the seed's own, so the seed's stands, its words made by
 * this code; any other the site has is one published since.
 */
function fill(db: DatabaseSync, site: string | undefined): void {
  const seed = seedEntries();
  const has = new Map(seed.map((e) => [e.name, e.version]));
  const fromSite = (site === undefined ? [] : (siteEntries(site) ?? [])).filter(
    (e) =>
      !has.has(e.name) ||
      (has.get(e.name) !== e.version && !isKept(e.name, e.version)),
  );
  const on = new Set(fromSite.map((e) => e.name));
  db.exec("BEGIN");
  try {
    for (const sql of schemaStatements()) {
      db.exec(sql);
    }
    for (const e of [...seed.filter((e) => !on.has(e.name)), ...fromSite]) {
      for (const { sql, params } of publishStatements(e, "")) {
        db.prepare(sql).run(...params);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/**
 * The catalog the person's own server uses: the seed, the cache, and
 * the site VIZMODE_SITE names (vizmode.ai unless said). A test makes
 * its own, of the seed alone, so it reaches no other computer.
 */
export function catalogFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): LocalCatalog {
  return new LocalCatalog({ site: siteOrigin(env), dir: catalogDir(env) });
}
