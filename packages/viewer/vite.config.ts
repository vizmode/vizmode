import { defineConfig } from "vite";

// The viewer is served by the session's host under /viewer/.
export default defineConfig({
  base: "/viewer/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 4000,
  },
});
