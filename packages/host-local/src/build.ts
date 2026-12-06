/**
 * The id of the viewer build on disk, read fresh each time: a rebuild
 * while the server runs is a newer viewer that open pages should load.
 */

import { readFileSync } from "node:fs";

const FILE = new URL("../../viewer/.build-id", import.meta.url);

export function viewerBuild(): string | undefined {
  try {
    return readFileSync(FILE, "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}
