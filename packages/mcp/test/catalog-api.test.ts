/**
 * How the catalog's publish calls Cloudflare's API: it tries a read, or
 * a write of a whole object, again when the API has trouble of its own,
 * and stops at once on anything else.
 */

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { suite, test } from "node:test";
import { api } from "../scripts/catalog.ts";

/** Answers each call in turn with one of these statuses, and counts them. */
function answering(t: TestContext, ...statuses: number[]): () => number {
  t.mock.method(console, "error", () => undefined);
  const { mock } = t.mock.method(globalThis, "fetch", async () => {
    const status = statuses[Math.min(mock.callCount(), statuses.length - 1)]!;
    return new Response(`status ${status}`, { status });
  });
  return () => mock.callCount();
}

const ask = (method: string): Promise<Response> =>
  api("token", "https://api.test/object", { method }, "reading an object", 0);

void suite("the catalog's calls to Cloudflare", () => {
  void test("a read or an object's write goes on after passing trouble", async (t) => {
    for (const method of ["GET", "PUT"]) {
      const calls = answering(t, 500, 429, 200);
      assert.equal((await ask(method)).status, 200);
      assert.equal(calls(), 3, method);
      t.mock.restoreAll();
    }
  });

  void test("it gives up after three more tries, and says what failed", async (t) => {
    const calls = answering(t, 503);
    await assert.rejects(ask("GET"), /reading an object failed \(503\)/);
    assert.equal(calls(), 4);
  });

  void test("a refusal, a missing object and a query are asked for once", async (t) => {
    let calls = answering(t, 403);
    await assert.rejects(ask("GET"), /failed \(403\)/);
    assert.equal(calls(), 1);
    t.mock.restoreAll();
    calls = answering(t, 404);
    assert.equal((await ask("GET")).status, 404);
    assert.equal(calls(), 1);
    t.mock.restoreAll();
    calls = answering(t, 500);
    await assert.rejects(ask("POST"), /failed \(500\)/);
    assert.equal(calls(), 1);
  });
});
