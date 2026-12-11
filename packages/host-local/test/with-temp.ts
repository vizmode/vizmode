/**
 * Runs Node with a temporary directory of its own, and removes it when
 * Node ends, however it ends:
 *
 *     node packages/host-local/test/with-temp.ts --test <files>
 *
 * `pnpm test`, `pnpm test:file` and `pnpm e2e` run through it (#184).
 * Every process the run starts, each test file's, each server's, each
 * engine's and each browser's, inherits TMPDIR (and Chrome on macOS,
 * which reads MAC_CHROMIUM_TMPDIR instead), so whatever any of them
 * leaves in the temporary directory goes with the run: a test that
 * forgot its home, a server killed before it tidied up, a browser's
 * profile.
 *
 * The run's folder is named for this process. A run killed outright
 * leaves it, and the next run removes it once that process is gone.
 * Interrupted or terminated, this passes the signal on, waits for Node
 * to end, removes the folder, and ends by the same signal.
 *
 * It answers signals before it starts Node. A signal that came between
 * the two once ended this process by default and left Node running,
 * orphaned, with the folder and whatever this process's caller waited
 * on.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The run's folders: `vizmode-run-<pid>-<random>`. */
const RUN = /^vizmode-run-(\d+)-[^/]+$/;

// Before Node starts, so that no signal finds this process without an
// answer while Node runs. Listeners run from the event loop, after this
// module's synchronous body, so Node has started by the time one does.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  });
}

const base = os.tmpdir();
sweep(base);
const dir = fs.mkdtempSync(path.join(base, `vizmode-run-${process.pid}-`));

const child = spawn(process.execPath, process.argv.slice(2), {
  stdio: "inherit",
  env: {
    ...process.env,
    TMPDIR: dir,
    TMP: dir,
    TEMP: dir,
    MAC_CHROMIUM_TMPDIR: dir,
  },
});

child.on("exit", (code, signal) => {
  remove(dir);
  if (signal !== null) {
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code ?? 1;
});

child.on("error", (e) => {
  remove(dir);
  process.stderr.write(`with-temp: ${e.message}\n`);
  process.exitCode = 1;
});

function remove(folder: string): void {
  try {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  } catch (e) {
    process.stderr.write(
      `with-temp: could not remove ${folder}: ${(e as Error).message}\n`,
    );
  }
}

/** Removes the folders of earlier runs whose process is gone. */
function sweep(temp: string): void {
  let names: string[];
  try {
    names = fs.readdirSync(temp);
  } catch {
    return;
  }
  for (const name of names) {
    const pid = RUN.exec(name)?.[1];
    if (pid !== undefined && !alive(Number(pid))) {
      remove(path.join(temp, name));
    }
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: alive, and someone else's.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
