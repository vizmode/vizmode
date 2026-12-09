import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Run } from "../scripts/ci-gate.ts";
import { repoOf, verdict, vouching } from "../scripts/ci-gate.ts";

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
