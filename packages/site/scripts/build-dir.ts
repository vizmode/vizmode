/**
 * Where a build of the site writes (#212). `pnpm build` makes the
 * build local development and the tests run, in this package: the
 * static files scripts/assets.ts gathers in public/, and Astro's output
 * in dist/. A build for production, which only vizmode-mcp's deploy
 * makes, writes all of its own under a folder the deploy names in
 * VIZMODE_SITE_BUILD, outside the checkout, with the live site's
 * chunks it keeps serving (scripts/chunks.ts) beside them. So a deploy
 * never changes what the checkout serves, and a build for production
 * into the package's own folders is refused.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

/** The variable naming the folder a build for production writes in. */
export const SITE_BUILD = "VIZMODE_SITE_BUILD";

/** The site's package, where local development's build goes. */
const SITE = fileURLToPath(new URL("../", import.meta.url));

export interface SiteBuildDirs {
  /** The static files Astro copies as they are (scripts/assets.ts). */
  readonly public: string;
  /** Astro's output: client/ and server/, whose wrangler.json deploys. */
  readonly out: string;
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
 * Throws for a build for a Cloudflare environment (CLOUDFLARE_ENV) that
 * names no folder of its own, which would leave the checkout's build
 * that environment's.
 */
export function siteBuildDirs(
  env: Readonly<Record<string, string | undefined>> = process.env,
): SiteBuildDirs {
  const dir = env[SITE_BUILD];
  if (dir === undefined || dir === "") {
    const target = env["CLOUDFLARE_ENV"];
    if (target !== undefined && target !== "") {
      throw new Error(
        `the site's build for CLOUDFLARE_ENV=${target} goes to a folder of its own, outside the checkout: name it in ${SITE_BUILD}, as vizmode-mcp's deploy does`,
      );
    }
    return {
      public: path.join(SITE, "public"),
      out: path.join(SITE, "dist"),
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
    kept: path.join(root, "kept-chunks"),
  };
}
