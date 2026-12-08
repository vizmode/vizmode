/**
 * Keeps an end-to-end suite off the network. Imported, it guards the
 * process it runs in; preloaded with {@link PRELOAD}, it guards each
 * server the suite starts. Any connection to a host other than this
 * computer is refused, as a refused connection is, and written to one
 * log the suite reads at its end ({@link refused}), so a test fails even
 * when the code that connected swallowed the error.
 *
 * It also takes the services' keys out of the environment, so a key in
 * the developer's shell is never used: speech goes to the fake voice
 * (fake-voice.ts) and no model is asked anything.
 */

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, BrowserContext, Page } from "playwright-core";

/** The environment variable naming the log, shared with every child. */
const LOG = "VIZMODE_E2E_NETWORK_LOG";

/** The keys no test may hold. */
const KEYS = ["ELEVENLABS_API_KEY", "ANTHROPIC_API_KEY"] as const;

// A speech key stays only beside a voice on this computer: the fake
// voice's, given to a server with the fake's address.
const voice = process.env.VIZMODE_ELEVENLABS_URL;
for (const key of KEYS) {
  if (
    key !== "ELEVENLABS_API_KEY" ||
    voice === undefined ||
    !local(new URL(voice).hostname)
  ) {
    delete process.env[key];
  }
}
process.env[LOG] ??= path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "vizmode-offline-")),
  "refused.log",
);
const log = process.env[LOG];

/** Node's arguments that guard a server this suite starts. */
export const PRELOAD: readonly string[] = [
  "--import",
  fileURLToPath(import.meta.url),
];

/** Whether a host is this computer. */
export function local(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h === "::1" ||
    h === "0.0.0.0" ||
    /^127\.\d+\.\d+\.\d+$/.test(h)
  );
}

/** Writes an attempt to reach `where` to the suite's log. */
function note(where: string, by: string): void {
  const line = `${by} tried to reach ${where}`;
  process.stderr.write(`vizmode e2e: network refused: ${line}\n`);
  fs.appendFileSync(log, `${line}\n`);
}

/**
 * Every TCP connection, fetch's and https's included, starts in
 * `Socket.prototype.connect`: refuses one to another computer there,
 * before a name is looked up.
 */
function guard(): void {
  // Only ever applied to the socket it was called on.
  // oxlint-disable-next-line typescript/unbound-method
  const connect = net.Socket.prototype.connect;
  type Args = Parameters<typeof connect>;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: Args) {
    const where = destination(args);
    if (where !== null && !local(where.host)) {
      note(`${where.host}:${where.port}`, `process ${process.pid}`);
      process.nextTick(() =>
        this.destroy(
          new Error(`refused in a test: ${where.host}:${where.port}`),
        ),
      );
      return this;
    }
    return connect.apply(this, args);
  } as typeof connect;
}

/** Where a connect call goes, or null for a local socket by path. */
function destination(
  args: readonly unknown[],
): { host: string; port: string } | null {
  // net.connect passes its arguments already normalized, as an array.
  const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
  if (typeof first === "object" && first !== null) {
    const o = first as { path?: unknown; host?: unknown; port?: unknown };
    // https gives a null path with its host.
    if (typeof o.path === "string") {
      return null;
    }
    return {
      host: typeof o.host === "string" ? o.host : "localhost",
      port: String(o.port),
    };
  }
  if (typeof first === "string" && !/^\d+$/.test(first)) {
    return null;
  }
  const host = Array.isArray(args[0]) ? undefined : args[1];
  return {
    host: typeof host === "string" ? host : "localhost",
    port: String(first),
  };
}

guard();

/**
 * Notes every request a browser's pages make to another computer. The
 * pages are served from this one; a request elsewhere is a defect.
 */
export function watch(browser: Browser): Browser {
  const watched = (context: BrowserContext) => {
    context.on("request", (r) => {
      const url = new URL(r.url());
      if (/^(https?|wss?):$/.test(url.protocol) && !local(url.hostname)) {
        note(`${url.origin}${url.pathname}`, "a page");
      }
    });
    return context;
  };
  const newContext = browser.newContext.bind(browser);
  const newPage = browser.newPage.bind(browser);
  browser.newContext = async (...a) => watched(await newContext(...a));
  browser.newPage = async (...a): Promise<Page> => {
    const page = await newPage(...a);
    watched(page.context());
    return page;
  };
  return browser;
}

/** Every attempt to reach another computer so far, by any process. */
export function refused(): string[] {
  try {
    return fs
      .readFileSync(log, "utf8")
      .split("\n")
      .filter((l) => l !== "");
  } catch {
    return [];
  }
}

/**
 * The environment of a server the suite starts: this process's, which
 * holds no keys, with `extra` over it.
 */
export function serverEnv(
  extra: Record<string, string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && !(KEYS as readonly string[]).includes(k)) {
      env[k] = v;
    }
  }
  return { ...env, ...extra };
}
