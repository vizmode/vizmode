/**
 * The anatomy figures, read from the scene package's anatomy/figures/
 * as a story first draws each (scene's atlas.ts): on this computer they
 * are files, read whole, so a figure never makes a picture wait.
 */

import fs from "node:fs";
import type { Figure } from "@vizmode/scene";
import { FIGURE_NAMES, setFigureLoader } from "@vizmode/scene";

export const FIGURE_DIR = new URL(
  "../anatomy/figures/",
  import.meta.resolve("@vizmode/scene"),
);

/** Reads figures from disk from now on. */
export function useLocalFigures(): void {
  setFigureLoader((name) =>
    FIGURE_NAMES.includes(name)
      ? (JSON.parse(
          fs.readFileSync(new URL(`${name}.json`, FIGURE_DIR), "utf8"),
        ) as Figure)
      : undefined,
  );
}
