/**
 * A session: the beat log, the library versions it was written against,
 * params, and what viewers did. The scene is never stored, because it
 * is the fold of the log.
 */

import type { Beat, Folded, Frame, Library, Scene } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  Player,
  timingFromAlignment,
  STANDARD_COMPONENTS,
  evaluateScene,
  foldBeat,
  frameToSvg,
} from "@vizmode/scene";
import { checkBeatShape } from "./beat-shape.ts";
import type { TurnTimes } from "./order.ts";
import type { Alignment, Host } from "./host.ts";
import { snapshot } from "./snapshot.ts";
import { compileLibrary } from "./library.ts";
import { settle, validateStates } from "./validate.ts";

/** One narration line of a committed beat, and its audio once spoken. */
export interface LineEntry {
  readonly id: string;
  readonly text: string;
  /** Asset key of the line's audio, once speech has been generated. */
  audio?: string;
  alignment?: Alignment;
}

export interface BeatEntry {
  /** `b1`, `b2`, … in commit order. */
  readonly id: string;
  readonly beat: Beat;
  /** The library version the beat was validated against. */
  readonly library: number;
  /** The name of the scene the beat ends in. */
  readonly scene: string;
  readonly committed: string;
  readonly lines: LineEntry[];
}

/**
 * An immutable library version: every session component's source and
 * compiled code.
 */
export interface LibraryVersion {
  readonly version: number;
  readonly sources: Readonly<Record<string, string>>;
  readonly compiled: Readonly<Record<string, string>>;
}

/** Something a viewer did, reported to Claude at its next turn. */
export interface ViewerEvent {
  readonly kind:
    | "param"
    | "click"
    | "play"
    | "ended"
    | "open"
    | "feedback"
    | "pause"
    | "seek"
    | "replay"
    | "error";
  /** The beat the viewer was showing. */
  readonly beat: string;
  readonly at: string;
  readonly param?: string;
  readonly value?: number | boolean;
  readonly node?: string;
  readonly message?: string;
}

export interface SessionRecord {
  readonly id: string;
  readonly created: string;
  beats: BeatEntry[];
  libraries: LibraryVersion[];
  /** How many events of the session's event log Claude has already been shown. */
  eventsSeen: number;
}

/** When each beat last started and finished playing in any view. */
export function playbackTimes(
  events: readonly ViewerEvent[],
): Record<string, TurnTimes> {
  const out: Record<string, TurnTimes> = {};
  for (const e of events) {
    const key =
      e.kind === "play"
        ? "played"
        : e.kind === "ended"
          ? "ended"
          : e.kind === "open"
            ? "opened"
            : null;
    if (key !== null) {
      out[e.beat] = { ...out[e.beat], [key]: e.at };
    }
  }
  return out;
}

/**
 * Beats a viewer has played, so a reload never plays their narration
 * again by itself.
 */
export function playedBeats(events: readonly ViewerEvent[]): string[] {
  return [
    ...new Set(events.filter((e) => e.kind === "play").map((e) => e.beat)),
  ];
}

/** What the core sends to viewers. */
export type ViewerMessage =
  | {
      readonly type: "beat";
      readonly entry: BeatEntry;
      readonly library: LibraryVersion;
    }
  | {
      readonly type: "line";
      readonly beat: string;
      readonly line: string;
      readonly audio: string;
      readonly alignment: Alignment;
    }
  | { readonly type: "reset" };

export type CheckResult =
  | {
      readonly ok: true;
      readonly warnings: readonly string[];
      readonly png: Uint8Array;
    }
  | {
      readonly ok: false;
      readonly errors: readonly string[];
      readonly warnings: readonly string[];
    };

export type SubmitResult =
  | {
      readonly ok: true;
      readonly beat: string;
      readonly warnings: readonly string[];
      readonly snapshot: string;
    }
  | {
      readonly ok: false;
      readonly errors: readonly string[];
      readonly warnings: readonly string[];
    };

export class Session {
  readonly host: Host;
  readonly record: SessionRecord;
  readonly #libraries = new Map<number, Library>();
  readonly #speech = new Map<string, Promise<void>>();
  #queue: Promise<unknown> = Promise.resolve();

  private constructor(host: Host, record: SessionRecord) {
    this.host = host;
    this.record = record;
  }

  static async open(id: string, host: Host): Promise<Session> {
    const record = (await host.store.load()) ?? {
      id,
      created: new Date().toISOString(),
      beats: [],
      libraries: [],
      eventsSeen: 0,
    };
    return new Session(host, record);
  }

  /** The library version the next beat builds on; 0 before any component. */
  get libraryVersion(): number {
    return this.record.libraries.length;
  }

  /** The scene after every committed beat. */
  scene(upTo?: string): Scene {
    let scene = EMPTY_SCENE;
    for (const entry of this.record.beats) {
      scene = foldBeat(scene, entry.beat).end;
      if (entry.id === upTo) {
        break;
      }
    }
    return scene;
  }

  /** Standard components plus a library version's own. */
  library(version: number = this.libraryVersion): Library {
    let lib = this.#libraries.get(version);
    if (lib === undefined) {
      const v = this.record.libraries[version - 1];
      const own =
        v === undefined
          ? new Map()
          : this.host.loader.load(new Map(Object.entries(v.compiled)));
      lib = new Map([...STANDARD_COMPONENTS, ...own]);
      this.#libraries.set(version, lib);
    }
    return lib;
  }

  /** Validates a beat and commits it, or returns every error found. */
  submit(input: unknown): Promise<SubmitResult> {
    const run = this.#queue.then(async (): Promise<SubmitResult> => {
      try {
        return await this.#submit(input);
      } catch (err) {
        // Whatever a beat contains, the answer is a verdict, never a crash.
        return { ok: false, errors: [internalError(err)], warnings: [] };
      }
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /**
   * Validates a beat without committing it: the same checks as submit,
   * plus a picture of where it would end. Nothing is stored or shown.
   */
  check(
    input: unknown,
    options: { width?: number } = {},
  ): Promise<CheckResult> {
    const run = this.#queue.then(async (): Promise<CheckResult> => {
      try {
        const v = await this.#validate(input);
        if (!v.ok) {
          return v;
        }
        // Its clocks read as at the beat's end, on estimated timing.
        const player = this.player();
        player.push({ id: "check", beat: v.beat, library: v.library });
        const last = player.length - 1;
        const frame = await settle(
          v.folded.end,
          v.library,
          this.host.shaper,
          player.clocks(last, player.schedule(last).duration),
        );
        const png = await this.host.rasterizer.png(
          frameToSvg(frame, { width: options.width ?? 1280 }),
        );
        return { ok: true, warnings: v.warnings, png };
      } catch (err) {
        return { ok: false, errors: [internalError(err)], warnings: [] };
      }
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  async #validate(input: unknown): Promise<
    | {
        ok: true;
        beat: Beat;
        folded: Folded;
        library: Library;
        version: LibraryVersion | undefined;
        warnings: string[];
      }
    | { ok: false; errors: string[]; warnings: string[] }
  > {
    const shape = checkBeatShape(input);
    if ("errors" in shape) {
      return { ok: false, errors: shape.errors, warnings: [] };
    }
    const beat = shape.beat;
    const previous = this.record.libraries.at(-1);
    let version = previous;
    let library = this.library();
    if (beat.library !== undefined && Object.keys(beat.library).length > 0) {
      const compiled = await compileLibrary(beat.library, previous, this.host);
      if ("errors" in compiled) {
        return { ok: false, errors: compiled.errors, warnings: [] };
      }
      version = { version: this.libraryVersion + 1, ...compiled.version };
      library = compiled.library;
    }
    const folded = foldBeat(this.scene(), beat);
    const errors = folded.issues.map((i) => i.message);
    const checked = await validateStates(folded, library, this.host.shaper);
    errors.push(...checked.errors);
    if (errors.length > 0) {
      return { ok: false, errors, warnings: checked.warnings };
    }
    return {
      ok: true,
      beat,
      folded,
      library,
      version,
      warnings: checked.warnings,
    };
  }

  async #submit(input: unknown): Promise<SubmitResult> {
    const v = await this.#validate(input);
    if (!v.ok) {
      return v;
    }
    const { beat, folded, library, version } = v;
    const previous = this.record.libraries.at(-1);
    const checked = { warnings: v.warnings };
    if (version !== undefined && version !== previous) {
      this.record.libraries.push(version);
      this.#libraries.set(version.version, library);
    }
    const entry: BeatEntry = {
      id: `b${this.record.beats.length + 1}`,
      beat,
      library: this.libraryVersion,
      scene: folded.end.name,
      committed: new Date().toISOString(),
      lines: folded.lines.map((l) => ({ id: l.id, text: l.text })),
    };
    this.record.beats.push(entry);
    await this.host.store.save(this.record);
    this.host.channel.broadcast({
      type: "beat",
      entry,
      library: this.record.libraries[entry.library - 1] ?? EMPTY_LIBRARY,
    });
    this.#speech.set(entry.id, this.#speak(entry));
    if (this.host.channel.viewers() === 0) {
      void this.host.openViewer?.();
    }
    return {
      ok: true,
      beat: entry.id,
      warnings: checked.warnings,
      snapshot: await this.snapshot(),
    };
  }

  /** Settles once a beat's narration has been generated (or has failed). */
  speech(beat: string): Promise<void> {
    return this.#speech.get(beat) ?? Promise.resolve();
  }

  /** Generates speech for a beat's lines, in parallel, and tells viewers as each lands. */
  async #speak(entry: BeatEntry): Promise<void> {
    const tts = this.host.tts;
    if (tts === null) {
      return;
    }
    const index = this.record.beats.indexOf(entry);
    const prior = this.record.beats[index - 1]?.lines.at(-1)?.text;
    await Promise.all(
      entry.lines.map(async (line, i) => {
        const previous = i === 0 ? prior : entry.lines[i - 1]!.text;
        const next = entry.lines[i + 1]?.text;
        const key = `audio/${await digest([tts.voiceKey, previous ?? "", line.text, next ?? ""].join("\u0000"))}`;
        try {
          let alignment: Alignment;
          const cached = await this.host.store.getAsset(`${key}.json`);
          if (cached !== null) {
            alignment = JSON.parse(
              new TextDecoder().decode(cached.bytes),
            ) as Alignment;
          } else {
            const speech = await tts.speak(line.text, {
              ...(previous === undefined ? {} : { previous }),
              ...(next === undefined ? {} : { next }),
            });
            await this.host.store.putAsset(key, speech.audio, speech.type);
            await this.host.store.putAsset(
              `${key}.json`,
              new TextEncoder().encode(JSON.stringify(speech.alignment)),
              "application/json",
            );
            alignment = speech.alignment;
          }
          line.audio = key;
          line.alignment = alignment;
          this.host.channel.broadcast({
            type: "line",
            beat: entry.id,
            line: line.id,
            audio: key,
            alignment,
          });
        } catch (err) {
          // Without audio the viewer shows captions on estimated timing.
          await this.host.store.appendEvent({
            kind: "error",
            beat: entry.id,
            at: new Date().toISOString(),
            message: `speech for line ${line.id} failed: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }),
    );
    await this.host.store.save(this.record);
  }

  /** The compact outline Claude reads: scene, params, library, warnings, new events. */
  async snapshot(options: { markSeen?: boolean } = {}): Promise<string> {
    const scene = this.scene();
    const frame = this.evaluate(scene);
    const log = await this.host.store.readEvents();
    const events = log.slice(this.record.eventsSeen);
    if (options.markSeen !== false && events.length > 0) {
      this.record.eventsSeen = log.length;
      await this.host.store.save(this.record);
    }
    const body = snapshot({
      scene,
      frame,
      beat: this.record.beats.at(-1)?.id ?? null,
      beats: this.record.beats.length,
      library: this.record.libraries.at(-1) ?? EMPTY_LIBRARY,
      events,
    });
    // Named first, so a conversation resumed against a restarted server
    // can find its session again in its own history.
    return `session: ${this.record.id}\n${body}`;
  }

  evaluate(
    scene: Scene,
    params?: Readonly<Record<string, number | boolean>>,
  ): Frame {
    return evaluateScene(
      scene,
      this.library(),
      this.host.shaper,
      params === undefined ? {} : { params },
    );
  }

  /**
   * Renders a state as PNG: the end of a beat, or the state after one of
   * its steps. Defaults to the end of the latest beat.
   */
  async frame(
    options: { beat?: string; step?: number; width?: number } = {},
  ): Promise<Uint8Array> {
    const index =
      options.beat === undefined
        ? this.record.beats.length - 1
        : this.record.beats.findIndex((b) => b.id === options.beat);
    if (options.beat !== undefined && index < 0) {
      throw new Error(
        `there is no beat "${options.beat}"; beats are b1 to b${this.record.beats.length}`,
      );
    }
    let scene = EMPTY_SCENE;
    let state: Scene = scene;
    for (let i = 0; i <= index; i++) {
      const folded = foldBeat(scene, this.record.beats[i]!.beat);
      scene = folded.end;
      state = scene;
      if (i === index && options.step !== undefined) {
        const s = folded.states[options.step - 1];
        if (s === undefined) {
          throw new Error(
            `beat ${this.record.beats[i]!.id} has steps 1 to ${folded.states.length}`,
          );
        }
        state = s;
      }
    }
    const version = index >= 0 ? this.record.beats[index]!.library : 0;
    // Clocks read as at the moment the still shows: the step done, or
    // the beat's end.
    let clocks: Record<string, number> = {};
    if (index >= 0) {
      const player = this.player();
      clocks = player.clocks(
        index,
        options.step === undefined
          ? player.schedule(index).duration
          : player.stepTime(index, options.step - 1),
      );
    }
    const frame = await settle(
      state,
      this.library(version),
      this.host.shaper,
      clocks,
    );
    return this.host.rasterizer.png(
      frameToSvg(frame, { width: options.width ?? 1280 }),
    );
  }

  /** A player loaded with every committed beat and the narration timing known so far. */
  player(): Player {
    const player = new Player(this.host.shaper);
    for (const entry of this.record.beats) {
      player.push({
        id: entry.id,
        beat: entry.beat,
        library: this.library(entry.library),
      });
      for (const line of entry.lines) {
        if (line.alignment !== undefined) {
          player.setTiming(
            entry.id,
            line.id,
            timingFromAlignment(line.text, line.alignment),
          );
        }
      }
    }
    return player;
  }

  /** Records something a viewer did. */
  async receive(event: ViewerEvent): Promise<void> {
    await this.host.store.appendEvent(event);
  }

  /** Starts over: an empty scene and library. Viewers clear. */
  async reset(): Promise<void> {
    this.record.beats = [];
    this.record.libraries = [];
    this.record.eventsSeen = 0;
    await this.host.store.clearEvents();
    this.#libraries.clear();
    await this.host.store.save(this.record);
    this.host.channel.broadcast({ type: "reset" });
  }
}

function internalError(err: unknown): string {
  const message =
    err instanceof Error ? (err.stack ?? err.message) : String(err);
  return `internal error in VizMode while checking this beat (a bug, not your mistake): ${message.split("\n").slice(0, 3).join(" | ")}. Try expressing the change another way.`;
}

const EMPTY_LIBRARY: LibraryVersion = { version: 0, sources: {}, compiled: {} };

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(bytes)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
