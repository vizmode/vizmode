/**
 * The deploy's gate on CI: production gets only a commit that is on
 * GitHub and that the fast lane (.github/workflows/ci.yml) passed. The
 * deploy builds the working tree, so the tree must also be HEAD, with
 * no changes to tracked files. The browser lane (e2e.yml) runs longer
 * and gates nothing.
 *
 * GitHub's REST API needs no token to read a public repository's runs,
 * but allows an unauthenticated caller 60 requests an hour, which the
 * wait's polling spends. So a token is sent where there is one: a
 * GITHUB_TOKEN in the environment, or else the GitHub CLI's own login
 * (`gh auth token`). It is only ever sent to api.github.com.
 */

import { spawnSync } from "node:child_process";

/** The fast lane's workflow file. */
export const WORKFLOW = "ci.yml";

/**
 * The events whose runs vouch for a commit: those only someone who can
 * write to the repository starts. A pull request's run, a fork's above
 * all, runs the workflow file as the pull request has it, which may
 * pass anything; and a pull request from a branch here skips its job,
 * a run that may read as passed though it checked nothing.
 */
const VOUCHING = new Set(["push", "workflow_dispatch"]);

/** How long a run in progress is waited for: the lane's own timeout. */
const WAIT_MS = 15 * 60_000;
/** How long a run GitHub has not listed yet is waited for. */
const APPEAR_MS = 2 * 60_000;
const POLL_MS = 15_000;

/** A workflow run, as the REST API lists it. */
export interface Run {
  readonly id: number;
  readonly status: string;
  readonly conclusion: string | null;
  readonly html_url: string;
  readonly created_at: string;
  /** What started it: push, pull_request, workflow_dispatch… */
  readonly event: string;
  /** The workflow file it ran, from the repository's root. */
  readonly path: string;
  /** Where the commit it ran came from: a fork's, for a fork's pull request. */
  readonly head_repository: { readonly full_name: string } | null;
}

/**
 * The runs that may vouch for a commit in `repo`: the fast lane's own
 * file, started by a push to `repo` or by hand there. Everything else is
 * ignored, so a pull request from a fork can't vouch for a commit, even
 * one that rewrites ci.yml to pass.
 */
export function vouching(runs: readonly Run[], repo: string): Run[] {
  return runs.filter(
    (r) =>
      VOUCHING.has(r.event) &&
      r.path === `.github/workflows/${WORKFLOW}` &&
      r.head_repository?.full_name.toLowerCase() === repo.toLowerCase(),
  );
}

export type Verdict =
  | { readonly kind: "passed"; readonly run: Run }
  | { readonly kind: "running"; readonly run: Run }
  | { readonly kind: "none" }
  | { readonly kind: "failed"; readonly run: Run };

/**
 * What a commit's runs of the fast lane say: passed if any passed (a
 * re-run that passed counts); otherwise running while the latest has
 * not finished; otherwise failed, naming the latest.
 */
export function verdict(runs: readonly Run[]): Verdict {
  const passed = runs.find(
    (r) => r.status === "completed" && r.conclusion === "success",
  );
  if (passed !== undefined) {
    return { kind: "passed", run: passed };
  }
  const latest = [...runs].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  )[0];
  if (latest === undefined) {
    return { kind: "none" };
  }
  return latest.status === "completed"
    ? { kind: "failed", run: latest }
    : { kind: "running", run: latest };
}

/** The owner/name of a GitHub remote URL, https or ssh. */
export function repoOf(url: string): string | null {
  const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m?.[1] ?? null;
}

function git(cwd: string, argv: string[]): { ok: boolean; out: string } {
  const r = spawnSync("git", argv, { cwd, encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim() };
}

let tokenFound: string | null | undefined;

/** A token for GitHub's API, if this computer has one; null if not. */
function githubToken(): string | null {
  if (tokenFound !== undefined) {
    return tokenFound;
  }
  const env = process.env["GITHUB_TOKEN"];
  if (env !== undefined && env !== "") {
    return (tokenFound = env);
  }
  const r = spawnSync("gh", ["auth", "token"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const out = r.status === 0 ? (r.stdout ?? "").trim() : "";
  return (tokenFound = out === "" ? null : out);
}

async function runsOf(repo: string, sha: string): Promise<Run[]> {
  const token = githubToken();
  const r = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/runs?head_sha=${sha}&per_page=50`,
    {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "vizmode-deploy",
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      },
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!r.ok) {
    throw new Error(
      `GitHub answered ${r.status} for ${repo}'s ${WORKFLOW} runs: ${(await r.text()).slice(0, 200)}`,
    );
  }
  return vouching(
    ((await r.json()) as { workflow_runs: Run[] }).workflow_runs,
    repo,
  );
}

/**
 * Returns when HEAD may be deployed; otherwise calls `fail` with why
 * not. Waits while HEAD's run is in progress or not yet listed.
 */
export async function requireCi(
  root: string,
  fail: (lines: string[]) => never,
): Promise<void> {
  const skip = "or, knowing why, deploy anyway with --skip-ci=<reason>";
  const sha = git(root, ["rev-parse", "HEAD"]).out;
  const dirty = git(root, ["status", "--porcelain", "--untracked-files=no"]);
  if (!dirty.ok || dirty.out !== "") {
    fail([
      "the working tree has uncommitted changes to tracked files, and the deploy builds the tree, so CI's result for HEAD would not cover what is deployed:",
      ...dirty.out.split("\n").map((l) => `  ${l}`),
      `commit and push them and let CI pass, ${skip}`,
    ]);
  }
  const repo = repoOf(git(root, ["remote", "get-url", "origin"]).out);
  if (repo === null) {
    fail([`origin is not a GitHub repository, so CI can't be asked; ${skip}`]);
  }
  git(root, ["fetch", "--quiet", "origin"]);
  if (git(root, ["branch", "-r", "--contains", sha]).out === "") {
    fail([
      `HEAD (${sha.slice(0, 7)}) is not on GitHub, so CI has not run it: push it and let CI pass, ${skip}`,
    ]);
  }

  const started = Date.now();
  while (true) {
    let v: Verdict;
    try {
      v = verdict(await runsOf(repo, sha));
    } catch (error) {
      fail([
        `couldn't ask GitHub whether CI passed ${sha.slice(0, 7)}: ${error instanceof Error ? error.message : String(error)}`,
        `try again, ${skip}`,
      ]);
    }
    const waited = Date.now() - started;
    if (v.kind === "passed") {
      console.log(
        `vizmode deploy: CI passed ${sha.slice(0, 7)}: ${v.run.html_url}`,
      );
      return;
    }
    if (v.kind === "failed") {
      fail([
        `CI did not pass ${sha.slice(0, 7)} (${v.run.conclusion ?? "no conclusion"}): ${v.run.html_url}`,
        `fix it and push, re-run it if it was cancelled, ${skip}`,
      ]);
    }
    if (v.kind === "none" && waited >= APPEAR_MS) {
      fail([
        `GitHub lists no ${WORKFLOW} run for ${sha.slice(0, 7)} after ${APPEAR_MS / 60_000} minutes: run the workflow by hand on its branch (gh workflow run ${WORKFLOW} --ref <branch>), ${skip}`,
      ]);
    }
    if (v.kind === "running" && waited >= WAIT_MS) {
      fail([
        `CI is still running ${sha.slice(0, 7)} after ${WAIT_MS / 60_000} minutes: ${v.run.html_url}`,
        `try again when it finishes, ${skip}`,
      ]);
    }
    console.log(
      v.kind === "running"
        ? `vizmode deploy: waiting for CI on ${sha.slice(0, 7)} (${v.run.status}): ${v.run.html_url}`
        : `vizmode deploy: waiting for GitHub to list CI's run of ${sha.slice(0, 7)}`,
    );
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
}
