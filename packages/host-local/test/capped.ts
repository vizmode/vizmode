/**
 * Runs a command under a memory cap: it, and every process descended
 * from it, are killed once their resident memory together passes the
 * cap.
 *
 *     node packages/host-local/test/capped.ts <GB> <command> [args…]
 *
 * Long render loops, benches and scripts that draw many pictures run
 * under it. Scripts that rendered thousands of frames in one process
 * once grew to 100 GB each, and another to 396 GB, and took the computer
 * down (notebooks/ci.md, "resvg's memory").
 *
 * The processes counted are found by parent, from `ps`, every tenth of
 * a second, not by process group: pnpm starts a script in a group of
 * its own, and a cap on the command's group missed everything a run
 * through pnpm started. A process whose parent exits before it does is
 * handed to launchd or init, and leaves the count.
 *
 * It ends as the command does, with its exit code; killed past the cap,
 * with 137, saying so. Interrupted or terminated, it passes the signal
 * to every process counted, then ends by it.
 */

import { execFileSync, spawn } from "node:child_process";

/** The resident memory, in KiB, of `root` and every process descended from it. */
export function descendants(root: number, ps: string): Map<number, number> {
  const kids = new Map<number, number[]>();
  const rss = new Map<number, number>();
  for (const line of ps.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)/.exec(line);
    if (m === null) {
      continue;
    }
    const [pid, ppid, kib] = [Number(m[1]), Number(m[2]), Number(m[3])];
    rss.set(pid, kib);
    kids.set(ppid, [...(kids.get(ppid) ?? []), pid]);
  }
  const found = new Map<number, number>();
  const stack = [root];
  while (stack.length > 0) {
    const pid = stack.pop()!;
    const kib = rss.get(pid);
    if (kib === undefined || found.has(pid)) {
      continue;
    }
    found.set(pid, kib);
    stack.push(...(kids.get(pid) ?? []));
  }
  return found;
}

/** Every process on the computer: pid, parent pid and resident KiB. */
function ps(): string {
  return execFileSync("ps", ["-axo", "pid=,ppid=,rss="], { encoding: "utf8" });
}

function main(): void {
  const [capArg, command, ...args] = process.argv.slice(2);
  const gb = Number(capArg);
  if (command === undefined || !(gb > 0)) {
    console.error(
      "usage: node packages/host-local/test/capped.ts <GB> <command> [args…]",
    );
    process.exit(2);
  }
  const cap = gb * 2 ** 20;
  const child = spawn(command, args, { stdio: "inherit" });
  const root = child.pid;
  if (root === undefined) {
    child.on("error", (err) => {
      console.error(`capped: ${err.message}`);
      process.exit(127);
    });
    return;
  }
  let peak = 0;
  let killed = false;
  let last = new Map<number, number>([[root, 0]]);
  const kill = (signal: NodeJS.Signals) => {
    for (const pid of last.keys()) {
      try {
        process.kill(pid, signal);
      } catch {
        // Already gone.
      }
    }
  };
  const watch = () => {
    try {
      last = descendants(root, ps());
    } catch {
      return;
    }
    let total = 0;
    for (const kib of last.values()) {
      total += kib;
    }
    peak = Math.max(peak, total);
    if (total > cap && !killed) {
      killed = true;
      console.error(
        `capped: ${last.size} processes reached ${(total / 2 ** 20).toFixed(2)} GB, past the cap of ${gb} GB; killing them`,
      );
      kill("SIGKILL");
    }
  };
  const timer = setInterval(watch, 100);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      watch();
      kill(signal);
      clearInterval(timer);
      process.removeAllListeners(signal);
      // Ends by the signal once the command has, as with-temp.ts does.
      child.once("exit", () => process.kill(process.pid, signal));
    });
  }
  child.on("exit", (code, signal) => {
    clearInterval(timer);
    // Killed past the cap, what was found with it goes too, in case the
    // command went first. The command gone, its own can't be found anew.
    if (killed) {
      kill("SIGKILL");
    }
    console.error(
      `capped: ${killed ? "killed" : `exit ${code ?? signal}`}, peak ${(peak / 2 ** 20).toFixed(2)} GB`,
    );
    process.exitCode = killed ? 137 : (code ?? 1);
  });
}

if (import.meta.main) {
  main();
}
