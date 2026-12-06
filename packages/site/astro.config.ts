/**
 * vizmode.ai in Astro 7 on Cloudflare Workers. Pages that are the same
 * for everyone (home, /mcp, /privacy, /terms) are prerendered at build
 * and served as static assets; the gallery, story pages and a person's
 * own stories render on demand in the Worker (`export const prerender =
 * false` on each). Interactive parts are React islands, built from
 * the design system's components (packages/ui) on Radix, and the
 * account link in the header is a server island, so even a static page
 * shows who is signed in.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { defineConfig } from "astro/config";
import type { Plugin } from "vite";
import { FIXTURE_PLAY_PATH } from "./src/fixtures/paths.ts";
import { STORY_CSP } from "./src/security.ts";

const fixturePages = fileURLToPath(
  new URL("./fixtures/play/", import.meta.url),
);

/**
 * In `pnpm dev`, the fixtures' exported story pages, read from disk
 * (scripts/fixtures.ts writes them; each is megabytes, so they are not
 * committed and never built into the Worker). Served sandboxed, as the
 * service's pages are. A page not built on this computer says how.
 */
function fixturePlayPages(): Plugin {
  return {
    name: "vizmode-fixture-play-pages",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(FIXTURE_PLAY_PATH, (req, res) => {
        const name = path.basename((req.url ?? "").split("?")[0] ?? "");
        const file = path.join(fixturePages, name);
        res.setHeader("content-security-policy", STORY_CSP);
        res.setHeader("content-type", "text/html; charset=utf-8");
        if (/^[a-z0-9-]+\.html$/.test(name) && fs.existsSync(file)) {
          fs.createReadStream(file).pipe(res);
          return;
        }
        res.statusCode = 404;
        res.end(
          `<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;color:#9f9e99;background:#191919;display:grid;place-items:center;height:100vh;margin:0;text-align:center;padding:2em">` +
            `This story's page isn't built on this computer.<br>Run <code>pnpm --filter @vizmode/site fixtures</code> with its session in ~/.vizmode/sessions.`,
        );
      });
    },
  };
}

/**
 * In `pnpm dev`, the story documents among the static files (the
 * viewer's frame, the home page's conversation) served under the story
 * CSP, as public/_headers serves them in production, so a story that
 * reaches for something it may not fails here first.
 */
function storyDocumentsSandboxed(): Plugin {
  return {
    name: "vizmode-story-documents-sandboxed",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0] ?? "";
        if (
          url === "/viewer/frame.html" ||
          /^\/stories\/[\w-]+\.html$/.test(url)
        ) {
          res.setHeader("content-security-policy", STORY_CSP);
        }
        next();
      });
    },
  };
}

/** What every island imports, in the browser and on the server. */
const SHARED_DEPS = [
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom",
  "@vizmode/ui > radix-ui",
  "lucide-react",
];

export default defineConfig({
  site: "https://vizmode.ai",
  output: "server",
  adapter: cloudflare({
    // Story pictures come from the service already drawn to size, and
    // the site's own are a handful of frames: nothing to transform, so
    // no Images binding.
    imageService: "passthrough",
  }),
  integrations: [react()],
  // No Astro sessions: sign-in is vizmode-auth's, so the adapter's KV
  // namespace for them would only be a resource nothing uses.
  session: false,
  server: { port: 4321 },
  // Nothing on a page is prefetched: story pages carry the player.
  prefetch: false,
  // Every address without a trailing slash, as Google has /privacy and
  // /terms registered: a prerendered page is built as privacy.html, which
  // Workers' static assets serve at /privacy itself (and redirect
  // /privacy/ to), so no page costs a redirect.
  trailingSlash: "never",
  build: { inlineStylesheets: "always", format: "file" },
  // The toolbar would sit over every page a screenshot checks.
  devToolbar: { enabled: false },
  vite: {
    plugins: [fixturePlayPages(), storyDocumentsSandboxed()],
    // One React for the islands, the design system and Radix, or hooks
    // lose their component when the dev server optimizes one copy and
    // not another.
    resolve: { dedupe: ["react", "react-dom"] },
    // Optimized before the first request, so the dev server never swaps
    // React out from under a page it is rendering.
    optimizeDeps: { include: [...SHARED_DEPS, "react-dom/client"] },
    ssr: {
      optimizeDeps: { include: [...SHARED_DEPS, "react-dom/server"] },
    },
  },
});
