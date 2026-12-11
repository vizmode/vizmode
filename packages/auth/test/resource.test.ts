/**
 * The resources vizmode-auth issues tokens for, vizmode-mcp's
 * origin, and the sandbox under it, and the values its RPC takes for
 * them: each as a client may write it, and nothing else under it, the
 * old `/mcp` least of all.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Env } from "../src/cloudflare.ts";
import { canonicalResource, mcpResource } from "../src/oauth/oauth-resource.ts";

const env = { VIZMODE_MCP_ORIGIN: "https://mcp.vizmode.ai" } as Env;

void suite("the resource", () => {
  void test("is vizmode-mcp's origin, with no trailing slash", () => {
    assert.equal(mcpResource(env), "https://mcp.vizmode.ai");
  });

  void test("is named by the origin however a client writes it", () => {
    for (const value of [
      "https://mcp.vizmode.ai",
      "https://mcp.vizmode.ai/",
      "HTTPS://MCP.VizMode.AI/",
      "https://mcp.vizmode.ai:443",
    ]) {
      assert.equal(canonicalResource(env, value), "https://mcp.vizmode.ai");
    }
  });

  void test("names the sandbox, exactly, as a resource of its own", () => {
    for (const value of [
      "https://mcp.vizmode.ai/sandbox",
      "HTTPS://MCP.VizMode.AI/sandbox",
      "https://mcp.vizmode.ai:443/sandbox",
    ]) {
      assert.equal(
        canonicalResource(env, value),
        "https://mcp.vizmode.ai/sandbox",
      );
    }
  });

  void test("is not named by anything else under it, nor by another origin", () => {
    for (const value of [
      "https://mcp.vizmode.ai/mcp",
      "https://mcp.vizmode.ai/mcp/",
      "https://mcp.vizmode.ai/sandbox/",
      "https://mcp.vizmode.ai//",
      "https://mcp.vizmode.ai/?",
      "https://mcp.vizmode.ai/?a=b",
      "https://mcp.vizmode.ai/#",
      "https://user@mcp.vizmode.ai/",
      "http://mcp.vizmode.ai/",
      "https://mcp.vizmode.ai:8443/",
      "https://vizmode.ai/",
      "mcp.vizmode.ai",
      "",
    ]) {
      assert.equal(canonicalResource(env, value), null, value);
    }
  });
});
