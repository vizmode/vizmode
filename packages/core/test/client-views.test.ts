/**
 * Whether a client shows scenes in the conversation: by any MCP Apps
 * capability it advertises (ext-apps' getUiCapability of it), whatever
 * types it lists, or by a name known to render them.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { APP_MIME_TYPE, appsSdkHost, clientViews } from "../src/tools.ts";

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

  void test("one that advertises MCP Apps under the older type, or any other, still shows them", () => {
    assert.equal(clientViews({ mimeTypes: ["text/html+mcp"] }), true);
    assert.equal(clientViews({ mimeTypes: [] }), true);
    assert.equal(clientViews({ mimeTypes: ["text/html"] }), true);
  });

  void test("one that advertises nothing shows none, unless its name renders views", () => {
    assert.equal(clientViews(undefined), false);
    assert.equal(clientViews(undefined, "claude-code"), false);
    assert.equal(clientViews(undefined, "codex-mcp-client"), false);
    assert.equal(clientViews(undefined, "claude-ai"), true);
    assert.equal(clientViews(undefined, "claude.ai"), true);
    assert.equal(clientViews(undefined, "Claude Desktop"), true);
    assert.equal(clientViews(undefined, "Anthropic/ClaudeAI"), true);
  });
});

void suite("appsSdkHost", () => {
  void test("a request carrying the Apps SDK's client fields comes from a host that renders widgets, as Microsoft 365 Copilot", () => {
    assert.equal(
      appsSdkHost({ "openai/userAgent": "Microsoft 365 Copilot" }),
      true,
    );
    assert.equal(appsSdkHost({ "openai/locale": "en-US" }), true);
  });

  void test("one without them, or with them empty of a value, says nothing", () => {
    assert.equal(appsSdkHost(undefined), false);
    assert.equal(appsSdkHost({}), false);
    assert.equal(appsSdkHost({ "openai/userAgent": 7 }), false);
    assert.equal(
      appsSdkHost({ "io.modelcontextprotocol/clientCapabilities": {} }),
      false,
    );
  });
});
