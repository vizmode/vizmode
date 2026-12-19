/**
 * What is read of an encyclopedia's account (scripts/accounts.ts): where a
 * species lives, from an account of that species and of nothing wider.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { keywordsOf, rankOf } from "../scripts/accounts.ts";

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
});
