/**
 * Sessions on disk, under ~/.vizmode/sessions/<id>/: the record as
 * session.json, assets beside it. Easy to inspect, replay and delete.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { SessionRecord, SessionStore } from "@vizmode/core";

export function sessionsDir(): string {
  return process.env.VIZMODE_HOME !== undefined
    ? path.join(process.env.VIZMODE_HOME, "sessions")
    : path.join(os.homedir(), ".vizmode", "sessions");
}

export class FileStore implements SessionStore {
  readonly dir: string;

  constructor(id: string, root: string = sessionsDir()) {
    if (!/^[\w-]+$/.test(id)) {
      throw new Error(
        `"${id}" is not a usable session id; use letters, digits, _ and -`,
      );
    }
    this.dir = path.join(root, id);
  }

  async load(): Promise<SessionRecord | null> {
    try {
      return JSON.parse(
        await fs.readFile(path.join(this.dir, "session.json"), "utf8"),
      ) as SessionRecord;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async save(record: SessionRecord): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, "session.json");
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(record, null, 1));
    await fs.rename(tmp, file);
  }

  async putAsset(key: string, bytes: Uint8Array, type: string): Promise<void> {
    const file = this.#asset(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes);
    await fs.writeFile(`${file}.type`, type);
  }

  async getAsset(
    key: string,
  ): Promise<{ bytes: Uint8Array; type: string } | null> {
    const file = this.#asset(key);
    try {
      const [bytes, type] = await Promise.all([
        fs.readFile(file),
        fs.readFile(`${file}.type`, "utf8"),
      ]);
      return { bytes: new Uint8Array(bytes), type };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  #asset(key: string): string {
    if (!/^[\w./-]+$/.test(key) || key.includes("..")) {
      throw new Error(`bad asset key "${key}"`);
    }
    return path.join(this.dir, "assets", key);
  }
}
