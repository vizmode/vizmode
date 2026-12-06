/**
 * Where a viewer's sign-in returns: somewhere on this origin, judged by
 * where the URL parser lands, whatever the text looks like.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { localPath } from "../src/util/paths.ts";

const ORIGIN = "https://mcp.vizmode.ai";

void suite("a viewer's return path", () => {
  void test("is kept when it is on this origin", () => {
    assert.equal(
      localPath(ORIGIN, "/s/20261206-1?beat=b2"),
      `${ORIGIN}/s/20261206-1?beat=b2`,
    );
    assert.equal(localPath(ORIGIN, "/"), `${ORIGIN}/`);
  });

  void test("is this origin's root for anything that would leave it", () => {
    for (const to of [
      null,
      "",
      "s/x",
      "//evil.example/x",
      "/\\evil.example/x",
      "/\t/evil.example/x",
      "/\n/evil.example",
      "https://evil.example/",
      "javascript:alert(1)",
    ]) {
      assert.equal(localPath(ORIGIN, to), `${ORIGIN}/`, JSON.stringify(to));
    }
  });
});
