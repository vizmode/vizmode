import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { FilePrefs } from "../src/store.ts";
import { tempDir } from "./temp.ts";

void suite("the viewer's prefs on this computer", () => {
  void test("saves made at once take turns, none fails, and the last one stands", async () => {
    const root = path.join(await tempDir("vizmode-prefs-"), "sessions");
    const prefs = new FilePrefs(root);
    // Two views changing captions and sound together, as the narration
    // e2e's did: before, a save's rename took another's file away.
    const saves = Array.from({ length: 20 }, (_, i) =>
      prefs.save({ captionsOn: i % 2 === 0, muted: i === 19 }),
    );
    await Promise.all(saves);
    assert.deepEqual(await prefs.load(), { captionsOn: false, muted: true });
    const left = await fs.readdir(path.dirname(root));
    assert.deepEqual(
      left.filter((f) => f.endsWith(".tmp")),
      [],
      "no temporary file left behind",
    );
  });
});
