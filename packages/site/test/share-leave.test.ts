import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { leaveCloses } from "../src/share-asked.ts";

void suite("the share sheet and a press in the player", () => {
  void test("the press on Share that opened the sheet never closes it", () => {
    // Pressed at 100 ms: the page's window blurred then; the word came
    // over the relay's port at 101 ms and opened the sheet, before the
    // page looked at the blur.
    assert.equal(leaveCloses(100, 101), false);
    // Or the word came first, and the press's blur reached the page
    // just after: the frame is another process.
    assert.equal(leaveCloses(140, 101), false);
  });

  void test("a press in the player once the sheet is open closes it", () => {
    assert.equal(leaveCloses(2000, 101), true);
  });
});
