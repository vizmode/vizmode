/**
 * After `astro build`: the prerendered pages' inline scripts, by hash,
 * into the static files' CSP headers. Static assets never reach the
 * middleware, which folds a rendered page's hashes into its header
 * (middleware.ts), so the static pages' header (public/_headers, as
 * scripts/assets.ts wrote it before the build) would otherwise allow
 * no inline script at all, and Astro's own <meta> policy holds their
 * hashes alone. Each page's hashes are read from that <meta>, which
 * Astro computed (astro.config.ts). Those on more than one page, and
 * the 404 page's, which is served at any path, go in the `/*` rule;
 * the rest go in a rule for the page's own path (headersWithHashes).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { headersWithHashes, scriptHashes } from "../src/security.ts";
import { BUILD_OUTPUT, buildOutput } from "./build-dir.ts";

/**
 * The static assets of the build just made: in the package's Build
 * Output, where the Cloudflare plugin writes every build, production's
 * too, before the deploy moves it (build-dir.ts).
 */
const client = buildOutput(BUILD_OUTPUT).assets;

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

/** The path a page is served at: no `.html`, and a folder's index as the folder. */
function servedAt(file: string): string {
  const rel = path.relative(client, file).split(path.sep).join("/");
  return `/${rel.replace(/\.html$/, "").replace(/(^|\/)index$/, "$1")}`;
}

const pageHashes = await Promise.all(
  (await pages(client)).sort().map(async (file) => ({
    path: servedAt(file),
    hashes: scriptHashes(
      META.exec(await fs.readFile(file, "utf8"))?.[1] ?? null,
    ),
  })),
);
const seen = new Map<string, number>();
for (const p of pageHashes) {
  for (const h of p.hashes) {
    seen.set(h, (seen.get(h) ?? 0) + 1);
  }
}
const notFound = pageHashes.find((p) => p.path === "/404")?.hashes ?? [];
const shared = [...seen]
  .filter(([h, n]) => n > 1 || notFound.includes(h))
  .map(([h]) => h)
  .sort();
const file = path.join(client, "_headers");
const before = await fs.readFile(file, "utf8");
await fs.writeFile(file, headersWithHashes(before, shared, pageHashes));
console.log(
  `static-csp: ${shared.length} inline script hashes shared by the static pages, and ${seen.size - shared.length} of one page each`,
);
