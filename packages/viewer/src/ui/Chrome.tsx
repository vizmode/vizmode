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
 * finished story), mute, a scrubber over the whole story
 * (Scrubber.tsx), captions and narration (CaptionsButton), the sources,
 * the chapters,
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
import type { MouseEvent, ReactElement, ReactNode } from "react";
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
  TipProvider,
} from "@vizmode/ui/react";
import type { NarrationState } from "../narration.ts";
import { captionsButtonName, missingOf, narrationParts } from "../narration.ts";
import { CaptionsPanel } from "./CaptionsPanel.tsx";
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
  Stroke,
} from "./sources.ts";
import { CONFIDENCE_WORDS, swipeTurn } from "./sources.ts";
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
      {s.sourcesCard || s.upNextCard ? (
        // A story's end: its sources card, if it closes on one, and Up
        // next, if a story follows in its series. Both, they stand as one
        // group in the middle, the card paging to the room the row leaves
        // it. Each keeps its place here whatever the other does, so a
        // press on Up next that closes the card still lands.
        <div
          className={
            s.sourcesCard && s.upNextCard ? "story-end end-both" : "story-end"
          }
        >
          {s.sourcesCard ? (
            <div className="end-sources">
              {/* Its Close button names itself in a tip, as the bar's do. */}
              <TipProvider>
                <SourcesCard
                  items={s.sources.items}
                  onClose={() => actions.closeSourcesCard()}
                />
              </TipProvider>
            </div>
          ) : null}
          {s.upNextCard ? (
            <UpNextShelf
              upNext={s.upNext}
              withSources={s.sourcesCard}
              actions={actions}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * What a story in a series ends on: the stories after it, the next and
 * up to two more, over its last picture, dimmed. The next is marked and
 * offered first; the ones after say what is still to come, and a press
 * on any plays it. Under the story's sources card when it closes on
 * one, never instead of it. It waits for the press: nothing counts
 * down, and nothing plays by itself. In a small player, one button,
 * Play next, along the foot. Playing one asks the page around the view
 * to go to that story, which starts it.
 */
function UpNextShelf({
  upNext,
  withSources,
  actions,
}: {
  upNext: readonly UpNext[];
  withSources: boolean;
  actions: UiActions;
}): ReactNode {
  const next = upNext[0];
  if (next === undefined) {
    return null;
  }
  return (
    <div
      className={withSources ? "up-next under-sources" : "up-next"}
      role="group"
      aria-label="Up next in this series"
    >
      <ol className="up-next-list" data-count={upNext.length}>
        {upNext.map((story, i) => (
          <li key={i}>
            <button
              type="button"
              className={i === 0 ? "up-next-story is-next" : "up-next-story"}
              onClick={() => actions.playNext(i)}
            >
              <span className="up-next-poster">
                {story.poster === null ? null : (
                  <img src={story.poster} alt="" />
                )}
                {i === 0 ? (
                  <span className="up-next-mark" aria-hidden>
                    <Play />
                  </span>
                ) : null}
                {story.length === null ? null : (
                  <span className="up-next-length">
                    <span className="vm-visually-hidden">Length </span>
                    {story.length}
                  </span>
                )}
              </span>
              <span className="up-next-label">{story.label}</span>
              <span className="up-next-title">{story.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="start up-next-bar"
        onClick={() => actions.playNext(0)}
      >
        <Play aria-hidden />
        <span className="up-next-bar-words">
          <span>Play next</span>
          <span className="up-next-bar-title">{next.title}</span>
        </span>
      </button>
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
  const swipe = useRef<Stroke | null>(null);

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
                : {
                    id: e.pointerId,
                    x0: e.clientX,
                    y0: e.clientY,
                    x: e.clientX,
                    y: e.clientY,
                  };
          }}
          onPointerMove={(e) => {
            const s = swipe.current;
            if (s !== null && s.id === e.pointerId) {
              swipe.current = { ...s, x: e.clientX, y: e.clientY };
            }
          }}
          onPointerUp={(e) => {
            // Measured to where the finger last moved: swipeTurn says why
            // not to where this event says it lifted.
            const s = swipe.current;
            swipe.current = null;
            if (s === null || s.id !== e.pointerId) {
              return;
            }
            const by = swipeTurn(s);
            if (by !== 0) {
              turn(by);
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
            className="play-button"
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
              narration={s.narration}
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
  narration,
  disabled,
  actions,
}: {
  /** The site the story is shared on, as "vizmode.ai"; null for none. */
  site: string | null;
  downloads: { readonly html: string; readonly video?: string } | null;
  video: PlayerVideo | null;
  narration: NarrationState;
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
        <DownloadItems
          downloads={downloads}
          video={video}
          narration={narration}
          actions={actions}
        />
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
  narration,
  actions,
}: {
  downloads: { readonly html: string; readonly video?: string } | null;
  video: PlayerVideo | null;
  narration: NarrationState;
  actions: UiActions;
}): ReactNode {
  const making = video === null ? null : makingWords(video);
  const pending =
    video?.state === "making" &&
    (video.stage === "loading" || video.stage === "finishing");
  const fraction = video?.state === "making" ? video.fraction : 0;
  // A download narrates nothing (notebooks/costs.md, 2026-12-11): where
  // lines have none, the owner chooses here, with what it costs, to
  // narrate first, or downloads with captions for them.
  const parts = narrationParts(narration);
  const missing = missingOf(narration);
  const action = parts?.action ?? null;
  const offer = action?.kind === "narrate";
  const label =
    parts === null
      ? "Download the story as"
      : missing > 0
        ? offer
          ? "Or download with captions, as"
          : "Download with captions, as"
        : offer
          ? "Or download as"
          : "Download the story as";
  return (
    <>
      {parts === null || action === null ? null : action.kind === "narrate" ? (
        <>
          <MenuLabel>{parts.state}</MenuLabel>
          <MenuAction
            icon={<AudioLines aria-hidden />}
            onSelect={() => void actions.narrate()}
            {...(action.cost === null ? {} : { hint: action.cost })}
          >
            Narrate first
          </MenuAction>
          <MenuSeparator />
        </>
      ) : action.kind === "progress" ? (
        <>
          <MenuAction
            disabled
            icon={<AudioLines aria-hidden />}
            hint={
              <>
                <Progress
                  fraction={action.total === 0 ? 0 : action.done / action.total}
                  decorative
                />
                {action.text}
              </>
            }
          >
            Narrating this story
          </MenuAction>
          <MenuSeparator />
        </>
      ) : null}
      <MenuLabel>{label}</MenuLabel>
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
 * The captions button, which always opens its popover, as a television's
 * subtitles button opens a menu: the captions switch, and, while lines of
 * the story have no narration, what to do about it (CaptionsPanel). The
 * popover is used rarely, so it needs no one-press toggle; "c" toggles
 * captions directly (viewer.ts).
 *
 * While lines lack narration, in the owner's latest view, the button
 * wears a small badge, and its name says why. A visitor's never does:
 * captions just show. On the site's page on a phone, for the owner, the
 * page opens the same popover as its own sheet (actions.captionsSheet),
 * as it does Share's, since the frame is too short to hold it.
 */
function CaptionsButton({
  s,
  actions,
}: {
  s: UiState;
  actions: UiActions;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const forced = captionsForced(s);
  const on = forced !== null || s.captionsOn;
  const name = captionsButtonName(s.narration);
  /** Opens it, as a press on the button does. */
  const opening = () => {
    // For the owner on the site's page on a phone, the page opens its
    // own sheet.
    const box = button.current?.getBoundingClientRect();
    if (box === undefined || s.narration.who !== "owner") {
      setOpen(true);
      return;
    }
    actions.captionsSheet(box).then(
      (byPage) => setOpen(!byPage),
      () => setOpen(true),
    );
  };
  // Come to choose narration (the site's `?narrate`): it opens by
  // itself, once, as soon as the view knows they own the story, where
  // Narrate is. A visitor's view never opens it.
  const ask = s.askNarration && s.narration.who === "owner";
  useEffect(() => {
    if (ask) {
      actions.narrationAsked();
      opening();
    }
    // `opening` reads the latest state; the ask happens once.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);
  return (
    <Popover
      label={
        s.narration.who === "visitor" ? "Captions" : "Captions and narration"
      }
      className="captions-popover"
      outsidePress="closes"
      side="top"
      align="end"
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setOpen(false);
          return;
        }
        opening();
      }}
      trigger={
        <IconButton
          ref={button}
          label={name}
          tip={s.narration.badge ? name : "Captions (c)"}
          tipSide="top"
          className="captions-button"
          data-captions={on ? "on" : "off"}
          {...(s.narration.badge ? { "data-badge": "" } : {})}
        >
          {on ? <Captions /> : <CaptionsOff />}
          {s.narration.badge ? (
            <span className="captions-badge" aria-hidden />
          ) : null}
        </IconButton>
      }
    >
      <div className="vm-surface-body">
        <CaptionsPanel
          captionsOn={s.captionsOn}
          forced={forced}
          narration={s.narration}
          onCaptions={(next) => actions.setCaptions(next)}
          onNarrate={() => actions.narrate()}
          onMinutes={(href) => {
            setOpen(false);
            actions.getMinutes(href);
          }}
          onSite={async () => {
            // Its page opens on its Narrate choice, which narrates at a
            // second, deliberate press there: nothing is made from here.
            await actions.openOnSite("narrate");
            setOpen(false);
          }}
        />
      </div>
    </Popover>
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
      <span
        key={i}
        className={
          [p.word <= word && "said", p.number && "number"]
            .filter(Boolean)
            .join(" ") || undefined
        }
      >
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
