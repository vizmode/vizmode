/**
 * A session: the beat log, the library versions it was written against,
 * params, and what viewers did. The scene is never stored, because it
 * is the fold of the log.
 */

import type {
  Beat,
  Folded,
  Frame,
  Library,
  ParamDef,
  PlayMode,
  Scene,
} from "@vizmode/scene";
import {
  BeatError,
  EMPTY_SCENE,
  Player,
  SCENE_TRANSITION,
  clockRefusal,
  isClock,
  timingFromAlignment,
  STANDARD_COMPONENTS,
  evaluateScene,
  findBeatWord,
  foldBeat,
  frameToSvg,
  suggest,
  wordsOf,
} from "@vizmode/scene";
import { checkBeatShape } from "./beat-shape.ts";
import type { Tile } from "./film.ts";
import { contactSheet } from "./film.ts";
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
  /** The story's name, the title of its page, and what it explains. */
  title?: string;
  description?: string;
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
  | { readonly type: "reset" }
  | {
      readonly type: "story";
      readonly title?: string;
      readonly description?: string;
    };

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

/**
 * Param values a picture is drawn with in place of the scene's own, as
 * a user's slider, toggle or orbit would set them. Nothing is stored.
 * They arrive unchecked, as a model wrote them, and are checked against
 * the scene's params, so a wrong value gets an error naming the param
 * rather than a schema validator's.
 */
export type ParamValues = Readonly<Record<string, unknown>>;

export interface FrameOptions {
  /** A committed beat; the latest by default. */
  readonly beat?: string;
  /** The state after this step, counted from 1. */
  readonly step?: number;
  /**
   * The moment a word of the beat's narration begins, in a step's
   * grammar (`spiral`, `spiral#2`, `l2:spiral`), or `start` or `end`.
   */
  readonly at?: string;
  readonly params?: ParamValues;
  /** In pixels. */
  readonly width?: number;
}

export interface FilmOptions {
  /** A committed beat; the latest by default. */
  readonly beat?: string;
  /** How many frames, spread evenly from `from` to `to`. Defaults to 8. */
  readonly frames?: number;
  /** One frame every 1/fps seconds instead, the CLI's way. */
  readonly fps?: number;
  /** Where the film begins: a word as in {@link FrameOptions.at}. */
  readonly from?: string;
  /** Where it ends: a word, or the beat's end by default. */
  readonly to?: string;
  /** Alone by default; in sequence, a scene cut into the beat is filmed too. */
  readonly mode?: PlayMode;
  readonly columns?: number;
  /** The sheet's width in pixels. */
  readonly width?: number;
  readonly params?: ParamValues;
}

export interface Film {
  readonly png: Uint8Array;
  readonly beat: string;
  readonly mode: PlayMode;
  /** How long the beat plays, in seconds. */
  readonly duration: number;
  /** The moment of each frame, in seconds into the beat. */
  readonly times: readonly number[];
  /** Whether every line's timing came from its narration audio. */
  readonly spoken: boolean;
}

/** The frames a film takes when not told. */
const FILM_FRAMES = 8;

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
        const frame = await settle(v.folded.end, v.library, this.host.shaper, {
          params: player.clocks(last, player.schedule(last).duration),
        });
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
    const story = (
      input as { story?: { title?: string; description?: string } }
    ).story;
    if (story !== undefined) {
      if (story.title !== undefined) {
        this.record.title = story.title.trim();
      }
      if (story.description !== undefined) {
        this.record.description = story.description.trim();
      }
    }
    await this.host.store.save(this.record);
    if (story !== undefined) {
      this.host.channel.broadcast({
        type: "story",
        ...(this.record.title === undefined
          ? {}
          : { title: this.record.title }),
        ...(this.record.description === undefined
          ? {}
          : { description: this.record.description }),
      });
    }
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
    const story =
      this.record.title === undefined
        ? 'story: untitled; name it with "story": {"title", "description"} on a beat\n'
        : `story: "${this.record.title}"${this.record.description === undefined ? "" : ` · ${this.record.description}`}\n`;
    return `session: ${this.record.id}\n${story}${body}`;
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
   * Renders a moment as PNG: the end of a beat, the state after one of
   * its steps, or the picture as a word of its narration begins.
   * Defaults to the end of the latest beat.
   */
  async frame(options: FrameOptions = {}): Promise<Uint8Array> {
    const width = options.width ?? 1280;
    if (options.at !== undefined) {
      if (options.step !== undefined) {
        throw new Error(
          `"step" and "at" both choose the moment to draw; give one of them`,
        );
      }
      const index = this.#beatIndex(options.beat);
      const entry = this.record.beats[index]!;
      // Real narration timing moves words; wait for it, so the picture
      // is the one the user sees at that word.
      await this.speech(entry.id);
      const folded = this.#fold(index);
      const params = checkParams(options.params, beatParams(folded), entry.id);
      const player = this.player();
      const t = momentOf(options.at, folded, player, index, "at");
      const frame = await drawn(() => player.frame(index, t, "alone", params));
      return this.host.rasterizer.png(frameToSvg(frame, { width }));
    }
    // An empty session draws its empty scene, as the viewer shows it.
    const index =
      options.beat === undefined && this.record.beats.length === 0
        ? -1
        : this.#beatIndex(options.beat);
    let state: Scene = EMPTY_SCENE;
    if (index >= 0) {
      const folded = this.#fold(index);
      state = folded.end;
      if (options.step !== undefined) {
        const s = folded.states[options.step - 1];
        if (s === undefined) {
          throw new Error(
            `beat ${this.record.beats[index]!.id} has steps 1 to ${folded.states.length}`,
          );
        }
        state = s;
      }
    }
    const params = checkParams(
      options.params,
      state.params,
      index >= 0 ? this.record.beats[index]!.id : "the empty scene",
    );
    const library = this.library(
      index >= 0 ? this.record.beats[index]!.library : 0,
    );
    // Clocks read as at the moment the still shows: the step done, or
    // the beat's end. Nothing sets a clock, so they win.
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
    const frame = await drawn(() =>
      evaluateScene(state, library, this.host.shaper, {
        params: { ...params, ...clocks },
      }),
    );
    return this.host.rasterizer.png(frameToSvg(frame, { width }));
  }

  /**
   * Films a beat: a contact sheet of its frames over time, each labeled
   * with its moment and the word being spoken, to check motion that a
   * picture of one state cannot show.
   *
   * Frames are spread evenly in time rather than placed where changes
   * start. A change has not visibly begun at its start, so a frame there
   * shows nothing new, while even spacing samples a long animation
   * several times along its way. To look closely at one short change,
   * `from` and `to` narrow the film to the words around it.
   */
  async film(options: FilmOptions = {}): Promise<Film> {
    const index = this.#beatIndex(options.beat);
    const entry = this.record.beats[index]!;
    await this.speech(entry.id);
    const folded = this.#fold(index);
    const params = checkParams(options.params, beatParams(folded), entry.id);
    const player = this.player();
    const mode = options.mode ?? "alone";
    const duration = player.duration(index, mode);
    // In sequence a scene cut plays before the beat's own timeline.
    const lead =
      mode === "sequence" && player.opens(index) ? SCENE_TRANSITION : 0;
    const when = (at: string, role: string): number =>
      at === "start"
        ? 0
        : at === "end"
          ? duration
          : lead + momentOf(at, folded, player, index, role);
    const from = options.from === undefined ? 0 : when(options.from, "from");
    const to = options.to === undefined ? duration : when(options.to, "to");
    if (to <= from) {
      throw new Error(
        `"from" must come before "to": "${options.from ?? "start"}" begins at ${from.toFixed(2)} s and "${options.to ?? "end"}" at ${to.toFixed(2)} s`,
      );
    }
    const times: number[] = [];
    if (options.fps !== undefined) {
      for (let t = from; t <= to + 1e-9; t += 1 / options.fps) {
        times.push(t);
      }
    } else {
      const n = Math.max(2, Math.round(options.frames ?? FILM_FRAMES));
      for (let i = 0; i < n; i++) {
        times.push(from + ((to - from) * i) / (n - 1));
      }
    }
    const tiles: Tile[] = [];
    for (const t of times) {
      const frame = await drawn(() => player.frame(index, t, mode, params));
      tiles.push({ frame, label: tileLabel(t, frame.caption) });
    }
    const columns =
      options.columns ??
      (times.length <= 4 ? times.length : times.length <= 12 ? 4 : 6);
    const svg = contactSheet(
      tiles,
      { width: options.width ?? 1600, columns },
      this.host.shaper,
    );
    return {
      png: await this.host.rasterizer.png(svg),
      beat: entry.id,
      mode,
      duration,
      times,
      spoken: player.schedule(index).lines.every((l) => l.spoken),
    };
  }

  /** The index of a committed beat, the latest by default. */
  #beatIndex(beat: string | undefined): number {
    const count = this.record.beats.length;
    if (count === 0) {
      throw new Error(
        "nothing has been committed yet, so there is no beat to draw",
      );
    }
    if (beat === undefined) {
      return count - 1;
    }
    const index = this.record.beats.findIndex((b) => b.id === beat);
    if (index < 0) {
      throw new Error(`there is no beat "${beat}"; beats are b1 to b${count}`);
    }
    return index;
  }

  /** A committed beat, folded over the scene the beats before it leave. */
  #fold(index: number): Folded {
    let scene = EMPTY_SCENE;
    for (let i = 0; i < index; i++) {
      scene = foldBeat(scene, this.record.beats[i]!.beat).end;
    }
    return foldBeat(scene, this.record.beats[index]!.beat);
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

/**
 * Seconds into a beat at which a word of its narration begins, by the
 * narration audio's timing where it has arrived and the estimate where
 * not. `start` and `end` are the beat's own.
 */
function momentOf(
  at: string,
  folded: Folded,
  player: Player,
  index: number,
  role: string,
): number {
  const schedule = player.schedule(index);
  if (at === "start") {
    return 0;
  }
  if (at === "end") {
    return schedule.duration;
  }
  if (folded.lines.length === 0) {
    throw new Error(
      `${role}: this beat says nothing, so it has no word "${at}"; use "start" or "end"`,
    );
  }
  let found: { line: { id: string }; word: number };
  try {
    found = findBeatWord(at, folded.lines);
  } catch (err) {
    if (err instanceof BeatError) {
      throw new Error(`${role}: ${err.message}`, { cause: err });
    }
    throw err;
  }
  const line = schedule.lines.find((l) => l.id === found.line.id)!;
  return line.words[found.word]!;
}

/**
 * Every param a beat declares at any point, so an override may name one
 * the beat adds or removes partway.
 */
function beatParams(folded: Folded): Readonly<Record<string, ParamDef>> {
  const out: Record<string, ParamDef> = { ...folded.start.params };
  for (const state of [...folded.states, folded.end]) {
    Object.assign(out, state.params);
  }
  return out;
}

/**
 * Checks param overrides against the params they would replace: each
 * must exist, have the param's type, and lie within its range, as a
 * user's control would keep it. Every problem is named at once.
 */
function checkParams(
  given: ParamValues | undefined,
  defs: Readonly<Record<string, ParamDef>>,
  where: string,
): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  if (given === undefined) {
    return out;
  }
  const names = Object.keys(defs);
  const errors: string[] = [];
  for (const [name, value] of Object.entries(given)) {
    const def = defs[name];
    if (isClock(def)) {
      errors.push(`params: ${clockRefusal(name, "a frame's params")}`);
    } else if (def === undefined) {
      errors.push(
        names.length === 0
          ? `params: ${where} has no params, so "${name}" cannot be set`
          : `params: ${where} has no param "${name}"${suggest(name, names)}; its params: ${names.join(", ")}`,
      );
    } else if (
      typeof value !== typeof def.value ||
      (typeof value === "number" && !Number.isFinite(value))
    ) {
      const kind = typeof def.value === "boolean" ? "a true/false" : "a number";
      errors.push(
        `params: "${name}" is ${kind} param, so ${typeof value === "number" ? String(value) : (JSON.stringify(value) ?? String(value))} cannot set it`,
      );
    } else if (
      typeof value === "number" &&
      ((def.min !== undefined && value < def.min) ||
        (def.max !== undefined && value > def.max))
    ) {
      errors.push(
        `params: "${name}" ranges from ${def.min ?? "-∞"} to ${def.max ?? "∞"}, so ${value} is out of its range`,
      );
    } else {
      out[name] = value as number | boolean;
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  return out;
}

/**
 * Draws until the fonts and math a frame needs have loaded, so a
 * picture never lacks a glyph that was still on its way.
 */
async function drawn<F extends { readonly pending?: Promise<unknown> }>(
  draw: () => F,
): Promise<F> {
  let frame = draw();
  for (let tries = 0; frame.pending !== undefined && tries < 5; tries++) {
    await frame.pending;
    frame = draw();
  }
  return frame;
}

/** A film tile's label: its time, and the line and word being spoken. */
function tileLabel(
  t: number,
  caption: { line: string; text: string; word: number } | null,
): string {
  const time = `${t.toFixed(2)} s`;
  if (caption === null) {
    return time;
  }
  // The caption counts words as anchors do, so find the word the same
  // way rather than splitting on spaces, which counts a dash as a word.
  const w = wordsOf(caption.text)[caption.word];
  return w === undefined
    ? time
    : `${time} · ${caption.line} · ${caption.text.slice(w.start, w.end)}`;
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
