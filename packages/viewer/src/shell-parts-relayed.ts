/**
 * Where the site's player gets its fonts and MathJax: from chunks the
 * page around its frame fetches from the site (relay.ts), loaded only
 * when needed, MathJax once a story first typesets a formula. The site's
 * player build puts this module in place of shell-parts.ts
 * (vite.player.config.ts), and names this build's chunks in
 * __VIZMODE_CHUNKS__ (scripts/build-chunks.ts).
 *
 * A chunk's bytes are checked against the digest in its name before
 * they are used. One that fails to arrive or to check is tried again a
 * little later; meanwhile a picture that needs it waits and the view
 * says so (playback.ts), and nothing is ever drawn without it.
 */

import type { ChunkManifest, MathChunk, ShellParts } from "./chunks/parts.ts";
import { isChunk, loadOnce, runChunk } from "./chunks/parts.ts";
import { unpackFonts } from "./chunks/fonts.ts";
import { RelaySource } from "./relay.ts";

declare const __VIZMODE_CHUNKS__: ChunkManifest;

const CHUNKS = __VIZMODE_CHUNKS__;

let relay: RelaySource | undefined;

/** A chunk's bytes, from the page around the frame, checked. */
async function fetched(file: string): Promise<ArrayBuffer> {
  relay ??= new RelaySource();
  const bytes = await relay.chunk(file);
  if (!(await isChunk(file, bytes))) {
    throw new Error(`a part of the player arrived damaged: ${file}`);
  }
  return bytes;
}

const math = loadOnce(async () =>
  runChunk<MathChunk>("math", await fetched(CHUNKS.math)),
);

const fonts = loadOnce(async () => unpackFonts(await fetched(CHUNKS.fonts)));

export const shellParts: ShellParts = {
  fonts,
  loadMathEngine: math,
  loadMathModule: async (specifier) => (await math()).loadMathModule(specifier),
};
