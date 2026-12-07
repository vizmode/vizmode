/**
 * Whether a client shows scenes in the conversation: by the MCP Apps
 * capability it advertises (ext-apps' getUiCapability of it), never by
 * its name.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { APP_MIME_TYPE, clientViews } from "../src/tools.ts";

void suite("clientViews", () => {
  void test("a client that advertises the view's type shows views", () => {
    assert.equal(clientViews({ mimeTypes: [APP_MIME_TYPE] }), true);
    assert.equal(
      clientViews({ mimeTypes: ["text/html", APP_MIME_TYPE] }),
      true,
    );
  });

  void test("one that advertises MCP Apps with no types is taken at its word", () => {
    assert.equal(clientViews({}), true);
  });

  void test("one that advertises nothing, or only other types, shows none", () => {
    assert.equal(clientViews(undefined), false);
    assert.equal(clientViews({ mimeTypes: [] }), false);
    assert.equal(clientViews({ mimeTypes: ["text/html"] }), false);
    assert.equal(clientViews({ mimeTypes: APP_MIME_TYPE }), false);
  });
});
