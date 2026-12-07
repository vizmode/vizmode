import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
import { KEEP_DAYS, isChunk, mergeIndex } from "../scripts/chunks.ts";

const DAY = 24 * 3600 * 1000;
const now = new Date("2026-12-07T12:00:00.000Z");
const ago = (days: number) =>
  new Date(now.getTime() - days * DAY).toISOString();

void suite("the player's chunks a deploy serves", () => {
  void test("are its own, and those an earlier build named within the days kept", () => {
    const index = mergeIndex(
      ["math-aaaaaaaaaaaaaaaa.js", "fonts-bbbbbbbbbbbbbbbb.bin"],
      {
        chunks: {
          // Its own, named before: dated now again.
          "fonts-bbbbbbbbbbbbbbbb.bin": ago(40),
          // An earlier build's, recent enough for a page still open.
          "math-cccccccccccccccc.js": ago(KEEP_DAYS - 1),
          // Too old: no page made then is still open.
          "math-dddddddddddddddd.js": ago(KEEP_DAYS + 1),
          // Not a chunk's name, or not a date: never served.
          "../frame.html": ago(1),
          "math-eeeeeeeeeeeeeeee.js": "yesterday",
        },
      },
      now,
    );
    assert.deepEqual(index.chunks, {
      "math-aaaaaaaaaaaaaaaa.js": now.toISOString(),
      "fonts-bbbbbbbbbbbbbbbb.bin": now.toISOString(),
      "math-cccccccccccccccc.js": ago(KEEP_DAYS - 1),
    });
  });

  void test("with no earlier index, are its own", () => {
    assert.deepEqual(mergeIndex(["math-aaaaaaaaaaaaaaaa.js"], null, now), {
      chunks: { "math-aaaaaaaaaaaaaaaa.js": now.toISOString() },
    });
  });

  void test("a kept chunk is the bytes its name says", () => {
    const bytes = new TextEncoder().encode("chunk");
    const digest = createHash("sha256")
      .update(bytes)
      .digest("hex")
      .slice(0, 16);
    assert.equal(isChunk(`math-${digest}.js`, bytes), true);
    assert.equal(isChunk(`math-${digest}.js`, new Uint8Array([1])), false);
    assert.equal(isChunk("frame.html", bytes), false);
  });
});
