/**
 * Turning a beat's symbolic timing into seconds.
 *
 * Narration is the clock. Each line lasts as long as its audio, and each
 * word starts where the speech service's character timing says. A line
 * whose audio has not arrived is estimated from its length at the
 * voice's measured pace. When the real timing arrives the schedule is
 * resolved again, and only what has not yet started moves.
 *
 * Nothing here is stored. A beat's schedule is a pure function of its
 * cues and its lines' timing, so seeking and export recompute it.
 */

import type {
  Anchor,
  Cue,
  Folded,
  Line,
  Stagger,
  Stages,
  Step,
} from "./beat.ts";
import type { Audience } from "./audience.ts";
import { AUDIENCE, audienceSettings } from "./audience.ts";
import type { Citation } from "./scene.ts";
import type { Voice } from "./sound.ts";
import { NOTE_RELEASE, resolvePlay } from "./sound.ts";

/** The voice's pace, measured on ElevenLabs (notebooks/foundations.md). */
export const CHARS_PER_SECOND = 15.5;

/** A breath between lines. */
export const LINE_GAP = AUDIENCE.general.gap;

/** How long a change runs when nothing says otherwise. */
export const DEFAULT_DURATION = 0.9;

/** Changes never run shorter than this, so motion stays readable. */
export const MIN_DURATION = 0.25;

/**
 * How long one there-and-back of a gesture takes when nothing says
 * otherwise: a flick or a nod, quick but still seen as a movement.
 */
export const SWING = 0.4;

/** Quiet after the last line before a beat counts as finished. */
export const TAIL = 0.6;

/**
 * The quiet after a line marked `rest`, in seconds, in place of the
 * breath that follows any other: long enough for a viewer to reach the
 * control the line invites them to try, short enough not to read as a
 * stall. One length for every story and audience, the player's to set;
 * a beat says only where a rest goes, never how long, since beats have
 * no seconds. It follows the line's real audio, as the breath does.
 */
export const REST = 2.5;

/** Character timing for a line's audio, in seconds from its start. */
export interface LineTiming {
  /** Start time of each character of the line's text. */
  readonly starts: readonly number[];
  /** The audio's length. */
  readonly duration: number;
}

export interface ScheduledLine {
  readonly id: string;
  readonly text: string;
  readonly start: number;
  readonly end: number;
  /** Absolute start time of each word. */
  readonly words: readonly number[];
  /** True when the timing came from real audio, false when estimated. */
  readonly spoken: boolean;
  /** Where the line's claim comes from, when it says. */
  readonly cite?: Citation;
  /** Whether a rest follows the line: `REST` seconds of quiet. */
  readonly rest?: true;
}

export interface ScheduledChange {
  readonly cue: Cue;
  readonly start: number;
  readonly end: number;
  /** A staggered change's items, in the cue's order, each with its own times. */
  readonly items?: readonly ScheduledItem[];
  /** An animate's stages, one per value it goes through, in order. */
  readonly stages?: readonly ScheduledStage[];
}

export interface ScheduledStage {
  readonly start: number;
  readonly end: number;
}

export interface ScheduledItem {
  /** The nodes, or pulsed names, that go together. */
  readonly names: readonly string[];
  readonly start: number;
  readonly end: number;
}

/**
 * In an even stagger, each item starts this fraction of an item's
 * duration after the one before, so they overlap and read as one
 * gesture rather than a list of separate ones.
 */
export const STAGGER = 0.5;

/** A note in a sequence is never let go sooner than this, in seconds. */
const SHORTEST_NOTE = 0.08;

export interface Schedule {
  readonly lines: readonly ScheduledLine[];
  readonly changes: readonly ScheduledChange[];
  readonly duration: number;
}

/**
 * A line's length in seconds when its audio is not known yet, at the
 * voice's pace times `speed`.
 */
export function estimateDuration(text: string, speed = 1): number {
  return Math.max(1, text.length / (CHARS_PER_SECOND * speed));
}

/**
 * Resolves a folded beat's cues against line timing. `timing` holds
 * whatever lines have audio; the rest are estimated, at the pace the
 * story's audience is spoken to, which also sets the breath between
 * lines. A line marked `rest` is followed by `REST` instead, before the
 * next line or the beat's end, and whatever is timed to come later
 * moves with it.
 */
export function schedule(
  folded: Pick<Folded, "lines" | "cues">,
  timing: ReadonlyMap<string, LineTiming>,
  audience?: Audience,
): Schedule {
  const pace = audienceSettings(audience);
  const changes = new Map<number, ScheduledChange>();
  const byStep = new Map(folded.cues.map((c) => [c.step, c]));

  // Changes before the first line run at the start of the beat, and the
  // first line waits for them, so the picture is set before it is named.
  let lead = 0;
  for (const cue of folded.cues) {
    if (cue.line === null && cue.start.kind === "beat-start") {
      lead = Math.max(lead, DEFAULT_DURATION);
    }
  }

  const lines: ScheduledLine[] = [];
  let cursor = lead > 0 ? lead : 0.2;
  for (const line of folded.lines) {
    const t = timing.get(line.id);
    const duration = t?.duration ?? estimateDuration(line.text, pace.speed);
    const start = cursor;
    const words = line.words.map(
      (w) => start + wordTime(line, w.start, t, duration),
    );
    lines.push({
      id: line.id,
      text: line.text,
      start,
      end: start + duration,
      words,
      spoken: t !== undefined,
      ...(line.cite === undefined ? {} : { cite: line.cite }),
      ...(line.rest === true ? { rest: true } : {}),
    });
    cursor = start + duration + (line.rest === true ? REST : pace.gap);
  }
  const lineById = new Map(lines.map((l) => [l.id, l]));

  const resolve = (cue: Cue, depth: number): ScheduledChange => {
    const done = changes.get(cue.step);
    if (done !== undefined) {
      return done;
    }
    if (depth > folded.cues.length) {
      throw new Error("changes wait on each other in a cycle");
    }
    const at = (anchor: Anchor): number => {
      switch (anchor.kind) {
        case "beat-start":
          return 0;
        case "line-start":
          return lineById.get(anchor.line)!.start;
        case "line-end":
          return lineById.get(anchor.line)!.end;
        case "word":
          return lineById.get(anchor.line)!.words[anchor.word]!;
        case "after": {
          const before = byStep.get(anchor.step);
          return before === undefined ? 0 : resolve(before, depth + 1).end;
        }
      }
    };
    // Where the change ends when it starts at `start`: a span it names
    // ends where it ends, however late the change starts, except that
    // one ending at a line's end runs on past it as long as it must.
    const until = (start: number): number => {
      let end: number;
      switch (cue.span.kind) {
        case "default":
          // A gesture repeated takes as long as its swings take.
          end = start + Math.max(DEFAULT_DURATION, SWING * (cue.times ?? 0));
          break;
        case "line":
          end = toLineEnd(start, lineById.get(cue.span.line)!.end);
          break;
        case "word": {
          const line = lineById.get(cue.span.line)!;
          const next = line.words[cue.span.word + 1];
          end = next ?? toLineEnd(start, line.end);
          break;
        }
      }
      return Math.max(end, start + MIN_DURATION);
    };
    const start = at(cue.start);
    const end = until(start);
    // The last of several values may be named in a later line than the
    // step's; running "over" the line, it runs to the end of that one.
    const lastAnchor = cue.stages?.starts?.at(-1);
    const lastLine =
      lastAnchor === undefined || !("line" in lastAnchor)
        ? undefined
        : lineById.get(lastAnchor.line);
    const lastUntil = (s: number) =>
      cue.span.kind === "line" && lastLine !== undefined
        ? toLineEnd(s, lastLine.end)
        : until(s);
    const scheduled =
      cue.stages !== undefined
        ? staged(cue, cue.stages, start, end, at, lastUntil)
        : cue.stagger === null
          ? { cue, start, end }
          : staggered(cue, cue.stagger, start, end, at, until);
    changes.set(cue.step, scheduled);
    return scheduled;
  };
  const ordered = folded.cues.map((c) => resolve(c, 0));
  const lastLine = lines.at(-1);
  // A note rings past where it is let go, and the chapter waits for it
  // rather than cut it off as the next begins.
  const duration = Math.max(
    lastLine === undefined
      ? 0
      : lastLine.end + (lastLine.rest === true ? REST : TAIL),
    ...ordered.map((c) => c.end + (c.cue.play === true ? NOTE_RELEASE : 0)),
  );
  return { lines, changes: ordered, duration };
}

/**
 * Where a change that starts at `start` and runs to a line's end, at
 * `end`, ends. "To the end of the line" asks for the rest of the line,
 * which is long enough begun early in it; begun on its last word or at
 * its end, the rest is a few tenths of a second and the change would
 * jump. So it runs on into the pause and the next line as long as a
 * change given no span does: naming the line's end never makes a
 * change shorter than leaving it alone. The line's end is its audio's,
 * so this is resolved, as every span is, against the real narration.
 */
function toLineEnd(start: number, end: number): number {
  return Math.max(end, start + DEFAULT_DURATION);
}

/**
 * Times the items of a staggered change. Items given a word each start
 * on their words and run as the change would from there. Otherwise they
 * share the change's time, each starting a fraction of an item's
 * duration after the one before; when the change names no span, each
 * item takes the usual duration, so a longer list takes longer.
 */
function staggered(
  cue: Cue,
  stagger: Stagger,
  start: number,
  end: number,
  at: (anchor: Anchor) => number,
  until: (start: number) => number,
): ScheduledChange {
  const starts = stagger.starts;
  let items: ScheduledItem[];
  if (starts !== undefined) {
    items = stagger.items.map((names, i) => {
      const s = at(starts[i]!);
      return { names, start: s, end: until(s) };
    });
  } else {
    const n = stagger.items.length;
    const d =
      cue.span.kind === "default"
        ? DEFAULT_DURATION
        : Math.max(MIN_DURATION, (end - start) / (1 + STAGGER * (n - 1)));
    items = stagger.items.map((names, i) => {
      const s = start + i * STAGGER * d;
      return { names, start: s, end: s + d };
    });
  }
  if (cue.play === true && cue.span.kind === "default") {
    // Notes in a sequence are let go as the next one sounds, so a
    // melody stays a melody rather than piling up into a cluster. A
    // span the step names holds them all to it, as a sustain pedal does.
    items = items.map((item) => {
      const next = Math.min(
        ...items.filter((o) => o.start > item.start).map((o) => o.start),
      );
      return next < item.end
        ? { ...item, end: Math.max(item.start + SHORTEST_NOTE, next) }
        : item;
    });
  }
  return {
    cue,
    start: Math.min(...items.map((i) => i.start)),
    end: Math.max(...items.map((i) => i.end)),
    items,
  };
}

/**
 * Times the stages of an animate through several values. Stages given
 * a word each start on their words; otherwise they split the change's
 * span evenly. Each runs until the next begins, so the value moves on
 * without a pause, and the last runs as the change would from where it
 * starts: to the end of its line, or over its span.
 */
function staged(
  cue: Cue,
  stages: Stages,
  start: number,
  end: number,
  at: (anchor: Anchor) => number,
  until: (start: number) => number,
): ScheduledChange {
  const n = stages.count;
  const starts =
    stages.starts?.map(at) ??
    Array.from({ length: n }, (_, k) => start + (k * (end - start)) / n);
  const last = stages.starts === undefined ? end : until(starts[n - 1]!);
  const out = starts.map((s, k) => ({
    start: s,
    end: Math.max(s + 1e-6, k + 1 < n ? starts[k + 1]! : last),
  }));
  return { cue, start: out[0]!.start, end: out.at(-1)!.end, stages: out };
}

/** Seconds from a line's start to the character at `offset`. */
function wordTime(
  line: Line,
  offset: number,
  timing: LineTiming | undefined,
  duration: number,
): number {
  if (timing !== undefined) {
    const t = timing.starts[offset];
    if (t !== undefined) {
      return t;
    }
  }
  return (offset / Math.max(1, line.text.length)) * duration;
}

/**
 * Builds a line's timing from a speech service's character alignment.
 * The alignment's characters follow the text as spoken. Where they do
 * not match the text one for one, offsets are scaled proportionally.
 * The timing has a start for each UTF-16 unit, as word offsets count;
 * a character the service times as one, past the BMP, is two units.
 */
export function timingFromAlignment(
  text: string,
  alignment: {
    readonly chars: readonly string[];
    readonly starts: readonly number[];
    readonly ends: readonly number[];
  },
): LineTiming {
  const duration = alignment.ends.at(-1) ?? 0;
  if (alignment.chars.join("") === text) {
    if (alignment.chars.length === text.length) {
      return { starts: alignment.starts, duration };
    }
    const starts = alignment.chars.flatMap((c, k) =>
      Array.from({ length: c.length }, () => alignment.starts[k] ?? 0),
    );
    return { starts, duration };
  }
  const n = alignment.starts.length;
  const starts = Array.from(
    { length: text.length },
    (_, i) =>
      alignment.starts[Math.min(n - 1, Math.floor((i / text.length) * n))] ?? 0,
  );
  return { starts, duration };
}

/** A note of a play step, placed in its chapter's time. */
export interface ScheduledNote {
  /** The play step's index in the script. */
  readonly step: number;
  /** Which entry of the step's notes it belongs to. */
  readonly entry: number;
  /** The entry's label: "C4", or "C4+E4+G4" for a chord. */
  readonly label: string;
  readonly freq: number;
  readonly voice: Voice;
  /** When it sounds, in seconds into the chapter. */
  readonly start: number;
  /** When it is let go; it rings for its release after. */
  readonly end: number;
}

/**
 * Every note a chapter plays, in the order its steps are written, each
 * placed where its schedule puts it: all of a step's notes at its start
 * for a chord, or each entry on its own item for a sequence.
 */
export function notesOf(
  script: readonly Step[],
  sched: Schedule,
): ScheduledNote[] {
  const out: ScheduledNote[] = [];
  for (const change of sched.changes) {
    const step = script[change.cue.step];
    if (step === undefined || !("play" in step)) {
      continue;
    }
    let play: ReturnType<typeof resolvePlay>;
    try {
      play = resolvePlay(step.play);
    } catch {
      // Committed beats were checked; one that no longer resolves is silent.
      continue;
    }
    play.entries.forEach((entry, i) => {
      const item = change.items?.[i];
      for (const freq of entry.freqs) {
        out.push({
          step: change.cue.step,
          entry: i,
          label: entry.label,
          freq,
          voice: play.voice,
          start: item?.start ?? change.start,
          end: item?.end ?? change.end,
        });
      }
    });
  }
  return out;
}
