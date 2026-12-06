/**
 * Builds the isolates the harness Worker loads at runtime: the engine,
 * the rasterizer, the compiler and a probe, each one ES module in
 * dist/, plus resvg's WebAssembly. Wrangler bundles the harness itself,
 * taking these as text and bytes to hand the Worker Loader.
 */

import { build } from "esbuild";
import type { Plugin } from "esbuild";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = path.join(root, "dist");
const require = createRequire(import.meta.url);

/**
 * MathJax loads its rarer glyphs by module name at runtime. A Dynamic
 * Worker has no network and no file system, so every font module is
 * bundled in, behind an import() esbuild can see, and runs only when
 * MathJax asks for it.
 */
async function mathFonts(): Promise<Plugin> {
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

async function isolate(
  name: string,
  entry: string,
  plugins: Plugin[] = [],
): Promise<void> {
  await build({
    entryPoints: [path.join(root, entry)],
    outfile: path.join(dist, `${name}.isolate.js`),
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
    ],
    plugins,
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
  });
  const file = path.join(dist, `${name}.isolate.js`);
  await fs.writeFile(file, asciiOnly(await fs.readFile(file, "utf8")));
}

/**
 * Escapes what esbuild's ASCII charset leaves alone, the characters in
 * regular expression literals, as \uXXXX, which means the same in a
 * string, a template, an identifier and a regular expression, with or
 * without the u flag. The parity suite checks that nothing changed.
 */
function asciiOnly(code: string): string {
  return code.replace(/[^\x00-\x7f]/gu, (c) =>
    [...c]
      .flatMap((ch) => {
        const cp = ch.codePointAt(0)!;
        return cp > 0xffff
          ? [0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 0x3ff)]
          : [cp];
      })
      .map((u) => `\\u${u.toString(16).padStart(4, "0")}`)
      .join(""),
  );
}

await fs.mkdir(dist, { recursive: true });
await isolate("engine", "src/engine/entry.ts", [await mathFonts()]);
await isolate("raster", "src/raster/entry.ts");
await isolate("compiler", "src/compiler/entry.ts");
await isolate("core-probe", "src/probe/core.ts");
await fs.copyFile(
  path.join(
    path.dirname(require.resolve("@resvg/resvg-wasm")),
    "index_bg.wasm",
  ),
  path.join(dist, "resvg.wasm.bin"),
);
for (const f of (await fs.readdir(dist)).sort()) {
  const { size } = await fs.stat(path.join(dist, f));
  console.log(`${f.padEnd(24)} ${(size / 1024 / 1024).toFixed(2)} MiB`);
}
