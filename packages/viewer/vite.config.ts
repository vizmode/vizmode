import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { playerDrawings } from "./scripts/drawings.ts";

// The viewer is served by the session's host under /viewer/.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  // The build's id (scripts/build-id.ts), to notice a newer build on disk.
  define: {
    __VIZMODE_BUILD__: JSON.stringify(
      readFileSync(new URL("./.build-id", import.meta.url), "utf8").trim(),
    ),
  },
  plugins: [await playerDrawings()],
  base: "/viewer/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 4000,
  },
});
