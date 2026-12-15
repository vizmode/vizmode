/**
 * The builds `pnpm build` leaves in the checkout, which local
 * development and the tests serve. A deploy builds them as `pnpm build`
 * does, since they are the same for production, and then the site for
 * production in a folder of its own (packages/site's
 * scripts/build-dir.ts), which must leave every one of them as it found
 * it (#212): once a deploy left the checkout's site built for
 * production, and the tests failed on it, one of them with a symptom
 * that cost a bisect. The deploy digests them before its build for
 * production and after, and stops if any file changed.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Each build's folder or file, from the repository's root. */
export const CHECKOUT_BUILDS: readonly string[] = [
  "packages/viewer/.build-id",
  "packages/viewer/src/fonts-subset",
  "packages/viewer/dist",
  "packages/viewer/dist-shell",
  "packages/viewer/dist-gate",
  "packages/viewer/dist-player",
  "packages/viewer/dist-export",
  "packages/viewer/dist-chunks",
  "packages/mcp/dist",
  "packages/site/public",
  "packages/site/type",
  "packages/site/dist",
  // The site's Build Output, which the Cloudflare plugin writes under the
  // site's package whatever the build's folder: the tests run it, and
  // `astro preview` serves it.
  "packages/site/.cloudflare/output",
];

/**
 * Every file under `paths` (relative to `root`), by its path from
 * `root`, to the SHA-256 of its bytes. A path that does not exist adds
 * nothing.
 */
export function digestBuilds(
  root: string,
  paths: readonly string[] = CHECKOUT_BUILDS,
): Map<string, string> {
  const digests = new Map<string, string>();
  const visit = (rel: string): void => {
    const abs = path.join(root, rel);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(abs);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(abs).sort()) {
        visit(path.join(rel, name));
      }
    } else if (stat.isFile()) {
      digests.set(
        rel,
        createHash("sha256").update(fs.readFileSync(abs)).digest("hex"),
      );
    }
  };
  for (const p of paths) {
    visit(p);
  }
  return digests;
}

/** The files made, changed or removed between two digests, sorted. */
export function changedBuilds(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): string[] {
  const changed = new Set<string>();
  for (const [file, digest] of before) {
    if (after.get(file) !== digest) {
      changed.add(file);
    }
  }
  for (const file of after.keys()) {
    if (!before.has(file)) {
      changed.add(file);
    }
  }
  return [...changed].sort();
}

/**
 * Keeps `file` as it is now, and returns what puts it back so: its
 * bytes written again, or the file removed where there was none.
 */
export function keepFile(file: string): () => void {
  const bytes = fs.existsSync(file) ? fs.readFileSync(file) : null;
  return () => {
    if (bytes === null) {
      fs.rmSync(file, { force: true });
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
    }
  };
}

/**
 * Moves a folder from `from` to `to`, renaming it where both are on one
 * file system and copying it where they are not.
 */
export function moveFolder(from: string, to: string): void {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") {
      throw error;
    }
    fs.cpSync(from, to, { recursive: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

/**
 * Keeps the folder `dir` in `aside`, out of a build's way, and returns
 * what puts it back as it was, once: whatever the build left there
 * removed, and the folder moved back, or none where there was none.
 *
 * A folder already in `aside` was kept by a run that ended before it
 * could put it back (a signal ends a process without its exit
 * handlers): it is put back first, so it is the one kept.
 */
export function keepFolder(dir: string, aside: string): () => void {
  if (fs.existsSync(aside)) {
    fs.rmSync(dir, { recursive: true, force: true });
    moveFolder(aside, dir);
  }
  const had = fs.existsSync(dir);
  if (had) {
    moveFolder(dir, aside);
  }
  let restored = false;
  return () => {
    if (restored) {
      return;
    }
    restored = true;
    fs.rmSync(dir, { recursive: true, force: true });
    if (had) {
      moveFolder(aside, dir);
    }
  };
}
