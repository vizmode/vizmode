/**
 * The catalog on this computer (catalog.ts): its index is the seed's
 * figures with the site's index over them, kept on disk under a digest
 * of both, so a start opens it rather than building it, and builds a
 * new one only when the seed or the site's index changed.
 *
 * The site's index here is one kept on disk, fresh, so nothing asks
 * the site for it; the site named is never reached.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import type { CatalogEntry } from "@vizmode/core";
import { LocalCatalog, seedEntries } from "../src/catalog.ts";
import { SPECIES_DIR } from "../src/figures.ts";
import { tempDir } from "./temp.ts";

/** A site no request reaches: the kept index is fresh. */
const SITE = "http://127.0.0.1:9";

const knee = seedEntries().find((e) => e.name === "knee")!;

/** An entry the seed has not got, as the site's index would list it. */
function entry(name: string, title: string): CatalogEntry {
  return { ...knee, name, title };
}

function keep(dir: string, entries: readonly CatalogEntry[]): void {
  fs.writeFileSync(
    path.join(dir, "index.json"),
    JSON.stringify({ format: 1, entries }),
  );
}

const indexes = (dir: string) =>
  fs.readdirSync(dir).filter((f) => /^index-[0-9a-f]{16}\.sqlite$/.test(f));

async function names(c: LocalCatalog, query: string): Promise<string[]> {
  return (await c.search(query)).map((x) => x.name);
}

void suite("the catalog on this computer", () => {
  void test("keeps its index on disk, opened again rather than built", async () => {
    const dir = await tempDir("vizmode-catalog-");
    keep(dir, [entry("patella_study", "The kneecap, studied")]);
    const first = new LocalCatalog({ site: SITE, dir });
    assert.equal((await names(first, "kneecap studied"))[0], "patella_study");
    assert.ok((await names(first, "heart chambers")).includes("heart_inside"));
    const [built] = indexes(dir);
    assert.ok(built !== undefined, "an index on disk");
    const when = fs.statSync(path.join(dir, built)).mtimeMs;

    const again = new LocalCatalog({ site: SITE, dir });
    assert.equal((await names(again, "kneecap studied"))[0], "patella_study");
    assert.deepEqual(indexes(dir), [built], "the same one");
    assert.equal(fs.statSync(path.join(dir, built)).mtimeMs, when);
  });

  void test("builds a new one when the site's index changes, and the old goes", async () => {
    const dir = await tempDir("vizmode-catalog-");
    keep(dir, [entry("patella_study", "The kneecap, studied")]);
    await names(new LocalCatalog({ site: SITE, dir }), "knee");
    const [was] = indexes(dir);
    keep(dir, [entry("menisci_study", "The menisci, studied")]);
    const c = new LocalCatalog({ site: SITE, dir });
    assert.equal((await names(c, "menisci"))[0], "menisci_study");
    assert.ok(!(await names(c, "kneecap studied")).includes("patella_study"));
    const now = indexes(dir);
    assert.equal(now.length, 1);
    assert.notEqual(now[0], was);
  });

  void test("the newer of the seed's version and the site's is the current one", async () => {
    const seed = seedEntries().find((e) => e.name === "cheetah")!;
    const { follows } = JSON.parse(
      fs.readFileSync(path.join(SPECIES_DIR, "cheetah.json"), "utf8"),
    ) as { follows: string };
    const current = async (version: string): Promise<CatalogEntry> => {
      const dir = await tempDir("vizmode-catalog-");
      keep(dir, [{ ...seed, version, title: "The site's cheetah" }]);
      const c = new LocalCatalog({ site: SITE, dir });
      return (await c.search("cheetah"))[0]!;
    };
    // A site not yet deployed, or its index kept from before this
    // checkout was updated: the seed has replaced its version.
    const behind = await current(follows);
    assert.equal(behind.version, seed.version);
    assert.equal(behind.title, seed.title);
    // The same version: the entry this code makes of it.
    assert.equal((await current(seed.version)).title, seed.title);
    // A version this checkout has never had is one published since.
    const ahead = await current("0123456789abcdef");
    assert.equal(ahead.version, "0123456789abcdef");
    assert.equal(ahead.title, "The site's cheetah");
  });

  void test("of the seed alone, it writes nothing in VizMode's home", async () => {
    const home = await tempDir("vizmode-catalog-home-");
    const was = process.env.VIZMODE_HOME;
    process.env.VIZMODE_HOME = home;
    try {
      const c = new LocalCatalog();
      assert.equal((await names(c, "knee from the side"))[0], "knee_side");
      assert.deepEqual(fs.readdirSync(home), []);
    } finally {
      if (was === undefined) {
        delete process.env.VIZMODE_HOME;
      } else {
        process.env.VIZMODE_HOME = was;
      }
    }
  });
});
