/** Loads the scene package's bundled fonts and makes the shaper. */

import fs from "node:fs";
import type { Shaper } from "@vizmode/scene";
import { FONT_FILES, createShaper } from "@vizmode/scene";
import { useLocalFigures } from "./figures.ts";

export const FONT_DIR = new URL(
  "../fonts/",
  import.meta.resolve("@vizmode/scene"),
);

/**
 * The shaper, with the fonts every player carries, and each script's
 * fonts read from disk, whole, the first time a text draws from them
 * (SCRIPT_FONTS): the shaper draws only the characters each may, so
 * the whole files lay out as the players' cut ones do.
 */
export async function loadShaper(): Promise<Shaper> {
  // The anatomy figures come from disk too, wherever a shaper is made.
  useLocalFigures();
  const entries = await Promise.all(
    Object.entries(FONT_FILES).map(
      async ([face, file]) =>
        [
          face,
          new Uint8Array(await fs.promises.readFile(new URL(file, FONT_DIR))),
        ] as const,
    ),
  );
  const files = new Map<string, Uint8Array>();
  return createShaper({
    fonts: Object.fromEntries(entries),
    loadMathEngine: () => import("@vizmode/scene/math-engine"),
    loadScriptFace: (fonts, face) => {
      const file = fonts.faces[face]!;
      let bytes = files.get(file);
      if (bytes === undefined) {
        bytes = new Uint8Array(fs.readFileSync(new URL(file, FONT_DIR)));
        files.set(file, bytes);
      }
      return bytes;
    },
  });
}
