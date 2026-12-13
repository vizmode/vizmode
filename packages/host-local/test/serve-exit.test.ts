/**
 * `vizmode serve` ends when its client closes its input, as MCP's stdio
 * binding asks of a server, with no signal sent: a client that closes
 * the pipe and waits otherwise waits out its grace period, and one that
 * doesn't send a signal after leaves the server running, its web server
 * holding a port.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { suite, test } from "node:test";
import { tempDir } from "./temp.ts";

const cli = new URL("../src/cli.ts", import.meta.url).pathname;

/** How long the server has to end once its input closes. */
const ENDS_MS = 10_000;

void suite("vizmode serve", () => {
  void test(
    "ends by itself when its client closes its input",
    { timeout: 60_000 },
    async () => {
      const home = await tempDir("vizmode-serve-exit-");
      // No key reaches it: with speech off it would call no one anyway.
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        VIZMODE_HOME: home,
        VIZMODE_TTS: "off",
      };
      delete env.ELEVENLABS_API_KEY;
      delete env.ANTHROPIC_API_KEY;
      const child = spawn(
        process.execPath,
        [cli, "serve", "--no-open", "--port", "0"],
        {
          env,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      let stderr = "";
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
      const exited = new Promise<number | null>((resolve) =>
        child.once("exit", (code) => resolve(code)),
      );
      try {
        // A handshake answered: the server is up, its web server and the
        // engine's process started.
        const answered = new Promise<void>((resolve) => {
          let out = "";
          child.stdout.on("data", (d: Buffer) => {
            out += d.toString();
            if (/"id":1\b/.test(out)) {
              resolve();
            }
          });
        });
        child.stdin.write(
          `${JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-06-18",
              capabilities: {},
              clientInfo: { name: "serve-exit-test", version: "0" },
            },
          })}\n`,
        );
        await answered;
        child.stdin.end();
        const code = await Promise.race([
          exited,
          new Promise<"running">((resolve) =>
            setTimeout(() => resolve("running"), ENDS_MS).unref(),
          ),
        ]);
        assert.notEqual(
          code,
          "running",
          `still running ${ENDS_MS / 1000} s after its input closed; it said:\n${stderr}`,
        );
        assert.equal(code, 0, stderr);
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
          await exited;
        }
      }
    },
  );
});
