/**
 * Cuts the scene's fonts down to the characters explanations use, for
 * the in-chat view, which carries its fonts inside itself. Kerning and
 * ligatures for the kept characters survive (HarfBuzz keeps the layout
 * closure).
 *
 *     node scripts/subset-fonts.ts
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";
import { FONT_FILES } from "@vizmode/scene";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fileURLToPath(
  new URL("../fonts/", import.meta.resolve("@vizmode/scene")),
);
const out = path.join(here, "..", "src", "fonts-subset");

const RANGES: readonly [number, number][] = [
  [0x20, 0x7e], // ASCII
  [0xa0, 0x17f], // Latin-1 and Latin Extended-A
  [0x370, 0x3ff], // Greek
  [0x2000, 0x206f], // punctuation
  [0x2070, 0x209f], // super- and subscripts
  [0x20a0, 0x20cf], // currency
  [0x2100, 0x218f], // letterlike symbols, number forms
  [0x2190, 0x21ff], // arrows
  [0x2200, 0x22ff], // mathematical operators
  [0x2300, 0x23ff], // technical
  [0x2500, 0x259f], // box drawing, block elements: diagrams in code
  [0x25a0, 0x25ff], // geometric shapes
  [0x2700, 0x27bf], // dingbats
  [0x27c0, 0x27ff], // ⟨ ⟩ ⟦ ⟧ and long arrows
  [0x2900, 0x29ff], // more arrows and math brackets
  [0xfb00, 0xfb06], // ligatures
];

const text = RANGES.flatMap(([a, b]) =>
  Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)),
).join("");

await fs.mkdir(out, { recursive: true });
let total = 0;
for (const file of new Set(Object.values(FONT_FILES))) {
  const original = await fs.readFile(path.join(source, file));
  const subset = await subsetFont(original, text, { targetFormat: "sfnt" });
  await fs.writeFile(path.join(out, file), subset);
  total += subset.length;
  console.log(`${file}: ${original.length} -> ${subset.length}`);
}
console.log(`total ${total} bytes`);
