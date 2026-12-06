/**
 * The player's chrome, drawn by React with Radix primitives for
 * accessibility and Lucide icons. Over the scene there are only the
 * captions, a status line, and the Play button when sound must be
 * unlocked. Everything else lives in a player bar below the scene, so
 * nothing ever covers the picture or its captions: one play button
 * (pause, resume, or replay at a turn's end), mute, a scrubber over the
 * whole story, captions, the chapters, downloads in a browser window,
 * and fullscreen. A scene's own controls are nodes of the scene, drawn
 * with it (see controls.ts).
 */

import {
  Captions,
  ListVideo,
  CaptionsOff,
  Download,
  ExternalLink,
  Film,
  Globe,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { useId, useMemo, useRef, useSyncExternalStore } from "react";
import { DropdownMenu, Slider, Tooltip } from "radix-ui";
import { snap, step, ticks } from "../timeline.ts";
import { captionPieces } from "./caption.ts";
import type { TurnItem, UiActions, UiState, UiStore } from "./store.ts";

/** How far Shift and an arrow key move the scrubber, in seconds. */
const FINE_STEP = 1;

/** What is drawn over the scene. */
export function Overlay({
  store,
  actions,
}: {
  store: UiStore;
  actions: UiActions;
}): ReactNode {
  const s = useSyncExternalStore(store.subscribe, store.get);
  return (
    <div className="overlay">
      {s.notice === null ? null : (
        <div className="notice" role="status">
          {s.notice}
        </div>
      )}
      {s.status === null ? null : (
        <div className="status" aria-live="polite">
          {s.status}
        </div>
      )}
      {s.cover === null ? null : (
        // The poster, dimmed, under the story's name: the picture shows
        // through, and nothing of the scene's own reads as the title.
        <div className="cover">
          {s.cover.title === undefined ? null : (
            <h1 className="cover-title">{s.cover.title}</h1>
          )}
          {s.cover.description === undefined ? null : (
            <p className="cover-description">{s.cover.description}</p>
          )}
          <button
            type="button"
            className="start"
            onClick={() => actions.start()}
          >
            <Play aria-hidden />
            <span>Play</span>
          </button>
        </div>
      )}
      {s.replyEmpty === null ? null : (
        // A reply's view before its first turn: a quiet word where the
        // scene will be, or where captions go over the scene as it
        // stands, so the view reads as about to play, not as broken.
        <div
          className={`reply-empty ${s.replyEmpty.over ? "over" : "alone"}`}
          role="status"
        >
          {s.replyEmpty.kind !== "coming" ? null : (
            <span className="reply-empty-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
          )}
          <span>
            {s.replyEmpty.kind === "gone"
              ? "This reply's part of the scene was taken back"
              : s.replyEmpty.kind === "none"
                ? "Nothing was added to the scene in this reply"
                : s.replyEmpty.over
                  ? "More of the scene is on its way"
                  : "The scene is on its way"}
          </span>
        </div>
      )}
      {s.cover === null && ((s.needsStart && !s.playing) || s.waiting) ? (
        <div className="start-box">
          {s.waiting ? (
            <div className="start-note">Plays after the turn above</div>
          ) : null}
          <button
            type="button"
            className="start"
            onClick={() => actions.start()}
          >
            <Play aria-hidden />
            <span>{s.waiting ? "Play now" : "Play"}</span>
          </button>
        </div>
      ) : null}
      {s.captionsOn && s.caption !== null ? (
        <Caption text={s.caption.text} word={s.caption.word} />
      ) : null}
    </div>
  );
}

/** How near a turn boundary, in pixels, a scrub must come to snap to it. */
const SNAP_PIXELS = 8;

/**
 * The bar below the scene: playback only. The turn's controls are part
 * of the scene.
 */
export function PlayerBar({
  store,
  actions,
}: {
  store: UiStore;
  actions: UiActions;
}): ReactNode {
  const s = useSyncExternalStore(store.subscribe, store.get);
  const ended = !s.playing && s.ended;
  return (
    <Tooltip.Provider delayDuration={500}>
      <div className="bar">
        <div className="transport" role="toolbar" aria-label="Playback">
          {/* As video players order them: play and volume, the timeline,
              then captions, chapters, downloading, and fullscreen at the
              far edge. The play button pauses, resumes, and replays at a
              turn's end. */}
          <IconButton
            label={
              s.playing
                ? "Pause (space)"
                : ended
                  ? "Replay (space)"
                  : "Play (space)"
            }
            onClick={() => actions.togglePlay()}
          >
            {s.playing ? <Pause /> : ended ? <RotateCcw /> : <Play />}
          </IconButton>
          <IconButton
            label={s.muted ? "Unmute" : "Mute"}
            pressed={s.muted}
            onClick={() => actions.setMuted(!s.muted)}
          >
            {s.muted ? <VolumeX /> : <Volume2 />}
          </IconButton>
          <Scrubber s={s} actions={actions} />
          <span className="time">
            {clock(s.position)} / {clock(s.total)}
          </span>
          <IconButton
            label={s.captionsOn ? "Hide captions" : "Show captions"}
            pressed={s.captionsOn}
            onClick={() => actions.setCaptions(!s.captionsOn)}
          >
            {s.captionsOn ? <Captions /> : <CaptionsOff />}
          </IconButton>
          <TurnsMenu
            turns={s.turns}
            current={s.current}
            windowUrl={s.windowUrl}
            actions={actions}
          />
          {s.downloads === null ? null : (
            <DownloadMenu
              downloads={s.downloads}
              disabled={s.turns.length === 0}
            />
          )}
          {s.fullscreen === null ? null : (
            <IconButton
              label={s.fullscreen.active ? "Exit fullscreen" : "Fullscreen"}
              onClick={() => actions.toggleFullscreen()}
            >
              {s.fullscreen.active ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          )}
        </div>
      </div>
    </Tooltip.Provider>
  );
}

/**
 * The story's timeline: every turn end to end, a subtle tick where each
 * turn begins and a stronger one where a new scene opens, and in a view
 * pinned to one turn, that turn's stretch marked. Dragging snaps to the
 * ticks unless Shift is held. The arrow keys move by turns, with Shift
 * by a second; Page Up and Page Down move by scenes.
 */
function Scrubber({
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
      onKeyDown={onKeyDown}
      onValueChange={([t]) => {
        if (t !== undefined) {
          // A boundary pulls within a few pixels of the pointer, at any
          // width of the bar; Shift lets go of it altogether.
          const width = root.current?.getBoundingClientRect().width ?? 0;
          const radius = width > 0 ? (SNAP_PIXELS / width) * tl.total : 0;
          actions.seek(shift.current ? t : snap(tl, t, radius));
        }
      }}
      onValueCommit={() => actions.seeked()}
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
      <span id={hint} className="visually-hidden">
        Arrow keys move by turn, with Shift by a second; Page Up and Page Down
        move by scene. Dragging snaps to turns unless Shift is held.
      </span>
    </Slider.Root>
  );
}

function TurnsMenu({
  turns,
  current,
  windowUrl,
  actions,
}: {
  turns: readonly TurnItem[];
  current: number;
  windowUrl: string | null;
  actions: UiActions;
}): ReactNode {
  return (
    <DropdownMenu.Root>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <DropdownMenu.Trigger className="icon-button" aria-label="Chapters">
            <ListVideo />
          </DropdownMenu.Trigger>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip" side="top" sideOffset={6}>
            Chapters
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu"
          align="end"
          side="top"
          sideOffset={6}
          collisionPadding={8}
        >
          <DropdownMenu.Label className="menu-label">
            Play from
          </DropdownMenu.Label>
          {turns.map((t, i) => (
            <DropdownMenu.Item
              key={t.id}
              className={i === current ? "menu-item current" : "menu-item"}
              aria-current={i === current ? "true" : undefined}
              onSelect={() => actions.playFrom(i)}
            >
              <span className="menu-number">
                {i === current ? <Play aria-label="Now showing" /> : i + 1}
              </span>
              <span className="menu-text">{t.label}</span>
            </DropdownMenu.Item>
          ))}
          {windowUrl === null ? null : (
            <>
              <DropdownMenu.Separator className="menu-separator" />
              <DropdownMenu.Item className="menu-item" asChild>
                <a href={windowUrl} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden />
                  Open in a window
                </a>
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * The story to keep: as a web page that plays it anywhere, or as a
 * video. Each is a plain link the server answers with a file.
 */
function DownloadMenu({
  downloads,
  disabled,
}: {
  downloads: { readonly html: string; readonly video: string };
  disabled: boolean;
}): ReactNode {
  return (
    <DropdownMenu.Root>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <DropdownMenu.Trigger
            className="icon-button"
            aria-label="Download"
            disabled={disabled}
          >
            <Download />
          </DropdownMenu.Trigger>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip" side="top" sideOffset={6}>
            Download
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu"
          align="end"
          side="top"
          sideOffset={6}
          collisionPadding={8}
        >
          <DropdownMenu.Label className="menu-label">
            Download the story as
          </DropdownMenu.Label>
          <DropdownMenu.Item className="menu-item" asChild>
            <a href={downloads.html} download>
              <Globe aria-hidden />
              Web page (HTML)
            </a>
          </DropdownMenu.Item>
          <DropdownMenu.Item className="menu-item" asChild>
            <a href={downloads.video} download>
              <Film aria-hidden />
              Video (MP4)
            </a>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function IconButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}): ReactNode {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className="icon-button"
          aria-label={label}
          {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
          onClick={onClick}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" side="top" sideOffset={6}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** A line's caption, its words lit as they are said. */
function Caption({ text, word }: { text: string; word: number }): ReactNode {
  const pieces = useMemo(() => captionPieces(text), [text]);
  return (
    <div className="caption">
      {pieces.map((p, i) =>
        p.space ? (
          p.text
        ) : (
          <span key={i} className={p.word <= word ? "said" : undefined}>
            {p.text}
          </span>
        ),
      )}
    </div>
  );
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
