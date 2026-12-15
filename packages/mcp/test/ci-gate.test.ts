import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { tempDir } from "../../host-local/test/temp.ts";
import type { Run } from "../scripts/ci-gate.ts";
import {
  DEPLOY_JOB,
  VERDICT_JOB,
  pipeline,
  repoOf,
  requireCi,
  verdict,
  verdictPassed,
  vouching,
} from "../scripts/ci-gate.ts";

function run(
  id: number,
  status: string,
  conclusion: string | null,
  minute: number,
  from: Partial<Pick<Run, "event" | "path" | "head_repository">> = {},
): Run {
  return {
    id,
    status,
    conclusion,
    html_url: `https://github.com/vizmode/vizmode/actions/runs/${id}`,
    created_at: `2026-12-08T10:${String(minute).padStart(2, "0")}:00Z`,
    event: "push",
    path: ".github/workflows/ci.yml",
    head_repository: { full_name: "vizmode/vizmode" },
    ...from,
  };
}

void suite("the deploy's gate on CI", () => {
  void test("a commit no run has seen is none", () => {
    assert.deepEqual(verdict([]), { kind: "none" });
  });

  void test("any passed run passes, even after a later one failed", () => {
    const passed = run(1, "completed", "success", 1);
    const v = verdict([run(2, "completed", "failure", 2), passed]);
    assert.deepEqual(v, { kind: "passed", run: passed });
  });

  void test("with none passed, the latest run decides", () => {
    const failed = run(1, "completed", "failure", 1);
    const queued = run(2, "queued", null, 2);
    assert.deepEqual(verdict([failed, queued]), {
      kind: "running",
      run: queued,
    });
    const cancelled = run(3, "completed", "cancelled", 3);
    assert.deepEqual(verdict([queued, cancelled, failed]), {
      kind: "failed",
      run: cancelled,
    });
  });

  void test("only this repository's pushes and dispatches vouch", () => {
    const push = run(1, "completed", "failure", 1);
    const dispatch = run(2, "completed", "success", 2, {
      event: "workflow_dispatch",
    });
    const fork = run(3, "completed", "success", 3, {
      event: "pull_request",
      head_repository: { full_name: "mallory/vizmode" },
    });
    const branchPr = run(4, "completed", "success", 4, {
      event: "pull_request",
    });
    const forkPush = run(5, "completed", "success", 5, {
      head_repository: { full_name: "mallory/vizmode" },
    });
    const otherFile = run(6, "completed", "success", 6, {
      path: ".github/workflows/e2e.yml",
    });
    const gone = run(7, "completed", "success", 7, { head_repository: null });
    const all = [push, dispatch, fork, branchPr, forkPush, otherFile, gone];
    assert.deepEqual(vouching(all, "vizmode/vizmode"), [push, dispatch]);
    assert.deepEqual(vouching(all, "VizMode/VizMode"), [push, dispatch]);
    // A fork's passing run, alone beside a failed push, passes nothing.
    assert.deepEqual(
      verdict(vouching([push, fork, branchPr], "vizmode/vizmode")),
      { kind: "failed", run: push },
    );
  });

  void test("a run whose CI job passed passes, whatever its deploy did", () => {
    // On main the run goes on to deploy: a deploy that failed, or that a
    // newer commit's took the place of, leaves the run failed or
    // cancelled though every check passed.
    const deployFailed = run(1, "completed", "failure", 1);
    const superseded = run(2, "completed", "cancelled", 2);
    const deploying = run(3, "in_progress", null, 3);
    for (const r of [deployFailed, superseded, deploying]) {
      assert.deepEqual(verdict([r], new Set([r.id])), {
        kind: "passed",
        run: r,
      });
    }
    // Without its CI job's word, each is what it was.
    assert.equal(verdict([deployFailed]).kind, "failed");
    assert.equal(verdict([deploying]).kind, "running");
  });

  void test("the verdict job is CI, passed only when it completed with success", () => {
    const job = (status: string, conclusion: string | null, name = "CI") => ({
      name,
      status,
      conclusion,
    });
    assert.equal(
      verdictPassed([
        job("completed", "failure", "Deploy to production"),
        job("completed", "success"),
      ]),
      true,
    );
    assert.equal(verdictPassed([job("in_progress", null)]), false);
    assert.equal(verdictPassed([job("completed", "failure")]), false);
    assert.equal(verdictPassed([job("completed", "skipped")]), false);
    assert.equal(
      verdictPassed([job("completed", "success", "Test 1 of 6")]),
      false,
    );
    assert.equal(verdictPassed([]), false);
  });

  void test("ci.yml has the jobs the gate names: CI, and deploy after it", () => {
    const yml = fs.readFileSync(
      new URL("../../../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    );
    assert.match(yml, new RegExp(`^  ci:\\n    name: ${VERDICT_JOB}\\n`, "m"));
    assert.match(
      yml,
      new RegExp(`^  ${DEPLOY_JOB}:\\n    name: .*\\n    needs: ci\\n`, "m"),
    );
  });

  void test("the repository is read from https and ssh remotes", () => {
    assert.equal(
      repoOf("https://github.com/vizmode/vizmode.git"),
      "vizmode/vizmode",
    );
    assert.equal(
      repoOf("git@github.com:vizmode/vizmode.git"),
      "vizmode/vizmode",
    );
    assert.equal(
      repoOf("https://github.com/vizmode/vizmode"),
      "vizmode/vizmode",
    );
    assert.equal(repoOf("https://gitlab.com/vizmode/vizmode.git"), null);
  });
});

/** A commit's sha, the shape git gives. */
const SHA = "3f1c2b9a8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a";

/** The environment the runner gives ci.yml's deploy job on a push to main. */
function deployJob(
  over: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "vizmode/vizmode",
    GITHUB_WORKFLOW_REF:
      "vizmode/vizmode/.github/workflows/ci.yml@refs/heads/main",
    GITHUB_JOB: "deploy",
    GITHUB_EVENT_NAME: "push",
    GITHUB_SHA: SHA,
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_RUN_ID: "123",
    ...over,
  };
}

void suite("the gate inside ci.yml's deploy job", () => {
  void test("the deploy job at its run's commit is inside, and names the run", () => {
    assert.deepEqual(pipeline(deployJob(), SHA), {
      kind: "inside",
      run: "https://github.com/vizmode/vizmode/actions/runs/123",
    });
  });

  void test("anything short of that job on a push to main is outside", () => {
    const outside = [
      {},
      { GITHUB_ACTIONS: undefined },
      { GITHUB_ACTIONS: "false" },
      { GITHUB_REPOSITORY: undefined },
      // Another workflow, ci.yml on another branch, or another repo's ci.yml.
      {
        GITHUB_WORKFLOW_REF:
          "vizmode/vizmode/.github/workflows/e2e.yml@refs/heads/main",
      },
      {
        GITHUB_WORKFLOW_REF:
          "vizmode/vizmode/.github/workflows/ci.yml@refs/heads/feature",
      },
      {
        GITHUB_WORKFLOW_REF:
          "vizmode/vizmode/.github/workflows/ci.yml@refs/pull/7/merge",
      },
      { GITHUB_REPOSITORY: "mallory/vizmode" },
      // Another job of ci.yml, which runs before every job has passed.
      { GITHUB_JOB: "check" },
      { GITHUB_JOB: undefined },
      { GITHUB_EVENT_NAME: "workflow_dispatch" },
      { GITHUB_EVENT_NAME: "pull_request" },
    ];
    for (const over of outside) {
      const env = Object.keys(over).length === 0 ? {} : deployJob(over);
      assert.deepEqual(
        pipeline(env, SHA),
        { kind: "outside" },
        JSON.stringify(over),
      );
    }
  });

  void test("the deploy job at another commit than its run's is refused", () => {
    const other = pipeline(deployJob(), "0".repeat(40));
    assert.equal(other.kind, "mismatch");
    assert.match(
      other.kind === "mismatch" ? other.lines.join("\n") : "",
      /checked 3f1c2b9, but the checkout's HEAD is 0000000/,
    );
    assert.equal(
      pipeline(deployJob({ GITHUB_SHA: undefined }), SHA).kind,
      "mismatch",
    );
  });
});

void suite("requireCi, by where it runs", () => {
  /** A repository of one commit, with no remote; its HEAD. */
  async function repository(): Promise<{ dir: string; head: string }> {
    const dir = await tempDir("vizmode-ci-gate-");
    const git = (...argv: string[]) =>
      execFileSync("git", argv, { cwd: dir, encoding: "utf8" }).trim();
    git("init", "--quiet");
    fs.writeFileSync(path.join(dir, "a.txt"), "a\n");
    git("add", "a.txt");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--quiet",
      "-m",
      "one",
    );
    return { dir, head: git("rev-parse", "HEAD") };
  }

  class Refused extends Error {}
  const fail = (lines: string[]): never => {
    throw new Refused(lines.join("\n"));
  };

  /**
   * Runs the gate with fetch refusing every call: what it refused, null
   * if it passed, and how many times it reached for the network.
   */
  async function offline(
    gate: () => Promise<void>,
  ): Promise<{ calls: number; refused: string | null }> {
    const real = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      return Promise.reject(new Error("no network in this test"));
    };
    try {
      await gate();
      return { calls, refused: null };
    } catch (error) {
      if (error instanceof Refused) {
        return { calls, refused: error.message };
      }
      throw error;
    } finally {
      globalThis.fetch = real;
    }
  }

  void test("inside the deploy job at HEAD it passes without asking GitHub", async () => {
    const { dir, head } = await repository();
    assert.deepEqual(
      await offline(() =>
        requireCi(dir, fail, deployJob({ GITHUB_SHA: head })),
      ),
      { calls: 0, refused: null },
    );
  });

  void test("inside the deploy job at another commit it refuses", async () => {
    const { dir } = await repository();
    const { calls, refused } = await offline(() =>
      requireCi(dir, fail, deployJob()),
    );
    assert.match(refused ?? "passed", /does not cover it/);
    assert.equal(calls, 0);
  });

  void test("elsewhere the old gate applies: here it asks for a GitHub remote", async () => {
    const { dir, head } = await repository();
    for (const env of [
      {},
      deployJob({ GITHUB_SHA: head, GITHUB_JOB: "check" }),
    ]) {
      const { refused } = await offline(() => requireCi(dir, fail, env));
      assert.match(refused ?? "passed", /origin is not a GitHub repository/);
    }
  });

  void test("a tree with changes is refused, inside the deploy job too", async () => {
    const { dir, head } = await repository();
    fs.writeFileSync(path.join(dir, "a.txt"), "changed\n");
    const { refused } = await offline(() =>
      requireCi(dir, fail, deployJob({ GITHUB_SHA: head })),
    );
    assert.match(refused ?? "passed", /uncommitted changes to tracked files/);
  });
});
