/**
 * The story's timeline, the player's own control, on Radix's Slider:
 * every turn end to end, a subtle tick where each turn begins and a
 * stronger one where a new scene opens, and in a view pinned to one
 * turn, that turn's stretch marked. Dragging snaps to the ticks unless
 * Shift is held. The arrow keys move by turns, with Shift by a second;
 * Page Up and Page Down move by scenes.
 *
 * No other surface has a timeline, so it is the one control of the
 * player's built here rather than in the design system (@vizmode/ui).
 */

import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { useId, useMemo, useRef } from "react";
import { Slider } from "radix-ui";
import { snap, step, ticks } from "../timeline.ts";
import type { UiActions, UiState } from "./store.ts";

/** How far Shift and an arrow key move the scrubber, in seconds. */
const FINE_STEP = 1;

/** How near a turn boundary, in pixels, a scrub must come to snap to it. */
const SNAP_PIXELS = 8;

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function Scrubber({
  s,
  actions,
}: {
  s: UiState;
  actions: UiActions;
}): ReactNode {
  const tl = s.timeline;
  const marks = useMemo(() => ticks(tl), [tl]);
  const shift = useRef(false);
  const root = useRef<HTMLSpanElement>(null);
  // Where the last key sent it, ahead of the store: keys pressed faster
  // than playback reports its position each step from the one before.
  // A position reported since takes over.
  const at = useRef(s.position);
  const reported = useRef(s.position);
  if (reported.current !== s.position) {
    reported.current = s.position;
    at.current = s.position;
  }
  const hint = useId();
  const total = Math.max(0.01, tl.total);
  const ownFirst = s.own === null ? undefined : tl.spans[s.own.first];
  const ownLast = s.own === null ? undefined : tl.spans[s.own.last];
  const own =
    ownFirst === undefined || ownLast === undefined
      ? undefined
      : { start: ownFirst.start, end: ownLast.end };
  const pct = (t: number) => `${(100 * t) / total}%`;
  const keep = (e: PointerEvent) => {
    shift.current = e.shiftKey;
  };
  // A scrub ends when the pointer lets go, however it lets go: lifted,
  // cancelled by the system, or its capture lost. Radix commits only a
  // value that changed, so a scrub that ended where it began (a touch on
  // the thumb, snapped back to the turn boundary it rested on) was never
  // ended, and the play button, waiting for it, did nothing.
  const scrubbing = useRef(false);
  const release = () => {
    if (scrubbing.current) {
      scrubbing.current = false;
      actions.seeked();
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const t = at.current;
    const by = (direction: 1 | -1): number =>
      e.shiftKey ? t + direction * FINE_STEP : step(tl, t, direction);
    const to =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? by(1)
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? by(-1)
          : e.key === "PageUp"
            ? step(tl, t, 1, true)
            : e.key === "PageDown"
              ? step(tl, t, -1, true)
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? tl.total
                  : null;
    if (to === null) {
      return;
    }
    // Radix's own keys step by the slider's step; these step by turns.
    e.preventDefault();
    at.current = Math.min(Math.max(0, to), tl.total);
    actions.seek(at.current);
    actions.seeked();
  };
  return (
    <Slider.Root
      ref={root}
      className="scrubber"
      min={0}
      max={total}
      step={0.01}
      value={[Math.min(s.position, total)]}
      onPointerDown={keep}
      onPointerMove={keep}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={onKeyDown}
      onValueChange={([t]) => {
        if (t !== undefined) {
          scrubbing.current = true;
          // A boundary pulls within a few pixels of the pointer, at any
          // width of the bar; Shift lets go of it altogether.
          const width = root.current?.getBoundingClientRect().width ?? 0;
          const radius = width > 0 ? (SNAP_PIXELS / width) * tl.total : 0;
          actions.seek(shift.current ? t : snap(tl, t, radius));
        }
      }}
    >
      <Slider.Track className="slider-track">
        {own === undefined ? null : (
          <span
            className="track-own"
            style={{ left: pct(own.start), width: pct(own.end - own.start) }}
          />
        )}
        <Slider.Range className="slider-range" />
        {marks.map((m) => (
          <span
            key={m.at}
            className={m.scene ? "tick scene" : "tick"}
            style={{ left: `${100 * m.at}%` }}
          />
        ))}
      </Slider.Track>
      <Slider.Thumb
        className="slider-thumb"
        aria-label="Position in the story"
        aria-valuetext={`${clock(s.position)} of ${clock(tl.total)}${
          s.current >= 0 && s.turns.length > 0
            ? `, turn ${s.current + 1} of ${s.turns.length}`
            : ""
        }`}
        aria-describedby={hint}
      />
      <span id={hint} className="vm-visually-hidden">
        Arrow keys move by turn, with Shift by a second; Page Up and Page Down
        move by scene. Dragging snaps to turns unless Shift is held.
      </span>
    </Slider.Root>
  );
}
