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
import { modeProblem, siteBuildDirs } from "./scripts/build-dir.ts";
import { playerBuild } from "./scripts/player-build.ts";
import { FIXTURE_PLAY_PATH } from "./src/fixtures/paths.ts";
import { BEACON_SOURCE } from "./src/analytics.ts";
import { STORY_CSP } from "./src/security.ts";

const fixturePages = fileURLToPath(
  new URL("./fixtures/play/", import.meta.url),
);

/** The site's player as this build makes it (src/player.ts). */
const player = playerBuild();

/**
 * public/ and dist/ for local development's build, and a folder of its
 * own for production's, which only vizmode-mcp's deploy makes
 * (scripts/build-dir.ts), so a deploy never changes what the checkout
 * serves.
 */
const dirs = siteBuildDirs();

/**
 * Refuses a build for production (cloudflare.config.ts's mode, which
 * Vite's is) into the checkout's own folders, before anything is built.
 */
function productionBuildsElsewhere(): Plugin {
  return {
    name: "vizmode-production-builds-elsewhere",
    config(_config, { command, mode }) {
      const problem = command === "build" ? modeProblem(mode, dirs) : null;
      if (problem !== null) {
        throw new Error(problem);
      }
    },
  };
}

/**
 * In `pnpm dev`, the fixtures' stories, read from disk (scripts/
 * fixtures.ts writes them; they are megabytes, so they are not
 * committed and never built into the Worker): each one's content and
 * assets, which the site's player plays, and its exported page. A page
 * is served sandboxed, as the service's are, and says how to build it
 * where it isn't built on this computer.
 */
function fixturePlayPages(): Plugin {
  return {
    name: "vizmode-fixture-play-pages",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(FIXTURE_PLAY_PATH, (req, res) => {
        const name = (req.url ?? "").split("?")[0]?.replace(/^\/+/, "") ?? "";
        const file = path.join(fixturePages, name);
        const data = /^[a-z0-9-]+\/(story\.json|assets\/[\w./-]+)$/.test(name);
        if (data && !name.includes("..") && fs.existsSync(file)) {
          res.setHeader(
            "content-security-policy",
            "default-src 'none'; sandbox",
          );
          res.setHeader(
            "content-type",
            name.endsWith(".json")
              ? "application/json"
              : "application/octet-stream",
          );
          fs.createReadStream(file).pipe(res);
          return;
        }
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
 * In `pnpm dev`, the site's player (src/player.ts) served at its own
 * address and under the story CSP, as static assets and public/_headers
 * serve it in production, so a story that reaches for something it may
 * not fails here first.
 */
function storyDocumentsSandboxed(): Plugin {
  return {
    name: "vizmode-story-documents-sandboxed",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [url = "", query] = (req.url ?? "").split("?");
        if (url === player?.path) {
          // The file itself, which the Worker sends (src/player-serve.ts).
          req.url = `/${player.file}${query === undefined ? "" : `?${query}`}`;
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
  publicDir: dirs.public,
  outDir: dirs.out,
  adapter: cloudflare({
    // Story pictures come from the service already drawn to size. The
    // site's own (the changelog's screenshots) are drawn to size and as
    // WebP by the build, with sharp, for the prerendered pages that
    // show them; nothing is transformed on demand, so no Images binding.
    imageService: "compile",
  }),
  integrations: [react()],
  // No Astro sessions: sign-in is vizmode-auth's, so the adapter's KV
  // namespace for them would only be a resource nothing uses.
  session: false,
  // Scripts by hash, never 'unsafe-inline' (security.ts): Astro hashes
  // every inline script it renders, into the page's CSP header for a
  // page the Worker renders (which the middleware folds into the
  // site's policy), and into a <meta> for a prerendered one (whose
  // hashes scripts/static-csp.ts also puts in the static files'
  // header). Styles stay inline-able: islands set style attributes,
  // which no hash allows.
  security: {
    csp: {
      algorithm: "SHA-256",
      scriptDirective: { resources: ["'self'", BEACON_SOURCE] },
      styleDirective: { resources: ["'self'", "'unsafe-inline'"] },
    },
  },
  // The changelog's Markdown keeps its quotes and apostrophes as they
  // are written, straight, as the site's own copy has them. Its entries
  // are plain prose: no code to highlight, so no highlighter's inline
  // styles for the CSP to weigh.
  markdown: { smartypants: false, syntaxHighlight: false },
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
    plugins: [
      productionBuildsElsewhere(),
      fixturePlayPages(),
      storyDocumentsSandboxed(),
    ],
    // The player's address, for the pages that frame it (src/player.ts).
    define:
      player === null
        ? {}
        : { __VIZMODE_PLAYER__: JSON.stringify(player.path) },
    // The Worker's source maps, which `cf deploy` uploads with it, so
    // Workers Logs' stack traces name the source, as adapter 14's
    // builds did; Astro builds the Worker without them otherwise.
    environments: { ssr: { build: { sourcemap: true } } },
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
