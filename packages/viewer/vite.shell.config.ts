import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The MCP App shell: one self-contained HTML file, served as a ui:// resource.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  // The build's id (scripts/build-id.ts), to notice a newer build on disk.
  define: {
    __VIZMODE_BUILD__: JSON.stringify(
      readFileSync(new URL("./.build-id", import.meta.url), "utf8").trim(),
    ),
  },
  plugins: [viteSingleFile()],
  build: {
    outDir: "dist-shell",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: { input: "shell.html" },
  },
});
