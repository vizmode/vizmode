import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { playerDrawings } from "./scripts/drawings.ts";

// The exported page's template: the whole viewer in one HTML file, with
// empty places for a story's head tags and data (core's storyPage).
export default defineConfig({
  esbuild: { jsx: "automatic" },
  // The build's id (scripts/build-id.ts); an exported page never
  // compares it, but the viewer's code reads it.
  define: {
    __VIZMODE_BUILD__: JSON.stringify(
      readFileSync(new URL("./.build-id", import.meta.url), "utf8").trim(),
    ),
  },
  plugins: [await playerDrawings(), viteSingleFile()],
  build: {
    outDir: "dist-export",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: { input: "export.html" },
  },
});
