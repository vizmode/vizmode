/**
 * The deploy's gate on CI: production gets only a commit that is on
 * GitHub and that the fast lane (.github/workflows/ci.yml) passed. The
 * deploy builds the working tree, so the tree must also be HEAD, with
 * no changes to tracked files. The browser lane (e2e.yml) runs longer
 * and gates nothing.
 *
 * Main deploys itself: ci.yml's `deploy` job runs the deploy after
 * every other job of the same run passed (its `needs`), on the commit
 * that run checked. There the gate asks GitHub nothing, since the run
 * it would wait for is its own, still in progress: it reads from the
 * runner's environment that it is that job, of that workflow, for a
 * push to main, at HEAD (`pipeline`). Anywhere else, a deliberate
 * deploy by hand included, it polls GitHub for the commit's run, and
 * judges it by its aggregate job, CI (`VERDICT_JOB`), not the run's
 * conclusion, which on main includes the deploy job's.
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

/** The job in ci.yml that deploys main once every other job passed. */
export const DEPLOY_JOB = "deploy";

/**
 * The name of ci.yml's aggregate job, which passes only if every job
 * that verifies the commit passed. Its verdict is the commit's, not the
 * run's conclusion: on main the run goes on to the deploy job, whose
 * failure, or cancellation by a newer commit's deploy, says nothing
 * about the commit.
 */
export const VERDICT_JOB = "CI";

/** The branch that deploys itself. */
const MAIN = "refs/heads/main";

/** Where the deploy runs, as the runner's environment says. */
export type Pipeline =
  /** ci.yml's deploy job, on a push to main, at HEAD: CI passed it. */
  | { readonly kind: "inside"; readonly run: string }
  /** That job, but its checkout is not the commit the run checked. */
  | { readonly kind: "mismatch"; readonly lines: readonly string[] }
  /** Anywhere else: a computer, or another workflow or job. */
  | { readonly kind: "outside" };

/**
 * Whether this deploy is ci.yml's deploy job on a push to main, and so
 * already gated: GitHub starts that job only after every other job of
 * its run passed (`needs`), and only for main in this repository
 * (its `if`). The runner sets each variable read here: GITHUB_ACTIONS,
 * GITHUB_WORKFLOW_REF (`owner/repo/.github/workflows/ci.yml@ref`),
 * GITHUB_JOB, GITHUB_EVENT_NAME and GITHUB_SHA. Anything short of all of
 * them is outside, where the gate asks GitHub as it always has. In the
 * job, a HEAD that isn't GITHUB_SHA would deploy something the run never
 * checked, so it is refused.
 */
export function pipeline(
  env: Readonly<Record<string, string | undefined>>,
  head: string,
): Pipeline {
  const repo = env["GITHUB_REPOSITORY"] ?? "";
  if (
    env["GITHUB_ACTIONS"] !== "true" ||
    repo === "" ||
    env["GITHUB_WORKFLOW_REF"] !==
      `${repo}/.github/workflows/${WORKFLOW}@${MAIN}` ||
    env["GITHUB_JOB"] !== DEPLOY_JOB ||
    env["GITHUB_EVENT_NAME"] !== "push"
  ) {
    return { kind: "outside" };
  }
  const sha = env["GITHUB_SHA"] ?? "";
  if (sha === "" || sha !== head) {
    return {
      kind: "mismatch",
      lines: [
        `this is ${WORKFLOW}'s ${DEPLOY_JOB} job, whose run checked ${sha === "" ? "no commit (GITHUB_SHA is unset)" : sha.slice(0, 7)}, but the checkout's HEAD is ${head === "" ? "unreadable" : head.slice(0, 7)}: the run's verdict does not cover it`,
        `check out exactly GITHUB_SHA before deploying`,
      ],
    };
  }
  return {
    kind: "inside",
    run: `${env["GITHUB_SERVER_URL"] ?? "https://github.com"}/${repo}/actions/runs/${env["GITHUB_RUN_ID"] ?? ""}`,
  };
}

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
 * What a commit's runs of the fast lane say: passed if any passed, as a
 * run or by its verdict job (`verified`, run ids); a re-run that passed
 * counts. Otherwise running while the latest has not finished;
 * otherwise failed, naming the latest.
 */
export function verdict(
  runs: readonly Run[],
  verified: ReadonlySet<number> = new Set(),
): Verdict {
  const passed = runs.find(
    (r) =>
      (r.status === "completed" && r.conclusion === "success") ||
      verified.has(r.id),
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

/** A job of a workflow run, as the REST API lists it. */
export interface Job {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
}

/** Whether a run's jobs say its verdict job passed. */
export function verdictPassed(jobs: readonly Job[]): boolean {
  return jobs.some(
    (j) =>
      j.name === VERDICT_JOB &&
      j.status === "completed" &&
      j.conclusion === "success",
  );
}

async function github<T>(repo: string, url: string, what: string): Promise<T> {
  const token = githubToken();
  const r = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "vizmode-deploy",
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) {
    throw new Error(
      `GitHub answered ${r.status} for ${repo}'s ${what}: ${(await r.text()).slice(0, 200)}`,
    );
  }
  return (await r.json()) as T;
}

/**
 * The commit's vouching runs, and those of them whose verdict job
 * passed though the run as a whole has not (yet) succeeded.
 */
async function runsOf(
  repo: string,
  sha: string,
): Promise<{ runs: Run[]; verified: Set<number> }> {
  const runs = vouching(
    (
      await github<{ workflow_runs: Run[] }>(
        repo,
        `https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/runs?head_sha=${sha}&per_page=50`,
        `${WORKFLOW} runs`,
      )
    ).workflow_runs,
    repo,
  );
  const verified = new Set<number>();
  for (const run of runs) {
    if (run.status === "completed" && run.conclusion === "success") {
      continue;
    }
    const { jobs } = await github<{ jobs: Job[] }>(
      repo,
      `https://api.github.com/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`,
      `run ${run.id}'s jobs`,
    );
    if (verdictPassed(jobs)) {
      verified.add(run.id);
    }
  }
  return { runs, verified };
}

/**
 * Returns when HEAD may be deployed; otherwise calls `fail` with why
 * not. Inside ci.yml's deploy job it returns at once (`pipeline`);
 * elsewhere it waits while HEAD's run is in progress or not yet listed.
 */
export async function requireCi(
  root: string,
  fail: (lines: string[]) => never,
  env: Readonly<Record<string, string | undefined>> = process.env,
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
  const where = pipeline(env, sha);
  if (where.kind === "mismatch") {
    fail([...where.lines]);
  }
  if (where.kind === "inside") {
    console.log(
      `vizmode deploy: ${WORKFLOW}'s ${DEPLOY_JOB} job at ${sha.slice(0, 7)}, which starts only after every other job of its run passed: ${where.run}`,
    );
    return;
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
      const { runs, verified } = await runsOf(repo, sha);
      v = verdict(runs, verified);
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
