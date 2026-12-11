/**
 * What exporting a story costs the hosted service's isolate, the one
 * every explainer's object shares, against the 128 MB limit: the heap
 * of that isolate before, during and after a download of a story's page,
 * read through workerd's own inspector, which wrangler's test harness
 * does not start, so this runs the stack under `wrangler dev`.
 *
 * The story is a copy of one on disk (the one whose page is largest by
 * default), its record and assets; ~/.vizmode is never written. The
 * stack runs on its own ports, its own state directory and its own dev
 * registry, with the network guard on and speech off:
 *
 * 1. The stack starts, a person signs in through the stand-in, and an
 *    explainer is made for them.
 * 2. The stack stops. The copied record is written into the explainer's
 *    storage (its SQLite file, as story-sql.ts keeps it), and its
 *    narration and pictures into the bucket, through wrangler's platform
 *    proxy over the same state directory.
 * 3. The stack starts again; the page is downloaded as its viewer would,
 *    while the heap is read again and again; then it is read after a
 *    full collection.
 *
 * Needs `pnpm build`. Then:
 *   node scripts/export-memory.ts [--only <session>]
 */

import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { SessionRecord } from "@vizmode/core";
import { dataKeys } from "@vizmode/core";
import { getPlatformProxy } from "wrangler";
import { Browser } from "../../auth/test/browser.ts";
import { TestOAuthProvider, connectSignedIn } from "../test/oauth-client.ts";
import type { Target, Usage } from "./inspect.ts";
import { findInspector, heapOf, mb, targets, usageOf } from "./inspect.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const { values } = parseArgs({
  options: { only: { type: "string" } },
});

const here = fileURLToPath(new URL("..", import.meta.url));
const MCP_PORT = "8777";
const AUTH_PORT = "8778";
const MCP = `http://localhost:${MCP_PORT}`;

const from =
  process.env["VIZMODE_HOME"] === undefined
    ? path.join(os.homedir(), ".vizmode", "sessions")
    : path.join(process.env["VIZMODE_HOME"], "sessions");
const work = await tempDir("vizmode-export-mem-");
const persist = path.join(work, "state");
const registry = path.join(work, "registry");

/** The story to export: the one named, or the one with the most audio. */
async function choose(): Promise<{ id: string; record: SessionRecord }> {
  let best: { id: string; record: SessionRecord; bytes: number } | undefined;
  for (const id of (await fs.readdir(from)).sort()) {
    if (values.only !== undefined && id !== values.only) {
      continue;
    }
    let record: SessionRecord;
    try {
      record = JSON.parse(
        await fs.readFile(path.join(from, id, "session.json"), "utf8"),
      ) as SessionRecord;
    } catch {
      continue;
    }
    let bytes = 0;
    for (const key of keysOf(record)) {
      bytes += await fs
        .stat(path.join(from, id, "assets", key))
        .then((s) => s.size)
        .catch(() => 0);
    }
    if (best === undefined || bytes > best.bytes) {
      best = { id, record, bytes };
    }
  }
  if (best === undefined) {
    throw new Error("no story to export");
  }
  return best;
}

function keysOf(record: SessionRecord): Set<string> {
  const keys = new Set<string>();
  for (const b of record.beats) {
    for (const l of b.lines) {
      if (l.audio !== undefined) {
        keys.add(l.audio);
      }
    }
    for (const i of Object.values(b.images ?? {})) {
      keys.add(i.key);
    }
  }
  // The data its components import, which its record names by key.
  for (const key of dataKeys(record.libraries)) {
    keys.add(key);
  }
  return keys;
}

/** Starts the stack (scripts/dev.ts); resolves once both Workers are up. */
async function start(): Promise<ChildProcess> {
  const child = spawn(
    "node",
    [
      "scripts/dev.ts",
      "--persist-to",
      persist,
      "--var",
      "VIZMODE_NO_NETWORK:1",
      "--var",
      "VIZMODE_TTS:off",
    ],
    {
      cwd: here,
      env: {
        ...process.env,
        VIZMODE_MCP_PORT: MCP_PORT,
        VIZMODE_AUTH_PORT: AUTH_PORT,
        WRANGLER_REGISTRY_PATH: registry,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("vizmode: MCP at")) {
        resolve();
      }
    });
    child.on("exit", (code) => reject(new Error(`dev exited ${code}`)));
  });
  return child;
}

async function stop(child: ChildProcess): Promise<void> {
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGINT");
  await exited;
}

/** Writes a record into the explainer's SQLite file, found by its id. */
async function writeRecord(
  storyId: string,
  record: SessionRecord,
): Promise<void> {
  const dir = path.join(persist, "v3", "do", "vizmode-mcp-StoryDomain");
  for (const file of await fs.readdir(dir)) {
    if (!file.endsWith(".sqlite")) {
      continue;
    }
    const db = new DatabaseSync(path.join(dir, file));
    try {
      const row = db
        .prepare("SELECT storyId FROM Story WHERE storyId = ?")
        .get(storyId);
      if (row === undefined) {
        continue;
      }
      db.prepare(
        "UPDATE Story SET title = ?, description = ?, poster = ?, " +
          "eventsSeen = ?, everCommitted = 1 WHERE storyId = ?",
      ).run(
        record.title ?? null,
        record.description ?? null,
        record.poster === undefined ? null : JSON.stringify(record.poster),
        record.eventsSeen,
        storyId,
      );
      for (const [position, entry] of record.beats.entries()) {
        db.prepare(
          "INSERT INTO Beat (storyId, position, beatId, entry) VALUES (?, ?, ?, ?)",
        ).run(storyId, position, entry.id, JSON.stringify(entry));
      }
      for (const v of record.libraries) {
        db.prepare(
          "INSERT INTO Library (storyId, version, sources, compiled) VALUES (?, ?, ?, ?)",
        ).run(
          storyId,
          v.version,
          JSON.stringify(v.sources),
          JSON.stringify(v.compiled),
        );
      }
      for (const key of keysOf(record)) {
        db.prepare(
          "INSERT OR IGNORE INTO Asset (storyId, key) VALUES (?, ?)",
        ).run(storyId, key);
      }
      return;
    } finally {
      db.close();
    }
  }
  throw new Error(`no storage for ${storyId}`);
}

/**
 * Reads an isolate's heap again and again until `done`, keeping the
 * largest reading: the isolate `find` names, once it exists, since the
 * exporter's is made during the export.
 */
async function watch(
  find: () => Promise<Target | undefined>,
  done: () => boolean,
): Promise<{ peak: Usage | undefined; readings: number }> {
  let peak: Usage | undefined;
  let readings = 0;
  let target: Target | undefined;
  while (!done()) {
    target ??= await find();
    if (target === undefined) {
      continue;
    }
    const u = await usageOf(target).catch(() => undefined);
    if (u === undefined) {
      continue;
    }
    readings++;
    if (peak === undefined || u.used > peak.used) {
      peak = u;
    }
  }
  return { peak, readings };
}

function describe(p: Usage | undefined, readings: number): string {
  return p === undefined
    ? "not seen"
    : `at most ${mb(p.used)} MB heap seen (${mb(p.total)} MB committed, ${mb(p.backing)} MB buffers) in ${readings} readings`;
}

const { id, record } = await choose();
console.log(
  `${id}: "${record.title ?? "untitled"}", ${record.beats.length} beats`,
);
let child = await start();
try {
  const browser = new Browser((input, init) => fetch(input, init));
  const signIn = {
    browser,
    email: "ada@example.com",
    fetch: (input: string | URL, init?: RequestInit) => fetch(input, init),
  };
  const provider = new TestOAuthProvider(signIn);
  let { client } = await connectSignedIn(new URL("/", MCP), {
    ...signIn,
    provider,
    modern: true,
  });
  const made = (await client.callTool({ name: "scene_get" })) as {
    content: { text: string }[];
  };
  const storyId = /^session: ([\w-]+)$/m.exec(made.content[0]!.text)![1]!;
  await client.close();
  await stop(child);

  await writeRecord(storyId, record);
  const proxy = await getPlatformProxy<{ media: R2BucketLike }>({
    configPath: path.join(here, "wrangler.jsonc"),
    persist: { path: path.join(persist, "v3") },
  });
  for (const key of keysOf(record)) {
    const file = path.join(from, id, "assets", key);
    const bytes = await fs.readFile(file).catch(() => null);
    if (bytes !== null) {
      const type = await fs.readFile(`${file}.type`, "utf8");
      await proxy.env.media.put(`assets/${key}`, new Uint8Array(bytes), {
        httpMetadata: { contentType: type },
      });
    }
  }
  await proxy.dispose();

  child = await start();
  ({ client } = await connectSignedIn(new URL("/", MCP), {
    ...signIn,
    provider,
    modern: true,
  }));
  await client.close();
  const inspector = await findInspector("vizmode-mcp");
  if (inspector === undefined) {
    throw new Error("no inspector for vizmode-mcp");
  }
  const service = (await targets(inspector)).find(
    (t) => t.id === "core:user:vizmode-mcp",
  )!;
  // The viewer signs in, and loads the story's page and state, so that
  // the story's object is awake with its session open, as it is when a
  // person presses Download.
  const { signInThroughStandin } = await import("../../auth/test/browser.ts");
  await signInThroughStandin(browser, `${MCP}/s/${storyId}`, "ada@example.com");
  await (await browser.request(`${MCP}/api/sessions/${storyId}`)).json();
  const before = await heapOf(service);
  console.log(
    `before: ${mb(before.after.used)} MB heap after GC, ${mb(before.after.total)} MB committed, ${mb(before.after.backing)} MB buffers`,
  );
  for (const run of ["first export", "unchanged, served again"]) {
    let done = false;
    const peak = watch(
      () => Promise.resolve(service),
      () => done,
    );
    const exporterPeak = watch(
      async () =>
        (await targets(inspector)).find((t) =>
          t.id.startsWith("LOADER:exporter-"),
        ),
      () => done,
    );
    const t0 = performance.now();
    const res = await browser.request(
      `${MCP}/api/sessions/${storyId}/export.html`,
    );
    const page = Buffer.from(await res.arrayBuffer());
    const ms = performance.now() - t0;
    done = true;
    const p = await peak;
    const e = await exporterPeak;
    const after = await heapOf(service);
    console.log(
      `${run}: ${res.status}, ${mb(page.length)} MB page in ${Math.round(ms)} ms\n  the shared isolate: ${describe(p.peak, p.readings)}; ${mb(after.before.total)} MB committed after, ${mb(after.after.used)} MB after GC\n  the story's exporter isolate: ${describe(e.peak, e.readings)}`,
    );
  }
  for (const t of await targets(inspector)) {
    if (t.id.startsWith("LOADER:exporter-")) {
      const h = await heapOf(t);
      console.log(
        `exporter isolate: ${mb(h.after.used)} MB heap after GC, ${mb(h.after.backing)} MB buffers (HarfBuzz's memory and the fonts)`,
      );
    }
  }
} finally {
  await stop(child);
  await fs.rm(work, { recursive: true, force: true });
}

interface R2BucketLike {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
}
