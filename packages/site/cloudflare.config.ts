/**
 * vizmode: the site and web app at the apex, as the Cloudflare Vite
 * plugin that @astrojs/cloudflare runs reads it (`cf/config`). One
 * Worker in two modes:
 *
 * - `development`: local development and the tests. `pnpm dev` (Astro's
 *   dev server on workerd) and `pnpm build` (`astro build --mode
 *   development`) both run it.
 * - `production`: vizmode.ai. Vite's default for a build, and so `cf`'s
 *   for `cf build` and `cf deploy`, so a build or deploy that names no
 *   mode is production's, never local development's under production's
 *   name. Only vizmode-mcp's scripts/deploy.ts builds it, into a folder
 *   of its own (scripts/build-dir.ts), and deploys it with `cf deploy`.
 *
 * Each mode is the whole configuration: nothing is inherited, and
 * vizmode-mcp's test/production.test.ts checks that the two name the
 * same bindings. It names bindings, never resource ids, and holds no
 * secrets. The adapter adds the static assets' binding, ASSETS, and the
 * Worker's entrypoint, its own.
 */

import type { WorkerConfig } from "cf/config";
import { bindings, defineConfig } from "cf/config";

/** The Worker's name in both modes, so the dashboard names one Worker. */
const NAME = "vizmode";

const COMPATIBILITY_DATE = "2026-11-20";

/**
 * vizmode-auth, which says whose the session cookie of the apex is;
 * vizmode-mcp's ViewerRpc, which holds the stories and answers the
 * viewer's API; and its SiteRpc, the story service (sharing, the
 * gallery). The props name this Worker as the caller, which only a
 * Worker's own configuration can say, and which each checks.
 */
const services = {
  AUTH: bindings.worker({
    worker: "vizmode-auth",
    exportName: "AuthRpc",
    props: { caller: NAME },
  }),
  VIEWER: bindings.worker({
    worker: "vizmode-mcp",
    exportName: "ViewerRpc",
    props: { caller: NAME },
  }),
  STORIES: bindings.worker({
    worker: "vizmode-mcp",
    exportName: "SiteRpc",
    props: { caller: NAME },
  }),
};

/**
 * Requests per address, pages and reads, but not a story's own audio
 * and pictures (src/limits.ts). The namespace is this Worker's own
 * numbering, not a resource id.
 */
const PAGE_LIMIT = bindings.rateLimit({
  namespace: "3001",
  simple: { limit: 600, period: 60 },
});

/**
 * Whether production keeps public pages at the edge (src/edge-cache.ts):
 * "off" as committed. vizmode-mcp's deploy.ts says "on", in
 * VIZMODE_DEPLOY_EDGE_CACHE for the build, only where vizmode-mcp has
 * CLOUDFLARE_PURGE_TOKEN to purge what is kept (its src/purge/).
 */
function edgeCache(): "on" | "off" {
  return process.env["VIZMODE_DEPLOY_EDGE_CACHE"] === "on" ? "on" : "off";
}

/** Local development's: `pnpm dev`, `pnpm build`, and the tests. */
const development: WorkerConfig = {
  name: NAME,
  compatibilityDate: COMPATIBILITY_DATE,
  env: {
    // This Worker's origin. In production, https://vizmode.ai.
    VIZMODE_ORIGIN: bindings.text("http://localhost:4321"),
    // vizmode-auth's issuer, where /signin and /signout are. In
    // production the same origin as this one, the apex.
    VIZMODE_ISSUER: bindings.text("http://localhost:8788"),
    // Where the gallery and a person's stories come from (src/env.ts):
    // "fixtures" (src/fixtures/, six public stories), "viewer"
    // (vizmode-mcp's ViewerRpc: a person's own stories, nothing shared
    // or published), or "service" (vizmode-mcp's SiteRpc, the whole of
    // src/contract/contract.ts, over the STORIES binding).
    VIZMODE_STORIES: bindings.text("fixtures"),
    // Cloudflare Web Analytics' site token (src/analytics.ts), which is
    // public. Empty here, so local and test builds carry no beacon.
    VIZMODE_WEB_ANALYTICS_TOKEN: bindings.text(""),
    // Public pages kept at the edge (src/edge-cache.ts): "on" only where
    // vizmode-mcp purges them through the zone's API, as production's.
    VIZMODE_EDGE_CACHE: bindings.text("off"),
    ...services,
    PAGE_LIMIT,
  },
};

/** vizmode.ai's, deployed only by vizmode-mcp's scripts/deploy.ts. */
function production(): WorkerConfig {
  return {
    name: NAME,
    compatibilityDate: COMPATIBILITY_DATE,
    env: {
      VIZMODE_ORIGIN: bindings.text("https://vizmode.ai"),
      VIZMODE_ISSUER: bindings.text("https://vizmode.ai"),
      VIZMODE_STORIES: bindings.text("service"),
      // Filled in once the site exists in Cloudflare's dashboard
      // (Analytics & Logs, Web Analytics). Until then, no beacon.
      VIZMODE_WEB_ANALYTICS_TOKEN: bindings.text(""),
      VIZMODE_EDGE_CACHE: bindings.text(edgeCache()),
      ...services,
      PAGE_LIMIT,
    },
    // The whole apex as a custom domain. vizmode-auth's path routes on
    // the apex outrank it, so sign-in, consent and OAuth stay that
    // Worker's, and every other path is this one's. www.vizmode.ai stays
    // a vizmode-auth route that redirects to the apex.
    domains: ["vizmode.ai"],
    // One origin only: sign-in's cookie is the apex's.
    workersDev: false,
    previewUrls: false,
    // Workers Logs, every request kept while traffic is a demo's. Query
    // strings are redacted: a search is a person's words.
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: true },
    },
  };
}

export default defineConfig(({ mode }) => {
  if (mode === "production") {
    return { worker: production() };
  }
  if (mode === "development") {
    return { worker: development };
  }
  throw new Error(
    `the site has two modes, "development" (pnpm dev, pnpm build) and "production" (vizmode-mcp's deploy), not ${JSON.stringify(mode)}`,
  );
});
