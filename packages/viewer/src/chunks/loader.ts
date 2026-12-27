/**
 * Where a player built for a frame gets its fonts and MathJax, and the
 * catalog's assets a story draws: chunks (get.ts), which neither the
 * site's player nor the view in Claude carries inside itself. The
 * site's player, and the view in Claude framed by a page of the site
 * (`#relay`), get theirs from the page around their frame
 * (relayChunks); the view in Claude, from the site or through the host
 * (chat-chunks.ts).
 *
 * One that fails to arrive or to check stays failed, as state, and the
 * view says so at once: a picture is drawn without the formulas or
 * letters it lacks, and without the fonts every story draws in, nothing
 * is drawn. It is asked for again only at the next real need for it (a
 * new turn, a press of Play, the connection's return, a reload), never
 * on a clock (#211). MathJax is loaded only
 * once a story typesets, and each face of a script's fonts only once a
 * story draws a character from it.
 */

import type { ChunkGetter } from "./get.ts";
import { CHUNKS, fetched } from "./get.ts";
import type { MathChunk, ShellParts } from "./parts.ts";
import { loadOnce, runChunk, scriptChunkKey } from "./parts.ts";
import { unpackFonts } from "./fonts.ts";
import { RelaySource } from "../relay.ts";
import type { Asset } from "@vizmode/scene";
import { assetFile, setAssetLoader } from "@vizmode/scene";

let relay: RelaySource | undefined;

/** A chunk from the page around the frame (relay.ts), as the site serves it. */
export const relayChunks: ChunkGetter = (file) => {
  relay ??= new RelaySource();
  return relay.chunk(file);
};

const math = loadOnce(async () =>
  runChunk<MathChunk>("math", await fetched(CHUNKS.math)),
);

/**
 * The fonts every story draws in. A failure is the view's to say, and
 * to try again at the next real need (viewer.ts's boot).
 */
const fonts = loadOnce(async () => unpackFonts(await fetched(CHUNKS.fonts)));

/** The faces of scripts' fonts asked for, each loaded once, by chunk. */
const scriptFaces = new Map<string, () => Promise<Uint8Array>>();

/**
 * The catalog's assets, as the anatomy figures (scene's catalog.ts),
 * each version by its file, fetched as a chunk is the first time a
 * story draws it and checked against the digest it is named by: never
 * part of the player. A failure is said in the view, and the asset
 * asked for again at the next real need (a new turn, Play), as a
 * chunk's is.
 */
setAssetLoader(
  async (name, version) =>
    JSON.parse(
      new TextDecoder().decode(await fetched(assetFile(name, version))),
    ) as Asset,
);

export const shellParts: ShellParts = {
  fonts,
  loadMathEngine: math,
  loadMathModule: async (specifier) => (await math()).loadMathModule(specifier),
  // A failure is the shaper's to retry, at its next need (scene's
  // shape.ts, retryFailed).
  scriptFace: (scriptFonts, face) => {
    const file = CHUNKS[scriptChunkKey(scriptFonts, face)];
    if (file === undefined) {
      return Promise.reject(
        new Error(`this player has no ${scriptFonts.script} font`),
      );
    }
    let load = scriptFaces.get(file);
    if (load === undefined) {
      // Tried again whenever the shaper asks again (its retryFailed).
      load = loadOnce(async () => new Uint8Array(await fetched(file)));
      scriptFaces.set(file, load);
    }
    return load();
  },
};
