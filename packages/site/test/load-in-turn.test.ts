/** Players that share a file load one after another (load-in-turn.ts). */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { loadInTurn } from "../src/load-in-turn.ts";

void suite("frames that load the same address", () => {
  void test("each starts once the one before it has loaded", () => {
    const started: string[] = [];
    const a = loadInTurn("/one", () => started.push("a"));
    const b = loadInTurn("/one", () => started.push("b"));
    const c = loadInTurn("/one", () => started.push("c"));
    assert.deepEqual(started, ["a"]);
    a();
    assert.deepEqual(started, ["a", "b"]);
    // Said twice, as a frame that loaded and then left does.
    a();
    assert.deepEqual(started, ["a", "b"]);
    b();
    assert.deepEqual(started, ["a", "b", "c"]);
    c();
    // The line is empty: the next starts at once.
    loadInTurn("/one", () => started.push("d"))();
    assert.deepEqual(started, ["a", "b", "c", "d"]);
  });

  void test("one that leaves while it waits is passed over, and one that leaves while loading lets the next start", () => {
    const started: string[] = [];
    const a = loadInTurn("/two", () => started.push("a"));
    const b = loadInTurn("/two", () => started.push("b"));
    const c = loadInTurn("/two", () => started.push("c"));
    b();
    assert.deepEqual(started, ["a"]);
    a();
    assert.deepEqual(started, ["a", "c"]);
    c();
  });

  void test("another address waits for none of them", () => {
    const started: string[] = [];
    const a = loadInTurn("/three", () => started.push("a"));
    const b = loadInTurn("/four", () => started.push("b"));
    assert.deepEqual(started, ["a", "b"]);
    a();
    b();
  });
});
