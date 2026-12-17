/**
 * Builds what the Worker loads besides its own code: the isolates it
 * loads at runtime (the engine, the rasterizer, the compiler, the
 * exporter, the share card's drawer and two measuring probes), each one
 * ES module in dist/ but the engine, built in modules (splitIsolate), resvg's and HarfBuzz's WebAssembly, a digest of each isolate's code in dist/builds.txt, and the viewer's
 * page, assets and fonts in dist/public, which the Worker serves as
 * static assets. Wrangler bundles the Worker itself, taking the
 * isolates as bytes to hand the Worker Loader.
 *
 * The viewer is built first (`pnpm --filter @vizmode/viewer build`), as
 * the root `pnpm build` does.
 */

import { build } from "esbuild";
import type { BuildOptions, Plugin } from "esbuild";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pack } from "../src/engine/modules.ts";
import { engineOptions, isolateOptions } from "./isolate-options.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = path.join(root, "dist");
const require = createRequire(import.meta.url);

async function isolate(
  name: string,
  entry: string,
  plugins: Plugin[] = [],
  define: Record<string, string> = {},
): Promise<void> {
  await build({
    ...isolateOptions(plugins, define),
    entryPoints: [path.join(root, entry)],
    outfile: path.join(dist, `${name}.isolate.js`),
  });
  const file = path.join(dist, `${name}.isolate.js`);
  await fs.writeFile(file, asciiOnly(await fs.readFile(file, "utf8")));
}

/**
 * An isolate built in modules: its entry, `<name>.js`, and the chunks
 * esbuild splits off at each `import()`, which the Worker Loader
 * compiles and runs only when first imported (scripts/lazy-plans.ts).
 * They are packed into one Data module, `<name>.modules.bin`
 * (src/engine/modules.ts).
 */
async function splitIsolate(
  name: string,
  options: (out: string) => Promise<BuildOptions & { write: false }>,
): Promise<void> {
  const out = path.join(dist, `${name}.modules`);
  const r = await build(await options(out));
  const files = r.outputFiles
    .filter((f) => f.path.endsWith(".js"))
    .map((f) => ({ name: path.relative(out, f.path), code: asciiOnly(f.text) }))
    // The entry first, then the chunks by name, so the same code packs
    // to the same bytes.
    .sort((a, b) =>
      a.name === `${name}.js`
        ? -1
        : b.name === `${name}.js`
          ? 1
          : a.name.localeCompare(b.name),
    );
  await fs.writeFile(path.join(dist, `${name}.modules.bin`), pack(files));
}

/**
 * Escapes what esbuild's ASCII charset leaves alone, the characters in
 * regular expression literals, as \uXXXX, which means the same in a
 * string, a template, an identifier and a regular expression, with or
 * without the u flag. The parity suite checks that nothing changed.
 */
function asciiOnly(code: string): string {
  // Unit by unit: a character past the BMP becomes its surrogate pair.
  return code.replace(
    /[^\x00-\x7f]/g,
    (u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

await fs.mkdir(dist, { recursive: true });
// The engine draws a script from the player's chunk of each face,
// fetched once a story draws from it (src/engine/script-fonts.ts): it
// is told this build's chunks, as the players are.
const chunkManifest = await fs.readFile(
  path.join(root, "../viewer/dist-chunks/manifest.json"),
  "utf8",
);
await splitIsolate("engine", (out) =>
  engineOptions(out, {
    __VIZMODE_SCRIPT_CHUNKS__: JSON.stringify(JSON.parse(chunkManifest)),
  }),
);
await isolate("raster", "src/raster/entry.ts");
await isolate("compiler", "src/compiler/entry.ts");
// The exporter carries the figures a story draws in its page, fetched
// from the player's chunks by name, as the engine fetches them.
await isolate("exporter", "src/exporter/entry.ts", [], {
  __VIZMODE_SCRIPT_CHUNKS__: JSON.stringify(JSON.parse(chunkManifest)),
});
await isolate("card", "src/card/entry.ts");
await isolate("core-probe", "src/probe/core.ts");
await isolate("hosted-probe", "src/probe/hosted.ts");
await fs.copyFile(
  path.join(
    path.dirname(require.resolve("@resvg/resvg-wasm")),
    "index_bg.wasm",
  ),
  path.join(dist, "resvg.wasm.bin"),
);
// HarfBuzz's subsetter, the build subset-font runs for the local export,
// so that the exporter isolate cuts the fonts to the same bytes.
await fs.copyFile(
  require.resolve("harfbuzzjs/dist/harfbuzz-subset.wasm"),
  path.join(dist, "harfbuzz.wasm.bin"),
);

// The viewer, as the local server serves it: its page and assets under
// /viewer/, the fonts under /fonts/. The MCP App's shell, one page of
// megabytes that a Durable Object returns as a resource, is a
// static asset too, read when asked for rather than bundled into the
// Worker, whose every isolate would hold it.
const viewer = path.join(root, "../viewer");
const fonts = path.join(root, "../scene/fonts");
const pub = path.join(dist, "public");
await fs.rm(pub, { recursive: true, force: true });
await fs.cp(path.join(viewer, "dist"), path.join(pub, "viewer"), {
  recursive: true,
});
await fs.mkdir(path.join(pub, "fonts"), { recursive: true });
for (const f of await fs.readdir(fonts)) {
  if (f.endsWith(".ttf") || f.endsWith(".otf")) {
    await fs.copyFile(path.join(fonts, f), path.join(pub, "fonts", f));
  }
}
await fs.copyFile(
  path.join(viewer, "dist-shell", "shell.html"),
  path.join(pub, "viewer", "shell.html"),
);
// The shell's fonts and MathJax, which it does not carry: a story's
// object reads them to hand to a view through scene_view_chunk, and
// where this Worker is its own site, as in local development, the view
// fetches them as the site serves them (packages/site's security.ts),
// open to any origin and kept for good, since each is named by its
// digest.
const chunks = path.join(viewer, "dist-chunks");
await fs.mkdir(path.join(pub, "viewer", "lib"), { recursive: true });
for (const f of await fs.readdir(chunks)) {
  if (/\.(?:js|bin)$/.test(f)) {
    await fs.copyFile(path.join(chunks, f), path.join(pub, "viewer", "lib", f));
  }
}
await fs.writeFile(
  path.join(pub, "_headers"),
  [
    "/viewer/lib/*",
    "  access-control-allow-origin: *",
    "  cache-control: public, max-age=31536000, immutable",
    "",
  ].join("\n"),
);
// The page a story is exported into, as the local export reads it from
// the viewer's build: a story's object fetches it when it exports and
// hands it to the exporter isolate, so no isolate holds its megabytes
// between exports.
await fs.copyFile(
  path.join(viewer, "dist-export", "export.html"),
  path.join(pub, "viewer", "export.html"),
);

// The brand's favicon set at the root, served as plain assets: an MCP
// client such as Claude shows a connector's favicon, fetched once and
// kept, so it must be there before anyone adds the server.
const favicons = path.join(root, "../../brand/kit/favicon");
for (const f of await fs.readdir(favicons)) {
  await fs.copyFile(path.join(favicons, f), path.join(pub, f));
}

// The server's icons, as its serverInfo lists them (SERVER_ICONS in
// packages/core/src/tools.ts): from this origin, as the specification
// asks of a server's icons.
const uploads = path.join(root, "../../brand/kit/upload");
await fs.mkdir(path.join(pub, "icons"), { recursive: true });
for (const f of await fs.readdir(uploads)) {
  if (f.startsWith("vizmode-mcp-icon-")) {
    await fs.copyFile(path.join(uploads, f), path.join(pub, "icons", f));
  }
}

/** The first 16 hex digits of a file's SHA-256. */
async function digestOf(file: string): Promise<string> {
  return createHash("sha256")
    .update(await fs.readFile(file))
    .digest("hex")
    .slice(0, 16);
}
const viewerBuild = (
  await fs.readFile(path.join(viewer, ".build-id"), "utf8").catch(() => "")
).trim();
await fs.writeFile(
  path.join(dist, "builds.txt"),
  JSON.stringify({
    engine: await digestOf(path.join(dist, "engine.modules.bin")),
    raster: await digestOf(path.join(dist, "raster.isolate.js")),
    compiler: await digestOf(path.join(dist, "compiler.isolate.js")),
    exporter: await digestOf(path.join(dist, "exporter.isolate.js")),
    card: await digestOf(path.join(dist, "card.isolate.js")),
    ...(viewerBuild === "" ? {} : { viewer: viewerBuild }),
  }),
);

for (const f of (await fs.readdir(dist)).sort()) {
  const { size } = await fs.stat(path.join(dist, f));
  if (f !== "public") {
    console.log(`${f.padEnd(28)} ${(size / 1024 / 1024).toFixed(2)} MiB`);
  }
}
