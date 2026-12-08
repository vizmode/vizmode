import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Run } from "../scripts/ci-gate.ts";
import { repoOf, verdict } from "../scripts/ci-gate.ts";

function run(
  id: number,
  status: string,
  conclusion: string | null,
  minute: number,
): Run {
  return {
    id,
    status,
    conclusion,
    html_url: `https://github.com/vizmode/vizmode/actions/runs/${id}`,
    created_at: `2026-12-08T10:${String(minute).padStart(2, "0")}:00Z`,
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
