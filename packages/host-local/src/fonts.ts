/** Loads the scene package's bundled fonts and makes the shaper. */

import fs from "node:fs/promises";
import type { Shaper } from "@vizmode/scene";
import { FONT_FILES, createShaper } from "@vizmode/scene";

export const FONT_DIR = new URL(
  "../fonts/",
  import.meta.resolve("@vizmode/scene"),
);

export async function loadShaper(): Promise<Shaper> {
  const entries = await Promise.all(
    Object.entries(FONT_FILES).map(
      async ([face, file]) =>
        [
          face,
          new Uint8Array(await fs.readFile(new URL(file, FONT_DIR))),
        ] as const,
    ),
  );
  return createShaper({
    fonts: Object.fromEntries(entries),
    loadMathEngine: () => import("@vizmode/scene/math-engine"),
  });
}
