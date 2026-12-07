/**
 * The edge's limit on floods of cheap requests (limits.ts): pages and
 * reads count per address, a story's audio, pictures and posters do
 * not, and an address past the limit is told to wait.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { RateLimiter } from "../src/limits.ts";
import { counted, limited } from "../src/limits.ts";

/** A limiter that allows `n` calls per key, and records the keys. */
function limiter(n: number): RateLimiter & { keys: string[] } {
  const seen = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    limit: ({ key }) => {
      keys.push(key);
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      return Promise.resolve({ success: count <= n });
    },
  };
}

const from = (ip: string) =>
  new Request("https://vizmode.ai/gallery", {
    headers: { "cf-connecting-ip": ip },
  });

void suite("the edge's limit per address", () => {
  void test("pages and reads count; a story's assets and posters never do", () => {
    for (const path of [
      "/",
      "/gallery",
      "/story/abc",
      "/story/abc/story.json",
      "/api/explainers",
      "/mine",
    ]) {
      assert.equal(counted(path), true, path);
    }
    for (const path of [
      "/story/abc/assets/audio/0123",
      "/shared/abc/assets/image/9",
      "/api/sessions/s1/assets/audio/1",
      "/story/abc/poster.png",
      "/gallery/abc/poster-light.png",
    ]) {
      assert.equal(counted(path), false, path);
    }
  });

  void test("an address past the limit gets a 429 telling it to wait; another address does not", async () => {
    const l = limiter(2);
    assert.equal(await limited(l, from("192.0.2.1"), "/gallery"), undefined);
    assert.equal(await limited(l, from("192.0.2.1"), "/gallery"), undefined);
    const third = await limited(l, from("192.0.2.1"), "/gallery");
    assert.equal(third?.status, 429);
    assert.equal(third?.headers.get("retry-after"), "60");
    assert.equal(await limited(l, from("192.0.2.2"), "/gallery"), undefined);
    // Assets pass without asking the limiter at all.
    const before = l.keys.length;
    assert.equal(
      await limited(l, from("192.0.2.1"), "/story/a/assets/x"),
      undefined,
    );
    assert.equal(l.keys.length, before);
  });

  void test("without the binding, nothing is limited", async () => {
    assert.equal(await limited(undefined, from("192.0.2.1"), "/"), undefined);
  });
});
