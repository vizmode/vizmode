/**
 * The exporter isolate's subsetter against subset-font, which the local
 * export cuts its fonts with: the same characters must give the same
 * bytes, face by face, or a page exported here would differ from the
 * same story exported locally.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { FONT_FILES } from "@vizmode/scene/font-files";
import { subsetFonts } from "../../host-local/src/export.ts";
import { FONT_DIR } from "../../host-local/src/fonts.ts";
import { harfbuzz, subsetFont } from "../src/exporter/subset.ts";

const require = createRequire(import.meta.url);

async function load() {
  const bytes = await fs.readFile(
    require.resolve("harfbuzzjs/dist/harfbuzz-subset.wasm"),
  );
  return harfbuzz(await WebAssembly.compile(bytes));
}

for (const [what, text] of [
  ["ASCII", "Hello, world: 0123456789 fi fl ffi"],
  ["accents, math and arrows", "Café ≤ ∞ → ⟨x⟩ ∑ π² — “quoted” …"],
  ["one character", "x"],
] as const) {
  void test(`cuts every face to the same bytes as subset-font: ${what}`, async () => {
    const hb = await load();
    const local = await subsetFonts(text);
    assert.deepEqual(Object.keys(local), Object.keys(FONT_FILES));
    for (const [face, file] of Object.entries(FONT_FILES)) {
      const full = new Uint8Array(await fs.readFile(new URL(file, FONT_DIR)));
      const cut = subsetFont(hb, full, text);
      assert.ok(cut.length < full.length, `${face} is cut`);
      assert.deepEqual(
        Buffer.from(cut).equals(Buffer.from(local[face]!)),
        true,
        `${face}: ${cut.length} bytes here, ${local[face]!.length} locally`,
      );
    }
  });
}

void test("one instance cuts many times, as the isolate does", async () => {
  const hb = await load();
  const full = new Uint8Array(
    await fs.readFile(new URL(FONT_FILES["sans-regular"]!, FONT_DIR)),
  );
  const first = subsetFont(hb, full, "abc");
  for (let i = 0; i < 20; i++) {
    subsetFont(hb, full, "the quick brown fox");
  }
  assert.deepEqual(subsetFont(hb, full, "abc"), first);
});
