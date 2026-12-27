/**
 * The site player's chunks (packages/viewer's scripts/build-chunks.ts),
 * served beside it under /viewer/lib/, and kept there across deploys.
 *
 * A chunk is named by its digest, and a browser keeps it for good. A
 * page made before a deploy still frames the player it was made with,
 * which asks for that build's chunks, so a deploy keeps serving every
 * chunk a build of the last KEEP_DAYS days named, not only its own.
 * The site says which those are, and when each was last part of a
 * deployed build, at /viewer/lib/chunks.json; vizmode-mcp's deploy
 * reads it from the live site and fetches the chunks still kept into
 * its build's own folder (keepLiveChunks, into build-dir.ts's `kept`),
 * and scripts/assets.ts serves them with this build's own
 * (placeChunks). Local development's build keeps none.
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { CHUNK_DIR, CHUNK_PUBLIC, chunkBuild } from "./player-build.ts";

/** The index of the chunks served, beside them. */
export const CHUNK_INDEX = "chunks.json";

/** How long a chunk is served after the last build that named it. */
export const KEEP_DAYS = 30;

/** How many chunks a deploy fetches from the live site at once. */
const KEEP_AT_ONCE = 16;

/** Each chunk served, by file name: when a deployed build last named it. */
export interface ChunkIndex {
  readonly chunks: Readonly<Record<string, string>>;
}

/** A chunk's file name: its family and digest (packages/viewer's relay.ts). */
const CHUNK = /^[a-z][a-z0-9]*-([0-9a-f]{16})\.(?:js|bin)$/;

/**
 * The index a build serves: its own chunks, as of `now`, and those of
 * `kept` that a build named within KEEP_DAYS of `now`.
 */
export function mergeIndex(
  own: readonly string[],
  kept: ChunkIndex | null,
  now: Date,
): ChunkIndex {
  const chunks: Record<string, string> = {};
  const oldest = now.getTime() - KEEP_DAYS * 24 * 3600 * 1000;
  for (const [file, last] of Object.entries(kept?.chunks ?? {})) {
    const at = Date.parse(last);
    if (CHUNK.test(file) && Number.isFinite(at) && at >= oldest) {
      chunks[file] = new Date(at).toISOString();
    }
  }
  for (const file of own) {
    chunks[file] = now.toISOString();
  }
  return { chunks };
}

/** Whether `bytes` are the chunk `file` names, by its digest. */
export function isChunk(file: string, bytes: Uint8Array): boolean {
  const digest = CHUNK.exec(file)?.[1];
  return (
    digest !== undefined &&
    createHash("sha256").update(bytes).digest("hex").slice(0, 16) === digest
  );
}

/** Reads an index, or null where there is none or it is not one. */
function readIndex(text: string): ChunkIndex | null {
  try {
    const value = JSON.parse(text) as unknown;
    const chunks = (value as { chunks?: unknown } | null)?.chunks;
    if (typeof chunks !== "object" || chunks === null) {
      return null;
    }
    return {
      chunks: Object.fromEntries(
        Object.entries(chunks).filter(
          (e): e is [string, string] => typeof e[1] === "string",
        ),
      ),
    };
  } catch {
    return null;
  }
}

/**
 * Fetches into `keptDir` the chunks the live `site` serves that a build
 * named within KEEP_DAYS and this build has not, each checked against
 * its digest, with the live index beside them. Returns what it kept;
 * a site that serves no index yet keeps nothing.
 */
export async function keepLiveChunks(
  site: string,
  keptDir: string,
  now = new Date(),
): Promise<string[]> {
  await fs.rm(keptDir, { recursive: true, force: true });
  const res = await fetch(
    new URL(`/${CHUNK_PUBLIC}/${CHUNK_INDEX}`, site),
  ).catch(() => null);
  const live = res?.ok === true ? readIndex(await res.text()) : null;
  if (live === null) {
    return [];
  }
  const own = new Set(Object.values(chunkBuild() ?? {}));
  const keep = Object.keys(mergeIndex([], live, now).chunks).filter(
    (f) => !own.has(f),
  );
  await fs.mkdir(keptDir, { recursive: true });
  const one = async (file: string) => {
    const r = await fetch(new URL(`/${CHUNK_PUBLIC}/${file}`, site));
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!r.ok || !isChunk(file, bytes)) {
      throw new Error(
        `the live site's chunk ${file} could not be kept (${r.status})`,
      );
    }
    await fs.writeFile(path.join(keptDir, file), bytes);
  };
  // Many, since each drawing changed in KEEP_DAYS leaves some behind.
  for (let i = 0; i < keep.length; i += KEEP_AT_ONCE) {
    await Promise.all(keep.slice(i, i + KEEP_AT_ONCE).map(one));
  }
  await fs.writeFile(
    path.join(keptDir, CHUNK_INDEX),
    `${JSON.stringify(live)}\n`,
  );
  return keep;
}

/**
 * Puts the chunks a build serves under `pub` (public/): this build's,
 * those a deploy kept in `keptDir` (none where it is null), and the
 * index of them all.
 */
export async function placeChunks(
  pub: string,
  keptDir: string | null,
  now = new Date(),
): Promise<ChunkIndex> {
  const own = Object.values(chunkBuild() ?? {});
  if (own.length === 0) {
    throw new Error(
      "the viewer's chunks are not built; run `pnpm build` at the root first",
    );
  }
  const dir = path.join(pub, CHUNK_PUBLIC);
  await fs.mkdir(dir, { recursive: true });
  for (const file of own) {
    await fs.copyFile(path.join(CHUNK_DIR, file), path.join(dir, file));
  }
  const kept =
    keptDir === null
      ? null
      : readIndex(
          await fs
            .readFile(path.join(keptDir, CHUNK_INDEX), "utf8")
            .catch(() => ""),
        );
  const index = mergeIndex(own, kept, now);
  for (const file of Object.keys(index.chunks)) {
    if (!own.includes(file) && keptDir !== null) {
      const from = path.join(keptDir, file);
      const ok = await fs
        .copyFile(from, path.join(dir, file))
        .then(() => true)
        .catch(() => false);
      if (!ok) {
        // Named by the live index but not fetched: not served, so not
        // listed, and the next deploy does not look for it.
        delete (index.chunks as Record<string, string>)[file];
      }
    }
  }
  await fs.writeFile(
    path.join(dir, CHUNK_INDEX),
    `${JSON.stringify(index, null, 2)}\n`,
  );
  return index;
}
