/**
 * The player's chrome, drawn by React with Radix primitives for
 * accessibility and Lucide icons. Over the scene there are only the
 * captions, a status line, and a Play button when a play waits for the
 * user (transport.ts's prompt). Everything else lives in a player bar
 * below the scene, so nothing ever covers the picture or its captions:
 * one play button (pause, play on, or replay the finished story), mute,
 * a scrubber over the whole story, captions, the chapters, downloads in
 * a browser window, Share for a story the site holds (SharePopover.tsx),
 * and fullscreen. A scene's own controls are nodes of the scene, drawn
 * with it (see controls.ts).
 */

import {
  BookOpen,
  Captions,
  Check,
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
  RotateCw,
  Share2,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactNode,
} from "react";
import { useId, useMemo, useRef, useSyncExternalStore } from "react";
import { DropdownMenu, Slider, Tooltip } from "radix-ui";
import { useClickToo } from "@vizmode/ui/react/click-too";
import { snap, step, ticks } from "../timeline.ts";
import { captionPieces } from "./caption.ts";
import { captionShown, captionsForced } from "./store.ts";
import type { TurnItem, UiActions, UiState, UiStore } from "./store.ts";
import type { PlayerVideo } from "../video/protocol.ts";
import type { Confidence } from "@vizmode/scene";
import type { CaptionCite, Claim, StorySources } from "./sources.ts";
import { CONFIDENCE_WORDS } from "./sources.ts";
import { SharePopover } from "./SharePopover.tsx";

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
      {s.cover === null && s.prompt !== null ? (
        <div className="start-box">
          {s.prompt === "above" ? (
            <div className="start-note">Plays after the turn above</div>
          ) : null}
          <button
            type="button"
            className="start"
            onClick={() => actions.start()}
          >
            <Play aria-hidden />
            <span>{s.prompt === "above" ? "Play now" : "Play"}</span>
          </button>
        </div>
      ) : null}
      {captionShown(s) && s.caption !== null ? (
        <Caption
          text={s.caption.text}
          word={s.caption.word}
          large={s.audience === "child"}
          {...(s.caption.cite === undefined ? {} : { cite: s.caption.cite })}
        />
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
  return (
    <Tooltip.Provider delayDuration={500}>
      <div className="bar">
        <div className="transport" role="toolbar" aria-label="Playback">
          {/* As video players order them: play and volume, the timeline,
              then captions, chapters, downloading, sharing, and
              fullscreen at the far edge. The play button says what pressing it does: Pause,
              Play (which goes on from where the story is), or Replay,
              once the story is finished (transport.ts). */}
          <IconButton
            label={
              s.face === "pause"
                ? "Pause (space)"
                : s.face === "replay"
                  ? "Replay (space)"
                  : "Play (space)"
            }
            onClick={() => actions.togglePlay()}
          >
            {s.face === "pause" ? (
              <Pause />
            ) : s.face === "replay" ? (
              <RotateCcw />
            ) : (
              <Play />
            )}
          </IconButton>
          <IconButton
            label={s.muted ? "Unmute" : "Mute"}
            pressed={s.muted}
            onClick={() => actions.setMuted(!s.muted)}
          >
            {s.muted ? <VolumeX /> : <Volume2 />}
          </IconButton>
          <Scrubber s={s} actions={actions} />
          {/* The length gives way first in a narrow bar (style.css). */}
          <span className="time">
            <span>{clock(s.position)}</span>
            <span className="time-total"> / {clock(s.total)}</span>
          </span>
          <CaptionsButton s={s} actions={actions} />
          {s.sources.items.length === 0 &&
          s.sources.firsthand.length === 0 ? null : (
            <SourcesMenu sources={s.sources} />
          )}
          <TurnsMenu
            turns={s.turns}
            current={s.current}
            windowUrl={s.windowUrl}
            actions={actions}
          />
          {s.downloads === null && s.video === null ? null : (
            <DownloadMenu
              downloads={s.downloads}
              video={s.video}
              disabled={s.turns.length === 0}
              actions={actions}
            />
          )}
          {s.share === null ? null : s.share.inView ? (
            <SharePopover
              site={s.share.site}
              disabled={s.turns.length === 0}
              actions={actions}
            />
          ) : (
            // The page around the view is the site's: sharing is done
            // there, so the button names the site it opens.
            <IconButton
              label={`Share on ${s.share.site}`}
              disabled={s.turns.length === 0}
              onClick={() => actions.openShareSite()}
            >
              <Share2 />
            </IconButton>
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
  const menu = useClickToo();
  return (
    <DropdownMenu.Root open={menu.open} onOpenChange={menu.onOpenChange}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <DropdownMenu.Trigger
            className="icon-button"
            aria-label="Chapters"
            {...menu.trigger}
          >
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

/** What the Download button says of a video on its way. */
function makingWords(video: PlayerVideo): string | null {
  if (video.state !== "making") {
    return null;
  }
  return video.stage === "loading"
    ? "Loading the story"
    : video.stage === "finishing"
      ? "Finishing the file"
      : `${Math.round(100 * video.fraction)}% · keep this page open`;
}

/**
 * The story to keep: as a web page that plays it anywhere, or as a
 * video, where the server makes one (a plain link it answers with a
 * file) or where the page around the view makes one in this browser,
 * as on VizMode's site. A video being made shows its progress here and
 * on the button, with Stop, as the site's share sheet does; done, it
 * downloads by itself.
 */
function DownloadMenu({
  downloads,
  video,
  disabled,
  actions,
}: {
  downloads: { readonly html: string; readonly video?: string } | null;
  video: PlayerVideo | null;
  disabled: boolean;
  actions: UiActions;
}): ReactNode {
  const making = video === null ? null : makingWords(video);
  const fraction = video?.state === "making" ? video.fraction : 0;
  const label =
    making === null ? "Download" : `Download: making the video, ${making}`;
  const menu = useClickToo();
  return (
    <DropdownMenu.Root open={menu.open} onOpenChange={menu.onOpenChange}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <DropdownMenu.Trigger
            className={`icon-button${making === null ? "" : " making"}`}
            aria-label={label}
            disabled={disabled}
            style={{ "--made": fraction } as CSSProperties}
            {...menu.trigger}
          >
            <Download />
          </DropdownMenu.Trigger>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip" side="top" sideOffset={6}>
            {making === null ? "Download" : `Making the video: ${making}`}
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
          {/* A file of another origin's, as it is for a viewer in a
              sandboxed frame (relay.ts), opens in a tab of its own, which
              downloads it: there the download attribute does not apply. */}
          {downloads === null ? null : (
            <DropdownMenu.Item className="menu-item" asChild>
              <a href={downloads.html} download target="_blank" rel="noopener">
                <Globe aria-hidden />
                Web page (HTML)
              </a>
            </DropdownMenu.Item>
          )}
          {downloads?.video !== undefined ? (
            <DropdownMenu.Item className="menu-item" asChild>
              <a href={downloads.video} download target="_blank" rel="noopener">
                <Film aria-hidden />
                Video (MP4)
              </a>
            </DropdownMenu.Item>
          ) : video === null ? null : video.state === "making" ? (
            <>
              <div className="menu-status" role="status">
                <span className="menu-status-text">
                  <Film aria-hidden />
                  Making the video
                </span>
                <span
                  className="menu-progress"
                  role="progressbar"
                  aria-label="How far the video has got"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(100 * video.fraction)}
                  style={{ "--made": video.fraction } as CSSProperties}
                />
                <span className="menu-status-note">{making}</span>
              </div>
              <DropdownMenu.Item
                className="menu-item"
                onSelect={() => actions.stopVideo()}
              >
                <Square aria-hidden />
                Stop
              </DropdownMenu.Item>
            </>
          ) : (
            <>
              <DropdownMenu.Item
                className="menu-item"
                onSelect={() => actions.makeVideo()}
              >
                {video.state === "saved" ? (
                  <Check aria-hidden />
                ) : video.state === "failed" ? (
                  <RotateCw aria-hidden />
                ) : (
                  <Film aria-hidden />
                )}
                {video.state === "saved"
                  ? "Video (MP4), saved"
                  : video.state === "failed"
                    ? "Video (MP4): try again"
                    : "Video (MP4)"}
              </DropdownMenu.Item>
              {video.state === "failed" ? (
                <p className="menu-status-note failed">{video.message}</p>
              ) : null}
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * Captions on or off, as the person chooses, and kept. With no voice to
 * hear, the story's words are the only way to follow it, so captions
 * stay on and the button says why, without changing the choice.
 */
function CaptionsButton({
  s,
  actions,
}: {
  s: UiState;
  actions: UiActions;
}): ReactNode {
  const forced = captionsForced(s);
  if (forced !== null) {
    const label =
      forced === "muted"
        ? "Captions stay on while muted"
        : "Captions stay on: this story has no voice";
    // On, and shown as on; it can't be turned off, which aria-disabled
    // says while hover still shows why, as a disabled button would not.
    return (
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            className="icon-button held"
            aria-label={label}
            aria-pressed
            aria-disabled
          >
            <Captions />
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
  return (
    <IconButton
      label={s.captionsOn ? "Hide captions" : "Show captions"}
      pressed={s.captionsOn}
      onClick={() => actions.setCaptions(!s.captionsOn)}
    >
      {s.captionsOn ? <Captions /> : <CaptionsOff />}
    </IconButton>
  );
}

function IconButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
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
          {...(disabled === undefined ? {} : { disabled })}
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

/**
 * A line's caption, its words lit as they are said, and after it, when
 * the line cites, how sure it is and its sources, each a link where it
 * has one. Nothing of it is spoken.
 */
function Caption({
  text,
  word,
  large,
  cite,
}: {
  text: string;
  word: number;
  /** For a young audience, who reads larger. */
  large: boolean;
  cite?: CaptionCite;
}): ReactNode {
  const pieces = useMemo(() => captionPieces(text), [text]);
  return (
    <div className={large ? "caption large" : "caption"}>
      {pieces.map((p, i) =>
        p.space ? (
          p.text
        ) : (
          <span key={i} className={p.word <= word ? "said" : undefined}>
            {p.text}
          </span>
        ),
      )}
      {cite === undefined ? null : (
        <span className="cite">
          <ConfidenceMark confidence={cite.confidence} />
          {cite.refs.map((r, i) =>
            r.url === undefined ? (
              <span key={i}>{r.label}</span>
            ) : (
              // A link in the caption opens the source without pausing:
              // the click stops here rather than reaching the scene.
              <a
                key={i}
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                {r.label}
              </a>
            ),
          )}
        </span>
      )}
    </div>
  );
}

/**
 * How sure a claim is, drawn as the scene's badge is: a filled disc
 * with a check for verified, a ring with a dot for reported, an orange
 * ring with a question mark for contested.
 */
function ConfidenceMark({ confidence }: { confidence: Confidence }): ReactNode {
  return (
    <svg
      className={`confidence ${confidence}`}
      viewBox="-12 -12 24 24"
      role="img"
      aria-label={CONFIDENCE_WORDS[confidence]}
    >
      <title>{CONFIDENCE_WORDS[confidence]}</title>
      <circle r="10" className="ring" />
      {confidence === "verified" ? (
        <path d="M -5 0 L -1.5 4 L 5.5 -4" className="glyph" />
      ) : confidence === "reported" ? (
        <circle r="3" className="dot" />
      ) : (
        <>
          <path
            d="M -3.6 -2.6 A 3.6 3.4 0 1 1 0 1.2 L 0 2.4"
            className="glyph"
          />
          <circle cy="6.2" r="1.3" className="dot" />
        </>
      )}
    </svg>
  );
}

/**
 * The story's sources: each with its author, year and a link, and the
 * claims that cite it with how sure each is; then the claims checked
 * first-hand, and what the marks mean.
 */
function SourcesMenu({ sources }: { sources: StorySources }): ReactNode {
  const menu = useClickToo();
  return (
    <DropdownMenu.Root open={menu.open} onOpenChange={menu.onOpenChange}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <DropdownMenu.Trigger
            className="icon-button"
            aria-label="Sources"
            {...menu.trigger}
          >
            <BookOpen />
          </DropdownMenu.Trigger>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip" side="top" sideOffset={6}>
            Sources
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu sources"
          align="end"
          side="top"
          sideOffset={6}
          collisionPadding={8}
        >
          <DropdownMenu.Label className="menu-label">
            Sources
          </DropdownMenu.Label>
          {sources.items.map((item) => {
            const body = (
              <span className="source">
                <span className="source-head">
                  <span className="source-label">{item.label}</span>
                  <span className="source-title">{item.title}</span>
                  {item.note === undefined ? null : (
                    <span className="source-note">{item.note}</span>
                  )}
                </span>
                <Claims claims={item.claims} />
              </span>
            );
            return item.url === undefined ? (
              <DropdownMenu.Item key={item.id} className="menu-item">
                {body}
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.Item key={item.id} className="menu-item" asChild>
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  {body}
                </a>
              </DropdownMenu.Item>
            );
          })}
          {sources.firsthand.length === 0 ? null : (
            <>
              <DropdownMenu.Label className="menu-label">
                Checked first-hand
              </DropdownMenu.Label>
              <DropdownMenu.Item className="menu-item">
                <Claims claims={sources.firsthand} />
              </DropdownMenu.Item>
            </>
          )}
          <DropdownMenu.Separator className="menu-separator" />
          <div className="confidence-key" aria-hidden>
            {(["verified", "reported", "contested"] as const).map((c) => (
              <span key={c}>
                <ConfidenceMark confidence={c} />
                {c}
              </span>
            ))}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** The claims that cite a source, each with how sure it is. */
function Claims({ claims }: { claims: readonly Claim[] }): ReactNode {
  if (claims.length === 0) {
    return null;
  }
  return (
    <span className="claims">
      {claims.map((c, i) => (
        <span key={i} className="claim">
          <ConfidenceMark confidence={c.confidence} />
          <span className="claim-text">{c.text}</span>
        </span>
      ))}
    </span>
  );
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
