/**
 * How a player gets its chunks, and what every player loads from them:
 * the code of the drawings its story uses, and the credits of the
 * sources they owe (drawings.ts). scripts/build-chunks.ts builds them,
 * and __VIZMODE_CHUNKS__ names them. Each player says once, as it
 * starts, how a chunk reaches it (chunksFrom): from the page around its
 * frame, from the site or through the host in Claude (loader.ts), from
 * the server that serves its window (main.ts), or out of the exported
 * page it is in (export.ts). Until it has said, a chunk asked for
 * waits.
 *
 * A chunk's bytes are checked against the digest in its name before
 * they are used.
 */

import type { DrawingTable } from "@vizmode/scene";
import { setDrawingLoader } from "@vizmode/scene";
import kit from "vizmode:kit";
import { creditLoader, drawingLoader } from "./drawings.ts";
import type { ChunkManifest } from "./parts.ts";
import { SCENE_MODULES, isChunk, runChunk } from "./parts.ts";

declare const __VIZMODE_CHUNKS__: ChunkManifest;
declare const __VIZMODE_DRAWINGS__: DrawingTable;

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

/** A chunk's bytes, by whichever way this player gets them, checked. */
export async function fetched(file: string): Promise<ArrayBuffer> {
  const get =
    getter ?? (await new Promise<ChunkGetter>((done) => waiting.push(done)));
  const bytes = await get(file);
  if (!(await isChunk(file, bytes))) {
    throw new Error(`a part of the player arrived damaged: ${file}`);
  }
  return bytes;
}

/** A chunk's bytes, by its family. */
function family(name: string): Promise<ArrayBuffer> {
  const file = CHUNKS[name];
  return file === undefined
    ? Promise.reject(new Error(`this player has no part ${name}`))
    : fetched(file);
}

// Where the drawings' chunks find the modules they take from.
const modules = { ...kit };
Object.assign(globalThis, { [SCENE_MODULES]: modules });
setDrawingLoader(
  drawingLoader(__VIZMODE_DRAWINGS__, modules, family, runChunk),
);

/** The credits of the sources named, by id, for those known. */
export const credits = creditLoader(__VIZMODE_DRAWINGS__, family, runChunk);
