/**
 * The in-chat view's fonts: the scene's fonts cut to the characters
 * text may draw (FONT_RANGES). The shaper draws no other character
 * wherever it runs, so these lay out exactly what the whole fonts do.
 * Kerning and ligatures for the kept characters survive (HarfBuzz keeps
 * the layout closure). The build writes them (subset-fonts.ts), and the
 * parity test shapes with them as the view does.
 */

import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";
import { FONT_FILES, FONT_RANGES } from "@vizmode/scene";

/** Where the whole fonts are. */
export const FONT_SOURCE = fileURLToPath(
  new URL("../fonts/", import.meta.resolve("@vizmode/scene")),
);

/** Every character text may draw, as one string. */
export const DRAWABLE_TEXT = FONT_RANGES.flatMap(([a, b]) =>
  Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)),
).join("");

/** Each font file, by file name, cut to {@link DRAWABLE_TEXT}. */
export async function cutFonts(): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  for (const file of new Set(Object.values(FONT_FILES))) {
    const whole = await fs.readFile(`${FONT_SOURCE}${file}`);
    out.set(
      file,
      await subsetFont(whole, DRAWABLE_TEXT, { targetFormat: "sfnt" }),
    );
  }
  return out;
}
