/**
 * After `astro build`: the prerendered pages' inline scripts, by hash,
 * into the static files' CSP header. Static assets never reach the
 * middleware, which folds a rendered page's hashes into its header
 * (middleware.ts), so the static pages' header (public/_headers, as
 * scripts/assets.ts wrote it before the build) would otherwise allow
 * no inline script at all, and Astro's own <meta> policy holds their
 * hashes alone. Each page's hashes are read from that <meta>, which
 * Astro computed (astro.config.ts), and their union goes in the `/*`
 * rule: one rule for every static page, as before.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { headersWithHashes, scriptHashes } from "../src/security.ts";
import { siteBuildDirs } from "./build-dir.ts";

/** dist/client, or a build for production's own (build-dir.ts). */
const client = path.join(siteBuildDirs().out, "client");

/** Every HTML file the build wrote, however deep. */
async function pages(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await pages(p)));
    } else if (e.name.endsWith(".html")) {
      out.push(p);
    }
  }
  return out;
}

const META = /<meta http-equiv="content-security-policy" content="([^"]*)"/i;

const hashes = new Set<string>();
for (const file of await pages(client)) {
  const html = await fs.readFile(file, "utf8");
  for (const h of scriptHashes(META.exec(html)?.[1] ?? null)) {
    hashes.add(h);
  }
}
const file = path.join(client, "_headers");
const before = await fs.readFile(file, "utf8");
await fs.writeFile(file, headersWithHashes(before, [...hashes].sort()));
console.log(
  `static-csp: ${hashes.size} inline script hashes in the static pages' CSP`,
);
