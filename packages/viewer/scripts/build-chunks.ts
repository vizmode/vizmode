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
 * - `atlas<n>-<digest>.bin`: each anatomy figure's JSON (scene's
 *   anatomy/figures/), named in the manifest as `atlas/<figure>`;
 * - `<script>-<digest>.bin`: each face of each script's fonts (scene's
 *   SCRIPT_FONTS), cut to what it draws (cut-fonts.ts), one font file
 *   each, which a player loads only once a story draws from it.
 *
 * `manifest.json` names them, for the player's build
 * (vite.player.config.ts) and the site, which serves them beside the
 * player (packages/site's scripts/assets.ts).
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
import { build } from "vite";
import { packFonts } from "../src/chunks/fonts.ts";
import type { ChunkManifest } from "../src/chunks/parts.ts";
import { chunkGlobal, scriptChunkKey } from "../src/chunks/parts.ts";
import { cutScriptFace } from "./cut-fonts.ts";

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

// Each anatomy figure (scene's anatomy/figures/, atlas.ts), its JSON as
// a chunk of its own, loaded only once a story draws it. A chunk's
// family is letters and digits (core's CHUNK_FILE), so a figure's is
// "atlas" and its place in the list; the manifest names it by figure.
const figureDir = path.join(root, "../scene/anatomy/figures");
const atlas: Record<string, string> = {};
let atlasBytes = 0;
const figureFiles = (await fs.readdir(figureDir).catch(() => []))
  .filter((f) => f.endsWith(".json"))
  .sort();
for (const [i, f] of figureFiles.entries()) {
  const bytes = new Uint8Array(await fs.readFile(path.join(figureDir, f)));
  const file = named(`atlas${i}`, bytes, "bin");
  await fs.writeFile(path.join(out, file), bytes);
  atlas[`atlas/${f.replace(/\.json$/, "")}`] = file;
  atlasBytes += bytes.length;
}

const manifest: ChunkManifest = {
  math: named("math", math, "js"),
  fonts: named("fonts", fonts, "bin"),
  ...Object.fromEntries(
    Object.keys(scripts)
      .sort()
      .map((key) => [key, scripts[key]!]),
  ),
  ...atlas,
};
await fs.writeFile(path.join(out, manifest.math), math);
await fs.writeFile(path.join(out, manifest.fonts), fonts);
await fs.writeFile(
  path.join(out, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
console.log(
  `chunks: ${manifest.math} (${math.length} bytes), ${manifest.fonts} (${fonts.length} bytes), ${Object.keys(scripts).length} faces of scripts' fonts (${scriptBytes} bytes), ${Object.keys(atlas).length} anatomy figures (${atlasBytes} bytes)`,
);
