/**
 * The player's chrome, drawn by React with Radix primitives for
 * accessibility and Lucide icons. Over the scene there are only the
 * captions, a status line, and the Play button when sound must be
 * unlocked. Everything else lives in a player bar below the scene, so
 * nothing ever covers the picture or its captions: one play button
 * (pause, resume, or replay at a turn's end), mute, a scrubber,
 * captions, the chapters, and fullscreen. A scene's own controls are nodes
 * of the scene, drawn with it (see controls.ts).
 */

import {
  Captions,
  ListVideo,
  CaptionsOff,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { DropdownMenu, Slider, Tooltip } from "radix-ui";
import type { TurnItem, UiActions, UiStore } from "./store.ts";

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
      {(s.needsStart && !s.playing) || s.waiting ? (
        <div className="start-box">
          {s.waiting ? (
            <div className="start-note">Plays after the turn above</div>
          ) : null}
          <button type="button" className="start" onClick={actions.start}>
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
  const ended = !s.playing && s.duration > 0 && s.position >= s.duration - 0.05;
  return (
    <Tooltip.Provider delayDuration={500}>
      <div className="bar">
        <div className="transport" role="toolbar" aria-label="Playback">
          {/* As video players order them: play and volume, the timeline,
              then captions, chapters, and fullscreen at the far edge. The
              play button pauses, resumes, and replays at a turn's end. */}
          <IconButton
            label={
              s.playing
                ? "Pause (space)"
                : ended
                  ? "Replay (space)"
                  : "Play (space)"
            }
            onClick={actions.togglePlay}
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
          <Slider.Root
            className="scrubber"
            min={0}
            max={Math.max(0.01, s.duration)}
            step={0.01}
            value={[Math.min(s.position, s.duration)]}
            onValueChange={([t]) => {
              if (t !== undefined) {
                actions.seek(t);
              }
            }}
            aria-label="Position in this turn"
          >
            <Slider.Track className="slider-track">
              <Slider.Range className="slider-range" />
            </Slider.Track>
            <Slider.Thumb className="slider-thumb" aria-label="Position" />
          </Slider.Root>
          <span className="time">
            {clock(s.position)} / {clock(s.duration)}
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
          {s.fullscreen === null ? null : (
            <IconButton
              label={s.fullscreen.active ? "Exit fullscreen" : "Fullscreen"}
              onClick={actions.toggleFullscreen}
            >
              {s.fullscreen.active ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          )}
        </div>
      </div>
    </Tooltip.Provider>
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
    <DropdownMenu.Root modal={false}>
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

function Caption({ text, word }: { text: string; word: number }): ReactNode {
  let w = -1;
  return (
    <div className="caption">
      {text.split(/(\s+)/).map((part, i) => {
        if (/^\s+$/.test(part)) {
          return part;
        }
        w++;
        return (
          <span key={i} className={w <= word ? "said" : undefined}>
            {part}
          </span>
        );
      })}
    </div>
  );
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
