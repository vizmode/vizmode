/**
 * `vizmode serve` serves or ends, and is never something in between: a
 * client whose server says nothing waits for tools that never come.
 *
 * It ends when its client closes its input, as MCP's stdio binding asks
 * of a server, with no signal sent: a client that closes the pipe and
 * waits otherwise waits out its grace period, and one that doesn't send
 * a signal after leaves the server running, its web server holding a
 * port. It answers though the engine's process has not started, and it
 * ends by itself when the story it was asked for cannot be opened.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { suite, test } from "node:test";
import { tempDir } from "./temp.ts";

const cli = new URL("../src/cli.ts", import.meta.url).pathname;

/** How long the server has to end, or to answer, in milliseconds. */
const SOON_MS = 30_000;

/** A port nothing is listening on, for a server asked before it says its own. */
async function freePort(): Promise<number> {
  const server = net.createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as net.AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

interface Answer {
  readonly id?: number;
  readonly result?: {
    readonly isError?: boolean;
    readonly content?: readonly { readonly text?: string }[];
  };
}

/** `vizmode serve` started on a home of its own, spoken to by hand. */
function started(home: string, env: NodeJS.ProcessEnv = {}, args = [""]) {
  // No key reaches it: with speech off it would call no one anyway.
  const all: NodeJS.ProcessEnv = {
    ...process.env,
    VIZMODE_HOME: home,
    VIZMODE_TTS: "off",
    ...env,
  };
  delete all.ELEVENLABS_API_KEY;
  delete all.ANTHROPIC_API_KEY;
  const child = spawn(
    process.execPath,
    [cli, "serve", "--no-open", "--port", "0", ...args.filter(Boolean)],
    { env: all, stdio: ["pipe", "pipe", "pipe"] },
  );
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
  const exited = new Promise<number | null>((resolve) =>
    child.once("exit", (code) => resolve(code)),
  );
  const answers = new Map<number, (a: Answer) => void>();
  let out = "";
  child.stdout.on("data", (d: Buffer) => {
    out += d.toString();
    const lines = out.split("\n");
    out = lines.pop()!;
    for (const line of lines) {
      const a = JSON.parse(line) as Answer;
      answers.get(a.id ?? -1)?.(a);
    }
  });
  // A client may write to a server that has just ended.
  child.stdin.on("error", () => undefined);
  const soon = <T>(what: string, wait: Promise<T>): Promise<T> =>
    Promise.race([
      wait,
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                `${what}: nothing after ${SOON_MS / 1000} s; the server said:\n${stderr}`,
              ),
            ),
          SOON_MS,
        ).unref(),
      ),
    ]);
  let id = 0;
  const ask = (method: string, params: object): Promise<Answer> => {
    const n = ++id;
    const answered = new Promise<Answer>((resolve) => answers.set(n, resolve));
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`,
    );
    return soon(method, answered);
  };
  return {
    child,
    ask,
    stderr: () => stderr,
    ended: () => soon("ending", exited),
    handshake: async () => {
      await ask("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "serve-exit-test", version: "0" },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
      );
    },
    kill: async () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await exited;
      }
    },
  };
}

void suite("vizmode serve", () => {
  void test(
    "ends by itself when its client closes its input",
    { timeout: 120_000 },
    async () => {
      const s = started(await tempDir("vizmode-serve-exit-"));
      try {
        await s.handshake();
        s.child.stdin.end();
        assert.equal(await s.ended(), 0, s.stderr());
      } finally {
        await s.kill();
      }
    },
  );

  void test(
    "answers while the engine's process is slow to start, refuses calls in words, and serves them and a window once it starts",
    { timeout: 240_000 },
    async () => {
      // Limits no process can meet, as on a very busy computer: the start
      // at launch, the story's, and at least one call's.
      const port = await freePort();
      const s = started(
        await tempDir("vizmode-serve-slow-"),
        { VIZMODE_TEST_ENGINE_START_MS: "1,1,1,1" },
        ["-s", "slow", "--port", String(port)],
      );
      try {
        await s.handshake();
        // A window opened now asks for a story that isn't open yet.
        let shown: number | undefined;
        const window = fetch(`http://127.0.0.1:${port}/api/sessions/slow`).then(
          (res) => (shown = res.status),
        );
        void window.catch(() => undefined);
        const get = async () =>
          (await s.ask("tools/call", { name: "scene_get", arguments: {} }))
            .result;
        let refused = 0;
        let r = await get();
        for (; r?.isError === true; r = await get()) {
          const said = r.content?.[0]?.text ?? "";
          assert.match(said, /drawing engine did not start/);
          assert.match(said, /Try again/);
          assert.doesNotMatch(said, /^\s+at |\.ts\b/m, "no stack");
          assert.ok(++refused <= 4, "each call tries again");
          assert.equal(shown, undefined, "the window waits for the story");
        }
        assert.ok(refused > 0, "a call was refused");
        assert.match(r?.content?.[0]?.text ?? "", /^session: /m);
        assert.equal(await window, 200, "and gets it once it is open");
        assert.doesNotMatch(s.stderr(), /^\s+at /m, "no stack");
        s.child.stdin.end();
        assert.equal(await s.ended(), 0, s.stderr());
      } finally {
        await s.kill();
      }
    },
  );

  void test(
    "ends by itself, saying why, when the story it was asked for cannot be opened",
    { timeout: 120_000 },
    async () => {
      const home = await tempDir("vizmode-serve-broken-");
      const dir = path.join(home, "sessions", "broken");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "session.json"), "{ not a story");
      // Its input stays open: it ends of its own accord.
      const s = started(home, {}, ["-s", "broken"]);
      try {
        assert.equal(await s.ended(), 1, s.stderr());
        assert.match(s.stderr(), /"broken" could not be opened/);
        assert.doesNotMatch(s.stderr(), /^\s+at /m, "no stack");
      } finally {
        await s.kill();
      }
    },
  );
});
