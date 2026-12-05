import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-mcp-"));

type Content = { type: string; text?: string; data?: string };

function textOf(r: { content?: unknown }): string {
  return ((r.content ?? []) as Content[])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
}

void suite("vizmode serve over MCP", () => {
  void test("lists the tools, checks, commits, reads and draws", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "mcp", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    // Named as Claude Code is: a client that does not render MCP Apps.
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map((t) => t.name).sort(), [
        "scene_beat",
        "scene_check",
        "scene_frame",
        "scene_get",
        "scene_library",
        "scene_reset",
      ]);
      const beatTool = tools.find((t) => t.name === "scene_beat")!;
      assert.match(
        beatTool.description ?? "",
        /STANDARD COMPONENTS[\s\S]*Plot\(/,
      );

      const beat = {
        script: [
          { say: "Here is a dot." },
          {
            add: { id: "dot", use: "Dot", props: { at: [1, 1], label: "dot" } },
            at: "dot",
          },
        ],
      };
      const check = await client.callTool({
        name: "scene_check",
        arguments: beat,
      });
      assert.match(textOf(check), /^ok: the beat would commit/);
      assert.ok(
        ((check.content ?? []) as Content[]).some((c) => c.type === "image"),
      );
      // A check commits nothing.
      assert.match(
        textOf(await client.callTool({ name: "scene_get", arguments: {} })),
        /empty session/,
      );

      const committed = await client.callTool({
        name: "scene_beat",
        arguments: beat,
      });
      assert.match(
        textOf(committed),
        /^ok: committed b1\. The viewer is at http:\/\/127\.0\.0\.1:\d+\/s\/mcp/,
      );
      assert.equal(
        (committed.structuredContent as { beat?: string }).beat,
        "b1",
      );

      const bad = await client.callTool({
        name: "scene_beat",
        arguments: { script: [{ set: "dott", props: { r: 1 } }] },
      });
      assert.equal(bad.isError, true);
      assert.match(
        textOf(bad),
        /error: step 1 \(set "dott"\): there is no node "dott" \(did you mean "dot"\?\)/,
      );

      const get = textOf(
        await client.callTool({ name: "scene_get", arguments: {} }),
      );
      assert.match(get, /after b1 \(1 beat\)/);
      assert.match(get, /dot +Dot at:\[1,1\]/);

      const frame = await client.callTool({
        name: "scene_frame",
        arguments: { beat: "b1" },
      });
      assert.equal(((frame.content ?? []) as Content[])[0]?.type, "image");

      const lib = textOf(
        await client.callTool({ name: "scene_library", arguments: {} }),
      );
      assert.match(lib, /standard {2}Arrow\(/);
    } finally {
      await client.close();
    }
  });
});
