/**
 * The parts of the player a story may not need, or that change far
 * less often than the player itself: MathJax (math.ts) and the fonts
 * (fonts.ts). The view in Claude and an exported page carry them inside
 * themselves; the site's player loads each as a file of its own, named
 * by a digest of its bytes (scripts/build-chunks.ts), which the page
 * around its frame fetches, since the frame can fetch nothing, and
 * which the browser keeps for every story and every later build that
 * has the same bytes.
 */

import type { ScriptFonts } from "@vizmode/scene/font-files";
import { scriptChunkName } from "@vizmode/scene/font-files";

/** What the math chunk gives: MathJax, and its glyph files. */
export interface MathChunk {
  readonly mathEngine: typeof import("@vizmode/scene/math-engine").mathEngine;
  /** One of MathJax's glyph files, by the module name it asks for. */
  loadMathModule(specifier: string): Promise<unknown>;
}

/** Where a player gets its fonts and MathJax. */
export interface ShellParts {
  fonts(): Promise<Record<string, Uint8Array>>;
  loadMathEngine(): Promise<MathChunk>;
  loadMathModule(specifier: string): Promise<unknown>;
  /** One face of a script's fonts, loaded once a story draws from it. */
  scriptFace(fonts: ScriptFonts, face: string): Promise<Uint8Array>;
}

/**
 * The chunks of one build of the player, by family: their file names.
 * Each face of a script's fonts is a chunk of its own, under
 * {@link scriptChunkKey}.
 */
export interface ChunkManifest {
  readonly math: string;
  readonly fonts: string;
  readonly [key: string]: string;
}

/**
 * Where a face of a script's fonts is in a ChunkManifest: under the
 * family its file is named by ("hebrew", "cyrillic4").
 */
export function scriptChunkKey(fonts: ScriptFonts, face: string): string {
  return scriptChunkName(fonts, face);
}

/**
 * Whether a story looks as if it typesets: a Math node, TeX in dollars,
 * a `tex` prop, or a component that makes math. Only a hint, to fetch
 * MathJax early: a story that typesets without it still waits for
 * MathJax at its first formula, and one that never does only fetched
 * it for nothing.
 */
export function mayTypeset(story: {
  readonly beats: readonly unknown[];
  readonly libraries: readonly { readonly compiled: Record<string, string> }[];
}): boolean {
  const beats = JSON.stringify(story.beats);
  return (
    /"use":"Math"|"tex":|\$[^$"]+\$/.test(beats) ||
    story.libraries.some((v) =>
      Object.values(v.compiled).some((code) =>
        /\bmath\s*\(|kind:\s*"math"/.test(code),
      ),
    )
  );
}

/** The global a script chunk leaves its exports in (build-chunks.ts). */
export function chunkGlobal(family: string): string {
  return `__vizmodeChunk_${family}`;
}

/**
 * The global in which a drawing's chunk finds the scene's modules it
 * takes from, by file: the player's own, and those of the chunks run
 * before it (scripts/drawings.ts).
 */
export const SCENE_MODULES = "__vizmodeScene";

/**
 * Whether `bytes` are the file `file` names, by the digest in its name,
 * where the browser can say (crypto.subtle needs a secure context);
 * true where it can't.
 */
export async function isChunk(
  file: string,
  bytes: ArrayBuffer,
): Promise<boolean> {
  // A chunk's digest follows its family ("fonts-…"), an asset's its
  // name ("knee/…").
  const digest = /[-/]([0-9a-f]{16})\.\w+$/.exec(file)?.[1];
  if (digest === undefined) {
    return false;
  }
  if (globalThis.crypto?.subtle === undefined) {
    return true;
  }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(hash.subarray(0, 8), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return hex === digest;
}

/**
 * Runs a script chunk's code as the page's own inline script (which the
 * story CSP allows, and nothing else does, since it may not evaluate
 * code), and returns what it left in its global.
 */
export function runChunk<T>(family: string, bytes: ArrayBuffer): T {
  const name = chunkGlobal(family);
  const g = globalThis as unknown as Record<string, unknown>;
  // Not deleted: a script's `var` makes a global that cannot be.
  g[name] = undefined;
  const script = document.createElement("script");
  script.textContent = new TextDecoder().decode(bytes);
  document.head.appendChild(script);
  script.remove();
  const value = g[name];
  if (value === undefined || value === null) {
    throw new Error(`a part of the player did not run: ${family}`);
  }
  return value as T;
}

/**
 * `load`, once: its promise is shared until it settles, kept once it
 * succeeds, and forgotten if it fails, so that the next call, at the
 * next real need for it, tries again at once. It keeps no clock of its
 * own (#211): whoever asks decides when.
 */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | undefined;
  return () => {
    p ??= load().catch((error: unknown) => {
      p = undefined;
      throw error;
    });
    return p;
  };
}
