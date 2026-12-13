/**
 * The person's series on this computer: one file, series.json, beside
 * the sessions directory (as prefs.json and feedback.jsonl are), so
 * `VIZMODE_HOME` moves it with them. It keeps the hosted service's
 * model (core's series.ts): a series is a title, a description and its
 * stories in order, by session name; a story is in one series at most;
 * and who set each title, description and place is kept, so what the
 * person chose stays theirs.
 *
 * Several server processes share it (each conversation has its own), so
 * every change is a read, a change and a whole write under a lock (a
 * directory beside it, made only by one at a time), and a reader never
 * sees half a file. A session deleted from disk leaves its series as
 * it is read, and the next change writes it out.
 */

import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  SeriesBy,
  SeriesEpisode,
  SeriesHeld,
  SeriesInfo,
  SeriesKeeper,
  SeriesPlace,
  SeriesStep,
} from "@vizmode/core";
import { SERIES_LIMIT, SERIES_STORY_LIMIT, openingOf } from "@vizmode/core";
import { FileStore, sessionsDir } from "./store.ts";

/** A series as the file keeps it. */
interface Kept {
  readonly id: string;
  title: string;
  description: string | null;
  titleBy: SeriesBy;
  descriptionBy: SeriesBy | null;
  readonly createdAt: string;
  updatedAt: string;
  stories: { readonly session: string; readonly placedBy: SeriesBy }[];
}

interface Book {
  readonly series: Kept[];
}

/** How long a lock may be held before it is taken as left by a crash. */
const STALE_MS = 10_000;

/** How long a change waits for the lock before it gives up. */
const WAIT_MS = 5_000;

/** A new series' id: 128 random bits, base64url, as a hosted page's is. */
function newSeriesId(): string {
  return randomBytes(16).toString("base64url");
}

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function done<T>(value: T): SeriesStep<T> {
  return { ok: true, value };
}

function refused<T>(problem: string): SeriesStep<T> {
  return { ok: false, problem };
}

export class FileSeries implements SeriesKeeper {
  readonly #root: string;
  readonly #file: string;
  readonly #lock: string;

  constructor(root: string = sessionsDir()) {
    this.#root = root;
    this.#file = path.join(root, "..", "series.json");
    this.#lock = `${this.#file}.lock`;
  }

  get file(): string {
    return this.#file;
  }

  async list(): Promise<readonly SeriesInfo[]> {
    const book = await this.#read();
    return [...book.series]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => this.#info(s));
  }

  async find(name: string): Promise<SeriesHeld | null> {
    const book = await this.#read();
    const s =
      book.series.find((k) => k.id === name.trim()) ??
      book.series.find((k) => same(k.title, name));
    return s === undefined ? null : this.#held(s);
  }

  async of(story: string): Promise<SeriesPlace | null> {
    const book = await this.#read();
    for (const s of book.series) {
      const at = s.stories.findIndex((e) => e.session === story);
      if (at >= 0) {
        return {
          series: this.#info(s),
          position: at + 1,
          placedBy: s.stories[at]!.placedBy,
        };
      }
    }
    return null;
  }

  create(
    title: string,
    description: string | null,
  ): Promise<SeriesStep<SeriesInfo>> {
    return this.#change((book) => {
      const t = title.trim();
      if (book.series.some((s) => same(s.title, t))) {
        return refused(`the user has a series called "${t}" already`);
      }
      if (book.series.length >= SERIES_LIMIT) {
        return refused(
          `the user has ${book.series.length} series, the most one person keeps`,
        );
      }
      const now = new Date().toISOString();
      const d = description?.trim() ?? "";
      const made: Kept = {
        id: newSeriesId(),
        title: t,
        description: d === "" ? null : d,
        titleBy: "model",
        descriptionBy: d === "" ? null : "model",
        createdAt: now,
        updatedAt: now,
        stories: [],
      };
      book.series.push(made);
      return done(this.#info(made));
    });
  }

  describe(
    id: string,
    change: { readonly title?: string; readonly description?: string | null },
  ): Promise<SeriesStep<SeriesInfo>> {
    return this.#change((book) => {
      const s = book.series.find((k) => k.id === id);
      if (s === undefined) {
        return refused("the user has no such series");
      }
      // The person's words stay theirs, whatever the model asks.
      const title = change.title?.trim();
      if (title !== undefined && s.titleBy !== "person" && title !== s.title) {
        if (book.series.some((k) => k.id !== id && same(k.title, title))) {
          return refused(`the user has a series called "${title}" already`);
        }
        s.title = title;
        s.titleBy = "model";
      }
      if (change.description !== undefined && s.descriptionBy !== "person") {
        const d = change.description?.trim() ?? "";
        s.description = d === "" ? null : d;
        s.descriptionBy = d === "" ? null : "model";
      }
      s.updatedAt = new Date().toISOString();
      return done(this.#info(s));
    });
  }

  order(id: string, stories: readonly string[]): Promise<SeriesStep<null>> {
    return this.#change((book) => {
      const s = book.series.find((k) => k.id === id);
      if (s === undefined) {
        return refused("the user has no such series");
      }
      const by = new Map(s.stories.map((e) => [e.session, e.placedBy]));
      if (
        stories.length !== by.size ||
        new Set(stories).size !== stories.length ||
        !stories.every((st) => by.has(st))
      ) {
        return refused(
          `give every story of "${s.title}" by its session name, each once: ${s.stories.map((e) => e.session).join(", ")}`,
        );
      }
      s.stories = stories.map((session) => ({
        session,
        placedBy: by.get(session)!,
      }));
      s.updatedAt = new Date().toISOString();
      return done(null);
    });
  }

  place(story: string, id: string | null): Promise<SeriesStep<null>> {
    return this.#change((book) => {
      const into = id === null ? null : book.series.find((k) => k.id === id);
      if (into === undefined) {
        return refused("the user has no such series");
      }
      if (into?.stories.some((e) => e.session === story) === true) {
        return done(null);
      }
      if (into !== null && into.stories.length >= SERIES_STORY_LIMIT) {
        return refused(
          `"${into.title}" holds ${into.stories.length} stories, the most a series holds`,
        );
      }
      const now = new Date().toISOString();
      for (const s of book.series) {
        const kept = s.stories.filter((e) => e.session !== story);
        if (kept.length !== s.stories.length) {
          s.stories = kept;
          s.updatedAt = now;
        }
      }
      if (into !== null) {
        into.stories.push({ session: story, placedBy: "model" });
        into.updatedAt = now;
      }
      return done(null);
    });
  }

  remove(id: string): Promise<SeriesStep<null>> {
    return this.#change((book) => {
      const at = book.series.findIndex((k) => k.id === id);
      if (at < 0) {
        return refused("the user has no such series");
      }
      book.series.splice(at, 1);
      return done(null);
    });
  }

  /**
   * Takes a session out of its series as it is deleted, the rest
   * closing up; the series stays, as on the hosted service.
   */
  async forget(story: string): Promise<void> {
    await this.#change((book) => {
      for (const s of book.series) {
        s.stories = s.stories.filter((e) => e.session !== story);
      }
      return done(null);
    });
  }

  #info(s: Kept): SeriesInfo {
    return {
      id: s.id,
      title: s.title,
      description: s.description,
      titleBy: s.titleBy,
      descriptionBy: s.descriptionBy,
      reach: "private",
      count: s.stories.length,
    };
  }

  async #held(s: Kept): Promise<SeriesHeld> {
    const stories = await Promise.all(
      s.stories.map(async (e): Promise<SeriesEpisode> => {
        const record = await new FileStore(e.session, this.#root)
          .load()
          .catch(() => null);
        const opening = record === null ? "" : openingOf(record.beats);
        return {
          session: e.session,
          title: record?.title ?? (opening === "" ? null : opening),
          placedBy: e.placedBy,
        };
      }),
    );
    return { ...this.#info(s), stories };
  }

  /** The file as it stands, without sessions no longer on disk. */
  async #read(): Promise<Book> {
    let book: Book;
    try {
      book = JSON.parse(await fs.readFile(this.#file, "utf8")) as Book;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return { series: [] };
      }
      throw new Error(
        `the user's series in ${this.#file} could not be read: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    const series = Array.isArray(book.series) ? book.series : [];
    for (const s of series) {
      s.stories = (
        await Promise.all(
          s.stories.map(async (e) =>
            (await this.#exists(e.session)) ? [e] : [],
          ),
        )
      ).flat();
    }
    return { series };
  }

  async #exists(session: string): Promise<boolean> {
    if (!/^[\w-]+$/.test(session)) {
      return false;
    }
    try {
      await fs.access(path.join(this.#root, session, "session.json"));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Reads the file, changes it and writes it whole, under the lock, so
   * two processes' changes never cross. Written through a temporary
   * file, so a reader never sees half of it. A change refused writes
   * nothing.
   */
  async #change<T>(
    change: (book: Book) => SeriesStep<T>,
  ): Promise<SeriesStep<T>> {
    await this.#acquire();
    try {
      const book = await this.#read();
      const step = change(book);
      if (step.ok) {
        await fs.mkdir(path.dirname(this.#file), { recursive: true });
        const tmp = `${this.#file}.${process.pid}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(book, null, 1));
        await fs.rename(tmp, this.#file);
      }
      return step;
    } finally {
      await fs.rm(this.#lock, { recursive: true, force: true });
    }
  }

  async #acquire(): Promise<void> {
    await fs.mkdir(path.dirname(this.#lock), { recursive: true });
    const until = Date.now() + WAIT_MS;
    while (true) {
      try {
        await fs.mkdir(this.#lock);
        return;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
          throw err;
        }
      }
      const held = await fs.stat(this.#lock).catch(() => null);
      if (held !== null && Date.now() - held.mtimeMs > STALE_MS) {
        await fs.rm(this.#lock, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > until) {
        throw new Error(
          `the user's series are being changed by another VizMode process (${this.#lock}); try again`,
        );
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}
