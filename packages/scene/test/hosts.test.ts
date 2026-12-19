/**
 * What a germ infects (src/hosts.ts): each word in a source's own words,
 * of a germ drawn, from a source on that germ or the disease it is named
 * for.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { HOSTS } from "../src/hosts.ts";

const species = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../rigs/species",
);

/** Whether a text has a word or words whole, in any case. */
function says(text: string, words: string): boolean {
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "iu").test(text);
}

void suite("what a germ infects", () => {
  void test("is of a germ drawn, by one of its own names", () => {
    for (const [name, h] of Object.entries(HOSTS)) {
      const asset = JSON.parse(
        fs.readFileSync(path.join(species, `${name}.json`), "utf8"),
      ) as { title: string; terms: Record<string, string[]> };
      const names = [asset.title, ...Object.values(asset.terms).flat()].map(
        (n) => n.toLowerCase(),
      );
      assert.ok(names.includes(h.of.toLowerCase()), `${name}: ${h.of}`);
    }
  });

  void test("says each host and sign in a source's own words", () => {
    for (const [name, h] of Object.entries(HOSTS)) {
      assert.ok(h.sources.length > 0, name);
      for (const s of h.sources) {
        assert.match(s.url, /^https:\/\//, name);
      }
      for (const word of [
        ...h.hosts,
        ...(h.signs ?? []),
        ...(h.within === undefined ? [] : [h.within]),
      ]) {
        assert.ok(
          h.sources.some((s) => says(s.says, word)),
          `${name}: "${word}" is in none of its sources`,
        );
      }
    }
  });
});
