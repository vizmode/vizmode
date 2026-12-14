/**
 * The files sign-in's pages load from /signin/assets/, as the Worker
 * serves them (src/page/page-assets.ts), read from the repository: for
 * the pages served outside the Worker, in the page tests and the docs'
 * screenshots.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

/** Each file's path in the repository and its type, by its name. */
const FILES: Readonly<Record<string, readonly [string, string]>> = {
  "inter-400.woff2": [
    "packages/auth/assets/fonts/inter-400.woff2",
    "font/woff2",
  ],
  "inter-600.woff2": [
    "packages/auth/assets/fonts/inter-600.woff2",
    "font/woff2",
  ],
  "inter-display-600.woff2": [
    "brand/fonts/InterDisplay-SemiBold.woff2",
    "font/woff2",
  ],
  "google-sans-500.woff2": [
    "packages/auth/assets/fonts/google-sans-500.woff2",
    "font/woff2",
  ],
  "google-g.svg": ["packages/auth/assets/google-g.svg", "image/svg+xml"],
  "favicon.svg": ["brand/kit/favicon/favicon.svg", "image/svg+xml"],
};

/** The file at /signin/assets/<name>, or undefined for none. */
export async function pageFile(
  name: string,
): Promise<{ body: Buffer; type: string } | undefined> {
  const file = FILES[name];
  return file === undefined
    ? undefined
    : { body: await fs.readFile(path.join(repo, file[0])), type: file[1] };
}
