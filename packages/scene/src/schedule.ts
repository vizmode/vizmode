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

import type { Cue, Folded, Line } from "./beat.ts";

/** The voice's pace, measured on ElevenLabs (notebooks/foundations.md). */
export const CHARS_PER_SECOND = 15.5;

/** A breath between lines. */
export const LINE_GAP = 0.35;

/** How long a change runs when nothing says otherwise. */
export const DEFAULT_DURATION = 0.9;

/** Changes never run shorter than this, so motion stays readable. */
export const MIN_DURATION = 0.25;

/** Quiet after the last line before a beat counts as finished. */
export const TAIL = 0.6;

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
}

export interface ScheduledChange {
  readonly cue: Cue;
  readonly start: number;
  readonly end: number;
}

export interface Schedule {
  readonly lines: readonly ScheduledLine[];
  readonly changes: readonly ScheduledChange[];
  readonly duration: number;
}

/** A line's length in seconds when its audio is not known yet. */
export function estimateDuration(text: string): number {
  return Math.max(1, text.length / CHARS_PER_SECOND);
}

/**
 * Resolves a folded beat's cues against line timing. `timing` holds
 * whatever lines have audio; the rest are estimated.
 */
export function schedule(
  folded: Pick<Folded, "lines" | "cues">,
  timing: ReadonlyMap<string, LineTiming>,
): Schedule {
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
    const duration = t?.duration ?? estimateDuration(line.text);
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
    });
    cursor = start + duration + LINE_GAP;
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
    let start: number;
    switch (cue.start.kind) {
      case "beat-start":
        start = 0;
        break;
      case "line-start":
        start = lineById.get(cue.start.line)!.start;
        break;
      case "line-end":
        start = lineById.get(cue.start.line)!.end;
        break;
      case "word":
        start = lineById.get(cue.start.line)!.words[cue.start.word]!;
        break;
      case "after": {
        const before = byStep.get(cue.start.step);
        start = before === undefined ? 0 : resolve(before, depth + 1).end;
        break;
      }
    }
    let end: number;
    switch (cue.span.kind) {
      case "default":
        end = start + DEFAULT_DURATION;
        break;
      case "line":
        end = lineById.get(cue.span.line)!.end;
        break;
      case "word": {
        const line = lineById.get(cue.span.line)!;
        const next = line.words[cue.span.word + 1];
        end = next ?? line.end;
        break;
      }
    }
    end = Math.max(end, start + MIN_DURATION);
    const scheduled = { cue, start, end };
    changes.set(cue.step, scheduled);
    return scheduled;
  };
  const ordered = folded.cues.map((c) => resolve(c, 0));
  const lastLine = lines.at(-1);
  const duration = Math.max(
    lastLine === undefined ? 0 : lastLine.end + TAIL,
    ...ordered.map((c) => c.end),
  );
  return { lines, changes: ordered, duration };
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
    return { starts: alignment.starts, duration };
  }
  const n = alignment.starts.length;
  const starts = [...text].map(
    (_, i) =>
      alignment.starts[Math.min(n - 1, Math.floor((i / text.length) * n))] ?? 0,
  );
  return { starts, duration };
}
