/**
 * Playback: which chapter is playing, from when, until where.
 *
 * A view pinned to a turn plays that turn, then holds its end. A view
 * following the session plays each new turn as it arrives. Either can
 * play straight through from any earlier turn, with scene cuts between
 * chapters, up to where it stops. Playback can pause, resume, and seek
 * to any moment of the chapter on screen.
 */

import type { BeatEntry, LibraryVersion } from "@vizmode/core";
import type { PlayFrame, PlayMode, Player } from "@vizmode/scene";
import { timingFromAlignment } from "@vizmode/scene";
import type { Narration } from "./audio.ts";
import type { Source } from "./source.ts";
import { libraryFor } from "./library.ts";
import type { Renderer } from "./renderer.ts";

/** How long to wait for narration before playing on estimated timing. */
const NARRATION_WAIT = 4000;

export interface PlaybackView {
  caption(frame: PlayFrame | null): void;
  status(text: string | null): void;
  chapter(index: number, playing: boolean): void;
  /** Where playback is in the chapter on screen, every frame. */
  position(t: number, duration: number, playing: boolean): void;
  /** A frame was drawn. */
  drawn?(frame: PlayFrame): void;
}

interface Run {
  index: number;
  /** The chapter the run stops after. */
  last: number;
  mode: PlayMode;
  /** Audio-clock time at which the current chapter's t = 0. */
  origin: number;
}

export class Playback {
  readonly player: Player;
  readonly entries: BeatEntry[] = [];
  readonly #narration: Narration;
  readonly #renderer: Renderer;
  readonly #connection: Source;
  readonly #view: PlaybackView;
  #run: Run | null = null;
  #held = -1;
  /** Where a paused chapter stopped; null holds its end. */
  #pausedAt: number | null = null;
  /** The chapter a paused run would have stopped after, to resume to it. */
  #pausedLast = -1;
  #overrides: Record<string, number | boolean> = {};
  readonly #lastGood = new Map<string, PlayFrame["marks"]>();
  readonly #reported = new Set<string>();
  /** Whether the session speaks. Set from the server's answer. */
  speech = true;

  constructor(
    player: Player,
    narration: Narration,
    renderer: Renderer,
    connection: Source,
    view: PlaybackView,
  ) {
    this.player = player;
    this.#narration = narration;
    this.#renderer = renderer;
    this.#connection = connection;
    this.#view = view;
    const tick = () => {
      this.#tick();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  get playing(): boolean {
    return this.#run !== null;
  }

  /** The chapter on screen: playing, or held. */
  get current(): number {
    return this.#run?.index ?? this.#held;
  }

  add(entry: BeatEntry, library: LibraryVersion | undefined): void {
    this.entries.push(entry);
    this.player.push({
      id: entry.id,
      beat: entry.beat,
      library: libraryFor(library),
    });
    for (const line of entry.lines) {
      this.timing(entry.id, line.id);
    }
  }

  /** Applies a line's real timing, once it is known. */
  timing(beat: string, lineId: string): void {
    const entry = this.entries.find((e) => e.id === beat);
    const line = entry?.lines.find((l) => l.id === lineId);
    if (line?.alignment !== undefined) {
      this.player.setTiming(
        beat,
        lineId,
        timingFromAlignment(line.text, line.alignment),
      );
      if (line.audio !== undefined) {
        void this.#narration.load(line.audio);
      }
    }
  }

  /** Shows a chapter's end, still. */
  hold(index: number): void {
    this.#stop();
    this.#held = index;
    this.#pausedAt = null;
    this.#overrides = {};
    this.#view.chapter(index, false);
    this.#view.caption(null);
  }

  /**
   * Plays from chapter `from` through `to`, straight through when they
   * differ, starting `at` seconds into `from`.
   */
  async play(from: number, to: number = from, at = 0): Promise<void> {
    this.#stop();
    this.#overrides = {};
    this.#pausedAt = null;
    if (at === 0) {
      await this.#awaitNarration(from);
    }
    this.#begin(from, to, at);
  }

  #begin(from: number, to: number, at: number): void {
    const mode: PlayMode = from === to ? "alone" : "sequence";
    this.#run = {
      index: from,
      last: to,
      mode,
      origin: this.#narration.now() - at,
    };
    this.#startChapter();
  }

  pause(): void {
    const run = this.#run;
    if (run !== null) {
      this.#pausedAt = this.#narration.now() - run.origin;
      this.#pausedLast = run.last;
      this.#stop();
      this.#held = run.index;
      this.#view.chapter(run.index, false);
      this.#connection.send({
        kind: "pause",
        beat: this.entries[run.index]!.id,
      });
    }
  }

  /** Resumes a paused chapter, or plays a held one again from its start. */
  resume(): void {
    if (this.#run !== null || this.#held < 0) {
      return;
    }
    const at = this.#pausedAt ?? 0;
    const last =
      this.#pausedAt === null
        ? this.#held
        : Math.max(this.#held, this.#pausedLast);
    this.#pausedAt = null;
    this.#overrides = {};
    this.#begin(this.#held, last, at);
  }

  /** Moves to `t` seconds into the chapter on screen, playing or not. */
  seek(t: number): void {
    const run = this.#run;
    if (run !== null) {
      this.#stop();
      this.#begin(run.index, run.last, Math.max(0, t));
    } else if (this.#held >= 0) {
      this.#pausedAt = Math.max(0, t);
      this.#pausedLast = Math.max(this.#pausedLast, this.#held);
    }
  }

  /** The length of the chapter on screen, in the mode it plays in. */
  duration(index: number = this.current): number {
    return index < 0 ? 0 : this.player.duration(index, this.#modeOf(index));
  }

  /** A param moved by the user. Playback pauses; the scene answers at once. */
  setParam(name: string, value: number | boolean): void {
    if (this.#run !== null) {
      this.pause();
    }
    this.#overrides = { ...this.#overrides, [name]: value };
  }

  #modeOf(index: number): PlayMode {
    const run = this.#run;
    return run?.index === index && run.mode === "sequence" && index > 0
      ? "sequence"
      : "alone";
  }

  #startChapter(): void {
    const run = this.#run!;
    const entry = this.entries[run.index]!;
    const mode = this.#modeOf(run.index);
    const cut =
      mode === "sequence" && this.player.opens(run.index)
        ? this.player.duration(run.index, "sequence") -
          this.player.duration(run.index, "alone")
        : 0;
    const sched = this.player.schedule(run.index);
    void this.#narration.play(
      sched.lines.map((l) => ({
        start: l.start + cut,
        audio: entry.lines.find((x) => x.id === l.id)?.audio,
      })),
      run.origin,
    );
    this.#view.chapter(run.index, true);
    this.#connection.send({ kind: "play", beat: entry.id });
  }

  async #awaitNarration(index: number): Promise<void> {
    const entry = this.entries[index]!;
    // Only a turn committed moments ago can still be waiting for its voice.
    const fresh = Date.now() - Date.parse(entry.committed) < 30_000;
    const missing = entry.lines.some((l) => l.audio === undefined);
    if (
      entry.lines.length === 0 ||
      this.#narration.muted ||
      !this.speech ||
      (missing && !fresh)
    ) {
      return;
    }
    const deadline = Date.now() + NARRATION_WAIT;
    while (
      Date.now() < deadline &&
      entry.lines.some((l) => l.audio === undefined)
    ) {
      this.#view.status("narration is on its way…");
      await new Promise((r) => setTimeout(r, 100));
    }
    const keys = entry.lines.flatMap((l) =>
      l.audio === undefined ? [] : [l.audio],
    );
    await Promise.race([
      this.#narration.ready(keys),
      new Promise((r) => setTimeout(r, NARRATION_WAIT)),
    ]);
    this.#view.status(null);
  }

  #stop(): void {
    this.#narration.stop();
    if (this.#run !== null) {
      this.#held = this.#run.index;
    }
    this.#run = null;
  }

  #tick(): void {
    const run = this.#run;
    let frame: PlayFrame | null = null;
    if (run !== null) {
      const mode = this.#modeOf(run.index);
      const t = this.#narration.now() - run.origin;
      const duration = this.player.duration(run.index, mode);
      if (t >= duration) {
        this.#connection.send({
          kind: "ended",
          beat: this.entries[run.index]!.id,
        });
        if (run.index < run.last) {
          run.index++;
          run.origin += duration;
          this.#startChapter();
          return;
        }
        this.hold(run.index);
        this.#view.position(duration, duration, false);
        return;
      }
      frame = this.player.frame(run.index, t, mode);
      this.#view.caption(frame);
      this.#view.position(t, duration, true);
    } else if (this.#held >= 0) {
      const at = this.#pausedAt;
      const overrides =
        Object.keys(this.#overrides).length > 0 ? this.#overrides : undefined;
      frame =
        at === null
          ? this.player.end(this.#held, overrides)
          : this.player.frame(this.#held, at, "alone", overrides);
      const duration = this.duration(this.#held);
      this.#view.position(at ?? duration, duration, false);
      if (at !== null) {
        this.#view.caption(frame);
      }
    }
    if (frame !== null) {
      this.#renderer.draw(this.#guard(frame), frame.view);
      this.#view.drawn?.(frame);
    }
  }

  /**
   * Freezes a node that fails, at its last good marks, so a param dragged
   * out of range never blanks the scene. The failure is reported once.
   */
  #guard(frame: PlayFrame): PlayFrame["marks"] {
    const failed = new Set(
      frame.issues
        .filter((i) => i.severity === "error" && i.node !== undefined)
        .map((i) => i.node!),
    );
    const byNode = new Map<string, PlayFrame["marks"][number][]>();
    for (const m of frame.marks) {
      const list = byNode.get(m.node) ?? [];
      list.push(m);
      byNode.set(m.node, list);
    }
    for (const [node, marks] of byNode) {
      if (!failed.has(node)) {
        this.#lastGood.set(node, marks);
      }
    }
    if (failed.size === 0) {
      return frame.marks;
    }
    const out = [...frame.marks];
    for (const node of failed) {
      const good = this.#lastGood.get(node);
      if (good !== undefined) {
        out.push(...good.map((m) => ({ ...m, opacity: m.opacity * 0.55 })));
      }
      const issue = frame.issues.find((i) => i.node === node)!;
      const key = `${node}:${issue.message}`;
      if (!this.#reported.has(key)) {
        this.#reported.add(key);
        this.#connection.send({
          kind: "error",
          beat: this.entries[this.current]?.id ?? "",
          node,
          message: issue.message,
        });
      }
    }
    return out;
  }
}
