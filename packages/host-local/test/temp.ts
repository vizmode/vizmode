/**
 * Temporary folders for the tests, end-to-end tests, benches and
 * scripts, each removed when its process ends, however it ends (#184).
 * A day of test runs once left 20,000 homes, 18 GB, in the computer's
 * temporary directory, because each test made its own and few removed
 * them.
 *
 * A folder goes as the process exits, after a failure too, and when the
 * process is interrupted or terminated (SIGINT, SIGTERM, SIGHUP). Under
 * `node --test` each test file runs in a process of its own, so a test's
 * folder goes when its file is done. Not sooner: node:test's `after`,
 * called in a `before` hook, belongs to the hook, and would take a
 * suite's home away before its tests ran.
 *
 * Only a process killed outright leaves its folders, and `pnpm test` and
 * `pnpm e2e` run under with-temp.ts, which gives the whole run a
 * temporary directory of its own and removes it at the end.
 *
 * Nothing under test, e2e or scripts makes a temporary folder another
 * way: temp.test.ts holds them to it.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Every folder made here, and file made temporary, removed at the process's end. */
const made = new Set<string>();

/** A new temporary folder, removed when this process ends. */
export async function tempDir(prefix: string): Promise<string> {
  // Hooked before the folder is made. A signal while it is made, here
  // where that is asynchronous, may still leave it to with-temp.ts.
  hook();
  return kept(await fs.promises.mkdtemp(path.join(os.tmpdir(), prefix)));
}

/** {@link tempDir}, made at once. */
export function tempDirSync(prefix: string): string {
  // Hooked first, so no signal ends the process between making the
  // folder and keeping it.
  hook();
  return kept(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

/**
 * A file a test must write in place, beside what it reads (a config whose
 * paths are relative to it), made temporary: removed with the folders,
 * however the process ends.
 */
export function tempPath(file: string): string {
  hook();
  return kept(file);
}

function kept(dir: string): string {
  made.add(dir);
  return dir;
}

/**
 * Removes every folder made here. A server a test started may still be
 * writing into one as the process ends, so a failure is not the test's:
 * the run's own directory goes after that.
 */
function removeAll(): void {
  for (const dir of made) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // with-temp.ts removes it with the run's folder.
    }
  }
}

let hooked = false;

function hook(): void {
  if (hooked) {
    return;
  }
  hooked = true;
  process.on("exit", removeAll);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      removeAll();
      // The process ends as the signal would have ended it, unless
      // something else here answers the signal.
      if (process.listenerCount(signal) === 0) {
        process.kill(process.pid, signal);
      }
    });
  }
}
