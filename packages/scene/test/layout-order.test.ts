import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { suite, test } from "node:test";

const CHILD = fileURLToPath(new URL("./layout-order.ts", import.meta.url));

/** What each species drew, laid out in a fresh process in the order given. */
function drawnInOrder(
  names: readonly string[],
): Record<string, { marks: string; issues: string[] }> {
  const out = execFileSync(process.execPath, [CHILD, names.join(",")], {
    encoding: "utf8",
    maxBuffer: 1 << 24,
  });
  return JSON.parse(out) as Record<string, { marks: string; issues: string[] }>;
}

void suite("A layout is a function of its scene alone", () => {
  void test("species laid out in either order draw the same", () => {
    // Two grasses share the plant drawing's caches, and two snakes the
    // Serpent plan's. A layout that read what another left behind in a
    // module would draw differently after it than before it. The corpus
    // seemed to show that once; it was a run's file kept from older code
    // (notebooks/callouts.md, 2026-12-17).
    const names = ["rice", "common_wheat", "ball_python", "king_cobra"];
    const forward = drawnInOrder(names);
    const reversed = drawnInOrder([...names].reverse());
    for (const name of names) {
      assert.ok(forward[name] !== undefined, name);
      assert.deepEqual(reversed[name], forward[name], name);
    }
  });
});
