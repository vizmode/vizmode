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
import type { Value } from "./expr.ts";
import type { Integrand } from "./integral.ts";
import { Running, compileIntegrand, nextCut } from "./integral.ts";
import { animateValue, clockElapsed } from "./motion.ts";
import type { Scene } from "./scene.ts";
import {
  EMPTY_SCENE,
  clockRate,
  integrandOf,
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

/**
 * How the user's values have run since they took over a chapter, for
 * the params that integrate a rate: when they took over, where each of
 * those params stood then, and the user's values at any moment after,
 * which hold over the script's.
 */
export interface UserCourse {
  /** Seconds into the chapter, played alone, when the user's values took over. */
  readonly at: number;
  /** Where each param that integrates a rate stood at `at`. */
  readonly from: Readonly<Record<string, number>>;
  /** The user's values at `t` seconds into the chapter. */
  values(t: number): Readonly<Record<string, number | boolean>>;
  /**
   * When the user's values change course: when each was set, and when
   * a value gliding to where the user set it arrives.
   */
  readonly cuts: readonly number[];
  /** Whether one of the user's values moves all the time, as one draining does. */
  readonly continuous: boolean;
}

/** Each chapter's compiled rates, by the param that integrates each. */
const integrands = new WeakMap<Folded, Map<string, Integrand | null>>();

/**
 * The running integrals of a chapter's schedule, or of a user's course
 * through it, kept with the schedule they were summed on.
 */
const runs = new WeakMap<
  object,
  { readonly schedule: Schedule; readonly runs: Map<string, Running> }
>();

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

  /**
   * The clock params of chapter `index` at time `t` into it, and the
   * params that integrate a rate, which are clocks whose rate is an
   * expression.
   */
  clocks(
    index: number,
    t: number,
    holds: Holds = NO_HOLDS,
  ): Record<string, number> {
    const out: Record<string, number> = {};
    const params = this.chapters[index]!.folded.start.params;
    for (const [name, def] of Object.entries(params)) {
      const start = paramValue(def);
      if (integrandOf(def) !== undefined) {
        out[name] = this.integral(index, name, t, holds);
      } else if (isClock(def) && typeof start === "number") {
        out[name] =
          start +
          this.#counted(index, name, holds) +
          this.#elapsed(index, name, t);
      }
    }
    return out;
  }

  /**
   * Where param `name`, which integrates a rate, stands at time `t`
   * into chapter `index`: its declared value, plus its rate integrated
   * over every chapter back to the one that declared it, each held at
   * its end as `holds` says, and over this one up to `t`. With `user`,
   * from where it stood when the user's values took over, integrated
   * on from then with the user's values over the script's. A rate that
   * cannot be read counts as 0, which a check refuses before a beat
   * commits.
   */
  integral(
    index: number,
    name: string,
    t: number,
    holds: Holds = NO_HOLDS,
    user?: UserCourse,
  ): number {
    const def = this.chapters[index]!.folded.start.params[name];
    const start = paramValue(def);
    if (integrandOf(def) === undefined || typeof start !== "number") {
      return Number.NaN;
    }
    if (user !== undefined) {
      return (
        (user.from[name] ?? start) +
        this.#running(index, name, holds, user).at(t)
      );
    }
    let before = 0;
    for (let i = index; i > 0; i--) {
      const prev = this.chapters[i - 1]!;
      if (
        this.chapters[i]!.chapter.beat.params?.[name] !== undefined ||
        integrandOf(prev.folded.end.params[name]) === undefined
      ) {
        break;
      }
      before += this.#running(i - 1, name, holds).at(
        prev.schedule.duration + (holds.get(i - 1) ?? 0),
      );
    }
    return start + before + this.#running(index, name, holds).at(t);
  }

  /**
   * The running integral of param `name`'s rate through chapter
   * `index`, from its start, or from when the user's values took over,
   * kept with the chapter's schedule (or the user's course) so each
   * piece is summed once.
   */
  #running(
    index: number,
    name: string,
    holds: Holds,
    user?: UserCourse,
  ): Running {
    const c = this.chapters[index]!;
    let compiled = integrands.get(c.folded);
    if (compiled === undefined) {
      compiled = new Map();
      integrands.set(c.folded, compiled);
    }
    let integrand = compiled.get(name);
    if (integrand === undefined) {
      try {
        integrand = compileIntegrand(name, c.folded.start.params);
      } catch {
        integrand = null;
      }
      compiled.set(name, integrand);
    }
    // Earlier chapters' holds count only where the rate reads a clock or
    // a draining param, which carry on through them.
    const key =
      integrand?.continuous === true
        ? `${name} ${JSON.stringify([...holds].filter(([i]) => i < index))}`
        : name;
    const memo = user ?? c.schedule;
    let kept = runs.get(memo);
    if (kept === undefined || kept.schedule !== c.schedule) {
      kept = { schedule: c.schedule, runs: new Map() };
      runs.set(memo, kept);
    }
    const found = kept.runs.get(key);
    if (found !== undefined) {
      return found;
    }
    const made =
      integrand === null
        ? new Running(
            () => 0,
            0,
            () => Infinity,
          )
        : this.#course(index, integrand, holds, user);
    kept.runs.set(key, made);
    return made;
  }

  /**
   * The running integral of `integrand` through chapter `index`: the
   * rate at each moment, as the script moves what it reads and the
   * user's values hold over it, and where the rate changes course.
   */
  #course(
    index: number,
    integrand: Integrand,
    holds: Holds,
    user?: UserCourse,
  ): Running {
    const c = this.chapters[index]!;
    const defs = c.folded.start.params;
    const reads = new Set(integrand.reads);
    // A clock read counts on from what it counted before this chapter.
    const counted = new Map<string, number>();
    for (const p of reads) {
      const start = paramValue(defs[p]);
      if (isClock(defs[p]) && typeof start === "number") {
        counted.set(p, start + this.#counted(index, p, holds));
      }
    }
    const at = (tau: number) => {
      const mine = user?.values(tau);
      return (p: string): Value | undefined => {
        const set = mine?.[p];
        if (set !== undefined) {
          return set;
        }
        const def = defs[p];
        const clock = counted.get(p);
        if (clock !== undefined) {
          return clock + this.#elapsed(index, p, tau);
        }
        if (relaxOf(def) !== undefined) {
          return this.#level(index, p, tau, holds);
        }
        const value = paramValue(def);
        return typeof value === "boolean"
          ? this.#flagAt(index, p, tau)
          : this.valueAt(index, p, tau);
      };
    };
    const breaks = new Set<number>(user?.cuts ?? []);
    const live: [number, number][] = [];
    for (const s of c.schedule.changes) {
      const step = c.folded.script[s.cue.step];
      if (
        step === undefined ||
        !("animate" in step) ||
        !reads.has(step.animate)
      ) {
        continue;
      }
      breaks.add(s.start);
      breaks.add(s.end);
      for (const stage of s.stages ?? []) {
        breaks.add(stage.start);
        breaks.add(stage.end);
      }
      const times = s.cue.times;
      if (times !== undefined) {
        // Each swing out and each swing home is a piece of its own.
        for (let k = 1; k < 2 * times; k++) {
          breaks.add(s.start + ((s.end - s.start) * k) / (2 * times));
        }
      }
      if (s.end > s.start) {
        live.push([s.start, s.end]);
      }
    }
    const sorted = [...breaks].sort((a, b) => a - b);
    const continuous = integrand.continuous || user?.continuous === true;
    return new Running(
      (tau) => integrand.rate(at(tau)),
      user?.at ?? 0,
      (x) => nextCut(x, sorted, live, continuous),
    );
  }

  /**
   * Where true/false param `name` stands at time `t` into chapter
   * `index` as its script flips it: as the player draws it, flipped
   * once the step that flips it is done.
   */
  #flagAt(index: number, name: string, t: number): boolean {
    const c = this.chapters[index]!;
    let value = paramValue(c.folded.start.params[name]) === true;
    for (const s of c.schedule.changes) {
      const step = c.folded.script[s.cue.step];
      if (
        step !== undefined &&
        "animate" in step &&
        step.animate === name &&
        typeof step.to === "boolean" &&
        t >= s.end
      ) {
        value = step.to;
      }
    }
    return value;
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
