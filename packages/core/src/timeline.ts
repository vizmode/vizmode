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

/**
 * What the story says of one param that scrubs it, turn by turn: a
 * number the script only ever moves upward, so that each value it
 * holds names a moment, which a control on it moves the story to.
 */
export interface Scrubbed {
  /** Whether the param scrubs the story through turn `index`. */
  readonly scrubs: (index: number) => boolean;
  /** Its value `t` seconds into turn `index`, played alone. */
  readonly value: (index: number, t: number) => number;
  /**
   * When the control that moves it is on screen during turn `index`,
   * in seconds into it played alone, or null when it is not there.
   * Without it the control is within reach wherever the param scrubs,
   * as an orbit's is, which belongs to no one node's stay.
   */
  readonly shown?: (index: number) => { from: number; to: number } | null;
}

/** A stretch of the story, in story time, and the turns it runs over. */
export interface Reach {
  readonly from: number;
  readonly to: number;
  readonly first: number;
  readonly last: number;
}

/**
 * How far a control on a param that scrubs the story reaches from turn
 * `index`: across every turn around it through which the param scrubs
 * and the control stays on screen, carried from turn to turn and scene
 * to scene, from the moment it comes to the moment it goes. So a drag
 * never takes the story where its control is not, and the thumb never
 * leaves the finger. Null when the param does not scrub the story
 * there, or the control is not on screen in that turn.
 */
export function reach(
  tl: Timeline,
  index: number,
  scrub: Scrubbed,
): Reach | null {
  const shown = (i: number) =>
    scrub.shown === undefined ? { from: 0, to: Infinity } : scrub.shown(i);
  /** A turn's length played alone, as `shown` counts: without its cut. */
  const length = (i: number) =>
    tl.spans[i]!.end - tl.spans[i]!.start - tl.spans[i]!.cut;
  const here =
    tl.spans[index] !== undefined && scrub.scrubs(index) ? shown(index) : null;
  if (here === null) {
    return null;
  }
  let first = index;
  let from = here.from;
  while (from <= 0 && first > 0 && scrub.scrubs(first - 1)) {
    const before = shown(first - 1);
    if (before === null || before.to < length(first - 1) - 1e-6) {
      break;
    }
    first--;
    from = before.from;
  }
  let last = index;
  let to = here.to;
  while (
    to >= length(last) - 1e-6 &&
    last + 1 < tl.spans.length &&
    scrub.scrubs(last + 1)
  ) {
    const after = shown(last + 1);
    if (after === null || after.from > 0) {
      break;
    }
    last++;
    to = after.to;
  }
  const a = tl.spans[first]!;
  const b = tl.spans[last]!;
  return {
    // Shown from a turn's start, a control came through the cut into
    // it, carried, and is on screen for all of it.
    from: from <= 0 ? a.start : Math.min(a.start + a.cut + from, a.end),
    to: Math.min(b.start + b.cut + to, b.end),
    first,
    last,
  };
}

/**
 * The moment within `within` at which a param that scrubs the story
 * first reaches `value`: where the stretch begins for a value at or
 * below where the param stands there, where it ends for one the story
 * never gets to. Every moment it lands on is one the story plays, and a
 * value always lands on the same moment, however the control got there.
 */
export function reaching(
  tl: Timeline,
  scrub: Scrubbed,
  value: number,
  within: Reach,
): number {
  const at = (t: number): number => {
    // Within the stretch's turns: its end is the last turn's end, not
    // the start of the turn after it.
    const i = Math.min(
      Math.max(locate(tl, t).index, within.first),
      within.last,
    );
    const span = tl.spans[i]!;
    return scrub.value(i, Math.max(0, t - span.start - span.cut));
  };
  let lo = within.from;
  let hi = within.to;
  if (!(at(lo) < value)) {
    return lo;
  }
  if (at(hi) < value) {
    return hi;
  }
  // The param never falls, so every moment before it reaches the value
  // comes before every moment after.
  while (hi - lo > 1e-4) {
    const mid = (lo + hi) / 2;
    if (at(mid) < value) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi;
}
