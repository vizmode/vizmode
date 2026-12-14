/**
 * Stories narrated from a recording, for the integration tests that
 * need voiced stories: the steps are first played through a local
 * session whose voice is a tone, in the default voice as the hosted
 * service tells it, and the audio and timing it made are put in the hosted
 * service's bucket. The hosted service then finds every line spoken
 * already and asks its voice for none, which the network guard would
 * refuse and log.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../../host-local/src/fonts.ts";
import { localHost } from "../../host-local/src/host.ts";
import { FileStore } from "../../host-local/src/store.ts";
import type { Stack } from "./stack.ts";
import type { person } from "./stack.ts";
import { MCP, call, sessionOf } from "./stack.ts";
import { tempDir } from "../../host-local/test/temp.ts";

/**
 * Speech that says each line as a quiet tone, a tenth of a second a
 * character. Its audio is cached under the story's voice, the default
 * here as on the hosted service, so the service finds every line.
 */
export const TONE: TTSProvider = {
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: tone(chars.length / 10),
      type: "audio/wav",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  },
};

function tone(seconds: number): Uint8Array {
  const rate = 8000;
  const n = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + 2 * n);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + 2 * n, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(2 * rate, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(
      Math.round(800 * Math.sin((2 * Math.PI * 220 * i) / rate)),
      44 + 2 * i,
    );
  }
  return new Uint8Array(out);
}

export interface Recorded {
  readonly type: string;
  readonly bytes: Uint8Array;
}

/**
 * Plays the steps through a local session with the tone for a voice,
 * and returns every narration asset it made, by key: the audio and the
 * timing the session caches beside it.
 */
export async function recordNarration(
  steps: readonly Record<string, unknown>[],
): Promise<Map<string, Recorded>> {
  const root = await tempDir("vizmode-exports-");
  try {
    await recordSession(steps, root, "recorded");
    const store = new FileStore("recorded", root);
    const out = new Map<string, Recorded>();
    const dir = path.join(root, "recorded", "assets", "audio");
    for (const file of await fs.readdir(dir)) {
      if (file.endsWith(".type")) {
        continue;
      }
      const key = `audio/${file}`;
      const asset = await store.getAsset(key);
      assert.ok(asset !== null, key);
      out.set(key, asset);
    }
    return out;
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

/**
 * Plays the steps into a local session `name` under `root`, with the
 * tone for a voice, and keeps it there, every line voiced, as a story
 * made on the maintainer's computer is.
 */
export async function recordSession(
  steps: readonly Record<string, unknown>[],
  root: string,
  name: string,
): Promise<void> {
  const host = localHost({
    session: name,
    shaper: await loadShaper(),
    root,
    tts: TONE,
  });
  const session = await Session.open(name, host);
  for (const step of steps) {
    const r = await session.submit(step);
    assert.ok(r.ok, JSON.stringify(r));
  }
  await Promise.all(session.record.beats.map((b) => session.speech(b.id)));
  // Saved once more, after any save the narration queued, so the file
  // holds every line's voice.
  await new FileStore(name, root).save(session.record);
}

/** The bucket binding as the harness hands it to Node. */
interface Bucket {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
}

/** Puts the recorded narration where the hosted service keeps assets. */
export async function seed(
  s: Stack,
  recorded: Map<string, Recorded>,
): Promise<void> {
  const env = await s.server
    .getWorker<{ media: Bucket }>("vizmode-mcp")
    .getEnv();
  for (const [key, asset] of recorded) {
    await env.media.put(`assets/${key}`, asset.bytes, {
      httpMetadata: { contentType: asset.type },
    });
  }
}

/** Commits steps through MCP, naming the explainer once it has one. */
export async function replay(
  client: Parameters<typeof call>[0],
  steps: readonly Record<string, unknown>[],
): Promise<string> {
  let id: string | undefined;
  for (const step of steps) {
    const r = await call(client, "scene_beat", {
      ...step,
      ...(id === undefined ? {} : { session: id }),
    });
    assert.equal(r.isError, false, r.text);
    id = sessionOf(r.text);
  }
  return id!;
}

export interface ViewerState {
  readonly id: string;
  readonly beats: {
    readonly id: string;
    readonly lines: { readonly audio?: string }[];
  }[];
  readonly libraries: unknown[];
  readonly title?: string;
  readonly description?: string;
  readonly poster?: unknown;
  readonly video?: boolean;
}

export async function stateOf(
  browser: Awaited<ReturnType<typeof person>>["browser"],
  id: string,
): Promise<ViewerState> {
  const r = await browser.request(`${MCP}/api/sessions/${id}`);
  assert.equal(r.status, 200);
  return (await r.json()) as ViewerState;
}

/** Waits until every line of the story has its narration. */
export async function narrated(
  browser: Awaited<ReturnType<typeof person>>["browser"],
  id: string,
): Promise<ViewerState> {
  let state = await stateOf(browser, id);
  for (
    let i = 0;
    i < 100 &&
    state.beats.some((b) => b.lines.some((l) => l.audio === undefined));
    i++
  ) {
    await new Promise((r) => setTimeout(r, 50));
    state = await stateOf(browser, id);
  }
  assert.ok(
    state.beats.every((b) => b.lines.every((l) => l.audio !== undefined)),
    "every line narrated, from the recording",
  );
  return state;
}

/** A Durable Object's rows, read in place, as the harness lets a test. */
/**
 * A Durable Object's own tables, for a test that its storage is gone:
 * never the runtime's (`_cf_…`), nor the one miniflare writes into
 * every named object it constructs (`__miniflare_do_name`), which
 * rowsOf's own look makes again.
 */
export const OWN_TABLES =
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE '\\_\\_miniflare\\_%' ESCAPE '\\'";

export async function rowsOf(
  s: Stack,
  binding: string,
  name: string,
  query: string,
): Promise<Record<string, unknown>[]> {
  const storage = await s.server
    .getWorker("vizmode-mcp")
    .getDurableObjectStorage(binding, { name });
  return (await storage.exec(query)) as Record<string, unknown>[];
}
