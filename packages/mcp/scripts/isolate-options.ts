/**
 * esbuild's options for an isolate's code, and the code each builds to,
 * as scripts/build.ts writes it to dist/, as the tests bundle the
 * engine's to check what it loads at startup
 * (test/engine-modules.test.ts), and as the parity suite builds them to
 * check that dist/ holds them (test/parity.test.ts).
 */

import { build } from "esbuild";
import type { BuildOptions, Plugin } from "esbuild";
import { pack } from "../src/engine/modules.ts";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lazyPlans } from "./lazy-plans.ts";
import type { StdSource } from "./lazy-plans.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

/** esbuild's options for an isolate's code, as each is built. */
export function isolateOptions(
  plugins: Plugin[],
  define: Record<string, string>,
): BuildOptions {
  return {
    // esbuild writes paths relative to this into the bundle (a CommonJS
    // module's key, for one), so the same sources build to the same
    // bytes from wherever the build is run.
    absWorkingDir: root,
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser", "import"],
    // Supplied by the Worker Loader as modules of the isolate.
    external: [
      "cloudflare:workers",
      "node:*",
      "./libs.js",
      "./fonts/*",
      "./resvg.wasm",
      "./harfbuzz.wasm",
      "./lockup.svg",
    ],
    plugins,
    define,
    logLevel: "warning",
    legalComments: "none",
    // An isolate's code is held as one string by the Worker that loads
    // it. A single character outside Latin-1 makes V8 store the whole
    // of it two bytes a character, so comments go and the rest is
    // escaped (see asciiOnly). Names are kept: nothing here is worth a
    // stack that cannot be read.
    minifyWhitespace: true,
    minifySyntax: true,
    charset: "ascii",
  };
}

/**
 * MathJax loads its rarer glyphs by module name at runtime. A Dynamic
 * Worker has no network and no file system, so every font module is
 * bundled in, behind an import() esbuild can see, and runs only when
 * MathJax asks for it.
 */
export async function mathFonts(): Promise<Plugin> {
  const scene = path.join(root, "../scene/package.json");
  const font = path.dirname(
    createRequire(scene).resolve("@mathjax/mathjax-newcm-font/package.json"),
  );
  const dir = path.join(font, "mjs/svg/dynamic");
  const names = (await fs.readdir(dir))
    .filter((f) => f.endsWith(".js"))
    .map((f) => f.slice(0, -3));
  const body = names
    .map(
      (n) =>
        `  ${JSON.stringify(n)}: () => import(${JSON.stringify(path.join(dir, `${n}.js`))}),`,
    )
    .join("\n");
  return {
    name: "math-fonts",
    setup(b) {
      b.onResolve({ filter: /^vizmode:math-fonts$/ }, () => ({
        path: "math-fonts",
        namespace: "vizmode",
      }));
      b.onLoad({ filter: /.*/, namespace: "vizmode" }, () => ({
        contents: `export const MATH_FONTS = {\n${body}\n};\n`,
        resolveDir: dir,
      }));
    },
  };
}

/**
 * esbuild's options for an isolate built in modules (build.ts's
 * splitIsolate): `entry`, a path in this package, as `<name>.js`, and a
 * chunk for each `import()`, in memory, with what each holds.
 */
export function splitOptions(
  name: string,
  entry: string,
  outdir: string,
  plugins: Plugin[],
  define: Record<string, string>,
): BuildOptions & { write: false; metafile: true } {
  return {
    ...isolateOptions(plugins, define),
    entryPoints: { [name]: path.join(root, entry) },
    outdir,
    splitting: true,
    chunkNames: "chunk-[hash]",
    write: false,
    metafile: true,
  };
}

/**
 * esbuild's options for the engine's isolate: its body plans each a
 * chunk of their own, loaded on first use (lazy-plans.ts), from std.ts
 * as written or from `source`.
 */
export async function engineOptions(
  outdir: string,
  define: Record<string, string>,
  source?: StdSource,
): Promise<BuildOptions & { write: false; metafile: true }> {
  return splitOptions(
    "engine",
    "src/engine/entry.ts",
    outdir,
    [await mathFonts(), await lazyPlans(source)],
    define,
  );
}

/**
 * Escapes what esbuild's ASCII charset leaves alone, the characters in
 * regular expression literals, as \uXXXX, which means the same in a
 * string, a template, an identifier and a regular expression, with or
 * without the u flag. The parity suite checks that nothing changed.
 */
export function asciiOnly(code: string): string {
  // Unit by unit: a character past the BMP becomes its surrogate pair.
  return code.replace(
    /[^\x00-\x7f]/g,
    (u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

/** An isolate's code, one ES module, as dist/<name>.isolate.js holds it. */
export async function isolateCode(
  entry: string,
  plugins: Plugin[] = [],
  define: Record<string, string> = {},
): Promise<string> {
  const r = await build({
    ...isolateOptions(plugins, define),
    entryPoints: [path.join(root, entry)],
    outfile: path.join(root, "dist", "isolate.js"),
    write: false,
  });
  return asciiOnly(r.outputFiles[0]!.text);
}

/** A list the viewer's build left beside its chunks. */
async function viewerChunks<T>(file: string): Promise<T> {
  return JSON.parse(
    await fs.readFile(path.join(root, "../viewer/dist-chunks", file), "utf8"),
  ) as T;
}

/**
 * The defines the engine is built with: this build of the viewer's font
 * chunks, which it fetches them from by name
 * (src/engine/script-fonts.ts). Not the drawings' code, which it holds
 * itself, so that a drawing changed changes nothing here.
 */
export async function fontChunkDefines(): Promise<Record<string, string>> {
  const manifest = await viewerChunks<Record<string, string>>("manifest.json");
  return {
    __VIZMODE_SCRIPT_CHUNKS__: JSON.stringify(
      Object.fromEntries(
        Object.entries(manifest).filter(([, file]) => file.endsWith(".bin")),
      ),
    ),
  };
}

/**
 * The defines the exporter is built with: this build of the viewer's
 * chunks, and which of them each drawing needs, for the pages it makes.
 */
export async function pageChunkDefines(): Promise<Record<string, string>> {
  return {
    __VIZMODE_CHUNKS__: JSON.stringify(await viewerChunks("manifest.json")),
    __VIZMODE_DRAWINGS__: JSON.stringify(await viewerChunks("drawings.json")),
  };
}

/**
 * The engine's modules, its entry and the chunks esbuild splits off at
 * each import(), packed as dist/engine.modules.bin holds them
 * (src/engine/modules.ts): the entry first, then the chunks by name, so
 * the same code packs to the same bytes.
 */
export async function engineModules(): Promise<Uint8Array> {
  const out = path.join(root, "dist", "engine.modules");
  const r = await build(await engineOptions(out, await fontChunkDefines()));
  const files = r.outputFiles
    .filter((f) => f.path.endsWith(".js"))
    .map((f) => ({ name: path.relative(out, f.path), code: asciiOnly(f.text) }))
    .sort((a, b) =>
      a.name === "engine.js"
        ? -1
        : b.name === "engine.js"
          ? 1
          : a.name.localeCompare(b.name),
    );
  return pack(files);
}
