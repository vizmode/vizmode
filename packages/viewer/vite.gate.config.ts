import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The page a host loads for the in-chat view: only the gate (src/gate.ts),
// which runs the view (vite.shell.config.ts) in a sandboxed frame of its
// own. scripts/gate-shell.ts puts the view's page inside it.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: "dist-gate",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: { input: "gate.html" },
  },
});
