/**
 * Runs one share of the unit tests, for CI's parallel test jobs
 * (.github/workflows/ci.yml): `node packages/mcp/scripts/test-shard.ts 2/6`
 * runs the second of six shares with `node --test`, and any further
 * arguments go to `node --test` as they are. `--list` prints the share's
 * files instead.
 *
 * The files are the ones `pnpm test` runs, split by how long each took
 * alone on CI's runner (SECONDS), so the shares end close together: each
 * file goes, longest first, to the share with the least time so far.
 * Node's own `--test-shard` deals the files out in turn by name, which
 * put 61 s of tests in one of eight shares and 166 s in another. Every
 * file is in exactly one share, whatever the table says; a file it
 * doesn't name counts as a light one, so a stale table only unbalances
 * the shares, never drops a test. notebooks/ci.md says how it was
 * measured.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** The files `pnpm test` runs, from the repository's root. */
export const PATTERN = "packages/*/test/**/*.test.ts";

/**
 * Seconds each file took alone on CI's runner (ubuntu-24.04-arm, run
 * 48706038780, 2026-12-10), for every file of 2 s or more. The daily
 * cap's test is from its own runs after it stopped waiting out a whole
 * day (48708075084): 30–33 s, where it was 50.
 */
export const SECONDS: Readonly<Record<string, number>> = {
  "packages/host-local/test/mcp.test.ts": 54,
  "packages/host-local/test/cli.test.ts": 37,
  "packages/mcp/test/sharing.test.ts": 34,
  "packages/mcp/test/review-daily-cap.test.ts": 32,
  "packages/mcp/test/series-publish.test.ts": 28,
  "packages/mcp/test/worker.test.ts": 27,
  "packages/mcp/test/exports.test.ts": 26,
  "packages/mcp/test/series-queue-review.test.ts": 25,
  "packages/mcp/test/review-agent.test.ts": 22,
  "packages/mcp/test/narration-retry.test.ts": 17,
  "packages/mcp/test/account.test.ts": 17,
  "packages/mcp/test/voice-gate.test.ts": 17,
  "packages/mcp/test/census.test.ts": 17,
  "packages/mcp/test/preparing.test.ts": 16,
  "packages/mcp/test/fork.test.ts": 14,
  "packages/mcp/test/promo.test.ts": 12,
  "packages/mcp/test/after-commit.test.ts": 12,
  "packages/mcp/test/reads.test.ts": 11,
  "packages/mcp/test/model-text.test.ts": 11,
  "packages/auth/test/auth.test.ts": 11,
  "packages/mcp/test/billing.test.ts": 11,
  "packages/mcp/test/votes.test.ts": 11,
  "packages/mcp/test/work-account.test.ts": 11,
  "packages/auth/test/work-session.test.ts": 11,
  "packages/mcp/test/unvoiced.test.ts": 11,
  "packages/host-local/test/readouts.test.ts": 10,
  "packages/mcp/test/republishing.test.ts": 10,
  "packages/mcp/test/import.test.ts": 10,
  "packages/mcp/test/security.test.ts": 9,
  "packages/host-local/test/series.test.ts": 9,
  "packages/mcp/test/series-service.test.ts": 9,
  "packages/mcp/test/edge-cache.test.ts": 9,
  "packages/mcp/test/posters.test.ts": 8,
  "packages/host-local/test/engine-sandbox.test.ts": 8,
  "packages/mcp/test/view-limit.test.ts": 8,
  "packages/mcp/test/import-into.test.ts": 8,
  "packages/mcp/test/deleted-grant.test.ts": 8,
  "packages/mcp/test/deletion.test.ts": 8,
  "packages/mcp/test/pictures.test.ts": 7,
  "packages/mcp/test/view-sharing.test.ts": 7,
  "packages/host-local/test/export.test.ts": 7,
  "packages/mcp/test/clients.test.ts": 7,
  "packages/host-local/test/fork.test.ts": 6,
  "packages/mcp/test/renaming.test.ts": 6,
  "packages/mcp/test/annotations.test.ts": 6,
  "packages/host-local/test/category.test.ts": 6,
  "packages/auth/test/auto-connect.test.ts": 6,
  "packages/mcp/test/feedback.test.ts": 5,
  "packages/mcp/test/cpu-limits.test.ts": 5,
  "packages/host-local/test/naming.test.ts": 5,
  "packages/host-local/test/session.test.ts": 5,
  "packages/mcp/test/series-ai.test.ts": 5,
  "packages/viewer/test/playback.test.ts": 5,
  "packages/host-local/test/voicing.test.ts": 4,
  "packages/mcp/test/auto-connect.test.ts": 4,
  "packages/host-local/test/video.test.ts": 4,
  "packages/host-local/test/check-moments.test.ts": 4,
  "packages/viewer/test/audio.test.ts": 3,
  "packages/host-local/test/after-commit.test.ts": 3,
  "packages/host-local/test/checked.test.ts": 3,
  "packages/host-local/test/pictures.test.ts": 3,
  "packages/host-local/test/current-source.test.ts": 2,
  "packages/host-local/test/rejections.test.ts": 2,
  "packages/host-local/test/remote.test.ts": 2,
};

/** What a file the table doesn't name counts for: the others' mean, 0.5 s. */
export const LIGHT = 0.5;

/**
 * Splits `files` into `n` shares of about equal time: every file goes,
 * longest first, to the share with the least time so far, the first of
 * those on a tie. The same files give the same shares in any order.
 * (`node --test` runs a share's files in order of name, whatever order
 * they are given in.)
 */
export function shares(
  files: readonly string[],
  n: number,
  seconds: Readonly<Record<string, number>> = SECONDS,
): string[][] {
  const weight = (f: string) => seconds[f] ?? LIGHT;
  const out: string[][] = Array.from({ length: n }, () => []);
  const total: number[] = Array.from({ length: n }, () => 0);
  const order = [...new Set(files)].sort(
    (a, b) => weight(b) - weight(a) || (a < b ? -1 : a > b ? 1 : 0),
  );
  for (const f of order) {
    const i = total.indexOf(Math.min(...total));
    out[i]!.push(f);
    total[i]! += weight(f);
  }
  return out;
}

/** `i/n`, 1 ≤ i ≤ n, as `node --test-shard` takes it; null if not. */
export function shareOf(arg: string): { index: number; total: number } | null {
  const m = /^(\d+)\/(\d+)$/.exec(arg);
  if (m === null) {
    return null;
  }
  const [index, total] = [Number(m[1]), Number(m[2])];
  return index >= 1 && index <= total ? { index, total } : null;
}

/** The repository's root. */
const ROOT = path.resolve(import.meta.dirname, "../../..");

/** The files `pnpm test` runs, relative to the root. */
export function testFiles(root = ROOT): string[] {
  return fs.globSync(PATTERN, { cwd: root }).sort();
}

function main(argv: readonly string[]): number {
  const list = argv.includes("--list");
  const rest = argv.filter((a) => a !== "--list");
  const share = rest[0] === undefined ? null : shareOf(rest[0]);
  if (share === null) {
    process.stderr.write(
      "usage: node packages/mcp/scripts/test-shard.ts <i>/<n> [--list] [node --test options]\n",
    );
    return 2;
  }
  const mine = shares(testFiles(), share.total)[share.index - 1]!;
  if (list) {
    process.stdout.write(mine.map((f) => `${f}\n`).join(""));
    return 0;
  }
  const seconds = mine.reduce((s, f) => s + (SECONDS[f] ?? LIGHT), 0);
  process.stderr.write(
    `share ${share.index} of ${share.total}: ${mine.length} files, about ${Math.round(seconds)} s alone\n`,
  );
  const r = spawnSync(process.execPath, ["--test", ...rest.slice(1), ...mine], {
    cwd: ROOT,
    stdio: "inherit",
  });
  return r.status ?? 1;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
