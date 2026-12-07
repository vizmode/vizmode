import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { ViewerEvent } from "../src/session.ts";
import { describeEvents } from "../src/snapshot.ts";

const move = (beat: string, value: number, at: string): ViewerEvent => ({
  kind: "param",
  beat,
  param: "since",
  value,
  at,
});

void suite("what the user did", () => {
  void test("a run of moves reads as one line, and says where the story went", () => {
    assert.deepEqual(
      describeEvents([
        move("b2", 8, "2026-12-06T10:00:00.000Z"),
        move("b2", 7, "2026-12-06T10:00:00.250Z"),
      ]),
      ["set since 7 (on b2, 2 moves)"],
    );
    // A param that scrubs the story takes the story with it.
    assert.deepEqual(
      describeEvents([
        move("b5", 9, "2026-12-06T10:00:00.000Z"),
        move("b4", 6, "2026-12-06T10:00:00.250Z"),
        move("b3", 2, "2026-12-06T10:00:00.500Z"),
      ]),
      ["set since 2 (on b5 → b3, 3 moves)"],
    );
  });
});
