import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Session } from "@vizmode/core";
import {
  ChildProcessEngine,
  LocalEngine,
  childFlags,
} from "../src/child-engine.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const run = promisify(execFile);
const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-sandbox-"));
let counter = 0;

async function session() {
  const id = `e${++counter}`;
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

function errorsOf(r: Awaited<ReturnType<Session["submit"]>>): string {
  return r.ok ? "" : r.errors.join("\n");
}

void suite("the local engine's process", () => {
  void test("a component can no longer reach this process through node:vm", async () => {
    const s = await session();
    // The escape that ran anything as the user (notebooks/security.md):
    // any function handed into the context leads to its Function.
    const r = await s.submit({
      library: {
        Escape: `import { component, z, text } from "vizmode";
const host = (component as any).constructor("return process")();
throw new Error("host pid " + host.pid);
export default component({ props: z.object({}), render: () => [text("x", { key: "t" })] });`,
      },
      script: [{ add: { id: "e", use: "Escape" } }],
    });
    const errors = errorsOf(r);
    assert.equal(r.ok, false);
    assert.doesNotMatch(errors, new RegExp(`host pid ${process.pid}`));
    assert.match(
      errors,
      /library Escape: .*[Cc]ode generation from strings disallowed/,
    );
  });

  void test("code that got out of the context could do nothing there but compute", async () => {
    const probe = fileURLToPath(
      new URL("fixtures/escape-probe.ts", import.meta.url),
    );
    const { stdout } = await run(
      process.execPath,
      [...childFlags(), `--allow-fs-read=${probe}`, probe],
      { env: { HOME: os.homedir() } },
    );
    const did = JSON.parse(stdout) as Record<string, string>;
    assert.deepEqual(did, {
      "read home": "refused: ERR_ACCESS_DENIED",
      "read ssh key": "refused: ERR_ACCESS_DENIED",
      "write tmp": "refused: ERR_ACCESS_DENIED",
      "child process": "refused: ERR_ACCESS_DENIED",
      worker: "refused: ERR_ACCESS_DENIED",
      connect: "refused: ERR_ACCESS_DENIED",
      "look up a name": "refused: ERR_ACCESS_DENIED",
      eval: "refused: EvalError",
      // The engine's own process is started with none of the server's
      // environment (child-engine.ts); this probe was given HOME alone.
      environment: "allowed",
    });
  });

  void test("a process that does not start in time is ended, and its job refused saying so, never waited on", async () => {
    // A limit no process can meet, as a host where it never starts.
    const engine = new ChildProcessEngine(undefined, 60_000, 1);
    const t0 = Date.now();
    try {
      await assert.rejects(
        engine.transport().call("manifest", {}, { version: 0 }),
        /the engine's process did not start within 0\.001 s, so it was ended/,
      );
      assert.ok(Date.now() - t0 < 10_000, "refused in seconds");
    } finally {
      await engine.close();
    }
  });

  void test("a component stuck in native work the loop budget cannot count is stopped in words", async () => {
    const engine = new ChildProcessEngine(undefined, 3000);
    const id = "regex";
    const s = await Session.open(id, {
      ...localHost({ session: id, shaper, tts: null, root }),
      engine: new LocalEngine(engine, "test"),
    });
    try {
      const r = await s.submit({
        library: {
          Backtrack: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => {
  const hit = /^(a+)+$/.test("a".repeat(40) + "!");
  return [circle(hit ? 1 : 2, { key: "c" })];
} });`,
        },
        script: [{ add: { id: "b", use: "Backtrack" } }],
      });
      assert.equal(r.ok, false);
      assert.match(
        errorsOf(r),
        /took more than the 3 seconds of computation one call may use/,
      );
      const next = await s.submit({
        script: [{ add: { id: "d", use: "Dot", props: { at: [0, 0] } } }],
      });
      assert.equal(next.ok, true, errorsOf(next));
    } finally {
      await engine.close();
    }
  });

  void test("a component that runs out of memory is refused in words, and the next beat draws", async () => {
    const s = await session();
    const r = await s.submit({
      library: {
        Hoard: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => {
  const kept = [];
  for (let i = 0; i < 4000; i++) kept.push(new Array(1e6).fill(i));
  return [circle(kept.length, { key: "c" })];
} });`,
      },
      script: [{ add: { id: "h", use: "Hoard" } }],
    });
    assert.equal(r.ok, false);
    assert.match(errorsOf(r), /more than the \d+ MB a story may have/);
    assert.doesNotMatch(errorsOf(r), /at .*\.ts:\d+/);
    const next = await s.submit({
      script: [{ add: { id: "d", use: "Dot", props: { at: [0, 0] } } }],
    });
    assert.equal(next.ok, true, errorsOf(next));
  });
});
