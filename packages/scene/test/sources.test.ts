import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { SOURCE_ID, isAssetTable } from "../src/catalog.ts";
import { SOURCES } from "../src/sources.ts";

void suite("the catalog's sources", () => {
  void test("are each keyed by their id, of a source id's form", () => {
    for (const [key, source] of Object.entries(SOURCES)) {
      assert.equal(source.id, key);
      assert.match(key, SOURCE_ID);
    }
  });

  void test("are named in a pin by their ids' form, known here or not", () => {
    const pin = (sources: unknown[]) => ({
      red_fox: { version: "0123456789abcdef", sources },
    });
    assert.equal(isAssetTable(pin(["bodyparts3d"])), true);
    // A story made where a newer source was known still forks.
    assert.equal(isAssetTable(pin(["named_after_this_build"])), true);
    for (const bad of ["", "Upper", "1927_fisher", "a b", 7, null]) {
      assert.equal(isAssetTable(pin([bad])), false, String(bad));
    }
  });
});
