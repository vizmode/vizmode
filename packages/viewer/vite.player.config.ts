import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The site's player (src/player.ts): the view as the site frames it, in
// one HTML file, without the MCP App the view in Claude carries
// (vite.shell.config.ts), and with its fonts and MathJax kept apart, in
// the chunks scripts/build-chunks.ts builds first, which the page around
// the player's frame fetches for it (src/chunks/loader.ts).
const manifest: unknown = JSON.parse(
  readFileSync(new URL("./dist-chunks/manifest.json", import.meta.url), "utf8"),
);

export default defineConfig({
  esbuild: { jsx: "automatic" },
  define: {
    // The build's id (scripts/build-id.ts), to notice a newer build on disk.
    __VIZMODE_BUILD__: JSON.stringify(
      readFileSync(new URL("./.build-id", import.meta.url), "utf8").trim(),
    ),
    // This build's chunks, by family.
    __VIZMODE_CHUNKS__: JSON.stringify(manifest),
  },
  resolve: {
    alias: [
      // No WOFF2 to decode: the fonts chunk holds TrueType and OpenType.
      {
        find: /^brotli\/decompress\.js$/,
        replacement: fileURLToPath(
          new URL("./src/no-woff2.ts", import.meta.url),
        ),
      },
    ],
  },
  plugins: [viteSingleFile()],
  build: {
    outDir: "dist-player",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: { input: "player.html" },
  },
});
