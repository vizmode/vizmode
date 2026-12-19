/**
 * What is read of an encyclopedia's account (scripts/accounts.ts): where a
 * species lives, from an account of that species and of nothing wider, and
 * from a source of its own for one with no account (scripts/habitats.ts).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { habitatKeywordsOf, keywordsOf, rankOf } from "../scripts/accounts.ts";
import { HABITATS } from "../scripts/habitats.ts";

const SPECS = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "rigs",
  "specs",
);

/** An account's page, as far as it is read. */
const page = (rank: string): string => `
  <h1 class="rank--${rank}">
   Name
  </h1>
  <ul class="keywords">
   <li class="keywords-header"> Terrestrial Biomes </li>
   <li><a href="/glossary#desert">desert or dune</a></li>
   <li><span>forest</span></li>
  </ul>
  <ul class="keywords">
   <li class="keywords-header"> Conservation Status </li>
   <li><a href="/glossary#x">threatened</a></li>
  </ul>`;

void suite("an encyclopedia's account", () => {
  void test("says where a species lives, in the lists that tell it", () => {
    assert.equal(rankOf(page("Species")), "Species");
    assert.deepEqual(
      [...keywordsOf(page("Species"))],
      ["desert or dune", "forest"],
    );
  });

  void test("says nothing of a species when it is of a wider group, or of no rank", () => {
    for (const rank of ["Genus", "Family", "Order", "Phylum", "Unspecified"]) {
      assert.equal(keywordsOf(page(rank)).size, 0, rank);
    }
    assert.equal(keywordsOf("<html>No such account</html>").size, 0);
  });

  void test("a species with no account lives where a source of its own species says", () => {
    for (const [name, h] of Object.entries(HABITATS)) {
      const spec = JSON.parse(
        fs.readFileSync(path.join(SPECS, `${name}.json`), "utf8"),
      ) as { terms: { scientific?: string[] } };
      assert.deepEqual(
        [...habitatKeywordsOf(h, spec.terms.scientific?.[0])],
        h.keywords,
        name,
      );
    }
  });

  void test("refuses a source of another species, or of its genus, and a keyword that is not read", () => {
    const h = {
      of: "Hypsibius exemplaris",
      url: "https://example.org/",
      says: "ponds",
      keywords: ["lakes and ponds"],
    };
    assert.throws(() => habitatKeywordsOf(h, "Hypsibius dujardini"));
    assert.throws(() =>
      habitatKeywordsOf({ ...h, of: "Hypsibius" }, "Hypsibius exemplaris"),
    );
    assert.throws(() =>
      habitatKeywordsOf({ ...h, keywords: ["moss"] }, "Hypsibius exemplaris"),
    );
    assert.deepEqual(
      [...habitatKeywordsOf(h, "Hypsibius exemplaris")],
      ["lakes and ponds"],
    );
  });
});
