/**
 * Copying from a host's frame: the clipboard API where the frame may
 * use it, the field's selection where it may not, and the text left
 * selected, to copy by hand, where neither is allowed.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { CopyEnv } from "../src/react/copy.ts";
import { copyHint, copyText } from "../src/react/copy.ts";

/** A field as copying uses one, keeping what was done to it. */
function field(value: string) {
  const done: string[] = [];
  const f = {
    value,
    focus: () => done.push("focus"),
    select: () => done.push("select"),
    setSelectionRange: (from: number, to: number) =>
      done.push(`range ${from}-${to}`),
  };
  return { f: f as unknown as HTMLInputElement, done };
}

void suite("copying from a frame", () => {
  void test("the clipboard API, where the frame may use it, and nothing selected", async () => {
    const { f, done } = field("https://vizmode.ai/story/x");
    const written: string[] = [];
    const env: CopyEnv = {
      writeText: (t) => {
        written.push(t);
        return Promise.resolve();
      },
      copySelection: () => assert.fail("not needed"),
    };
    assert.equal(await copyText(f.value, f, env), "copied");
    assert.deepEqual(written, ["https://vizmode.ai/story/x"]);
    assert.deepEqual(done, []);
  });

  void test("refused, as Chrome refuses a frame not granted clipboard-write: the field's selection", async () => {
    const { f, done } = field("<iframe></iframe>");
    let copied = 0;
    const env: CopyEnv = {
      writeText: () => Promise.reject(new Error("NotAllowedError")),
      copySelection: () => {
        copied++;
        return true;
      },
    };
    assert.equal(await copyText(f.value, f, env), "copied");
    assert.equal(copied, 1);
    assert.deepEqual(done, ["focus", "select", "range 0-17"]);
  });

  void test("no clipboard API at all: the field's selection", async () => {
    const { f } = field("x");
    assert.equal(
      await copyText(f.value, f, { copySelection: () => true }),
      "copied",
    );
  });

  void test("both refused: the text is left selected, to copy by hand", async () => {
    const { f, done } = field("https://vizmode.ai/story/x");
    const env: CopyEnv = {
      writeText: () => Promise.reject(new Error("NotAllowedError")),
      copySelection: () => false,
    };
    assert.equal(await copyText(f.value, f, env), "selected");
    assert.deepEqual(done.slice(-3), ["focus", "select", "range 0-26"]);
  });

  void test("a field that doesn't hold the text is never copied from", async () => {
    const { f } = field("something else");
    const env: CopyEnv = {
      copySelection: () => assert.fail("would copy the wrong text"),
    };
    assert.equal(await copyText("the text", f, env), "selected");
  });

  void test("the hint says how to copy by touch or by keyboard", () => {
    assert.equal(
      copyHint({ touch: true, mac: true }),
      "Press and hold, then Copy",
    );
    assert.equal(copyHint({ touch: false, mac: true }), "Press ⌘C to copy");
    assert.equal(
      copyHint({ touch: false, mac: false }),
      "Press Ctrl+C to copy",
    );
  });
});
