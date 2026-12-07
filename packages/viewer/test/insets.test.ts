import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  CLAUDE_COMPOSER,
  CLAUDE_HEADER,
  NO_INSETS,
  hostInsets,
  isClaude,
} from "../src/insets.ts";

void suite("host insets", () => {
  void test("inline, nothing is kept clear, whatever the host says", () => {
    assert.deepEqual(
      hostInsets(
        {
          displayMode: "inline",
          safeAreaInsets: { top: 40, right: 0, bottom: 20, left: 0 },
        },
        "Claude",
      ),
      NO_INSETS,
    );
    assert.deepEqual(hostInsets(undefined, "Claude"), NO_INSETS);
    assert.deepEqual(hostInsets({}, "Claude"), NO_INSETS);
  });

  void test("fullscreen, a host's own insets are honored on every side", () => {
    assert.deepEqual(
      hostInsets(
        {
          displayMode: "fullscreen",
          safeAreaInsets: { top: 56, right: 4, bottom: 90, left: 4 },
        },
        "some-host",
      ),
      { top: 56, right: 4, bottom: 90, left: 4 },
    );
  });

  void test("fullscreen in Claude, each side keeps the larger of the device's safe area and Claude's own chrome", () => {
    // A device's safe areas are smaller than Claude's chrome over them.
    assert.deepEqual(
      hostInsets(
        {
          displayMode: "fullscreen",
          safeAreaInsets: { top: 24, right: 0, bottom: 20, left: 0 },
        },
        "Claude",
      ),
      { top: CLAUDE_HEADER, right: 0, bottom: CLAUDE_COMPOSER, left: 0 },
    );
    // A host that reports more than Claude's chrome is honored.
    assert.deepEqual(
      hostInsets(
        {
          displayMode: "fullscreen",
          safeAreaInsets: { top: 100, right: 8, bottom: 120, left: 8 },
        },
        "Claude",
      ),
      { top: 100, right: 8, bottom: 120, left: 8 },
    );
  });

  void test("fullscreen in Claude with no insets, the view keeps clear of its header and message box", () => {
    for (const safeAreaInsets of [
      undefined,
      { top: 0, right: 0, bottom: 0, left: 0 },
    ]) {
      assert.deepEqual(
        hostInsets(
          {
            displayMode: "fullscreen",
            ...(safeAreaInsets === undefined ? {} : { safeAreaInsets }),
          },
          "claude-ai",
        ),
        { top: CLAUDE_HEADER, right: 0, bottom: CLAUDE_COMPOSER, left: 0 },
      );
    }
  });

  void test("another host with no insets gets none", () => {
    assert.deepEqual(
      hostInsets({ displayMode: "fullscreen" }, "test-host"),
      NO_INSETS,
    );
    assert.deepEqual(
      hostInsets({ displayMode: "fullscreen" }, undefined),
      NO_INSETS,
    );
  });

  void test("nonsense insets count as none, and huge ones are bounded", () => {
    const odd = {
      top: Number.NaN,
      right: -10,
      bottom: Number.POSITIVE_INFINITY,
      left: 1e6,
    };
    assert.deepEqual(
      hostInsets({ displayMode: "fullscreen", safeAreaInsets: odd }, "x"),
      { top: 0, right: 0, bottom: 0, left: 400 },
    );
  });

  void test("Claude is known by its name", () => {
    for (const name of ["Claude", "claude-ai", "Claude Desktop", "claude"]) {
      assert.ok(isClaude(name), name);
    }
    for (const name of [undefined, "", "test-host", "claudette", "ChatGPT"]) {
      assert.ok(!isClaude(name), String(name));
    }
  });
});
