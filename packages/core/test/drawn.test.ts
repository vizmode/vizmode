import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawn } from "../src/engine.ts";

interface Frame {
  readonly left: number;
  readonly pending?: Promise<unknown>;
  readonly searching?: true;
}

/** Draws a frame that is pending `times` times before it is whole. */
function waiting(times: number, searching: boolean): () => Frame {
  let next = times;
  return () => {
    const left = next--;
    if (left === 0) {
      return { left };
    }
    const pending = Promise.resolve();
    return searching ? { left, pending, searching } : { left, pending };
  };
}

void suite("drawing until a picture is whole", () => {
  void test("waits on however many searches it needs, each of which ends", async () => {
    const frame = await drawn(waiting(20, true));
    assert.equal(frame.left, 0);
  });

  void test("gives up on a part that never comes", async () => {
    const frame = await drawn(waiting(20, false));
    assert.equal(frame.left, 15);
  });
});
