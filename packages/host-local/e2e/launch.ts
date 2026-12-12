/**
 * Launches the browsers the end-to-end tests, benches and scripts
 * drive: Playwright's own Chromium and WebKit, kept in Playwright's
 * cache and separate applications from the Google Chrome and Safari
 * installed on the computer. Tests never launch an installed browser:
 * on macOS a test's Chrome is the user's Chrome, holding it open and
 * coming back as each test starts. So no channel and no executable
 * can be named here.
 *
 * The one exception is real Safari, driven through safaridriver in an
 * automation window of its own (safari.ts), and only when
 * `VIZMODE_E2E_SAFARI` asks for it (safari.e2e.ts).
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
import fs from "node:fs/promises";
import type { Socket } from "node:net";
import path from "node:path";
import type { Browser, BrowserType, LaunchOptions } from "playwright-core";
import { chromium, webkit } from "playwright-core";
import { tempDir } from "../test/temp.ts";

/** Launch options, with no way to name an installed browser. */
export type Options = Omit<LaunchOptions, "channel" | "executablePath">;

/**
 * Playwright's Chromium: its full build, Chrome for Testing, an app of
 * its own, headless as Chrome's own headless mode. Not the separate
 * headless shell, which differs from Chrome where these tests look:
 * its WebCodecs flags an H.264 picture's range as full, and it keeps
 * sandboxed and cross-site frames in their page's process, where Chrome
 * gives each a process of its own.
 *
 * `scale` is the screen's device pixel ratio. Chrome for Testing 159
 * sizes a frame in a process of its own, a sandboxed or a cross-site
 * one, by a context's `deviceScaleFactor` over the screen's: a test
 * that emulates 2 and looks inside such a frame launches at 2 too.
 */
export function launchChromium(
  options: Options & { scale?: number } = {},
): Promise<Browser> {
  const { scale, ...rest } = options;
  return launch(
    chromium,
    scale === undefined
      ? rest
      : {
          ...rest,
          args: [...(rest.args ?? []), `--force-device-scale-factor=${scale}`],
        },
    "chromium",
  );
}

/**
 * Playwright's WebKit, whose clicks land where they are sent.
 *
 * On macOS, the WebKit build Playwright 1.65 installs (webkit-2388)
 * maps the mouse through the display's current mode, not the one the
 * browser read as it started: with the computer's only display asleep,
 * a click sent to (24, 778) reached the page at (-1191, 1956), the same
 * scale and offset in every context and viewport, headless or headed,
 * so every press missed (2026-12-11). The build before it, webkit-2359,
 * lands each click where it was sent under the same displays. That is
 * Playwright's WebKit's bug, not this repository's; it is not reported
 * upstream from here yet.
 *
 * So each launch on macOS checks where a click lands, and where it
 * misses, launches instead the newest other build of Playwright's own
 * WebKit in its cache whose clicks land, saying so once; with none, it
 * says why no WebKit test can run, rather than letting each press time
 * out. Elsewhere, the build Playwright installs is used as it is.
 *
 * `VIZMODE_E2E_WEBKIT` names a build in Playwright's cache to launch
 * instead, as `webkit-2359`, so a test can be run on the fallback build
 * with a display awake, or the installed build with it asleep. A named
 * build is launched as it is, saying once if its clicks miss.
 */
export async function launchWebkit(options: Options = {}): Promise<Browser> {
  const named = process.env.VIZMODE_E2E_WEBKIT;
  if (named !== undefined && named !== "") {
    return launchNamedWebkit(named, options);
  }
  const browser = await launch(webkit, options);
  if (process.platform !== "darwin" || (await clicksLand(browser))) {
    return browser;
  }
  await browser.close();
  for (const build of await olderWebkits()) {
    const other = await launch(webkit, options, undefined, build.executable);
    if (await clicksLand(other)) {
      if (!told) {
        told = true;
        console.warn(
          `vizmode e2e: Playwright's ${path.basename(path.dirname(webkit.executablePath()))} sends clicks off target on this Mac's displays; using ${build.name}, whose clicks land (packages/host-local/e2e/launch.ts)`,
        );
      }
      return other;
    }
    await other.close();
  }
  throw new Error(
    "Playwright's WebKit sends clicks off target on this Mac, by its displays' current mode (as when the only display is asleep), and no other build of Playwright's WebKit in its cache lands them: wake a display, or install an earlier Playwright's WebKit (packages/host-local/e2e/launch.ts)",
  );
}

/** Whether the fallback was said, once a process. */
let told = false;

/** The build of Playwright's WebKit `VIZMODE_E2E_WEBKIT` names. */
async function launchNamedWebkit(
  name: string,
  options: Options,
): Promise<Browser> {
  const current = path.basename(path.dirname(webkit.executablePath()));
  const build =
    name === current
      ? { name, executable: webkit.executablePath() }
      : (await olderWebkits()).find((b) => b.name === name);
  if (build === undefined) {
    throw new Error(
      `VIZMODE_E2E_WEBKIT names ${name}, which is not in Playwright's cache (packages/host-local/e2e/launch.ts)`,
    );
  }
  const browser = await launch(webkit, options, undefined, build.executable);
  if (!told) {
    told = true;
    const lands = process.platform !== "darwin" || (await clicksLand(browser));
    console.warn(
      `vizmode e2e: using Playwright's ${name}, as VIZMODE_E2E_WEBKIT says${lands ? "" : ", though its clicks land off target on this Mac's displays"} (packages/host-local/e2e/launch.ts)`,
    );
  }
  return browser;
}

/**
 * Whether a click sent to a point of a page reaches the page there:
 * pressed at (37, 59) of a page with no margin, the press is heard
 * within a pixel of it.
 */
async function clicksLand(browser: Browser): Promise<boolean> {
  const context = await browser.newContext({
    viewport: { width: 200, height: 200 },
  });
  try {
    const page = await context.newPage();
    await page.setContent(
      '<body style="margin:0"><script>window.heard = null; addEventListener("pointerdown", (e) => { window.heard = [e.clientX, e.clientY]; }, true);</script></body>',
    );
    await page.mouse.click(37, 59);
    const heard = await page.evaluate(
      () => (globalThis as unknown as { heard: [number, number] | null }).heard,
    );
    return (
      heard !== null &&
      Math.abs(heard[0] - 37) < 1 &&
      Math.abs(heard[1] - 59) < 1
    );
  } finally {
    await context.close();
  }
}

/**
 * The other builds of Playwright's own WebKit in its cache, beside the
 * one it installs, newest first: never a browser installed apart from
 * Playwright.
 */
async function olderWebkits(): Promise<
  { readonly name: string; readonly executable: string }[]
> {
  const current = path.dirname(webkit.executablePath());
  const cache = path.dirname(current);
  const revision = Number(/webkit-(\d+)$/.exec(current)?.[1] ?? Number.NaN);
  let names: string[];
  try {
    names = await fs.readdir(cache);
  } catch {
    return [];
  }
  const builds: { name: string; revision: number; executable: string }[] = [];
  for (const name of names) {
    const n = Number(/^webkit-(\d+)$/.exec(name)?.[1] ?? Number.NaN);
    const executable = path.join(
      cache,
      name,
      path.basename(webkit.executablePath()),
    );
    if (
      Number.isFinite(n) &&
      n !== revision &&
      (await fs.stat(executable).then(
        () => true,
        () => false,
      ))
    ) {
      builds.push({ name, revision: n, executable });
    }
  }
  return builds
    .sort((a, b) => b.revision - a.revision)
    .map(({ name, executable }) => ({ name, executable }));
}

async function launch(
  type: BrowserType,
  options: Options,
  channel?: "chromium",
  executablePath?: string,
): Promise<Browser> {
  if ("channel" in options || "executablePath" in options) {
    throw new Error(
      "tests launch Playwright's own browsers, never an installed one",
    );
  }
  // Chrome on macOS keeps its profile's lock, a socket, in a folder of
  // its own in the temporary directory, which it finds through
  // MAC_CHROMIUM_TMPDIR and not TMPDIR, and leaves the folder behind
  // when Playwright closes it: one a launch (#184). Each Chromium is
  // given a folder, removed when the browser goes.
  const temp =
    channel === undefined ? undefined : await tempDir("vizmode-chrome-");
  let browser: Browser;
  try {
    browser = await type.launch(
      channel === undefined || temp === undefined
        ? executablePath === undefined
          ? options
          : { ...options, executablePath }
        : {
            ...options,
            channel,
            env: {
              ...environment(),
              ...options.env,
              MAC_CHROMIUM_TMPDIR: temp,
            },
          },
    );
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
    if (temp !== undefined) {
      fs.rm(temp, { recursive: true, force: true }).catch(() => undefined);
    }
  });
  return browser;
}

/** This process's environment, as a browser's launch takes it. */
function environment(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined) {
      env[k] = v;
    }
  }
  return env;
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
