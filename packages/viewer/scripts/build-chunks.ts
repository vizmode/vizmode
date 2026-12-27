/**
 * Builds the site player's chunks (src/chunks/parts.ts) into
 * dist-chunks/, each named by its family and a digest of its bytes, so
 * a browser keeps each for good and for every story, across every build
 * of the player that leaves its bytes alone:
 *
 * - `math-<digest>.js`: MathJax and its common glyph files
 *   (src/chunks/math.ts), as a script that leaves its exports in a
 *   global of its own, which the player runs as its own inline script,
 *   since its frame may load no script from anywhere;
 * - `fonts-<digest>.bin`: the faces text is drawn in, cut as the in-chat
 *   view's are (scripts/subset-fonts.ts, run first), packed into one
 *   file (src/chunks/fonts.ts);
 * - `<script>-<digest>.bin`: each face of each script's fonts (scene's
 *   SCRIPT_FONTS), cut to what it draws (cut-fonts.ts), one font file
 *   each, which a player loads only once a story draws from it;
 * - `drawing<name>-<digest>.js`: the code of the library's drawings,
 *   divided by which drawings use it (scripts/drawings.ts), as scripts
 *   run like MathJax's, only for a story that draws them;
 * - `sources<n>-<digest>.js`: the credits of the sources the catalog's
 *   assets come from, divided by id, only for a story that owes one.
 *
 * `manifest.json` names them, for the players' builds
 * (scripts/drawings.ts's playerDrawings) and the site, which serves
 * them beside the player (packages/site's scripts/assets.ts).
 * `drawings.json` says which chunks each drawing needs, for a player
 * and for an export, which carries them; `player.json` is what the
 * players' builds take in place of the whole library.
 *
 *     node scripts/build-chunks.ts
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  FONT_FILES,
  SCRIPT_FONTS,
  scriptChunkName,
} from "@vizmode/scene/font-files";
import type { DrawingTable } from "@vizmode/scene";
import { SOURCES } from "@vizmode/scene";
import { build } from "vite";
import { packFonts } from "../src/chunks/fonts.ts";
import type { ChunkManifest } from "../src/chunks/parts.ts";
import { chunkGlobal, scriptChunkKey } from "../src/chunks/parts.ts";
import { cutScriptFace } from "./cut-fonts.ts";
import {
  buildCredits,
  buildDrawings,
  planDrawings,
  playerModules,
} from "./drawings.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = path.join(root, "dist-chunks");
const work = path.join(out, ".work");

/** The file name a chunk's bytes are served by: its family and digest. */
function named(family: string, bytes: Uint8Array, ext: string): string {
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  return `${family}-${digest}.${ext}`;
}

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });

// MathJax: one classic script, everything it imports inlined, minified.
await build({
  configFile: false,
  root,
  logLevel: "warn",
  build: {
    outDir: work,
    emptyOutDir: true,
    target: "es2022",
    minify: true,
    lib: {
      entry: path.join(root, "src/chunks/math.ts"),
      formats: ["iife"],
      name: chunkGlobal("math"),
      fileName: () => "math.js",
    },
  },
});
const math = new Uint8Array(await fs.readFile(path.join(work, "math.js")));
await fs.rm(work, { recursive: true, force: true });

// The fonts, packed.
const faces: Record<string, Uint8Array> = {};
for (const [face, file] of Object.entries(FONT_FILES)) {
  const bytes = new Uint8Array(
    await fs.readFile(path.join(root, "src/fonts-subset", file)),
  );
  faces[face] = bytes;
  // TrueType or OpenType only: the players that load this chunk carry
  // no WOFF2 decoder (src/no-woff2.ts).
  const tag = new TextDecoder("latin1").decode(bytes.subarray(0, 4));
  if (tag !== "\0\x01\0\0" && tag !== "OTTO" && tag !== "true") {
    throw new Error(`${file} is not a TrueType or OpenType font`);
  }
}
const fonts = packFonts(faces);

// Each face of each script's fonts, cut to what it draws, as a chunk of
// its own, loaded only once a story draws from it.
const scripts: Record<string, string> = {};
let scriptBytes = 0;
// One at a time: HarfBuzz holds each whole font while it cuts.
for (const s of SCRIPT_FONTS) {
  for (const face of Object.keys(s.faces)) {
    const bytes = await cutScriptFace(s, face);
    const file = named(scriptChunkName(s, face), bytes, "bin");
    await fs.writeFile(path.join(out, file), bytes);
    scripts[scriptChunkKey(s, face)] = file;
    scriptBytes += bytes.length;
  }
}

// The anatomy figures are no chunks: they are the catalog's assets,
// fetched by name and version from /catalog/ as a story draws them
// (scene's catalog.ts, notebooks/assets.md).

// The drawings' code, and the sources' credits.
const plan = await planDrawings();
const credits = buildCredits(SOURCES);
const parts: Record<string, string> = {};
let partBytes = 0;
for (const [family, code] of [
  ...(await buildDrawings(plan)),
  ...credits.chunks,
]) {
  const bytes = new TextEncoder().encode(code);
  parts[family] = named(family, bytes, "js");
  await fs.writeFile(path.join(out, parts[family]), bytes);
  partBytes += bytes.length;
}
const table: DrawingTable = {
  drawings: plan.drawings,
  sources: credits.count,
};
await fs.writeFile(path.join(out, "drawings.json"), JSON.stringify(table));
await fs.writeFile(
  path.join(out, "player.json"),
  JSON.stringify(await playerModules(plan)),
);

const manifest: ChunkManifest = {
  math: named("math", math, "js"),
  fonts: named("fonts", fonts, "bin"),
  ...Object.fromEntries(
    Object.keys(scripts)
      .sort()
      .map((key) => [key, scripts[key]!]),
  ),
  ...parts,
};
await fs.writeFile(path.join(out, manifest.math), math);
await fs.writeFile(path.join(out, manifest.fonts), fonts);
await fs.writeFile(
  path.join(out, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
console.log(
  `chunks: ${manifest.math} (${math.length} bytes), ${manifest.fonts} (${fonts.length} bytes), ${Object.keys(scripts).length} faces of scripts' fonts (${scriptBytes} bytes), ${Object.keys(plan.drawings).length} drawings and their credits in ${Object.keys(parts).length} parts (${partBytes} bytes)`,
);
