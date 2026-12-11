/**
 * The stories on disk, read from copies: every session under
 * ~/.vizmode/sessions (or VIZMODE_HOME), its session.json and the data
 * its components import (core's data.ts) copied into a temporary home,
 * so nothing here can write to the real one. Narration and pictures
 * stay behind: the engines draw without them.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
  Host,
  LibraryVersion,
  Rasterizer,
  SessionRecord,
} from "@vizmode/core";
import { Session, dataKeys, servedFromStore } from "@vizmode/core";
import { localHost } from "@vizmode/host-local";
import type { Shaper } from "@vizmode/scene";
import { tempDir } from "../../host-local/test/temp.ts";

export interface Copies {
  /** The sessions directory of the temporary home. */
  readonly root: string;
  readonly ids: readonly string[];
  remove(): Promise<void>;
}

/** Copies every session's record into a temporary home. */
export async function copyStories(): Promise<Copies> {
  const from =
    process.env.VIZMODE_HOME === undefined
      ? path.join(os.homedir(), ".vizmode", "sessions")
      : path.join(process.env.VIZMODE_HOME, "sessions");
  const home = await tempDir("vizmode-parity-");
  const root = path.join(home, "sessions");
  const ids: string[] = [];
  for (const id of (await fs.readdir(from)).sort()) {
    const record = path.join(from, id, "session.json");
    try {
      await fs.access(record);
    } catch {
      continue;
    }
    await fs.mkdir(path.join(root, id), { recursive: true });
    await fs.copyFile(record, path.join(root, id, "session.json"));
    const libraries = (
      JSON.parse(await fs.readFile(record, "utf8")) as SessionRecord
    ).libraries;
    const keys = dataKeys(libraries);
    if (keys.length > 0) {
      await fs.mkdir(path.join(root, id, "assets"), { recursive: true });
    }
    for (const key of keys) {
      for (const file of [key, `${key}.type`]) {
        await fs
          .copyFile(
            path.join(from, id, "assets", file),
            path.join(root, id, "assets", file),
          )
          .catch(() => undefined);
      }
    }
    ids.push(id);
  }
  return {
    root,
    ids,
    remove: () => fs.rm(home, { recursive: true, force: true }),
  };
}

/**
 * A rasterizer that keeps the SVG it is given instead of drawing it,
 * so a session's pictures can be compared as the engine wrote them.
 */
export class SvgCapture implements Rasterizer {
  last = "";

  png(svg: string): Promise<Uint8Array> {
    this.last = svg;
    return Promise.resolve(new TextEncoder().encode(svg));
  }
}

/** A session opened from the copies, with no speech and no viewer. */
export async function openStory(
  copies: Copies,
  id: string,
  shaper: Shaper,
  overrides: Partial<Host> = {},
): Promise<Session> {
  const host: Host = {
    ...localHost({ session: id, shaper, root: copies.root, tts: null }),
    ...overrides,
  };
  return Session.open(id, host);
}

/**
 * A story's library versions as an engine runs them: its data the
 * modules that give its JSON (core's data.ts), read from the copies.
 */
export async function runnableVersions(
  copies: Copies,
  id: string,
  record: SessionRecord,
): Promise<LibraryVersion[]> {
  return servedFromStore(record.libraries, async (key) => {
    const file = path.join(copies.root, id, "assets", key);
    const bytes = await fs.readFile(file).catch(() => null);
    return bytes === null ? null : { bytes: new Uint8Array(bytes) };
  });
}

export async function readRecord(
  copies: Copies,
  id: string,
): Promise<SessionRecord> {
  return JSON.parse(
    await fs.readFile(path.join(copies.root, id, "session.json"), "utf8"),
  ) as SessionRecord;
}

/** The four heaviest stories, by the measurements PLAN.md names. */
export const HEAVY: Readonly<Record<string, string>> = {
  "20261205-180131-6152": "cell",
  "20261205-193755-69db": "6502",
  "20261205-202501-04ae": "paper crane",
  "20261205-195855-bd62": "sword slash",
};
