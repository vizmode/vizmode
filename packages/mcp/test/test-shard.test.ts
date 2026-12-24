import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { tookIn } from "../scripts/test-seconds.ts";
import {
  LIGHT,
  PATTERN,
  SECONDS,
  shareOf,
  shares,
  testFiles,
} from "../scripts/test-shard.ts";

void suite("CI's shares of the unit tests", () => {
  const files = testFiles();

  void test("are the files pnpm test runs", () => {
    const root = JSON.parse(
      fs.readFileSync(
        new URL("../../../package.json", import.meta.url),
        "utf8",
      ),
    ) as { scripts: { test: string } };
    // pnpm test runs node --test through the temp-home wrapper
    // (host-local/test/with-temp.ts); what must match is the pattern.
    assert.ok(
      root.scripts.test.endsWith(`--test '${PATTERN}'`),
      root.scripts.test,
    );
    assert.ok(files.length > 100, `${files.length} files`);
  });

  void test("hold every file once, in any number of shares", () => {
    for (let n = 1; n <= 10; n++) {
      const all = shares(files, n).flat();
      assert.equal(all.length, files.length, `${n} shares`);
      assert.deepEqual([...all].sort(), files, `${n} shares`);
    }
  });

  void test("hold every file of one package once, and no other's", () => {
    const scene = testFiles(undefined, "scene");
    assert.deepEqual(
      scene,
      files.filter((f) => f.startsWith("packages/scene/")),
    );
    assert.ok(scene.length > 100, `${scene.length} files`);
    assert.deepEqual(shares(scene, 3).flat().sort(), scene);
    assert.deepEqual(testFiles(undefined, "scen"), []);
  });

  void test("name only files that are there, so a renamed slow one is noticed", () => {
    const gone = Object.keys(SECONDS).filter((f) => !files.includes(f));
    assert.deepEqual(
      gone,
      [],
      "test-shard.ts's SECONDS names files that are gone: rename or remove them",
    );
  });

  void test("put the slowest files apart, and come out about even", () => {
    const seconds = { a: 50, b: 40, c: 30, d: 10, e: 10, f: 10 };
    const split = shares(Object.keys(seconds), 3, seconds);
    assert.deepEqual(split, [["a"], ["b", "e"], ["c", "d", "f"]]);
    // A file the table doesn't name counts as a light one.
    assert.deepEqual(shares(["x", "y", "big"], 2, { big: 10 * LIGHT }), [
      ["big"],
      ["x", "y"],
    ]);
    // The real table's shares differ by no more than its slowest file.
    const time = (s: string[]) =>
      s.reduce((t, f) => t + (SECONDS[f] ?? LIGHT), 0);
    const times = shares(files, 6).map(time);
    const slowest = Math.max(...Object.values(SECONDS));
    assert.ok(
      Math.max(...times) - Math.min(...times) <= slowest,
      times.join(" "),
    );
  });

  void test("are timed from a CI run's log, a file run twice by the longer", () => {
    const log = [
      "Test 1 of 6\tRun node\t2026-12-24T19:16:28.1Z took 40 s packages/scene/test/b.test.ts",
      "Test 1 of 6\tRun node\t2026-12-24T19:16:28.1Z took 9 s packages/mcp/test/c.test.ts",
      "Drawings\tRun node\t2026-12-24T19:16:30.1Z took 55 s packages/scene/test/b.test.ts",
      "Drawings\tRun node\t2026-12-24T19:16:30.1Z took 41 s packages/scene/test/a.test.ts",
      "Drawings\tRun node\t2026-12-24T19:16:30.1Z ✔ took 3 s to draw (3000ms)",
    ].join("\n");
    assert.deepEqual(tookIn(log), [
      ["packages/scene/test/b.test.ts", 55],
      ["packages/scene/test/a.test.ts", 41],
      ["packages/mcp/test/c.test.ts", 9],
    ]);
  });

  void test("read i/n as node's --test-shard does", () => {
    assert.deepEqual(shareOf("2/6"), { index: 2, total: 6 });
    assert.deepEqual(shareOf("6/6"), { index: 6, total: 6 });
    for (const bad of ["0/6", "7/6", "2", "a/b", "2/6/1", ""]) {
      assert.equal(shareOf(bad), null, bad);
    }
  });
});
