import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The MCP App shell: one self-contained HTML file, served as a ui:// resource.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  plugins: [viteSingleFile()],
  build: {
    outDir: "dist-shell",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: { input: "shell.html" },
  },
});
