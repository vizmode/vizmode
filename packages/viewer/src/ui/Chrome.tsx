/**
 * The player's chrome, drawn by React from the design system's
 * components (@vizmode/ui: icon buttons and toggles with their tips,
 * menus, a progress bar, all on Radix) in the player's own tokens
 * (tokens.css), with Lucide icons. Over the scene there are only the
 * captions, a status line, and a Play button when a play waits for the
 * user (transport.ts's prompt). Everything else lives in a player bar
 * below the scene, so nothing ever covers the picture or its captions:
 * a notice about the view itself, when it has one, as a strip above
 * the controls; one play button (pause, play on, or replay the
 * finished story), mute, for the story's owner the quiet pill of their
 * voice minutes while they matter (MinutesPill), a scrubber over the
 * whole story (Scrubber.tsx), captions, the sources, the chapters,
 * Share, and fullscreen. Share holds the downloads too: in Claude it is
 * a popover (SharePopover.tsx); on the site, its page's own share
 * sheet, which has them; anywhere else a menu of sharing on the site,
 * where the site holds the story, and of its files (ShareMenu). A story
 * that asks closes on a card of its sources, over its last picture. A
 * scene's own controls are nodes of the scene, drawn with it (see
 * controls.ts).
 */

import {
  AudioLines,
  BookOpen,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  ListVideo,
  CaptionsOff,
  ExternalLink,
  Film,
  Globe,
  Info,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  CircleStop,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  ComponentPropsWithRef,
  MouseEvent,
  ReactElement,
  ReactNode,
} from "react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import {
  IconButton,
  IconToggle,
  List,
  ListRow,
  Menu,
  MenuAction,
  MenuLabel,
  MenuSeparator,
  Panel,
  Popover,
  Progress,
  Tip,
  TipProvider,
} from "@vizmode/ui/react";
import type { BarPill } from "../minutes.ts";
import { barParts } from "../minutes.ts";
import { captionFonts, captionPieces } from "./caption.ts";
import { captionShown, captionsForced } from "./store.ts";
import type { TurnItem, UiActions, UiState, UiStore } from "./store.ts";
import type { UpNext } from "../relay.ts";
import type { PlayerVideo } from "../video/protocol.ts";
import type { Confidence } from "@vizmode/scene";
import type {
  CaptionCite,
  Claim,
  SourceItem,
  StorySources,
} from "./sources.ts";
import { CONFIDENCE_WORDS } from "./sources.ts";
import { Scrubber, clock } from "./Scrubber.tsx";
import { SharePopover } from "./SharePopover.tsx";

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
      {s.status === null ? null : (
        <div className="status" aria-live="polite">
          {s.status}
        </div>
      )}
      {s.cover?.title !== undefined || s.title === null ? null : (
        // The view's heading, the story's name, which a cover with a
        // title shows while it is there, else said and not shown.
        <h1 className="vm-visually-hidden">{s.title}</h1>
      )}
      {s.cover === null ? null : (
        // The poster, dimmed, under the story's name: the picture shows
        // through, and nothing of the scene's own reads as the title. A
        // turn's cover has no name, only Play over the picture.
        <div
          className={
            s.cover.title === undefined && s.cover.description === undefined
              ? "cover bare"
              : "cover"
          }
        >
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
      {s.sourcesCard ? (
        // Its Close button names itself in a tip, as the bar's do.
        <TipProvider>
          <SourcesCard
            items={s.sources.items}
            onClose={() => actions.closeSourcesCard()}
          />
        </TipProvider>
      ) : null}
      {s.upNextCard && s.upNext !== null ? (
        <UpNextCard upNext={s.upNext} actions={actions} />
      ) : null}
    </div>
  );
}

/**
 * What a story in a series ends on: the story after it, offered over
 * its last picture, dimmed, with Play next and Replay. It waits for the
 * press: nothing counts down, and nothing plays by itself. Play next
 * asks the page around the view to go to that story, which starts it.
 */
function UpNextCard({
  upNext,
  actions,
}: {
  upNext: UpNext;
  actions: UiActions;
}): ReactNode {
  return (
    <div className="up-next" role="group" aria-label={upNext.label}>
      <div className="up-next-box">
        {upNext.poster === null ? null : (
          <div className="up-next-poster">
            <img src={upNext.poster} alt="" />
            {upNext.length === null ? null : (
              <span className="up-next-length">
                <span className="vm-visually-hidden">Length </span>
                {upNext.length}
              </span>
            )}
          </div>
        )}
        <div className="up-next-words">
          <p className="up-next-label">{upNext.label}</p>
          <p className="up-next-title">{upNext.title}</p>
          <div className="up-next-buttons">
            <button
              type="button"
              className="start up-next-play"
              onClick={() => actions.playNext()}
            >
              <Play aria-hidden />
              <span>Play next</span>
            </button>
            <button
              type="button"
              className="up-next-replay"
              onClick={() => actions.replay()}
            >
              <RotateCcw aria-hidden />
              <span>Replay</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The card a story may close on, over its last picture, dimmed: every
 * source it cites, numbered as its captions mark them, each a link
 * where it is online. Closed, it shows the picture, and it comes back
 * the next time the story plays to its end. A press outside it only
 * closes it, as over the scene a press would play the story again.
 *
 * It never scrolls. A view inline in Claude's conversation on a phone
 * or an iPad can't: a vertical pan that starts in it scrolls the
 * conversation, and the host cuts off what runs past the view. So when
 * the sources don't all fit, the card turns in pages, as many whole
 * sources to a page as fit, with Previous and Next, the arrow keys, and
 * a sideways swipe, which a host leaves to the view. The card measures
 * itself with every source in it before it is drawn, and again when the
 * view changes size, keeping the first source it showed in sight.
 */
function SourcesCard({
  items,
  onClose,
}: {
  items: readonly SourceItem[];
  onClose: () => void;
}): ReactNode {
  const cited = useMemo(
    () => items.filter((item) => item.n !== undefined),
    [items],
  );
  // Where each page starts, measured for these sources; until then,
  // and while the view changes size, every source is laid out to be
  // measured, before anything is drawn.
  const [measured, setMeasured] = useState<{
    readonly of: readonly SourceItem[];
    readonly starts: readonly number[];
  } | null>(null);
  const starts = measured?.of === cited ? measured.starts : null;
  const [page, setPage] = useState(0);
  // Which way the last turn went, for the way the page comes in.
  const [turned, setTurned] = useState<"next" | "back" | null>(null);
  const body = useRef<HTMLDivElement>(null);
  // The first source in sight, kept through a new measure.
  const first = useRef(0);
  // Whether a turn moved the focus off a row it took away.
  const refocus = useRef(false);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = body.current;
    if (starts !== null || el === null) {
      return;
    }
    const at = pageStarts(el);
    setMeasured({ of: cited, starts: at });
    setPage(pageOf(at, first.current));
    // Measured again, the page is there at once, not slid in.
    setTurned(null);
  }, [starts, cited]);

  // A view that changes size measures again: rotated, or opened to
  // fullscreen.
  useEffect(() => {
    const room = body.current?.closest(".sources-card")?.parentElement;
    if (room === null || room === undefined) {
      return;
    }
    let size = `${room.clientWidth}x${room.clientHeight}`;
    const watch = new ResizeObserver(() => {
      const now = `${room.clientWidth}x${room.clientHeight}`;
      if (now !== size) {
        size = now;
        flushSync(() => setMeasured(null));
      }
    });
    watch.observe(room);
    return () => watch.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (refocus.current) {
      refocus.current = false;
      body.current?.querySelector<HTMLElement>(".vm-list-row")?.focus();
    }
  }, [page]);

  const pages = starts?.length ?? 1;
  const from = starts?.[page] ?? 0;
  const to =
    starts === null ? cited.length : (starts[page + 1] ?? cited.length);
  const turn = (by: -1 | 1) => {
    const next = page + by;
    if (starts === null || next < 0 || next >= starts.length) {
      return;
    }
    // A row with the focus goes with its page: the focus moves to the
    // first row of the next.
    refocus.current =
      document.activeElement?.closest(".sources-card-list") != null;
    first.current = starts[next]!;
    setTurned(by > 0 ? "next" : "back");
    setPage(next);
  };
  const shown = cited.slice(from, to);
  return (
    <>
      <div className="sources-card-dim" aria-hidden />
      <Panel
        open
        onOpenChange={(open) => {
          if (!open) {
            onClose();
          }
        }}
        title="Sources"
        closeLabel="Close the sources"
        className={pages > 1 ? "sources-card paged" : "sources-card"}
        outsidePress="closes"
        onKeyDown={(e) => {
          if (pages > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
            e.preventDefault();
            turn(e.key === "ArrowRight" ? 1 : -1);
          }
        }}
      >
        <div
          ref={body}
          className="sources-card-body"
          onPointerDown={(e) => {
            // A finger or a pen; a mouse selects text, as it would.
            swipe.current =
              e.pointerType === "mouse" || !e.isPrimary
                ? null
                : { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const s = swipe.current;
            swipe.current = null;
            if (s === null || s.id !== e.pointerId) {
              return;
            }
            const dx = e.clientX - s.x;
            const dy = e.clientY - s.y;
            if (Math.abs(dx) >= SWIPE && Math.abs(dx) > 1.5 * Math.abs(dy)) {
              turn(dx < 0 ? 1 : -1);
            }
          }}
          onPointerCancel={() => {
            swipe.current = null;
          }}
        >
          <List
            key={starts === null ? "measuring" : page}
            label="The story's sources"
            className={
              turned === null
                ? "sources-card-list"
                : `sources-card-list turned-${turned}`
            }
          >
            {shown.map((item) => (
              <ListRow
                key={item.id}
                icon={<span className="source-n">{item.n}</span>}
                label={<span className="source-title">{item.title}</span>}
                hint={<SourceHint item={item} />}
                {...(item.url === undefined
                  ? {}
                  : {
                      href: item.url,
                      newTab: true,
                      end: <ExternalLink aria-label="opens a page" />,
                    })}
              />
            ))}
          </List>
          {starts === null ? (
            // Measuring: the pager's room, kept as if it were there.
            <div className="sources-card-pager" aria-hidden />
          ) : pages === 1 ? null : (
            <div className="sources-card-pager">
              <IconButton
                label="Previous sources"
                tipSide="top"
                aria-disabled={page === 0}
                onClick={() => turn(-1)}
              >
                <ChevronLeft aria-hidden />
              </IconButton>
              <span className="sources-card-page" aria-hidden>
                {page + 1} of {pages}
              </span>
              <span className="vm-visually-hidden" aria-live="polite">
                {`Page ${page + 1} of ${pages}: sources ${from + 1} to ${to} of ${cited.length}`}
              </span>
              <IconButton
                label="Next sources"
                tipSide="top"
                aria-disabled={page === pages - 1}
                onClick={() => turn(1)}
              >
                <ChevronRight aria-hidden />
              </IconButton>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}

/** How far a finger goes sideways to turn the sources' page, in pixels. */
const SWIPE = 40;

/**
 * Where each of the card's pages starts, as the card is now laid out,
 * with every source in its list and room kept for the pager: one page
 * if every source fits without the pager, else as many whole sources
 * to a page as the list has room for, and at least one.
 */
function pageStarts(body: HTMLElement): number[] {
  const list = body.querySelector<HTMLElement>(".sources-card-list");
  const pager = body.querySelector<HTMLElement>(".sources-card-pager");
  if (list === null) {
    return [0];
  }
  const rows = [...list.children];
  // The room the pager takes from the list: none where it sits in the
  // card's head, as in a small view.
  const pagerRoom =
    pager === null || getComputedStyle(pager).position === "absolute"
      ? 0
      : pager.offsetHeight;
  if (list.scrollHeight <= list.clientHeight + pagerRoom) {
    return [0];
  }
  const pad = getComputedStyle(list);
  const room =
    list.clientHeight -
    parseFloat(pad.paddingTop) -
    parseFloat(pad.paddingBottom);
  const starts = [0];
  let top = rows[0]?.getBoundingClientRect().top ?? 0;
  for (let i = 1; i < rows.length; i++) {
    const box = rows[i]!.getBoundingClientRect();
    // A half pixel's grace for a fractional layout.
    if (box.bottom - top > room + 0.5) {
      starts.push(i);
      top = box.top;
    }
  }
  return starts;
}

/** The page that shows source `index`. */
function pageOf(starts: readonly number[], index: number): number {
  let page = 0;
  starts.forEach((start, i) => {
    if (start <= index) {
      page = i;
    }
  });
  return page;
}

/** Beneath a source's title: its author, year and note, and its address. */
function SourceHint({ item }: { item: SourceItem }): ReactNode {
  return (
    <>
      {item.byline === "" ? null : (
        <span className="source-byline">{item.byline}</span>
      )}
      {item.address === undefined ? null : (
        <span className="source-address">{item.address}</span>
      )}
    </>
  );
}

/**
 * The bar below the scene: playback only. The turn's controls are part
 * of the scene. Its tips show above it, as it sits along the bottom.
 */
export function PlayerBar({
  store,
  actions,
}: {
  store: UiStore;
  actions: UiActions;
}): ReactNode {
  const s = useSyncExternalStore(store.subscribe, store.get);
  const bar = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(bar);
  return (
    <TipProvider>
      <div className="bar" ref={bar}>
        {s.notice === null ? null : (
          // A standing word about the view itself, as that it is too old
          // to show part of the story: a strip of the bar, above its
          // controls, never over the scene.
          <p className="vm-note bar-notice" data-tone="attention" role="status">
            <Info aria-hidden />
            <span>{s.notice}</span>
          </p>
        )}
        <div className="transport" role="toolbar" aria-label="Playback">
          {/* As video players order them: play and volume, the timeline,
              then captions, sources, chapters, Share (downloads too),
              and fullscreen at the far edge. The play button says what
              pressing it does: Pause, Play (which goes on from where the
              story is), or Replay, once the story is finished
              (transport.ts). */}
          <IconButton
            label={
              s.face === "pause"
                ? "Pause (space)"
                : s.face === "replay"
                  ? "Replay (space)"
                  : "Play (space)"
            }
            tipSide="top"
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
          <IconToggle
            label="Mute"
            tip={s.muted ? "Unmute" : "Mute"}
            tipSide="top"
            pressed={s.muted}
            onPressedChange={(on) => actions.setMuted(on)}
          >
            {s.muted ? <VolumeX /> : <Volume2 />}
          </IconToggle>
          {s.minutes === null ? null : (
            <MinutesPill state={s.minutes} narrow={narrow} actions={actions} />
          )}
          <Scrubber s={s} actions={actions} />
          {/* The length gives way first in a narrow bar (style.css). */}
          <span className="time">
            <span>{clock(s.position)}</span>
            <span className="time-total"> / {clock(s.total)}</span>
          </span>
          <CaptionsToggle s={s} actions={actions} />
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
          {s.share?.by === "view" ? (
            // In Claude, which has no files of its own to download: the
            // popover, whose "Open on vizmode.ai" leads to them.
            <SharePopover
              site={s.share.site}
              disabled={s.turns.length === 0}
              actions={actions}
            />
          ) : s.share?.by === "page" ? (
            // The view plays in a page of the site that has its own share
            // sheet, downloads and all: this is that page's one Share, and
            // opens it here.
            shareButton(s.video, s.turns.length === 0, (e) =>
              actions.sharePage(e.currentTarget.getBoundingClientRect()),
            )
          ) : s.share?.by === "asking" ||
            (s.share === null &&
              s.downloads === null &&
              s.video === null) ? null : (
            <ShareMenu
              site={s.share?.site ?? null}
              downloads={s.downloads}
              video={s.video}
              disabled={s.turns.length === 0}
              actions={actions}
            />
          )}
          {s.fullscreen === null ? null : (
            <IconButton
              label={s.fullscreen.active ? "Exit fullscreen" : "Fullscreen"}
              tipSide="top"
              onClick={() => actions.toggleFullscreen()}
            >
              {s.fullscreen.active ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          )}
        </div>
      </div>
    </TipProvider>
  );
}

/** The bar's width at which it lays out as a phone's (style.css). */
const NARROW_BAR = 480;

/**
 * Whether the bar is as narrow as a phone's, as its container query
 * lays it out: there the minutes pill is an icon, named by its tip.
 */
function useNarrow(bar: { readonly current: HTMLElement | null }): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = bar.current;
    if (el === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const seen = () => setNarrow(el.clientWidth <= NARROW_BAR);
    seen();
    const watching = new ResizeObserver(seen);
    watching.observe(el);
    return () => watching.disconnect();
  }, [bar]);
  return narrow;
}

/**
 * The owner's voice minutes, beside volume, while they matter to the
 * story (packages/site/design/upgrade/DECISIONS.md): "5 minutes left"
 * while low, "Captions only" while out and this story has lines showing
 * captions for it, each a button that opens its sheet; and "Voicing this
 * story", a status, while lines that had no voice are voiced. In a view
 * the sandbox sent, "Captions only" while the story has lines without
 * narration, a button whose sheet says where narration comes from. In the bar's dim ink, its one
 * color a small dot. Narrow, it is an icon button
 * like the others, the dot on its shoulder, its words its name and tip.
 *
 * Its sheet is the system's popover, which covers what is beneath it
 * while open, as Chapters and Share do; the story plays on. On the
 * site's page on a phone, the page opens it as its own sheet instead
 * (actions.minutesSheet), as it does Share's.
 */
function MinutesPill({
  state,
  narrow,
  actions,
}: {
  state: BarPill;
  narrow: boolean;
  actions: UiActions;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pill = state.pill;
  const { sheet, label, name } = barParts(state);
  const parts = (
    <>
      <AudioLines className="minutes-icon" aria-hidden />
      {pill === "voicing" ? null : <span className="minutes-dot" aria-hidden />}
      <span className="minutes-label">{label}</span>
    </>
  );
  if (sheet === null) {
    return (
      <span className="minutes-pill" data-minutes={pill} role="status">
        {parts}
      </span>
    );
  }
  return (
    <Popover
      label={sheet.title}
      className="minutes-popover"
      outsidePress="closes"
      side="top"
      align="start"
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setOpen(false);
          return;
        }
        // On the site's page on a phone, the page opens its own sheet.
        const box = button.current?.getBoundingClientRect();
        if (box === undefined) {
          setOpen(true);
          return;
        }
        actions.minutesSheet(box).then(
          (byPage) => setOpen(!byPage),
          () => setOpen(true),
        );
      }}
      trigger={
        <PillButton
          ref={button}
          tip={narrow ? name : null}
          className="minutes-pill"
          data-minutes={pill}
          aria-label={name}
        >
          {parts}
        </PillButton>
      }
    >
      <div className="vm-surface-body minutes-sheet-body">
        <h2 className="minutes-sheet-title">{sheet.title}</h2>
        <p>{sheet.text}</p>
        <a
          className="vm-button"
          {...(sheet.primary ? { "data-variant": "primary" } : {})}
          data-size="sm"
          href={sheet.href}
          target="_blank"
          rel="noopener"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            actions.getMinutes(sheet.href);
          }}
        >
          {sheet.button}
        </a>
      </div>
    </Popover>
  );
}

/**
 * The pill as a button, with its tip where it is only its icon; what
 * else it is given passes on to the button, so it can open a popover.
 */
function PillButton({
  tip,
  ...rest
}: ComponentPropsWithRef<"button"> & {
  readonly tip: string | null;
  readonly "data-minutes": BarPill["pill"];
}): ReactNode {
  const b = <button type="button" {...rest} />;
  return tip === null ? (
    b
  ) : (
    <Tip label={tip} side="top">
      {b}
    </Tip>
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
    <Menu
      side="top"
      outsidePress="closes"
      trigger={
        <IconButton label="Chapters" tipSide="top">
          <ListVideo />
        </IconButton>
      }
    >
      <MenuLabel>Play from</MenuLabel>
      {turns.map((t, i) => (
        <MenuAction
          key={t.id}
          current={i === current}
          icon={
            <span className="chapter-number">
              {i === current ? <Play aria-label="Now showing" /> : i + 1}
            </span>
          }
          onSelect={() => actions.playFrom(i)}
        >
          {t.label}
        </MenuAction>
      ))}
      {windowUrl === null ? null : (
        <>
          <MenuSeparator />
          <MenuAction
            href={windowUrl}
            newTab
            icon={<ExternalLink aria-hidden />}
          >
            Open in a window
          </MenuAction>
        </>
      )}
    </Menu>
  );
}

/** What Share says of a video on its way. */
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
 * The bar's Share, a button to give a menu or a popover as its trigger,
 * or with `onClick` of its own. A video on its way shows its progress
 * under the icon and in the button's name, wherever it was asked for:
 * here, or in the share sheet of the site's page around the view, which
 * makes the same video.
 */
function shareButton(
  video: PlayerVideo | null,
  disabled: boolean,
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void,
): ReactElement {
  const making = video === null ? null : makingWords(video);
  const pending =
    video?.state === "making" &&
    (video.stage === "loading" || video.stage === "finishing");
  return (
    <IconButton
      label={making === null ? "Share" : `Share: making the video, ${making}`}
      tip={making === null ? "Share" : `Making the video: ${making}`}
      tipSide="top"
      disabled={disabled}
      {...(onClick === undefined ? {} : { onClick })}
      {...(making === null ? {} : { "data-busy": "" })}
    >
      <Share2 />
      {video?.state !== "making" ? null : (
        <Progress
          fraction={video.fraction}
          pending={pending}
          size="sm"
          decorative
        />
      )}
    </IconButton>
  );
}

/**
 * Share where the view shares nothing itself: a menu of sharing the
 * story on the site, where the site holds it, which leaves for its page
 * there, and of the story's files to download, where the view has any.
 */
function ShareMenu({
  site,
  downloads,
  video,
  disabled,
  actions,
}: {
  /** The site the story is shared on, as "vizmode.ai"; null for none. */
  site: string | null;
  downloads: { readonly html: string; readonly video?: string } | null;
  video: PlayerVideo | null;
  disabled: boolean;
  actions: UiActions;
}): ReactNode {
  const files = downloads !== null || video !== null;
  return (
    <Menu
      side="top"
      outsidePress="closes"
      trigger={shareButton(video, disabled)}
    >
      {site === null ? null : (
        <MenuAction
          icon={<Share2 aria-hidden />}
          onSelect={() => actions.openShareSite()}
        >
          Share on {site}
        </MenuAction>
      )}
      {site !== null && files ? <MenuSeparator /> : null}
      {files ? (
        <DownloadItems downloads={downloads} video={video} actions={actions} />
      ) : null}
    </Menu>
  );
}

/**
 * The story to keep: as a web page that plays it anywhere, or as a
 * video, where the server makes one (a plain link it answers with a
 * file) or where the page around the view makes one in this browser,
 * as on VizMode's site. A video being made shows its progress here, as
 * a line of the menu, and under Share, with Stop, as the site's share
 * sheet does; done, it downloads by itself.
 */
function DownloadItems({
  downloads,
  video,
  actions,
}: {
  downloads: { readonly html: string; readonly video?: string } | null;
  video: PlayerVideo | null;
  actions: UiActions;
}): ReactNode {
  const making = video === null ? null : makingWords(video);
  const pending =
    video?.state === "making" &&
    (video.stage === "loading" || video.stage === "finishing");
  const fraction = video?.state === "making" ? video.fraction : 0;
  return (
    <>
      <MenuLabel>Download the story as</MenuLabel>
      {/* A file of another origin's, as it is for a viewer in a
          sandboxed frame (relay.ts), opens in a tab of its own, which
          downloads it: there the download attribute does not apply. */}
      {downloads === null ? null : (
        <MenuAction
          href={downloads.html}
          download
          newTab
          icon={<Globe aria-hidden />}
        >
          Web page (HTML)
        </MenuAction>
      )}
      {downloads?.video !== undefined ? (
        <MenuAction
          href={downloads.video}
          download
          newTab
          icon={<Film aria-hidden />}
        >
          Video (MP4)
        </MenuAction>
      ) : video === null ? null : video.state === "making" ? (
        <>
          {/* How far it has got, said as a line that can't be chosen:
              a menu holds only its lines. */}
          <MenuAction
            disabled
            icon={<Film aria-hidden />}
            hint={
              <>
                <Progress fraction={fraction} pending={pending} decorative />
                {making}
              </>
            }
          >
            Making the video
          </MenuAction>
          <MenuAction
            icon={<CircleStop aria-hidden />}
            onSelect={() => actions.stopVideo()}
          >
            Stop
          </MenuAction>
        </>
      ) : (
        <MenuAction
          icon={
            video.state === "saved" ? (
              <Check aria-hidden />
            ) : video.state === "failed" ? (
              <RotateCw aria-hidden />
            ) : (
              <Film aria-hidden />
            )
          }
          onSelect={() => actions.makeVideo()}
          {...(video.state === "failed"
            ? { hint: video.message, hintTone: "attention" as const }
            : {})}
        >
          {video.state === "saved"
            ? "Video (MP4), saved"
            : video.state === "failed"
              ? "Video (MP4): try again"
              : "Video (MP4)"}
        </MenuAction>
      )}
    </>
  );
}

/**
 * Captions on or off, as the person chooses, and kept. With no voice to
 * hear, the story's words are the only way to follow it, so captions
 * stay on and the toggle says why, without changing the choice.
 */
function CaptionsToggle({
  s,
  actions,
}: {
  s: UiState;
  actions: UiActions;
}): ReactNode {
  const forced = captionsForced(s);
  const on = forced !== null || s.captionsOn;
  return (
    <IconToggle
      label="Captions"
      tip={s.captionsOn ? "Hide captions" : "Show captions"}
      tipSide="top"
      pressed={on}
      held={
        forced === null
          ? null
          : forced === "muted"
            ? "Captions stay on while muted"
            : "Captions stay on: this story has no voice"
      }
      onPressedChange={(next) => actions.setCaptions(next)}
    >
      {on ? <Captions /> : <CaptionsOff />}
    </IconToggle>
  );
}

/**
 * A line's caption, its words lit as they are said, and after it, when
 * the line cites, how sure it is and a footnote mark for each source,
 * [1], [2], a link where the source is online. Nothing of it is spoken.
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
  // The fonts of the scripts it is written in, for any the system lacks.
  useEffect(() => captionFonts(text), [text]);
  const piece = (p: (typeof pieces)[number], i: number): ReactNode =>
    p.space ? (
      p.text
    ) : (
      <span key={i} className={p.word <= word ? "said" : undefined}>
        {p.text}
      </span>
    );
  // The citation keeps to the line's last word: a line never ends with
  // its marks wrapped alone below it.
  const last = cite === undefined ? -1 : pieces.findLastIndex((p) => !p.space);
  return (
    // A line in Hebrew or Arabic runs right to left, as its words do.
    <div className={large ? "caption large" : "caption"} dir="auto">
      {cite === undefined || last < 0 ? (
        pieces.map(piece)
      ) : (
        <>
          {pieces.slice(0, last).map(piece)}
          <span className="caption-end">
            {piece(pieces[last]!, last)}
            <CaptionMarks cite={cite} />
          </span>
          {pieces.slice(last + 1).map((p, i) => piece(p, last + 1 + i))}
        </>
      )}
    </div>
  );
}

/**
 * How sure a line is, and a footnote mark for each of its sources: a
 * link, opening the source without pausing, where it is online, and a
 * quiet number where it is not.
 */
function CaptionMarks({ cite }: { cite: CaptionCite }): ReactNode {
  return (
    <span className="cite">
      <ConfidenceMark confidence={cite.confidence} />
      {cite.refs.length === 0 ? null : (
        <sup className="marks">
          {cite.refs.map((r) =>
            r.url === undefined ? (
              <span key={r.n} className="mark" title={r.title}>
                [{r.n}]
              </span>
            ) : (
              // The click stops here rather than reaching the scene.
              <a
                key={r.n}
                className="mark"
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                title={r.title}
                aria-label={`Source ${r.n}, ${r.title}: opens a page`}
                onClick={(e) => e.stopPropagation()}
              >
                [{r.n}]
              </a>
            ),
          )}
        </sup>
      )}
    </span>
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
 * The story's sources, by their footnote numbers: each with its title,
 * author, year and address, a link where it is online, and the claims
 * that cite it with how sure each is; then the claims checked
 * first-hand, and what the marks mean.
 */
function SourcesMenu({ sources }: { sources: StorySources }): ReactNode {
  return (
    <Menu
      side="top"
      outsidePress="closes"
      className="sources"
      trigger={
        <IconButton label="Sources" tipSide="top">
          <BookOpen />
        </IconButton>
      }
    >
      <MenuLabel>Sources</MenuLabel>
      {sources.items.map((item) => (
        <MenuAction
          key={item.id}
          // Its footnote number, as the captions mark it; a source the
          // story never cites has none.
          icon={
            <span className="source-n">
              {item.n === undefined ? "" : `[${item.n}]`}
            </span>
          }
          {...(item.url === undefined ? {} : { href: item.url, newTab: true })}
        >
          <span className="source">
            <span className="source-title">{item.title}</span>
            <SourceHint item={item} />
            <Claims claims={item.claims} />
          </span>
        </MenuAction>
      ))}
      {sources.firsthand.length === 0 ? null : (
        <>
          <MenuLabel>Checked first-hand</MenuLabel>
          <MenuAction>
            <Claims claims={sources.firsthand} />
          </MenuAction>
        </>
      )}
      <MenuSeparator />
      <div className="confidence-key" aria-hidden>
        {(["verified", "reported", "contested"] as const).map((c) => (
          <span key={c}>
            <ConfidenceMark confidence={c} />
            {c}
          </span>
        ))}
      </div>
    </Menu>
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
