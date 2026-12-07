import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The MCP App shell: one HTML file, served as a ui:// resource. Its
// fonts and MathJax are kept apart, in the chunks
// scripts/build-chunks.ts builds first, which the view gets from the
// site or through the host (src/chat-chunks.ts), as the site's player
// gets the same chunks from the page around it (vite.player.config.ts).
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
    outDir: "dist-shell",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: { input: "shell.html" },
  },
});
