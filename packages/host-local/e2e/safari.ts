/**
 * Real Safari, driven through safaridriver: the Safari on this Mac and
 * the Safari of an iPad simulator, for the few checks Playwright's
 * WebKit can't stand in for (#169). A W3C WebDriver client of plain
 * `fetch`, with no dependency.
 *
 * safaridriver runs each session in an automation window of its own,
 * with a separate, ephemeral profile, apart from the person's own
 * Safari windows and data, and the window goes with the session. This
 * module never opens, drives or touches any other window, and never a
 * Google Chrome. It needs "Allow remote automation", which
 * `sudo safaridriver --enable` turns on once.
 *
 * Everything started here is stopped here: {@link withSafari} deletes
 * its session and stops its safaridriver in a `finally`, and shuts down
 * a simulator it booted. Should the process end first, however it
 * ends, the driver's process is killed and the simulator shut down as
 * it goes. Only the process ids started here are signalled, and only a
 * simulator booted here is shut down; one booted before is left as it
 * was found.
 *
 * Tests using this run only when `VIZMODE_E2E_SAFARI` says so
 * (safari.e2e.ts), so a run of every e2e file never opens Safari.
 */

import type { ChildProcess } from "node:child_process";
import { execFile, execFileSync, spawn } from "node:child_process";
import net from "node:net";
import { promisify } from "node:util";

const run = promisify(execFile);

/** The key W3C WebDriver gives an element reference under. */
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

/** An element of the page, as WebDriver refers to it. */
export interface Element {
  readonly [ELEMENT]: string;
}

/** A WebDriver error, with the command that met it and WebDriver's own code. */
export class WebDriverError extends Error {
  readonly code: string;
  constructor(command: string, code: string, message: string) {
    super(`${command}: ${code}: ${message}`);
    this.code = code;
  }
}

/** A running safaridriver, listening on this computer. */
export interface Driver {
  readonly url: string;
  readonly pid: number;
  /** Stops it: this process's child only. */
  stop(): Promise<void>;
}

/** Cleanups owed if the process ends before their `finally` ran: each synchronous. */
const owed = new Set<() => void>();
let hooked = false;

/**
 * Pays every owed cleanup as the process ends: on exit, and on SIGINT,
 * SIGTERM or SIGHUP, after which the signal is raised again so the
 * process still ends by it, as temp.ts does.
 */
function hook(): void {
  if (hooked) {
    return;
  }
  hooked = true;
  const payAll = (): void => {
    for (const cleanup of owed) {
      owed.delete(cleanup);
      try {
        cleanup();
      } catch {
        // Gone already.
      }
    }
  };
  process.on("exit", payAll);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      payAll();
      if (process.listenerCount(signal) === 0) {
        process.kill(process.pid, signal);
      }
    });
  }
}

/** A port free on 127.0.0.1 a moment ago. */
async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/**
 * Starts `safaridriver -p <a free port>` and waits until its `/status`
 * says it is ready: on a cold machine it isn't listening for seconds.
 */
export async function startDriver(timeout = 30_000): Promise<Driver> {
  hook();
  const port = await freePort();
  const child: ChildProcess = spawn("safaridriver", ["-p", String(port)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let said = "";
  child.stdout?.on("data", (b: Buffer) => (said += b.toString()));
  child.stderr?.on("data", (b: Buffer) => (said += b.toString()));
  const exited = new Promise<number | null>((resolve) =>
    child.once("exit", (code) => resolve(code)),
  );
  let gone = false;
  void exited.then(() => (gone = true));
  const pid = child.pid;
  if (pid === undefined) {
    throw new Error(`safaridriver did not start: ${said}`);
  }
  const kill = (): void => {
    if (!gone) {
      process.kill(pid, "SIGTERM");
    }
  };
  owed.add(kill);
  const stop = async (): Promise<void> => {
    owed.delete(kill);
    if (gone) {
      return;
    }
    child.kill("SIGTERM");
    const ended = await Promise.race([
      exited.then(() => true),
      new Promise<false>((r) => setTimeout(() => r(false), 5000)),
    ]);
    if (!ended && !gone) {
      child.kill("SIGKILL");
      await exited;
    }
  };
  const url = `http://127.0.0.1:${port}`;
  const until = Date.now() + timeout;
  while (true) {
    if (gone) {
      throw new Error(
        `safaridriver ended before it was ready${said === "" ? "" : `: ${said.trim()}`} (is remote automation allowed? \`sudo safaridriver --enable\`)`,
      );
    }
    try {
      const r = await fetch(`${url}/status`, {
        signal: AbortSignal.timeout(2000),
      });
      const body = (await r.json()) as { value?: { ready?: boolean } };
      if (body.value?.ready === true) {
        return { url, pid, stop };
      }
    } catch {
      // Not listening yet.
    }
    if (Date.now() > until) {
      await stop();
      throw new Error(
        `safaridriver on port ${port} was not ready within ${timeout / 1000} s${said === "" ? "" : `: ${said.trim()}`}`,
      );
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** One WebDriver session: its commands, each a request to safaridriver. */
export class Session {
  readonly id: string;
  readonly capabilities: Record<string, unknown>;
  readonly #base: string;

  private constructor(
    base: string,
    id: string,
    capabilities: Record<string, unknown>,
  ) {
    this.#base = `${base}/session/${id}`;
    this.id = id;
    this.capabilities = capabilities;
  }

  /** Makes a session matching `capabilities`; an iPad's first takes about 40 s. */
  static async create(
    driver: Driver,
    capabilities: Record<string, unknown>,
    timeout = 120_000,
  ): Promise<Session> {
    const value = (await send(
      "new session",
      "POST",
      `${driver.url}/session`,
      { capabilities: { alwaysMatch: capabilities } },
      timeout,
    )) as { sessionId: string; capabilities: Record<string, unknown> };
    return new Session(driver.url, value.sessionId, value.capabilities);
  }

  #send(
    command: string,
    method: string,
    path: string,
    body?: unknown,
    timeout?: number,
  ): Promise<unknown> {
    return send(command, method, `${this.#base}${path}`, body, timeout);
  }

  async navigate(url: string): Promise<void> {
    await this.#send("navigate", "POST", "/url", { url });
  }

  /** Runs `script`, a function's body, in the page with `args`, and gives what it returns. */
  async execute<T>(script: string, ...args: unknown[]): Promise<T> {
    return (await this.#send("execute", "POST", "/execute/sync", {
      script,
      args,
    })) as T;
  }

  /** The first element `css` matches, or null. */
  async find(css: string): Promise<Element | null> {
    try {
      return (await this.#send("find", "POST", "/element", {
        using: "css selector",
        value: css,
      })) as Element;
    } catch (e) {
      if (e instanceof WebDriverError && e.code === "no such element") {
        return null;
      }
      throw e;
    }
  }

  /** WebDriver's own click on an element: scrolled into view, at its center. */
  async click(element: Element): Promise<void> {
    await this.#send(
      "element click",
      "POST",
      `/element/${element[ELEMENT]}/click`,
      {},
    );
  }

  /** Performs input sources' actions, then releases whatever they hold. */
  async actions(sources: readonly unknown[]): Promise<void> {
    try {
      await this.#send("perform actions", "POST", "/actions", {
        actions: sources,
      });
    } finally {
      await this.#send("release actions", "DELETE", "/actions");
    }
  }

  /** A tap of a finger at a point of the viewport, in CSS pixels. */
  async tap(x: number, y: number): Promise<void> {
    await this.actions([
      finger([
        move(x, y, 0),
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 60 },
        { type: "pointerUp", button: 0 },
      ]),
    ]);
  }

  /**
   * A finger drawn from a point of the viewport by `dx` and `dy` CSS
   * pixels over `duration` ms, in `steps` moves, then lifted.
   */
  async swipe(
    x: number,
    y: number,
    dx: number,
    dy: number,
    duration = 300,
    steps = 6,
  ): Promise<void> {
    const moves = Array.from({ length: steps }, (_, i) =>
      move(
        x + (dx * (i + 1)) / steps,
        y + (dy * (i + 1)) / steps,
        duration / steps,
      ),
    );
    await this.actions([
      finger([
        move(x, y, 0),
        { type: "pointerDown", button: 0 },
        ...moves,
        {
          type: "pointerUp",
          button: 0,
        },
      ]),
    ]);
  }

  /** The page as a PNG. */
  async screenshot(): Promise<Buffer> {
    const value = (await this.#send(
      "screenshot",
      "GET",
      "/screenshot",
    )) as string;
    return Buffer.from(value, "base64");
  }

  async rect(): Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> {
    return (await this.#send("window rect", "GET", "/window/rect")) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }

  /** Sets the window's place and size, restoring it if minimized. */
  async setRect(rect: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
  }): Promise<void> {
    await this.#send("set window rect", "POST", "/window/rect", rect);
  }

  async minimize(): Promise<void> {
    await this.#send("minimize window", "POST", "/window/minimize", {});
  }

  /** Ends the session, which closes its automation window. */
  async delete(): Promise<void> {
    await send("delete session", "DELETE", this.#base, undefined, 30_000);
  }

  /**
   * Waits until `script` returns something truthy, and gives it; fails
   * after `timeout` ms naming `what`, with what it last returned.
   */
  async until<T>(
    what: string,
    script: string,
    timeout = 10_000,
    ...args: unknown[]
  ): Promise<T> {
    const deadline = Date.now() + timeout;
    let last: unknown;
    while (true) {
      last = await this.execute<unknown>(script, ...args);
      if (
        last !== null &&
        last !== undefined &&
        last !== false &&
        last !== ""
      ) {
        return last as T;
      }
      if (Date.now() > deadline) {
        throw new Error(
          `${what}: not within ${timeout / 1000} s (last: ${JSON.stringify(last)})`,
        );
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }
}

/** A pointer input source of type touch, its moves in the viewport. */
function finger(actions: readonly unknown[]): unknown {
  return {
    type: "pointer",
    id: "finger",
    parameters: { pointerType: "touch" },
    actions,
  };
}

function move(x: number, y: number, duration: number): unknown {
  return {
    type: "pointerMove",
    duration: Math.round(duration),
    origin: "viewport",
    x: Math.round(x),
    y: Math.round(y),
  };
}

/** One WebDriver command: its value, or its error as a {@link WebDriverError}. */
async function send(
  command: string,
  method: string,
  url: string,
  body?: unknown,
  timeout = 60_000,
): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(url, {
      method,
      signal: AbortSignal.timeout(timeout),
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json; charset=utf-8" },
            body: JSON.stringify(body),
          }),
    });
  } catch (e) {
    throw new Error(
      `${command}: safaridriver did not answer within ${timeout / 1000} s (${(e as Error).message})`,
      { cause: e },
    );
  }
  const text = await r.text();
  let parsed: { value?: unknown };
  try {
    parsed = JSON.parse(text) as { value?: unknown };
  } catch {
    throw new Error(`${command}: HTTP ${r.status}: ${text.slice(0, 500)}`);
  }
  const value = parsed.value as
    | { error?: string; message?: string }
    | null
    | undefined;
  if (
    !r.ok ||
    (value !== null && typeof value === "object" && "error" in value)
  ) {
    throw new WebDriverError(
      command,
      String(value?.error ?? `HTTP ${r.status}`),
      String(value?.message ?? text.slice(0, 500)),
    );
  }
  return parsed.value;
}

/** Where a session runs: this Mac's Safari, or an iPad simulator's. */
export type Target =
  | { readonly kind: "desktop" }
  | {
      readonly kind: "ipad";
      /** The simulator; booted here if it isn't, and then shut down here. */
      readonly udid: string;
      /** The page Safari is first opened on, as it starts. */
      readonly url: string;
    };

/**
 * Runs `use` with a fresh session in real Safari, and always ends it:
 * the session deleted, safaridriver stopped, and a simulator booted for
 * it shut down, in a `finally`, whatever `use` did.
 */
export async function withSafari<T>(
  target: Target,
  use: (session: Session) => Promise<T>,
  log: (line: string) => void = () => undefined,
): Promise<T> {
  let simulator: Simulator | null = null;
  let driver: Driver | null = null;
  let session: Session | null = null;
  try {
    if (target.kind === "ipad") {
      simulator = await prepareSimulator(target.udid, target.url, log);
    }
    driver = await startDriver();
    const began = Date.now();
    session = await Session.create(
      driver,
      target.kind === "desktop"
        ? { browserName: "safari" }
        : {
            browserName: "safari",
            platformName: "iOS",
            "safari:useSimulator": true,
            "safari:deviceUDID": target.udid,
          },
      target.kind === "desktop" ? 60_000 : 180_000,
    );
    log(
      `session in ${((Date.now() - began) / 1000).toFixed(1)} s: ${String(session.capabilities.browserName)} ${String(session.capabilities.browserVersion)} on ${String(session.capabilities.platformName)}`,
    );
    return await use(session);
  } finally {
    const errors: unknown[] = [];
    if (session !== null) {
      await session.delete().catch((e: unknown) => errors.push(e));
    }
    if (driver !== null) {
      await driver.stop().catch((e: unknown) => errors.push(e));
    }
    if (simulator !== null) {
      await simulator.release().catch((e: unknown) => errors.push(e));
    }
    for (const e of errors) {
      log(`while ending: ${(e as Error).message}`);
    }
  }
}

/** A simulator made ready for Safari; `release` shuts it down if it was booted here. */
interface Simulator {
  readonly booted: boolean;
  release(): Promise<void>;
}

/** A simulator's state, as `simctl` reports it, or null if there is none by that id. */
async function simulatorState(udid: string): Promise<string | null> {
  const { stdout } = await run("xcrun", ["simctl", "list", "devices", "-j"]);
  const devices = (
    JSON.parse(stdout) as {
      devices: Record<string, { udid: string; state: string }[]>;
    }
  ).devices;
  for (const list of Object.values(devices)) {
    for (const d of list) {
      if (d.udid === udid) {
        return d.state;
      }
    }
  }
  return null;
}

/**
 * Makes a simulator's Safari ready to be driven, as #169 found it must
 * be (notebooks/ci.md): booted, and settled (`bootstatus -b`, which
 * waits out a first boot's data migration); Web Inspector's remote
 * automation turned on; and Safari opened on `url`. Asking safaridriver
 * for a simulator that isn't booted times out, and `openurl` may itself
 * time out on a device still settling, which is no failure.
 */
async function prepareSimulator(
  udid: string,
  url: string,
  log: (line: string) => void,
): Promise<Simulator> {
  hook();
  const state = await simulatorState(udid);
  if (state === null) {
    throw new Error(`no simulator ${udid} (xcrun simctl list devices)`);
  }
  let booted = false;
  const shutdown = (): void => {
    execFileSync("xcrun", ["simctl", "shutdown", udid], {
      stdio: "ignore",
      timeout: 60_000,
    });
  };
  if (state !== "Booted") {
    // Owed before the boot starts, so an interruption mid-boot still
    // shuts it down.
    booted = true;
    owed.add(shutdown);
    await bootSimulator(udid, log);
  } else {
    log(`${udid} was booted already: used as it is, and left booted`);
  }
  for (const key of ["RemoteAutomationEnabled", "IsEnabled"]) {
    await run("xcrun", [
      "simctl",
      "spawn",
      udid,
      "defaults",
      "write",
      "com.apple.WebInspector",
      key,
      "-bool",
      "true",
    ]);
  }
  // safaridriver finds a simulator's Safari only once it runs: with none,
  // its session times out "waiting for its RWIApplication" (seen
  // 2026-12-12, after openurl failed on a fresh boot). So openurl is
  // tried until Safari runs, up to 3 times, a failure being no failure.
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await run("xcrun", ["simctl", "openurl", udid, url], {
        timeout: 90_000,
      });
    } catch (e) {
      log(
        `openurl attempt ${attempt} failed, which a settling device may do: ${(e as Error).message.split("\n")[0]}`,
      );
    }
    if (await safariRuns(udid, 20_000)) {
      break;
    }
    log(`Safari isn't running on ${udid} after openurl attempt ${attempt}`);
  }
  return {
    booted,
    release: async () => {
      if (!booted) {
        return;
      }
      owed.delete(shutdown);
      await run("xcrun", ["simctl", "shutdown", udid], { timeout: 60_000 });
    },
  };
}

/** Whether the simulator's Safari is running, within `timeout` ms. */
async function safariRuns(udid: string, timeout: number): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (true) {
    try {
      const { stdout } = await run(
        "xcrun",
        ["simctl", "spawn", udid, "launchctl", "list"],
        { timeout: 30_000 },
      );
      if (stdout.includes("com.apple.mobilesafari")) {
        return true;
      }
    } catch {
      // Not answering yet.
    }
    if (Date.now() > deadline) {
      return false;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/**
 * Boots a simulator and waits until it has settled (`bootstatus -b`,
 * which waits out a first boot's data migration): up to `attempts`
 * times, shutting it down between, since a boot sometimes hangs or
 * fails on a fresh machine. The boot is retried, never a test.
 */
export async function bootSimulator(
  udid: string,
  log: (line: string) => void = () => undefined,
  attempts = 3,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const began = Date.now();
    try {
      if ((await simulatorState(udid)) !== "Booted") {
        await run("xcrun", ["simctl", "boot", udid], { timeout: 120_000 });
      }
      await run("xcrun", ["simctl", "bootstatus", udid, "-b"], {
        timeout: 600_000,
      });
      log(
        `booted ${udid} in ${((Date.now() - began) / 1000).toFixed(1)} s${attempt > 1 ? `, attempt ${attempt}` : ""}`,
      );
      return;
    } catch (e) {
      const why = (e as Error).message.split("\n")[0];
      if (attempt >= attempts) {
        throw new Error(
          `${udid} did not boot in ${attempts} attempts; the last: ${why}`,
          { cause: e },
        );
      }
      log(
        `boot attempt ${attempt} of ${udid} failed, shut down to try again: ${why}`,
      );
      await run("xcrun", ["simctl", "shutdown", udid], {
        timeout: 60_000,
      }).catch(() => undefined);
    }
  }
}

/**
 * The simulator to drive: `VIZMODE_E2E_SIM_UDID` if set, else an iPad
 * Pro 11-inch (M5) on the newest iOS runtime, else any iPad on it.
 */
export async function pickIpad(): Promise<string> {
  const named = process.env.VIZMODE_E2E_SIM_UDID;
  if (named !== undefined && named !== "") {
    return named;
  }
  const { stdout } = await run("xcrun", [
    "simctl",
    "list",
    "devices",
    "available",
    "-j",
  ]);
  const devices = (
    JSON.parse(stdout) as {
      devices: Record<string, { udid: string; name: string }[]>;
    }
  ).devices;
  const version = (runtime: string): number[] =>
    (/iOS-(\d+)-(\d+)(?:-(\d+))?$/.exec(runtime)?.slice(1) ?? []).map((n) =>
      Number(n ?? 0),
    );
  const runtimes = Object.keys(devices)
    .filter((r) => /SimRuntime\.iOS-/.test(r))
    .sort((a, b) => {
      const [va, vb] = [version(a), version(b)];
      for (let i = 0; i < 3; i++) {
        const d = (vb[i] ?? 0) - (va[i] ?? 0);
        if (d !== 0) {
          return d;
        }
      }
      return 0;
    });
  for (const runtime of runtimes) {
    const ipads = (devices[runtime] ?? []).filter((d) =>
      d.name.startsWith("iPad"),
    );
    const pick =
      ipads.find((d) => d.name === "iPad Pro 11-inch (M5)") ?? ipads[0];
    if (pick !== undefined) {
      return pick.udid;
    }
  }
  throw new Error("no iPad simulator is available (xcrun simctl list devices)");
}

/**
 * `node packages/host-local/e2e/safari.ts boot`, for CI: boots the iPad
 * {@link pickIpad} picks, retrying the boot as {@link bootSimulator}
 * does, and prints its id for `VIZMODE_E2E_SIM_UDID`. The test then
 * finds it booted and leaves it so; the runner goes with it.
 */
if (import.meta.main) {
  if (process.argv[2] === "boot") {
    const udid = await pickIpad();
    await bootSimulator(udid, (line) => console.error(line));
    console.log(udid);
  } else {
    console.error("usage: node packages/host-local/e2e/safari.ts boot");
    process.exitCode = 2;
  }
}
