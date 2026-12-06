/**
 * The story's timeline: every turn laid end to end, as they play in
 * sequence, with each scene cut at the head of the turn that opens a new
 * scene. The scrubber spans it, so a story reads as one video rather
 * than one per turn.
 *
 * Story time is seconds from the start of the first turn. A turn played
 * alone skips its cut, so its moments sit after the cut within its span;
 * everything else maps one to one.
 *
 * The viewer and a video of the story both lay turns out by this one
 * module, so a video plays what the viewer plays. It imports nothing
 * but types, since the viewer bundles it.
 */

import type { Player } from "@vizmode/scene";

/** One turn's stretch of the story. */
export interface Span {
  readonly start: number;
  readonly end: number;
  /** The scene cut at its head, in seconds; zero unless it opens a scene. */
  readonly cut: number;
  /** Whether it opens a new scene: a chapter of the story. */
  readonly scene: boolean;
}

export interface Timeline {
  readonly spans: readonly Span[];
  readonly total: number;
}

/** A division between turns, as a fraction of the story. */
export interface Tick {
  readonly at: number;
  readonly scene: boolean;
}

/**
 * Lays out turns from their lengths in sequence, each counting its cut,
 * and the cut itself.
 */
export function timeline(
  turns: readonly { readonly duration: number; readonly cut: number }[],
): Timeline {
  const spans: Span[] = [];
  let at = 0;
  for (const t of turns) {
    const duration = Math.max(0, t.duration);
    spans.push({
      start: at,
      end: at + duration,
      cut: Math.min(t.cut, duration),
      scene: t.cut > 0,
    });
    at += duration;
  }
  return { spans, total: at };
}

/**
 * The story's timeline for a player's chapters: each turn as long as it
 * plays in sequence, with its scene cut, if it opens a scene.
 */
export function storyTimeline(
  player: Pick<Player, "length" | "duration" | "opens">,
): Timeline {
  return timeline(
    Array.from({ length: player.length }, (_, i) => ({
      duration: player.duration(i, "sequence"),
      cut: player.opens(i)
        ? player.duration(i, "sequence") - player.duration(i, "alone")
        : 0,
    })),
  );
}

/**
 * The turn playing at story time `t`, and how far into it, counting its
 * cut. A moment on a boundary belongs to the turn that starts there; the
 * story's end belongs to the last turn, at its end.
 */
export function locate(
  tl: Timeline,
  t: number,
): { index: number; offset: number } {
  const n = tl.spans.length;
  if (n === 0) {
    return { index: -1, offset: 0 };
  }
  const at = Math.min(Math.max(0, t), tl.total);
  // Turns of no length start and end on the same moment; the first turn
  // with any of it still to come is the one playing.
  const index = tl.spans.findIndex((s) => at < s.end);
  const i = index < 0 ? n - 1 : index;
  const span = tl.spans[i]!;
  return { index: i, offset: at - span.start };
}

/**
 * Story time of `t` seconds into turn `index`, as it plays: in sequence,
 * counting its cut, or alone, without one.
 */
export function storyTime(
  tl: Timeline,
  index: number,
  t: number,
  mode: "alone" | "sequence",
): number {
  const span = tl.spans[index];
  if (span === undefined) {
    return 0;
  }
  const at = span.start + (mode === "alone" ? span.cut : 0) + Math.max(0, t);
  return Math.min(at, span.end);
}

/** Every moment a turn starts, and the story's end. */
export function boundaries(tl: Timeline): number[] {
  const out: number[] = [];
  for (const s of tl.spans) {
    if (out.at(-1) !== s.start) {
      out.push(s.start);
    }
  }
  if (out.at(-1) !== tl.total) {
    out.push(tl.total);
  }
  return out;
}

/**
 * Where a scrub at `t` lands: on the nearest boundary when it is within
 * `radius`, otherwise at `t` itself. A boundary pulls only a pointer
 * already close to it, as snapping does in any editor.
 */
export function snap(tl: Timeline, t: number, radius: number): number {
  let best = t;
  let gap = radius;
  for (const b of boundaries(tl)) {
    if (Math.abs(b - t) <= gap) {
      best = b;
      gap = Math.abs(b - t);
    }
  }
  return Math.min(Math.max(0, best), tl.total);
}

/**
 * How far back from a boundary still counts as being at it, for the
 * step back: while a turn has only just begun, stepping back goes to the
 * turn before rather than to its own start, as "previous track" does.
 */
const STEP_BACK_SLACK = 1;

/**
 * The next or previous moment a turn starts (or the story ends), from
 * `t`. With `scenes`, only the moments a new scene opens count, besides
 * the story's start and end.
 */
export function step(
  tl: Timeline,
  t: number,
  direction: 1 | -1,
  scenes = false,
): number {
  const stops = boundaries(tl).filter(
    (b) =>
      !scenes ||
      b === 0 ||
      b === tl.total ||
      tl.spans.some((s) => s.scene && s.start === b),
  );
  if (direction > 0) {
    return stops.find((b) => b > t + 1e-3) ?? tl.total;
  }
  return stops.findLast((b) => b <= t - STEP_BACK_SLACK) ?? 0;
}

/**
 * The divisions to mark on the scrubber: one where each turn after the
 * first begins, stronger where it opens a new scene. A turn of no length
 * shares its mark with the next, and the stronger kind wins.
 */
export function ticks(tl: Timeline): Tick[] {
  if (tl.total <= 0) {
    return [];
  }
  const out: Tick[] = [];
  for (const s of tl.spans.slice(1)) {
    if (s.start >= tl.total) {
      break;
    }
    const at = s.start / tl.total;
    const last = out.at(-1);
    if (last?.at === at) {
      out[out.length - 1] = { at, scene: last.scene || s.scene };
    } else {
      out.push({ at, scene: s.scene });
    }
  }
  return out;
}
