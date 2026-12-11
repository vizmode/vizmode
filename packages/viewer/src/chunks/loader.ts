/**
 * Where a player built for a frame gets its fonts and MathJax: the
 * chunks scripts/build-chunks.ts builds, named in __VIZMODE_CHUNKS__,
 * which neither the site's player nor the view in Claude carries inside
 * itself. Each player says once, as it starts, how a chunk reaches it
 * (chunksFrom): the site's player, and the view in Claude framed by a
 * page of the site (`#relay`), from the page around its frame
 * (relayChunks); the view in Claude, from the site or through the host
 * (chat-chunks.ts). Until it has said, a chunk asked for waits.
 *
 * A chunk's bytes are checked against the digest in its name before
 * they are used. One that fails to arrive or to check is tried again a
 * little later; meanwhile a picture that needs it waits and the view
 * says so (playback.ts), and nothing is ever drawn without it. MathJax
 * is loaded only once a story typesets, and each face of a script's
 * fonts only once a story draws a character from it.
 */

import type { ChunkManifest, MathChunk, ShellParts } from "./parts.ts";
import { isChunk, loadOnce, runChunk, scriptChunkKey } from "./parts.ts";
import { unpackFonts } from "./fonts.ts";
import { RelaySource } from "../relay.ts";

declare const __VIZMODE_CHUNKS__: ChunkManifest;

/** This build's chunks, by family. */
export const CHUNKS: ChunkManifest = __VIZMODE_CHUNKS__;

/** How a player gets a chunk's bytes, by its file name. */
export type ChunkGetter = (file: string) => Promise<ArrayBuffer>;

let getter: ChunkGetter | null = null;
const waiting: ((get: ChunkGetter) => void)[] = [];

/** Says how this player gets its chunks; the first word stands. */
export function chunksFrom(get: ChunkGetter): void {
  if (getter !== null) {
    return;
  }
  getter = get;
  for (const w of waiting.splice(0)) {
    w(get);
  }
}

let relay: RelaySource | undefined;

/** A chunk from the page around the frame (relay.ts), as the site serves it. */
export const relayChunks: ChunkGetter = (file) => {
  relay ??= new RelaySource();
  return relay.chunk(file);
};

/** A chunk's bytes, by whichever way this player gets them, checked. */
async function fetched(file: string): Promise<ArrayBuffer> {
  const get =
    getter ?? (await new Promise<ChunkGetter>((done) => waiting.push(done)));
  const bytes = await get(file);
  if (!(await isChunk(file, bytes))) {
    throw new Error(`a part of the player arrived damaged: ${file}`);
  }
  return bytes;
}

const math = loadOnce(async () =>
  runChunk<MathChunk>("math", await fetched(CHUNKS.math)),
);

/** How long to wait before each further try of the fonts. */
const FONT_RETRIES = [1000, 3000];

/**
 * The fonts, tried again a moment later if they fail: nothing can be
 * drawn without them, and the view asks for them only once, as it
 * opens, saying it is loading meanwhile.
 */
const fonts = loadOnce(async () => {
  for (let i = 0; ; i++) {
    try {
      return unpackFonts(await fetched(CHUNKS.fonts));
    } catch (error) {
      if (i >= FONT_RETRIES.length) {
        throw error;
      }
      await new Promise((done) => setTimeout(done, FONT_RETRIES[i]));
    }
  }
});

/** The faces of scripts' fonts asked for, each loaded once, by chunk. */
const scriptFaces = new Map<string, () => Promise<Uint8Array>>();

export const shellParts: ShellParts = {
  fonts,
  loadMathEngine: math,
  loadMathModule: async (specifier) => (await math()).loadMathModule(specifier),
  // A failure is the shaper's to retry, at its next need (scene's
  // shape.ts, retryFonts).
  scriptFace: (scriptFonts, face) => {
    const file = CHUNKS[scriptChunkKey(scriptFonts, face)];
    if (file === undefined) {
      return Promise.reject(
        new Error(`this player has no ${scriptFonts.script} font`),
      );
    }
    let load = scriptFaces.get(file);
    if (load === undefined) {
      // Tried again whenever the shaper asks again (its retryFonts),
      // with no wait of the loader's own.
      load = loadOnce(async () => new Uint8Array(await fetched(file)), 0);
      scriptFaces.set(file, load);
    }
    return load();
  },
};
