/**
 * esbuild's options for an isolate's code, as scripts/build.ts builds
 * each, and as the tests bundle the engine's to check what it loads at
 * startup (test/engine-modules.test.ts).
 */

import type { BuildOptions, Plugin } from "esbuild";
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
