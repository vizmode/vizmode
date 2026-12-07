/**
 * The timeline of a played story: its chapters folded one after
 * another, and when everything in each happens. It knows the narration's
 * timing as it arrives, and when each change, word, clock reading and
 * relaxing param's level comes, but draws nothing: the Player, which
 * extends it, does.
 *
 * Kept apart from the player so that what places moments in time loads
 * without the evaluator, its fonts or MathJax, as where a session is
 * kept but never drawn (the subpath `@vizmode/scene/fold`).
 */

import type { AnimateStep, Beat, ChangeStep, Folded } from "./beat.ts";
import {
  animateTargets,
  findBeatWord,
  foldBeat,
  isSay,
  zoomOf,
} from "./beat.ts";
import type { Audience } from "./audience.ts";
import type { Library } from "./component.ts";
import { lerp } from "./geometry.ts";
import { animateValue, clockElapsed } from "./motion.ts";
import type { Scene } from "./scene.ts";
import {
  EMPTY_SCENE,
  clockRate,
  isClock,
  isScrub,
  paramValue,
  relaxOf,
  relaxed,
} from "./scene.ts";
import type { LineTiming, Schedule, ScheduledNote } from "./schedule.ts";
import { notesOf, schedule } from "./schedule.ts";
import { ease } from "./ease.ts";

/** How long the cut between two scenes takes when playing straight through. */
export const SCENE_TRANSITION = 1.1;

/**
 * How long a zoom through a node takes. The camera covers a scale of
 * ten or more, which needs longer than a fade to read as one move.
 */
export const ZOOM_TRANSITION = 1.8;

/**
 * How long a viewer held chapters at their ends before going on, in
 * seconds by chapter index. Clocks ran on meanwhile, so they count it.
 */
export type Holds = ReadonlyMap<number, number>;

export const NO_HOLDS: Holds = new Map();

/** One committed beat, as the player needs it. */
export interface Chapter {
  readonly id: string;
  readonly beat: Beat;
  readonly library: Library;
  /** Who the story is told to, which sets its narration's pace. */
  readonly audience?: Audience;
}

/**
 * Alone: a chapter by itself.
 * In sequence: after the one before, with any scene cut.
 */
export type PlayMode = "alone" | "sequence";

/** A chapter as folded and scheduled. */
export interface Loaded {
  readonly chapter: Chapter;
  readonly before: Scene;
  readonly folded: Folded;
  readonly timing: Map<string, LineTiming>;
  schedule: Schedule;
}

export class Timeline {
  /** Every chapter, in order, folded and scheduled. */
  protected readonly chapters: Loaded[] = [];

  get length(): number {
    return this.chapters.length;
  }

  ids(): string[] {
    return this.chapters.map((c) => c.chapter.id);
  }

  /** Adds the next chapter, folded from where the last one ended. */
  push(chapter: Chapter): void {
    const before = this.chapters.at(-1)?.folded.end ?? EMPTY_SCENE;
    const folded = foldBeat(before, chapter.beat, chapter.library);
    const timing = new Map<string, LineTiming>();
    this.chapters.push({
      chapter,
      before,
      folded,
      timing,
      schedule: schedule(folded, timing, chapter.audience),
    });
  }

  /**
   * Puts new versions of chapters in place, matched by id, and folds
   * every chapter from the earliest of them on again, since each one
   * starts where the one before it ends. A replaced chapter loses its
   * narration timing, which belonged to the lines it had; the caller
   * sets the timing its new lines have.
   */
  replace(chapters: readonly Chapter[]): void {
    let from = this.chapters.length;
    const replaced = new Map<number, Chapter>();
    for (const chapter of chapters) {
      const i = this.index(chapter.id);
      if (i < 0) {
        throw new Error(`there is no chapter ${chapter.id} to replace`);
      }
      replaced.set(i, chapter);
      from = Math.min(from, i);
    }
    for (let i = from; i < this.chapters.length; i++) {
      const old = this.chapters[i]!;
      const chapter = replaced.get(i) ?? old.chapter;
      const timing = replaced.has(i)
        ? new Map<string, LineTiming>()
        : old.timing;
      const before = this.chapters[i - 1]?.folded.end ?? EMPTY_SCENE;
      const folded = foldBeat(before, chapter.beat, chapter.library);
      this.chapters[i] = {
        chapter,
        before,
        folded,
        timing,
        schedule: schedule(folded, timing, chapter.audience),
      };
    }
  }

  /** Takes the last chapter away. */
  pop(): void {
    this.chapters.pop();
  }

  /** Records a line's real timing and reschedules its chapter. */
  setTiming(id: string, line: string, timing: LineTiming): void {
    const c = this.chapters.find((x) => x.chapter.id === id);
    if (c !== undefined) {
      c.timing.set(line, timing);
      c.schedule = schedule(c.folded, c.timing, c.chapter.audience);
    }
  }

  index(id: string): number {
    return this.chapters.findIndex((c) => c.chapter.id === id);
  }

  schedule(index: number): Schedule {
    return this.chapters[index]!.schedule;
  }

  /** Chapter `index` as folded, with the library it is drawn with. */
  folded(index: number): { folded: Folded; library: Library } {
    const c = this.chapters[index]!;
    return { folded: c.folded, library: c.chapter.library };
  }

  /** The notes chapter `index` plays, in seconds into it played alone. */
  notes(index: number): ScheduledNote[] {
    const c = this.chapters[index]!;
    return notesOf(c.folded.script, c.schedule);
  }

  /** The params as they stand at the end of a chapter. */
  params(index: number): Scene["params"] {
    return this.chapters[index]!.folded.end.params;
  }

  /** Whether a chapter opens a new scene (and so has a cut before it in sequence). */
  opens(index: number): boolean {
    return index > 0 && this.chapters[index]!.chapter.beat.scene !== undefined;
  }

  /**
   * When a moment of chapter `index` comes, in seconds into the chapter
   * played alone: "start", "end", or a word of its narration as a
   * step's "at" names it ("spiral", "spiral#2", "l2:spiral"), on the
   * narration's timing as far as it is known. Throws a BeatError naming
   * the words there are when the chapter does not say the word.
   */
  moment(index: number, at: string): number {
    const c = this.chapters[index]!;
    if (at === "start") {
      return 0;
    }
    if (at === "end") {
      return c.schedule.duration;
    }
    const found = findBeatWord(at, c.folded.lines);
    const line = c.schedule.lines.find((l) => l.id === found.line.id);
    return line?.words[found.word] ?? c.schedule.duration;
  }

  /** The time a chapter takes to play, including its scene cut in sequence. */
  duration(index: number, mode: PlayMode): number {
    const c = this.chapters[index]!;
    return c.schedule.duration + (mode === "sequence" ? this.cut(index) : 0);
  }

  /** How long the scene cut before chapter `index` takes in sequence. */
  cut(index: number): number {
    if (!this.opens(index)) {
      return 0;
    }
    return zoomOf(this.chapters[index]!.chapter.beat.scene) === undefined
      ? SCENE_TRANSITION
      : ZOOM_TRANSITION;
  }

  /**
   * When the steps of chapter `index` before its first line are done.
   * A zoom shows the scene it moves through as it stands then, so in
   * sequence those steps are over by the time the camera arrives, and
   * the chapter holds that picture until then rather than playing
   * their entrances again.
   */
  settled(index: number): number {
    let t = 0;
    for (const s of this.chapters[index]!.schedule.changes) {
      if (s.cue.line === null) {
        t = Math.max(t, s.end);
      }
    }
    return t;
  }

  /**
   * When step `step` (from 0) of chapter `index` is done: a change's end,
   * or a line's start. A still of the state after a step shows its clocks
   * at this time.
   */
  stepTime(index: number, step: number): number {
    const c = this.chapters[index]!;
    const change = c.schedule.changes.find((s) => s.cue.step === step);
    if (change !== undefined) {
      return change.end;
    }
    const says = c.folded.script.slice(0, step + 1).filter(isSay).length;
    const line = c.folded.lines[says - 1];
    return c.schedule.lines.find((l) => l.id === line?.id)?.start ?? 0;
  }

  /**
   * What playback time sets by itself at time `t` into chapter
   * `index`: its clocks, and where its relaxing params have drained to.
   * A still draws its moment with these.
   */
  timed(
    index: number,
    t: number,
    holds: Holds = NO_HOLDS,
  ): Record<string, number> {
    return { ...this.levels(index, t, holds), ...this.clocks(index, t, holds) };
  }

  /**
   * Where the relaxing params of chapter `index` stand at time `t` into
   * it when no one touches them. Each drains from its declared value as
   * if the session had played straight through from the chapter that
   * declared it, held where `holds` says, as a clock counts. An animate
   * takes it from where it has drained to, and it drains again from
   * where the animate leaves it. So a film or a video, where no one
   * clicks, shows the leak the scene is about, and any moment of it is
   * drawn the same however it was reached.
   */
  levels(
    index: number,
    t: number,
    holds: Holds = NO_HOLDS,
  ): Record<string, number> {
    const out: Record<string, number> = {};
    const params = this.chapters[index]!.folded.start.params;
    for (const [name, def] of Object.entries(params)) {
      if (relaxOf(def) !== undefined) {
        out[name] = this.#level(index, name, t, holds);
      }
    }
    return out;
  }

  #level(index: number, name: string, t: number, holds: Holds): number {
    const c = this.chapters[index]!;
    const def = c.folded.start.params[name]!;
    const relax = relaxOf(def)!;
    // Where the chapter takes it up: declared here, or as the chapter
    // before left it, which drained it too.
    const before = this.chapters[index - 1];
    let value =
      before !== undefined &&
      c.chapter.beat.params?.[name] === undefined &&
      relaxOf(before.folded.end.params[name]) !== undefined
        ? this.#level(
            index - 1,
            name,
            before.schedule.duration + (holds.get(index - 1) ?? 0),
            holds,
          )
        : (paramValue(def) as number);
    let since = 0;
    const animates = c.schedule.changes
      .filter((s) => {
        const step = c.folded.script[s.cue.step];
        return (
          step !== undefined &&
          "animate" in step &&
          step.animate === name &&
          typeof step.to === "number"
        );
      })
      .sort((a, b) => a.start - b.start);
    for (const s of animates) {
      if (s.start > t) {
        break;
      }
      const to = (c.folded.script[s.cue.step] as AnimateStep).to as number;
      value = relaxed(value, relax, s.start - since);
      if (t < s.end) {
        const raw = (t - s.start) / Math.max(1e-6, s.end - s.start);
        return lerp(value, to, ease(s.cue.ease, raw));
      }
      value = to;
      since = s.end;
    }
    return relaxed(value, relax, t - since);
  }

  /** Whether param `name` scrubs the story through chapter `index`. */
  scrubs(index: number, name: string): boolean {
    const c = this.chapters[index];
    return c !== undefined && isScrub(c.folded.start.params[name]);
  }

  /**
   * Where number param `name` stands at time `t` into chapter `index`,
   * played alone, as its script moves it: what the player draws it at
   * when no one has set it. Undefined when the chapter has no such
   * param.
   */
  valueAt(index: number, name: string, t: number): number | undefined {
    const c = this.chapters[index]!;
    let value = paramValue(c.folded.start.params[name]);
    if (typeof value !== "number") {
      return undefined;
    }
    // In the order the player applies them, each from where the ones
    // before it left the param.
    for (const s of c.schedule.changes) {
      const step = c.folded.script[s.cue.step];
      if (
        step === undefined ||
        !("animate" in step) ||
        step.animate !== name ||
        t < s.start
      ) {
        continue;
      }
      const targets = animateTargets(step);
      if (!targets.every((v) => typeof v === "number")) {
        continue;
      }
      if (t < s.end) {
        value = animateValue(step, s, value, t);
      } else if (step.back !== true && step.times === undefined) {
        value = targets.at(-1) as number;
      }
    }
    return value;
  }

  /**
   * When node `id` is in the scene during chapter `index`, in seconds
   * into it played alone: from the start, or once the step that adds it
   * is done, until the end, or until the step that takes it away
   * begins. Null when it is never there.
   */
  shown(index: number, id: string): { from: number; to: number } | null {
    const c = this.chapters[index]!;
    const has = (scene: Scene) => scene.nodes.some((n) => n.id === id);
    let from: number | null = has(c.folded.start) ? 0 : null;
    let to: number | null = null;
    c.folded.states.forEach((state, k) => {
      const change = c.schedule.changes.find((s) => s.cue.step === k);
      if (change === undefined || to !== null) {
        return;
      }
      if (from === null && has(state)) {
        from = change.end;
      } else if (from !== null && !has(state)) {
        to = change.start;
      }
    });
    return from === null ? null : { from, to: to ?? c.schedule.duration };
  }

  /** The clock params of chapter `index` at time `t` into it. */
  clocks(
    index: number,
    t: number,
    holds: Holds = NO_HOLDS,
  ): Record<string, number> {
    const out: Record<string, number> = {};
    const params = this.chapters[index]!.folded.start.params;
    for (const [name, def] of Object.entries(params)) {
      const start = paramValue(def);
      if (isClock(def) && typeof start === "number") {
        out[name] =
          start +
          this.#counted(index, name, holds) +
          this.#elapsed(index, name, t);
      }
    }
    return out;
  }

  /**
   * The seconds a clock counts over the first `t` seconds of chapter
   * `index`: `t` itself at its usual rate of 1, and otherwise its rate
   * summed over the chapter, as the chapter's animates of "t.rate" move
   * it, and held past its end at the rate the chapter leaves it at.
   */
  #elapsed(index: number, name: string, t: number): number {
    const c = this.chapters[index]!;
    const rate = clockRate(c.folded.start.params[name]) ?? 1;
    const changes = c.schedule.changes.flatMap((s) => {
      const step = c.folded.script[s.cue.step] as ChangeStep;
      return "animate" in step && step.animate === `${name}.rate`
        ? [{ step, s }]
        : [];
    });
    return changes.length === 0 && rate === 1
      ? t
      : clockElapsed(rate, changes, t);
  }

  /**
   * The seconds a clock counted before chapter `index`: what each of
   * the chapters back to the one that declared it counted, and any time
   * they were held at their ends, at the rate they ended at.
   */
  #counted(index: number, name: string, holds: Holds): number {
    let total = 0;
    for (let i = index; i > 0; i--) {
      const before = this.chapters[i - 1]!;
      if (
        this.chapters[i]!.chapter.beat.params?.[name] !== undefined ||
        !isClock(before.folded.end.params[name])
      ) {
        break;
      }
      total += this.#elapsed(
        i - 1,
        name,
        before.schedule.duration + (holds.get(i - 1) ?? 0),
      );
    }
    return total;
  }
}
