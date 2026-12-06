import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { FileStore } from "../src/store.ts";

void suite("FileStore", () => {
  void test("keeps viewer events in the order they arrive, from any store of the session", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-store-"));
    const a = new FileStore("s", root);
    const b = new FileStore("s", root);
    const sent = Array.from({ length: 200 }, (_, i) => ({
      kind: "play" as const,
      beat: `b${i}`,
      at: new Date(0).toISOString(),
    }));
    await Promise.all(sent.map((e, i) => (i % 2 === 0 ? a : b).appendEvent(e)));
    assert.deepEqual(
      (await a.readEvents()).map((e) => e.beat),
      sent.map((e) => e.beat),
    );
  });
});
