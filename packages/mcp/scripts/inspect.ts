/**
 * Reads isolate memory from workerd's own inspector, which lists every
 * isolate it runs, Dynamic Workers included, as "LOADER:<id>".
 * Wrangler's inspector proxy shows only the main Worker, so this goes
 * to workerd directly, found among the ports its process listens on.
 *
 * workerd never answers `HeapProfiler.collectGarbage` (V8 posts the
 * collection as a task workerd's platform does not run), but taking a
 * heap snapshot collects garbage first and synchronously, so a snapshot,
 * thrown away, is how the heap is read after a full collection.
 */

import { execFileSync } from "node:child_process";

/** One reading of `Runtime.getHeapUsage`, in bytes. */
export interface Usage {
  /** V8 heap in use. */
  readonly used: number;
  /** V8 heap committed: what the heap grew to, which lags its peak. */
  readonly total: number;
  /** ArrayBuffer and WebAssembly memory outside the heap. */
  readonly backing: number;
}

export interface Heap {
  /** As found, garbage included. */
  readonly before: Usage;
  /** After a full collection. */
  readonly after: Usage;
}

export interface Target {
  readonly id: string;
  readonly webSocketDebuggerUrl: string;
}

/**
 * The base URL of workerd's inspector, or undefined if none is found:
 * the one running the Worker `worker`, if named, else the first found.
 */
export async function findInspector(
  worker?: string,
): Promise<string | undefined> {
  let pids: string[];
  try {
    pids = execFileSync("pgrep", ["-f", "workerd serve"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n");
  } catch {
    return undefined;
  }
  for (const pid of pids) {
    let out = "";
    try {
      out = execFileSync(
        "lsof",
        ["-nP", "-a", "-p", pid, "-iTCP", "-sTCP:LISTEN"],
        { encoding: "utf8" },
      );
    } catch {
      continue;
    }
    for (const m of out.matchAll(/127\.0\.0\.1:(\d+) \(LISTEN\)/g)) {
      const base = `http://127.0.0.1:${m[1]}`;
      try {
        const res = await fetch(`${base}/json`, {
          signal: AbortSignal.timeout(500),
        });
        const list = (await res.json()) as Target[];
        const main =
          worker === undefined ? "core:user:" : `core:user:${worker}`;
        if (list.some((t) => t.id.startsWith(main))) {
          return base;
        }
      } catch {
        // Not the inspector.
      }
    }
  }
  return undefined;
}

export async function targets(base: string): Promise<Target[]> {
  const res = await fetch(`${base}/json`);
  return (await res.json()) as Target[];
}

/** Reads an isolate's heap as found, then after a full collection. */
export async function heapOf(target: Target): Promise<Heap> {
  return retried(() => inspect(target, true) as Promise<Heap>);
}

/** Reads an isolate's heap as found, collecting nothing. */
export async function usageOf(target: Target): Promise<Usage> {
  return (await retried(() => inspect(target, false))).before;
}

async function retried<T>(read: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await read();
    } catch (err) {
      if (tries >= 3) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

async function inspect(
  target: Target,
  collect: boolean,
): Promise<{ before: Usage; after?: Usage }> {
  // workerd says "localhost", which may resolve to ::1, but it listens
  // on 127.0.0.1 only.
  const ws = new WebSocket(
    target.webSocketDebuggerUrl.replace("//localhost:", "//127.0.0.1:"),
  );
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () =>
      reject(new Error(`could not connect to ${target.id}`)),
    );
  });
  let next = 1;
  const pending = new Map<
    number,
    { resolve(result: unknown): void; reject(err: Error): void }
  >();
  ws.addEventListener("message", (e: MessageEvent<string>) => {
    // Snapshot chunks arrive as events, without an id, and are dropped.
    const m = JSON.parse(e.data) as { id?: number; result?: unknown };
    if (m.id !== undefined) {
      pending.get(m.id)?.resolve(m.result);
      pending.delete(m.id);
    }
  });
  // workerd sometimes drops a connection to an isolate it has just made;
  // a call left waiting on it would otherwise wait forever.
  ws.addEventListener("close", () => {
    for (const p of pending.values()) {
      p.reject(new Error(`the inspector closed ${target.id}`));
    }
    pending.clear();
  });
  const send = (method: string, params: object = {}): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = next++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (pending.delete(id)) {
          reject(new Error(`${method} on ${target.id} had no answer`));
        }
      }, 30_000).unref();
    });
  const usage = async (): Promise<Usage> => {
    const u = (await send("Runtime.getHeapUsage")) as {
      usedSize: number;
      totalSize: number;
      backingStorageSize?: number;
    };
    return {
      used: u.usedSize,
      total: u.totalSize,
      backing: u.backingStorageSize ?? 0,
    };
  };
  try {
    const before = await usage();
    if (!collect) {
      return { before };
    }
    await send("HeapProfiler.enable");
    await send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    const after = await usage();
    await send("HeapProfiler.disable");
    return { before, after };
  } finally {
    ws.close();
  }
}

/** Megabytes, as the 128 MB limit counts them, to one decimal. */
export function mb(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}
