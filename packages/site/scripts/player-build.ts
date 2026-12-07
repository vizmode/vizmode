/**
 * Where the build puts the site's player (player.ts), read by the build
 * tools only, never by a page: scripts/assets.ts copies the viewer's
 * shell there, astro.config.ts tells the pages its address, and
 * vizmode-mcp's deploy checks it is served as it should be. The address
 * is a digest of the player's bytes, so each build's player has its own
 * and a browser may keep it for good.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

/** The viewer's shell, as `pnpm --filter @vizmode/viewer build` makes it. */
export const SHELL_FILE = fileURLToPath(
  new URL("../../viewer/dist-shell/shell.html", import.meta.url),
);

export interface PlayerBuild {
  /** Under public/ and the built client: `viewer/<digest>/frame.html`. */
  readonly file: string;
  /** Where the site serves it: `/viewer/<digest>/frame`. */
  readonly path: string;
}

/** The player of the viewer as built, or null before the viewer is. */
export function playerBuild(shell = SHELL_FILE): PlayerBuild | null {
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(shell);
  } catch {
    return null;
  }
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  return {
    file: `viewer/${digest}/frame.html`,
    path: `/viewer/${digest}/frame`,
  };
}
