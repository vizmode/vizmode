/**
 * Writes the in-chat view's fonts, cut to the characters text may draw
 * (cut-fonts.ts), for the view to carry inside itself.
 *
 *     node scripts/subset-fonts.ts
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FONT_SOURCE, cutFonts } from "./cut-fonts.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "src", "fonts-subset");

await fs.mkdir(out, { recursive: true });
let total = 0;
for (const [file, cut] of await cutFonts()) {
  const whole = await fs.stat(path.join(FONT_SOURCE, file));
  await fs.writeFile(path.join(out, file), cut);
  total += cut.length;
  console.log(`${file}: ${whole.size} -> ${cut.length}`);
}
console.log(`total ${total} bytes`);
