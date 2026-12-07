/**
 * Launches the browsers the end-to-end tests, benches and scripts
 * drive: Playwright's own Chromium and WebKit, kept in Playwright's
 * cache and separate applications from the Google Chrome and Safari
 * installed on the computer. Tests never launch an installed browser:
 * on macOS a test's Chrome is the user's Chrome, holding it open and
 * coming back as each test starts. So no channel and no executable
 * can be named here.
 *
 * Every browser launched here is closed when its process ends, however
 * it ends. Tests close their browsers in `finally`; a process that
 * exits with one still open kills it on exit, and a process killed
 * outright leaves a small watchdog, which kills the browser when the
 * test's process is gone.
 *
 * Install the browsers once with `pnpm e2e:browsers`.
 */

import type { ChildProcess } from "node:child_process";
import { execFileSync, spawn } from "node:child_process";
import type { Socket } from "node:net";
import type { Browser, BrowserType, LaunchOptions } from "playwright-core";
import { chromium, webkit } from "playwright-core";

/** Launch options, with no way to name an installed browser. */
export type Options = Omit<LaunchOptions, "channel" | "executablePath">;

/**
 * Playwright's Chromium (the headless shell when headless): H.264 and
 * AAC included, so WebCodecs encodes video as Chrome does.
 */
export function launchChromium(options: Options = {}): Promise<Browser> {
  return launch(chromium, options);
}

/** Playwright's WebKit. */
export function launchWebkit(options: Options = {}): Promise<Browser> {
  return launch(webkit, options);
}

async function launch(type: BrowserType, options: Options): Promise<Browser> {
  if ("channel" in options || "executablePath" in options) {
    throw new Error(
      "tests launch Playwright's own browsers, never an installed one",
    );
  }
  let browser: Browser;
  try {
    browser = await type.launch(options);
  } catch (e) {
    if (e instanceof Error && e.message.includes("Executable doesn't exist")) {
      throw new Error(
        `Playwright's ${type.name()} is not installed: run \`pnpm e2e:browsers\``,
      );
    }
    throw e;
  }
  const pids = launched();
  for (const pid of pids) {
    guard(pid);
  }
  browser.on("disconnected", () => {
    for (const pid of pids) {
      release(pid);
    }
  });
  return browser;
}

/** Browser processes started from this one, each its group's leader. */
const groups = new Set<number>();
let watchdog: ChildProcess | undefined;

/**
 * Reads process ids from its input, a line each, negative to forget
 * one; when the input ends, as it does when the test's process ends,
 * however it ends, kills the process group of each it still holds.
 */
const WATCHDOG = `
const groups = new Set();
let rest = "";
process.stdin.on("data", (chunk) => {
  const lines = (rest + chunk).split("\\n");
  rest = lines.pop();
  for (const line of lines) {
    const n = Number(line);
    if (n > 0) groups.add(n);
    else if (n < 0) groups.delete(-n);
  }
});
process.stdin.on("end", () => {
  for (const g of groups) {
    try { process.kill(-g, "SIGKILL"); } catch {}
  }
  process.exit(0);
});
`;

/**
 * The browsers this process launched and has not yet guarded: its
 * children run from Playwright's browser directory. Playwright starts
 * each browser as the leader of its own process group.
 */
function launched(): number[] {
  const home = chromium.executablePath().split(/[/\\]chromium-\d/)[0] ?? "";
  if (process.platform === "win32" || home === "") {
    return [];
  }
  const table = execFileSync("ps", ["-A", "-o", "pid=,ppid=,command="], {
    encoding: "utf8",
  });
  const pids: number[] = [];
  for (const row of table.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(row);
    if (m === null || Number(m[2]) !== process.pid) {
      continue;
    }
    const pid = Number(m[1]);
    if (m[3]?.startsWith(home) === true && !groups.has(pid)) {
      pids.push(pid);
    }
  }
  return pids;
}

function guard(pid: number): void {
  if (watchdog === undefined) {
    watchdog = spawn(process.execPath, ["-e", WATCHDOG], {
      detached: true,
      stdio: ["pipe", "ignore", "ignore"],
    });
    watchdog.unref();
    (watchdog.stdin as Socket).unref();
    process.once("exit", () => {
      for (const g of groups) {
        try {
          process.kill(-g, "SIGKILL");
        } catch {
          // Already gone.
        }
      }
    });
  }
  groups.add(pid);
  watchdog.stdin?.write(`${pid}\n`);
}

function release(pid: number): void {
  groups.delete(pid);
  if (watchdog?.stdin?.writable === true) {
    watchdog.stdin.write(`-${pid}\n`);
  }
}
