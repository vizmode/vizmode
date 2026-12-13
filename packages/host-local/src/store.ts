/**
 * Sessions on disk, under ~/.vizmode/sessions/<id>/: the record as
 * session.json, assets beside it. Easy to inspect, replay and delete.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
  Draft,
  FeedbackEntry,
  FeedbackSink,
  PrefsStore,
  SessionRecord,
  SessionStore,
  ViewerEvent,
  ViewerPrefs,
} from "@vizmode/core";

export function sessionsDir(): string {
  return process.env.VIZMODE_HOME !== undefined
    ? path.join(process.env.VIZMODE_HOME, "sessions")
    : path.join(os.homedir(), ".vizmode", "sessions");
}

/**
 * Makes VizMode's home (~/.vizmode, or $VIZMODE_HOME) this user's
 * alone: it holds every story, its narration, the feedback Claude
 * filed and the server's log, which a computer's other users have no
 * business reading. One made before with the default umask, open to
 * every user, is narrowed too.
 */
export async function keepHomePrivate(
  home: string = path.dirname(sessionsDir()),
): Promise<void> {
  await fs.mkdir(home, { recursive: true, mode: 0o700 });
  await fs.chmod(home, 0o700);
}

/**
 * A new temporary folder for something made of a session, such as an
 * exported page, a video or a frame, named for the session so that
 * deleting it can find them (forgetSession). A session's name holds no
 * dot, so the dot ends it: "dev." is never "dev-2.".
 */
export function sessionTemp(session: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), `vizmode-${session}.`));
}

/**
 * Takes away what a deleted session left outside its folder: what was
 * made of it in temporary folders, and its name in the server's log,
 * where every request a viewer made of it is written. The log is
 * rewritten whole and renamed into place; a line appended meanwhile is
 * noticed, and the rewrite starts over.
 */
export async function forgetSession(
  session: string,
  home: string = path.dirname(sessionsDir()),
): Promise<void> {
  const temp = os.tmpdir();
  const prefix = `vizmode-${session}.`;
  for (const name of await fs.readdir(temp).catch(() => [] as string[])) {
    if (name.startsWith(prefix)) {
      await fs.rm(path.join(temp, name), { recursive: true, force: true });
    }
  }
  const log = path.join(home, "logs", "server.log");
  const named = new RegExp(`(?<![\\w-])${session}(?![\\w-])`, "g");
  while (true) {
    const text = await fs.readFile(log, "utf8").catch(() => null);
    if (text === null || text.search(named) === -1) {
      return;
    }
    const kept = `${log}.${process.pid}`;
    await fs.writeFile(kept, text.replace(named, "(deleted)"), {
      mode: 0o600,
    });
    const now = await fs.stat(log).catch(() => null);
    if (now?.size === Buffer.byteLength(text)) {
      await fs.rename(kept, log);
      return;
    }
    await fs.rm(kept, { force: true });
  }
}

/** The last pending event append, by session directory. */
const APPENDS = new Map<string, Promise<void>>();

/** The last pending save, by session directory, or by file for the viewer's prefs. */
const SAVES = new Map<string, Promise<void>>();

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

  /**
   * Writes the record whole, through a temporary file, so a reader never
   * sees half of one. Saves within a process take turns: two at once
   * shared the temporary file, and one's rename could take the other's
   * file away and fail. A commit's save and the save after its narration
   * do overlap, and the failure surfaced in the narration, unawaited.
   */
  save(record: SessionRecord): Promise<void> {
    const write = async () => {
      await fs.mkdir(this.dir, { recursive: true });
      const file = path.join(this.dir, "session.json");
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(record, null, 1));
      await fs.rename(tmp, file);
    };
    const next = (SAVES.get(this.dir) ?? Promise.resolve()).then(write, write);
    SAVES.set(this.dir, next);
    return next;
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

  /**
   * Events go to events.jsonl, one per line, so appends from several
   * processes do not collide. Appends in the order events arrive. Each append is two steps, so
   * without a queue a second event could overtake the first; the queue is
   * per session directory, since several stores may name one session.
   */
  appendEvent(event: ViewerEvent): Promise<void> {
    const line = `${JSON.stringify(event)}\n`;
    const write = async () => {
      await fs.mkdir(this.dir, { recursive: true });
      await fs.appendFile(path.join(this.dir, "events.jsonl"), line);
    };
    const next = (APPENDS.get(this.dir) ?? Promise.resolve()).then(
      write,
      write,
    );
    APPENDS.set(this.dir, next);
    return next;
  }

  async readEvents(): Promise<ViewerEvent[]> {
    let text: string;
    try {
      text = await fs.readFile(path.join(this.dir, "events.jsonl"), "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw err;
    }
    const out: ViewerEvent[] = [];
    for (const line of text.split("\n")) {
      if (line.trim() !== "") {
        try {
          out.push(JSON.parse(line) as ViewerEvent);
        } catch {
          // A line cut short by a crash is skipped.
        }
      }
    }
    return out;
  }

  async clearEvents(): Promise<void> {
    await fs.rm(path.join(this.dir, "events.jsonl"), { force: true });
  }

  /**
   * The story's drafts, in drafts.json beside its record, so a draft
   * outlives the server's restart: a conversation resumed after one
   * commits the draft it named. None when the file is missing.
   */
  async loadDrafts(): Promise<readonly Draft[]> {
    return (await this.#readJson<Draft[]>("drafts.json")) ?? [];
  }

  saveDrafts(drafts: readonly Draft[]): Promise<void> {
    return this.#writeJson("drafts.json", drafts);
  }

  /** What scene_new carried in and no beat has committed, in carried.json. */
  async loadCarried(): Promise<Record<string, string>> {
    return (await this.#readJson<Record<string, string>>("carried.json")) ?? {};
  }

  saveCarried(carried: Readonly<Record<string, string>>): Promise<void> {
    return this.#writeJson("carried.json", carried);
  }

  async #readJson<T>(name: string): Promise<T | undefined> {
    try {
      return JSON.parse(
        await fs.readFile(path.join(this.dir, name), "utf8"),
      ) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }
      throw err;
    }
  }

  /**
   * Writes a file of the session's whole, through a temporary file, in
   * turn with the record's saves (save).
   */
  #writeJson(name: string, value: unknown): Promise<void> {
    const write = async () => {
      await fs.mkdir(this.dir, { recursive: true });
      const file = path.join(this.dir, name);
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(value));
      await fs.rename(tmp, file);
    };
    const next = (SAVES.get(this.dir) ?? Promise.resolve()).then(write, write);
    SAVES.set(this.dir, next);
    return next;
  }

  /** Deletes the session and everything in it, as a fork that failed leaves it. */
  async remove(): Promise<void> {
    await Promise.allSettled([SAVES.get(this.dir), APPENDS.get(this.dir)]);
    await fs.rm(this.dir, { recursive: true, force: true });
  }

  #asset(key: string): string {
    if (!/^[\w./-]+$/.test(key) || key.includes("..")) {
      throw new Error(`bad asset key "${key}"`);
    }
    return path.join(this.dir, "assets", key);
  }
}

/**
 * Viewer settings in a file beside the sessions directory: one person's,
 * shared by every view and every server process on this machine.
 */
export class FilePrefs implements PrefsStore {
  readonly #file: string;

  constructor(root: string = sessionsDir()) {
    this.#file = path.join(root, "..", "prefs.json");
  }

  async load(): Promise<ViewerPrefs | null> {
    try {
      const raw = JSON.parse(
        await fs.readFile(this.#file, "utf8"),
      ) as Partial<ViewerPrefs>;
      return typeof raw.captionsOn === "boolean" &&
        typeof raw.muted === "boolean"
        ? { captionsOn: raw.captionsOn, muted: raw.muted }
        : null;
    } catch {
      // None saved yet, or unreadable: the viewer's own defaults stand.
      return null;
    }
  }

  /**
   * Written whole then renamed, so another process never reads half; and
   * in turn with this process's other saves of it, as a session's record
   * is (SessionStore.save): two at once shared the temporary file, and
   * one's rename took the other's away (ENOENT), as two views changing
   * captions together did in the narration e2e.
   */
  save(prefs: ViewerPrefs): Promise<void> {
    const write = async () => {
      await fs.mkdir(path.dirname(this.#file), { recursive: true });
      const tmp = `${this.#file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(prefs));
      await fs.rename(tmp, this.#file);
    };
    const next = (SAVES.get(this.#file) ?? Promise.resolve()).then(
      write,
      write,
    );
    SAVES.set(this.#file, next);
    return next;
  }
}

/**
 * Feedback from every session in one file beside the sessions, so it can
 * be read in one place (`vizmode feedback`). It stays on this computer.
 */
export class FileFeedback implements FeedbackSink {
  readonly #file: string;

  constructor(root: string = sessionsDir()) {
    this.#file = path.join(root, "..", "feedback.jsonl");
  }

  get file(): string {
    return this.#file;
  }

  async record(
    entry: FeedbackEntry,
  ): Promise<{ where: string; reachesDevelopers: boolean }> {
    await fs.mkdir(path.dirname(this.#file), { recursive: true });
    await fs.appendFile(this.#file, `${JSON.stringify(entry)}\n`);
    return { where: this.#file, reachesDevelopers: false };
  }

  async read(): Promise<FeedbackEntry[]> {
    try {
      const text = await fs.readFile(this.#file, "utf8");
      return text
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map((l) => JSON.parse(l) as FeedbackEntry);
    } catch {
      return [];
    }
  }
}
