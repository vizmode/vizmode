/**
 * Playback: which chapter is playing, from when, until where.
 *
 * A view pinned to a turn plays that turn, then holds its end. A view
 * following the session plays each new turn as it arrives. Either can
 * play straight through from any earlier turn, with scene cuts between
 * chapters, up to where it stops.
 */

import type { BeatEntry, LibraryVersion } from "@vizmode/core";
import type { PlayFrame, PlayMode, Player } from "@vizmode/scene";
import { timingFromAlignment } from "@vizmode/scene";
import type { Narration } from "./audio.ts";
import type { Connection } from "./connection.ts";
import { libraryFor } from "./library.ts";
import type { Renderer } from "./renderer.ts";

/** How long to wait for narration before playing on estimated timing. */
const NARRATION_WAIT = 4000;

export interface PlaybackView {
  caption(frame: PlayFrame | null): void;
  status(text: string | null): void;
  chapter(index: number, playing: boolean): void;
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
  readonly #connection: Connection;
  readonly #view: PlaybackView;
  #run: Run | null = null;
  #held = -1;
  #overrides: Record<string, number | boolean> = {};
  #lastGood = new Map<string, PlayFrame["marks"]>();
  #pausedAt: number | null = null;

  constructor(
    player: Player,
    narration: Narration,
    renderer: Renderer,
    connection: Connection,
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
        void this.#narration.load(this.#connection.asset(line.audio));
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

  /** Plays from chapter `from` through `to`, straight through when they differ. */
  async play(from: number, to: number = from): Promise<void> {
    this.#stop();
    this.#overrides = {};
    this.#pausedAt = null;
    const mode: PlayMode = from === to ? "alone" : "sequence";
    await this.#awaitNarration(from);
    this.#run = { index: from, last: to, mode, origin: this.#narration.now() };
    this.#startChapter();
  }

  pause(): void {
    if (this.#run !== null) {
      const t = this.#narration.now() - this.#run.origin;
      this.#held = this.#run.index;
      this.#pausedAt = t;
      this.#stop();
      this.#connection.send({
        kind: "pause",
        beat: this.entries[this.#held]!.id,
      });
    }
  }

  /** A param moved by the user. Playback pauses; the scene answers at once. */
  setParam(name: string, value: number | boolean): void {
    if (this.#run !== null) {
      this.pause();
    }
    this.#overrides = { ...this.#overrides, [name]: value };
  }

  #startChapter(): void {
    const run = this.#run!;
    const entry = this.entries[run.index]!;
    const mode =
      run.mode === "sequence" && run.index > 0 ? "sequence" : "alone";
    const cut =
      mode === "sequence" && this.player.opens(run.index)
        ? this.player.duration(run.index, "sequence") -
          this.player.duration(run.index, "alone")
        : 0;
    const sched = this.player.schedule(run.index);
    void this.#narration.play(
      sched.lines.map((l) => {
        const line = entry.lines.find((x) => x.id === l.id);
        return {
          start: l.start + cut,
          url:
            line?.audio === undefined
              ? undefined
              : this.#connection.asset(line.audio),
        };
      }),
      run.origin,
    );
    this.#view.chapter(run.index, true);
    this.#connection.send({ kind: "play", beat: entry.id });
  }

  /** Whether the session speaks. Set from the server's answer. */
  speech = true;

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
    const urls = entry.lines.flatMap((l) =>
      l.audio === undefined ? [] : [this.#connection.asset(l.audio)],
    );
    await Promise.race([
      this.#narration.ready(urls),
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
      const mode =
        run.mode === "sequence" && run.index > 0 ? "sequence" : "alone";
      const t = this.#narration.now() - run.origin;
      const duration = this.player.duration(run.index, mode);
      if (t >= duration) {
        if (run.index < run.last) {
          run.index++;
          run.origin += duration;
          this.#startChapter();
          return;
        }
        this.hold(run.index);
        return;
      }
      frame = this.player.frame(run.index, t, mode);
      this.#view.caption(frame);
    } else if (this.#held >= 0) {
      const at = this.#pausedAt;
      const overrides =
        Object.keys(this.#overrides).length > 0 ? this.#overrides : undefined;
      frame =
        at === null
          ? this.player.end(this.#held, overrides)
          : this.player.frame(this.#held, at, "alone", overrides);
    }
    if (frame !== null) {
      this.#renderer.draw(this.#guard(frame), frame.view);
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

  readonly #reported = new Set<string>();
}
