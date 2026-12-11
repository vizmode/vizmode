/**
 * Every story on disk, exported by the hosted service and by the local
 * server, which must make the same page byte for byte.
 *
 * Each session is copied (its record and its assets) into a temporary
 * home; ~/.vizmode is never written. The hosted stack runs in workerd
 * under wrangler's test harness, with the network guard on and speech
 * off. For each story the script makes an explainer, writes the copied
 * record into its storage as the service keeps it, puts its narration
 * and pictures in the bucket, and downloads its page as its viewer
 * would. The local page comes from host-local's exportPage over the
 * copy. What an export costs in memory is export-memory.ts's to measure,
 * since the harness runs workerd with no inspector.
 *
 * Needs `pnpm build`. Then:
 *   node scripts/exports.ts [--only <session>] [--json out.json] [--out <dir>]
 *
 * `--out` keeps each hosted page and the poster the service drew.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import type { SessionRecord } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { FileStore, loadShaper, localHost } from "@vizmode/host-local";
import { exportPage } from "../../host-local/src/export.ts";
import type { Stack } from "../test/stack.ts";
import {
  MCP,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "../test/stack.ts";
import { mb } from "./inspect.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const { values } = parseArgs({
  options: {
    only: { type: "string" },
    json: { type: "string" },
    out: { type: "string" },
  },
});

interface Result {
  readonly session: string;
  readonly title: string | null;
  readonly beats: number;
  readonly bytes: number;
  readonly same: boolean;
  readonly ms: number;
}

const from =
  process.env["VIZMODE_HOME"] === undefined
    ? path.join(os.homedir(), ".vizmode", "sessions")
    : path.join(process.env["VIZMODE_HOME"], "sessions");
const home = await tempDir("vizmode-exports-");
const root = path.join(home, "sessions");

/** Copies a session, record and assets, into the temporary home. */
async function copySession(id: string): Promise<SessionRecord | null> {
  const record = path.join(from, id, "session.json");
  try {
    await fs.access(record);
  } catch {
    return null;
  }
  await fs.mkdir(path.join(root, id), { recursive: true });
  await fs.copyFile(record, path.join(root, id, "session.json"));
  await fs
    .cp(path.join(from, id, "assets"), path.join(root, id, "assets"), {
      recursive: true,
    })
    .catch(() => undefined);
  return JSON.parse(
    await fs.readFile(path.join(root, id, "session.json"), "utf8"),
  ) as SessionRecord;
}

/** Every asset key the record names, which the page may carry. */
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
  for (const i of Object.values(record.images ?? {})) {
    keys.add(i.key);
  }
  return keys;
}

interface Sql {
  exec(query: string, ...bindings: unknown[]): Promise<unknown>;
}

/** Writes a record into an explainer's storage, as story-sql.ts keeps it. */
async function writeRecord(
  sql: Sql,
  storyId: string,
  record: SessionRecord,
): Promise<void> {
  await sql.exec(
    "UPDATE Story SET title = ?, description = ?, poster = ?, " +
      "eventsSeen = ?, replies = ?, everCommitted = 1 WHERE storyId = ?",
    record.title ?? null,
    record.description ?? null,
    record.poster === undefined ? null : JSON.stringify(record.poster),
    record.eventsSeen,
    record.replies === undefined ? null : JSON.stringify(record.replies),
    storyId,
  );
  for (const [position, entry] of record.beats.entries()) {
    await sql.exec(
      "INSERT INTO Beat (storyId, position, beatId, entry) VALUES (?, ?, ?, ?)",
      storyId,
      position,
      entry.id,
      JSON.stringify(entry),
    );
  }
  for (const v of record.libraries) {
    await sql.exec(
      "INSERT INTO Library (storyId, version, sources, compiled) VALUES (?, ?, ?, ?)",
      storyId,
      v.version,
      JSON.stringify(v.sources),
      JSON.stringify(v.compiled),
    );
  }
  for (const [position, e] of (record.edits ?? []).entries()) {
    await sql.exec(
      "INSERT INTO Edit (storyId, position, beatId, kind, at) VALUES (?, ?, ?, ?, ?)",
      storyId,
      position,
      e.beat,
      e.kind,
      e.at,
    );
  }
  for (const [name, entry] of Object.entries(record.images ?? {})) {
    await sql.exec(
      "INSERT INTO Image (storyId, name, entry) VALUES (?, ?, ?)",
      storyId,
      name,
      JSON.stringify(entry),
    );
  }
  for (const key of keysOf(record)) {
    await sql.exec(
      "INSERT OR IGNORE INTO Asset (storyId, key) VALUES (?, ?)",
      storyId,
      key,
    );
  }
}

interface Bucket {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
}

const ids = (await fs.readdir(from))
  .filter((id) => values.only === undefined || id === values.only)
  .sort();
const shaper = await loadShaper();
const s: Stack = await stack();
const results: Result[] = [];
try {
  const env = await s.server
    .getWorker<{ media: Bucket }>("vizmode-mcp")
    .getEnv();
  const ada = await person(s, "ada@example.com", true);
  let signedIn = false;
  for (const id of ids) {
    const record = await copySession(id);
    if (record === null || record.beats.length === 0) {
      continue;
    }
    const store = new FileStore(id, root);
    for (const key of keysOf(record)) {
      for (const k of [key, `${key}.json`]) {
        const asset = await store.getAsset(k);
        if (asset !== null) {
          await env.media.put(`assets/${k}`, asset.bytes, {
            httpMetadata: { contentType: asset.type },
          });
        }
      }
    }
    const storyId = sessionOf((await call(ada.client, "scene_get")).text);
    const storage = await s.server
      .getWorker("vizmode-mcp")
      .getDurableObjectStorage("StoryDomain", { name: storyId });
    await writeRecord(storage, storyId, record);
    await s.server.getWorker("vizmode-mcp").evictDurableObject("StoryDomain", {
      name: storyId,
    });
    if (!signedIn) {
      await viewPage(ada.browser, `/s/${storyId}`);
      signedIn = true;
    }
    const t0 = performance.now();
    const res = await ada.browser.request(
      `${MCP}/api/sessions/${storyId}/export.html`,
    );
    const hosted = Buffer.from(await res.arrayBuffer());
    const ms = performance.now() - t0;
    if (res.status !== 200) {
      throw new Error(`${id}: ${res.status} ${hosted.toString()}`);
    }
    const local = await exportPage(
      await Session.open(
        id,
        localHost({ session: id, shaper, root, tts: null }),
      ),
    );
    const same = hosted.equals(Buffer.from(local.html, "utf8"));
    if (values.out !== undefined) {
      await fs.mkdir(values.out, { recursive: true });
      await fs.writeFile(path.join(values.out, `${id}.html`), hosted);
      const poster = await ada.browser.request(
        `${MCP}/api/sessions/${storyId}/poster.png`,
      );
      if (poster.status !== 200) {
        throw new Error(`${id}: no poster, ${poster.status}`);
      }
      await fs.writeFile(
        path.join(values.out, `${id}.poster.png`),
        Buffer.from(await poster.arrayBuffer()),
      );
    }
    const r: Result = {
      session: id,
      title: record.title ?? null,
      beats: record.beats.length,
      bytes: hosted.length,
      same,
      ms: Math.round(ms),
    };
    results.push(r);
    console.log(
      `${id}  ${String(r.beats).padStart(2)} beats  ${mb(r.bytes).padStart(5)} MB page  ${same ? "same" : "DIFFERENT"}  ${String(r.ms).padStart(5)} ms`,
    );
  }
  await ada.client.close();
  const guard = refused(s.server);
  if (guard.length > 0) {
    throw new Error(`reached for the network: ${guard.join("\n")}`);
  }
} finally {
  await s.server.close();
  await fs.rm(home, { recursive: true, force: true });
}

const different = results.filter((r) => !r.same);
const largest = results.toSorted((a, b) => b.bytes - a.bytes)[0];
console.log(
  `\n${results.length} stories, ${results.length - different.length} the same byte for byte${different.length === 0 ? "" : `; different: ${different.map((r) => r.session).join(", ")}`}`,
);
if (largest !== undefined) {
  console.log(
    `largest page: ${largest.session} (${largest.title ?? "untitled"}), ${mb(largest.bytes)} MB`,
  );
}
if (values.json !== undefined) {
  await fs.writeFile(values.json, JSON.stringify(results, null, 2));
}
process.exitCode = different.length === 0 ? 0 : 1;
