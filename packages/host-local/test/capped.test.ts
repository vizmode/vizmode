import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { descendants } from "./capped.ts";
import { tempDir } from "./temp.ts";

const CAPPED = fileURLToPath(new URL("./capped.ts", import.meta.url));

/** Runs capped.ts; settles with its exit code and what it wrote to stderr. */
function capped(
  args: readonly string[],
): Promise<{ code: number | null; stderr: string }> {
  const child = spawn(process.execPath, [CAPPED, ...args], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => {
    stderr += d.toString();
  });
  return new Promise((resolve) => {
    child.on("exit", (code) => resolve({ code, stderr }));
  });
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

void suite("capped.ts", () => {
  void test("counts every descendant, by parent, and nothing else", () => {
    const ps = [
      "  1     0   100",
      " 10     1  1000",
      " 11    10  2000",
      " 12    11  3000",
      " 13     1  9999",
      " 14    12  4000",
    ].join("\n");
    assert.deepEqual(
      descendants(10, ps),
      new Map([
        [10, 1000],
        [11, 2000],
        [12, 3000],
        [14, 4000],
      ]),
    );
    assert.equal(descendants(99, ps).size, 0, "a root that is gone");
  });

  void test("ends as its command ends", async () => {
    const r = await capped(["1", process.execPath, "-e", "process.exit(3)"]);
    assert.equal(r.code, 3);
  });

  void test("kills a descendant that left the command's process group, past the cap", async () => {
    const dir = await tempDir("vizmode-capped-");
    const pidFile = path.join(dir, "hog.pid");
    // The hog grows 32 MB at a time and stops at 1 GB, then ends by
    // itself after 20 s: were the cap to miss it, it would still never
    // endanger the computer.
    const hog = path.join(dir, "hog.mjs");
    fs.writeFileSync(
      hog,
      `import fs from "node:fs";
fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
const held = [];
const grow = setInterval(() => {
  if (held.length < 32) held.push(Buffer.alloc(32 * 2 ** 20, 1));
}, 20);
setTimeout(() => { clearInterval(grow); process.exit(0); }, 20000);
`,
    );
    // Its parent starts it in a process group and session of its own,
    // as pnpm starts a script, and waits on it.
    const parent = path.join(dir, "parent.mjs");
    fs.writeFileSync(
      parent,
      `import { spawn } from "node:child_process";
const hog = spawn(process.execPath, [${JSON.stringify(hog)}], { detached: true, stdio: "ignore" });
hog.on("exit", (code) => process.exit(code ?? 1));
`,
    );
    const t0 = Date.now();
    const r = await capped(["0.25", process.execPath, parent]);
    assert.equal(r.code, 137, r.stderr);
    assert.match(r.stderr, /past the cap of 0\.25 GB; killing them/);
    assert.ok(Date.now() - t0 < 15000, "killed, not ended by itself");
    const pid = Number(fs.readFileSync(pidFile, "utf8"));
    // SIGKILL is delivered at once, but the process may take a moment to
    // be reaped.
    const until = Date.now() + 5000;
    while (alive(pid) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(alive(pid), false, "the hog is gone");
  });
});
