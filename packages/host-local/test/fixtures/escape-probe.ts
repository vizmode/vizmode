/**
 * What code that got out of the engine's `vm` context could do in the
 * engine's process: run under the engine process's own flags
 * (child-engine.ts's childFlags), it tries each thing and prints what
 * happened, as JSON, for engine-sandbox.test.ts.
 */

import os from "node:os";
import path from "node:path";

const out: Record<string, string> = {};
const attempt = async (name: string, f: () => unknown) => {
  try {
    await f();
    out[name] = "allowed";
  } catch (err) {
    out[name] =
      `refused: ${(err as { code?: string }).code ?? (err as Error).name}`;
  }
};

const fs = process.getBuiltinModule("node:fs");
await attempt("read home", () => fs.readdirSync(os.homedir()));
await attempt("read ssh key", () =>
  fs.readFileSync(path.join(os.homedir(), ".ssh", "id_ed25519")),
);
await attempt("write tmp", () =>
  fs.writeFileSync(path.join(os.tmpdir(), "vizmode-escape-probe"), "x"),
);
await attempt("child process", () =>
  process.getBuiltinModule("node:child_process").execFileSync("/bin/echo"),
);
await attempt("worker", () => {
  const { Worker } = process.getBuiltinModule("node:worker_threads");
  return new Worker("1", { eval: true });
});
await attempt(
  "connect",
  () =>
    new Promise<void>((resolve, reject) => {
      const s = process.getBuiltinModule("node:net").connect(80, "127.0.0.1");
      s.on("connect", () => {
        s.destroy();
        resolve();
      });
      // Only the permission model's refusal counts as refused: a
      // connection refused by no one listening was allowed to be tried.
      s.on("error", (err: Error & { code?: string }) =>
        err.code === "ERR_ACCESS_DENIED" ? reject(err) : resolve(),
      );
    }),
);
await attempt("look up a name", () =>
  process.getBuiltinModule("node:dns").promises.lookup("example.com"),
);
// oxlint-disable-next-line typescript/no-implied-eval -- whether the process may generate code is the question
await attempt("eval", () => (new Function("return 1") as () => number)());
await attempt("environment", () => {
  if (Object.keys(process.env).length > 0) {
    return;
  }
  throw Object.assign(new Error("empty"), { code: "EMPTY" });
});
console.log(JSON.stringify(out));
