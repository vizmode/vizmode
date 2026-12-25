/**
 * Where the build puts the site's player (player.ts) and its chunks,
 * read by the build tools only, never by a page: scripts/assets.ts
 * copies them there, astro.config.ts tells the pages the player's
 * address, and vizmode-mcp's deploy checks both are served as they
 * should be. Each address is a digest of the file's bytes, so each
 * build's player has its own, a chunk keeps its address for as long as
 * its bytes stay the same, and a browser may keep either for good.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLAYER_BROTLI, PLAYER_WHOLE } from "../src/player-serve.ts";

/**
 * The site's player, as `pnpm --filter @vizmode/viewer build` makes it:
 * the in-chat view's code without the MCP App, and with its fonts and
 * MathJax kept apart, in the chunks beside it (CHUNK_DIR).
 */
export const PLAYER_FILE = fileURLToPath(
  new URL("../../viewer/dist-player/player.html", import.meta.url),
);

/**
 * The player's chunks as the viewer's build makes them, each named by
 * its family and digest, with manifest.json naming this build's
 * (packages/viewer's scripts/build-chunks.ts).
 */
export const CHUNK_DIR = fileURLToPath(
  new URL("../../viewer/dist-chunks/", import.meta.url),
);

/** Under public/ and the built client: where the chunks are served from. */
export const CHUNK_PUBLIC = "viewer/lib";

/** This build's chunks, by family, or null before the viewer is built. */
export function chunkBuild(
  dir = CHUNK_DIR,
): Readonly<Record<string, string>> | null {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
    ) as Record<string, string>;
  } catch {
    return null;
  }
}

export interface PlayerBuild {
  /** Under public/ and the built client: `viewer/<digest>/player.html`. */
  readonly file: string;
  /** Its Brotli copy beside it, which the Worker sends (player-serve.ts). */
  readonly brotli: string;
  /** Where the site serves it: `/viewer/<digest>/frame`. */
  readonly path: string;
}

/** The player of the viewer as built, or null before the viewer is. */
export function playerBuild(file = PLAYER_FILE): PlayerBuild | null {
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(file);
  } catch {
    return null;
  }
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  return {
    file: `viewer/${digest}/${PLAYER_WHOLE}`,
    brotli: `viewer/${digest}/${PLAYER_BROTLI}`,
    path: `/viewer/${digest}/frame`,
  };
}
