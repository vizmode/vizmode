/**
 * Where a build of the site writes (#212). `pnpm build` makes the
 * build local development and the tests run, in this package: the
 * static files scripts/assets.ts gathers in public/, and Astro's output
 * in dist/, which the Cloudflare Vite plugin then moves into its Build
 * Output, `.cloudflare/output/`. A build for production, which only
 * vizmode-mcp's deploy makes, writes public/ and dist/ under a folder
 * the deploy names in VIZMODE_SITE_BUILD, outside the checkout, with
 * the live site's chunks it keeps serving (scripts/chunks.ts) beside
 * them.
 *
 * The Build Output is the one exception. The plugin writes it under the
 * project's root whatever the folder, emptying what was there first,
 * so the deploy keeps the checkout's aside while it builds, moves its
 * own into its folder, and puts the checkout's back. A deploy so never
 * changes what the checkout serves. A build for production into the
 * package's own folders is refused, by modeProblem for the mode and by
 * siteBuildDirs for a folder inside the package.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

/** The variable naming the folder a build for production writes in. */
export const SITE_BUILD = "VIZMODE_SITE_BUILD";

/** The site's package, where local development's build goes. */
const SITE = fileURLToPath(new URL("../", import.meta.url));

/**
 * Where the Cloudflare Vite plugin writes every build's Build Output:
 * under the project's root, as the Build Output Specification has it.
 */
export const BUILD_OUTPUT = path.join(SITE, ".cloudflare", "output");

/** The files of a Build Output (v1), one Worker's, the site's. */
export interface BuildOutput {
  /** Its root config, which records the mode it was built in. */
  readonly config: string;
  /** The Worker's config: its name, bindings, domains and settings. */
  readonly worker: string;
  /** The Worker's code, its main module `entry.mjs`. */
  readonly bundle: string;
  /** The static assets, `_headers` among them. */
  readonly assets: string;
}

/** The files of the Build Output in `dir` (a `.cloudflare/output`). */
export function buildOutput(dir: string): BuildOutput {
  const worker = path.join(dir, "v1", "workers", "default");
  return {
    config: path.join(dir, "v1", "config.json"),
    worker: path.join(worker, "worker.config.json"),
    bundle: path.join(worker, "bundle"),
    assets: path.join(worker, "assets"),
  };
}

export interface SiteBuildDirs {
  /** The static files Astro copies as they are (scripts/assets.ts). */
  readonly public: string;
  /** Astro's output, before the Cloudflare plugin moves it into its Build Output. */
  readonly out: string;
  /**
   * The build's Build Output: the package's, for local development's
   * build; for production's, the `.cloudflare/output` in its own folder
   * that the deploy moves it to and `cf deploy` deploys from.
   */
  readonly output: string;
  /**
   * The live site's chunks a deploy keeps serving, fetched before the
   * build (scripts/chunks.ts's keepLiveChunks); null for local
   * development's build, which serves only its own.
   */
  readonly kept: string | null;
}

/**
 * The folders a build writes in, as the environment says: under
 * VIZMODE_SITE_BUILD where it is set, and the package's own otherwise.
 * Throws for a folder inside the package.
 */
export function siteBuildDirs(
  env: Readonly<Record<string, string | undefined>> = process.env,
): SiteBuildDirs {
  const dir = env[SITE_BUILD];
  if (dir === undefined || dir === "") {
    return {
      public: path.join(SITE, "public"),
      out: path.join(SITE, "dist"),
      output: BUILD_OUTPUT,
      kept: null,
    };
  }
  const root = path.resolve(dir);
  const within = path.relative(SITE, root);
  if (!within.startsWith("..") && !path.isAbsolute(within)) {
    throw new Error(
      `${SITE_BUILD} names ${root}, in the site's package, where local development's build is: name a folder outside it`,
    );
  }
  return {
    public: path.join(root, "public"),
    out: path.join(root, "dist"),
    output: path.join(root, ".cloudflare", "output"),
    kept: path.join(root, "kept-chunks"),
  };
}

/**
 * What is wrong with building in `mode` into `dirs`, or null: a build
 * for production (cloudflare.config.ts's `production`, Vite's default
 * for a build) goes to a folder of its own, outside the checkout, as
 * vizmode-mcp's deploy builds it.
 */
export function modeProblem(mode: string, dirs: SiteBuildDirs): string | null {
  return mode === "production" && dirs.kept === null
    ? `the site's build for production goes to a folder of its own, outside the checkout: name it in ${SITE_BUILD}, as vizmode-mcp's deploy does. Local development's build is \`pnpm build\` (astro build --mode development)`
    : null;
}
