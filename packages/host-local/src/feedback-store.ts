/**
 * A local install's feedback, for triage (feedback-triage.ts): the
 * reports in ~/.vizmode/feedback.jsonl, and each report's records under
 * ~/.vizmode/feedback-triage/<state>/<id>.json, the layout the hosted
 * service keeps in its bucket.
 *
 * Reports filed before feedback.jsonl existed live only in their
 * session's events, and are read from there too. Clearing one deletes
 * its line from feedback.jsonl; the session's own history keeps its
 * event, as a hosted story keeps its own.
 */

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { FeedbackEntry } from "@vizmode/core";
import type { MarkedState, TriageStore } from "./feedback-triage.ts";
import { REPORT_ID } from "./feedback-triage.ts";
import { FileStore, sessionsDir } from "./store.ts";

/** A local report's id: when it was filed, then its message's hash. */
export function localReportId(entry: FeedbackEntry): string {
  const hash = createHash("sha256").update(entry.message).digest("hex");
  return `${entry.at}-${hash.slice(0, 8)}`;
}

export class FileTriage implements TriageStore {
  readonly #sessions: string;
  readonly #file: string;
  readonly #marks: string;

  constructor(sessions: string = sessionsDir()) {
    const home = path.join(sessions, "..");
    this.#sessions = sessions;
    this.#file = path.join(home, "feedback.jsonl");
    this.#marks = path.join(home, "feedback-triage");
  }

  get where(): string {
    return this.#marks;
  }

  async reportIds(): Promise<string[]> {
    return [...(await this.#all()).keys()];
  }

  async report(id: string): Promise<FeedbackEntry | null> {
    return (await this.#all()).get(id) ?? null;
  }

  /**
   * Rewrites feedback.jsonl without the report's line. A lock keeps two
   * clears from each writing back the line the other removed; a report
   * appended while the file is rewritten is noticed, and the rewrite
   * starts over.
   */
  async forget(id: string): Promise<void> {
    await this.#locked(async () => {
      while (true) {
        const text = await fs.readFile(this.#file, "utf8").catch(() => "");
        const lines = text.split("\n").filter((l) => l.trim() !== "");
        const kept = lines.filter(
          (l) => localReportId(JSON.parse(l) as FeedbackEntry) !== id,
        );
        if (kept.length === lines.length) {
          return;
        }
        const temp = `${this.#file}.${randomBytes(4).toString("hex")}`;
        await fs.writeFile(temp, kept.map((l) => `${l}\n`).join(""));
        const now = await fs.stat(this.#file).catch(() => null);
        if (now?.size === Buffer.byteLength(text)) {
          await fs.rename(temp, this.#file);
          return;
        }
        await fs.rm(temp, { force: true });
      }
    });
  }

  async markIds(state: MarkedState): Promise<string[]> {
    const names = await fs
      .readdir(path.join(this.#marks, state))
      .catch(() => [] as string[]);
    return names
      .filter((n) => n.endsWith(".json"))
      .map((n) => n.slice(0, -".json".length))
      .filter((id) => REPORT_ID.test(id));
  }

  async readMark(state: MarkedState, id: string): Promise<unknown> {
    try {
      return JSON.parse(await fs.readFile(this.#mark(state, id), "utf8"));
    } catch {
      return null;
    }
  }

  /**
   * Writes the record aside, then links it into place: a link fails if
   * the name is taken, so of two runs exactly one creates it, and no
   * reader sees it half written.
   */
  async mark(state: MarkedState, id: string, record: object): Promise<boolean> {
    const file = this.#mark(state, id);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${randomBytes(4).toString("hex")}`;
    await fs.writeFile(temp, `${JSON.stringify(record)}\n`);
    try {
      await fs.link(temp, file);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        return false;
      }
      throw err;
    } finally {
      await fs.rm(temp, { force: true });
    }
  }

  #mark(state: MarkedState, id: string): string {
    if (!REPORT_ID.test(id)) {
      throw new Error(`${JSON.stringify(id)} is not a report id`);
    }
    return path.join(this.#marks, state, `${id}.json`);
  }

  /**
   * Every report, by id: feedback.jsonl's, and those that only a
   * session's events hold, from before the file existed.
   */
  async #all(): Promise<Map<string, FeedbackEntry>> {
    const out = new Map<string, FeedbackEntry>();
    const text = await fs.readFile(this.#file, "utf8").catch(() => "");
    for (const line of text.split("\n")) {
      if (line.trim() !== "") {
        const entry = JSON.parse(line) as FeedbackEntry;
        out.set(localReportId(entry), entry);
      }
    }
    for (const [id, entry] of await (this.#events ??= this.#fromEvents())) {
      if (!out.has(id)) {
        out.set(id, entry);
      }
    }
    return out;
  }

  /** The reports in sessions' events, read once: they only grow. */
  #events: Promise<Map<string, FeedbackEntry>> | undefined;

  async #fromEvents(): Promise<Map<string, FeedbackEntry>> {
    const out = new Map<string, FeedbackEntry>();
    const ids = await fs.readdir(this.#sessions).catch(() => [] as string[]);
    for (const session of ids.filter((id) => /^[\w-]+$/.test(id))) {
      const events = await new FileStore(session, this.#sessions)
        .readEvents()
        .catch(() => []);
      for (const e of events) {
        if (e.kind === "feedback" && e.message !== undefined) {
          const entry = { session, beat: e.beat, message: e.message, at: e.at };
          out.set(localReportId(entry), entry);
        }
      }
    }
    return out;
  }

  /** Runs `step` holding feedback.jsonl's lock, a directory made once. */
  async #locked(step: () => Promise<void>): Promise<void> {
    const lock = `${this.#file}.lock`;
    for (let waited = 0; ; waited += 20) {
      try {
        await fs.mkdir(lock);
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
          throw err;
        }
        // A lock older than a rewrite could take was left by a crash.
        const since = await fs.stat(lock).catch(() => null);
        if (since !== null && Date.now() - since.mtimeMs > 30_000) {
          await fs.rm(lock, { recursive: true, force: true });
        } else if (waited > 30_000) {
          throw new Error(`${lock} is held; remove it if no clear is running`);
        }
        await new Promise((r) => setTimeout(r, 20));
      }
    }
    try {
      await step();
    } finally {
      await fs.rm(lock, { recursive: true, force: true });
    }
  }
}
