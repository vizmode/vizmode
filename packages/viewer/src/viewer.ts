/**
 * The viewer, wherever it runs: a browser window following the session,
 * a view inside Claude playing one reply's turns, or a view pinned to
 * one turn. What differs between them is only where the session comes
 * from (a Source), where the fonts come from, and which turns are the
 * view's own.
 *
 * The scene is drawn frame by frame into an SVG outside React; the
 * chrome around it is React, fed from a small store.
 */

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type {
  BeatEntry,
  LibraryVersion,
  NumberedMessage,
  ViewerMessage,
  ViewerVoice,
} from "@vizmode/core";
import type { TurnTimes } from "@vizmode/core/order";
import { holdForTurnAbove, replyTimes } from "@vizmode/core/order";
import type { Audience, PlayFrame, ScriptFonts } from "@vizmode/scene";
import {
  Player,
  Searches,
  createShaper,
  isUnloaded,
  owedSources,
} from "@vizmode/scene";
import { Narration } from "./audio.ts";
import type { Prefs } from "./prefs.ts";
import { loadPrefs, savePrefs } from "./prefs.ts";
import { mayTypeset } from "./chunks/parts.ts";
import type { CreditLoader } from "./credits.ts";
import { Credits } from "./credits.ts";
import { Needs, untilLoaded } from "./needs.ts";
import { executionMode } from "./library.ts";
import { Playback } from "./playback.ts";
import { Renderer } from "./renderer.ts";
import { tooOld } from "./stale.ts";
import { watch } from "./visibility.ts";
import type { CaptionsView, ShareAt, UpNext } from "./relay.ts";
import type { ShareService } from "./share.ts";
import { siteName } from "./share.ts";
import type { Theme } from "./renderer.ts";
import type { SessionState, Source } from "./source.ts";
import { captionFontsFrom } from "./ui/caption.ts";
import { Overlay, PlayerBar } from "./ui/Chrome.tsx";
import type { UiActions, UiState } from "./ui/store.ts";
import { captionsForced } from "./ui/store.ts";
import type { NarrationState, NarrationWho } from "./narration.ts";
import { missingOf, otherVoiceOf } from "./narration.ts";
import { SceneControls } from "./controls.ts";
import type {
  Effect,
  Head,
  Intent,
  Transport,
  TransportEvent,
} from "./transport.ts";
import { START, face, opening, prompt, step } from "./transport.ts";
import { pageTurns } from "./turns.ts";
import { UiStore } from "./ui/store.ts";
import type { StorySources } from "./ui/sources.ts";
import { captionCite, citedLink, storySources } from "./ui/sources.ts";
import type { PlayerVideo } from "./video/protocol.ts";
import type { FullscreenHost } from "./fullscreen.ts";
import { fullscreenButton } from "./fullscreen.ts";

export type { FullscreenHost };

/** The color scheme the viewer sits in, and its changes. */
export interface ThemeHost {
  current(): Theme;
  onChange(callback: () => void): void;
}

export interface ViewerOptions {
  readonly mount: HTMLElement;
  readonly source: Source;
  /** Show one turn and stop there; null follows the session. */
  readonly pinned: string | null;
  /**
   * Show one reply of the conversation, by its number: the turns Claude
   * commits in it, played as each arrives, stopping at its last. Takes
   * the place of `pinned`, which is then null.
   */
  readonly reply?: number;
  /** Drawn in the flow of the page at 16:9, rather than filling the window. */
  readonly inline?: boolean;
  /** The font files the shaper needs, by face. */
  fonts(): Promise<Record<string, Uint8Array>>;
  loadMathModule(specifier: string): Promise<unknown>;
  /**
   * Loads a face of a script's fonts (scene's SCRIPT_FONTS) once the
   * story draws a character from it, so that a story in one script loads
   * no other. Until it has, a picture that draws from it waits. Without
   * it, those characters are left out.
   */
  readonly scriptFace?: (
    fonts: ScriptFonts,
    face: string,
  ) => Promise<Uint8Array | null>;
  /**
   * Loads MathJax when the story first typesets a formula (scene's
   * math-engine.ts), so that a story without math never loads it. Until
   * it has, a picture that typesets waits, and what is on screen stays.
   */
  readonly loadMathEngine: () => Promise<
    Pick<typeof import("@vizmode/scene/math-engine"), "mathEngine">
  >;
  /**
   * The credits of the sources the story's assets come from, by id,
   * loaded once it owes them, for those known.
   */
  readonly credits: CreditLoader;
  /** Where "Open in a window" goes, when there is a window to open. */
  readonly windowUrl?: string;
  /**
   * Opens a page beside the view, for a host that must be asked to, as
   * an MCP App's host is: a linked node, a source in a caption or in
   * the sources list. Without it, links open in a new tab.
   */
  readonly openLink?: (url: string) => void;
  readonly fullscreen?: FullscreenHost | undefined;
  /** Dark when absent: the scene's own palette. */
  readonly theme?: ThemeHost;
  readonly onReady?: () => void;
  /**
   * The person started the story playing, by their own hand: said once,
   * at the first Play, Replay or chapter, so a page can count a view.
   */
  readonly onPlay?: () => void;
  /**
   * The person pressed on the view while it was still opening: the
   * press is held and plays the story once the view is ready (`held`
   * in startViewer). Said once, so the page around the view, which
   * may show its poster over it meanwhile, can show that it is
   * starting.
   */
  readonly onHeld?: () => void;
  /**
   * The view met a turn it can't draw, and the server runs another
   * viewer build, `build`, which may well draw it (stale.ts). A build
   * difference alone never calls it. A page that can load that build
   * does, and returns true; otherwise the view says so in its bar.
   * Asked once per build.
   */
  readonly onStale?: (build: string) => boolean;
  /**
   * What the view says, in its bar, when it can't draw part of the
   * story for being older than the server's build: by default, as in
   * Claude, to reopen the conversation.
   */
  readonly staleNotice?: string;
  /** The story was named or renamed: a page shows it as its title. */
  readonly onStory?: (story: { title?: string; description?: string }) => void;
  readonly onError?: (message: string) => void;
  /**
   * Plays a finished story as a video plays, as an exported page and
   * the site's players do: it rests at its start under its poster until
   * played, then plays, and replays, from its first turn to its last.
   * The story whole rests under its name, and without a poster its last
   * turn's end stands for it. Pinned to one turn, as a reply's view in
   * the site's conversation is, it rests at that turn's start under the
   * turn's end, with no name: never at its end, as if played already,
   * and never playing by itself.
   */
  readonly whole?: {
    readonly poster?: { readonly beat: string; readonly at: string };
  };
  /**
   * A finished story the person asked to play as they came to it, by
   * pressing Play next at the end of the story before it in its series
   * (`#relay&story&play`): it starts at once rather than resting at its
   * poster, where the browser lets its sound start after that press,
   * and otherwise rests on its Play button. Nothing else plays a story
   * by itself.
   */
  readonly play?: boolean;
  /**
   * The person came to choose narration (the site's `?narrate`, from the
   * Narrate button of a view that makes none): the captions popover,
   * where Narrate is, opens by itself once the view knows they are the
   * story's owner. Nothing is narrated until they press Narrate there.
   */
  readonly narrate?: boolean;
  /**
   * A press on Play the page around a finished story took before the
   * view could, while it loaded (relay.ts): asked as the view opens,
   * true once the person pressed, and then the story plays as if they
   * had pressed Play here. False once the view takes its own presses.
   */
  readonly pressed?: () => Promise<boolean>;
  /**
   * The story that follows in its series, as the page around the view
   * offers it at the story's end (relay.ts's UpNext), and the way there.
   */
  readonly upNext?: {
    /** The stories after it, the next first; none where none follows. */
    get(): Promise<readonly UpNext[]>;
    /** Goes to one of them, by its place in that list. */
    go(index: number): void;
  };
  /** Where the story downloads from, in a browser window the server serves. */
  readonly downloads?: { readonly html: string; readonly video: string };
  /**
   * Share, for a story with a page on VizMode's site (share.ts): the
   * site, the story's page there with its share sheet open, and, in
   * Claude, the service that shares the story from the view itself;
   * without it, Share opens the page.
   */
  readonly share?: {
    readonly site: string;
    readonly page: string;
    readonly service?: ShareService;
  };
  /**
   * The share sheet of the site's page around the view (relay.ts), where
   * it has one: then Share is just "Share" and opens that sheet beside
   * the button, since the person is already on the site. Until the page
   * says whether it has one, the view shows no Share; where it has none,
   * Share is as `share` makes it.
   */
  readonly pageShare?: {
    able(): Promise<boolean>;
    open(at: ShareAt): void;
  };
  /**
   * The owner's captions popover and Account page, by the site's page
   * around the view (relay.ts): `open` asks it to open the popover as
   * its own sheet beside the button, true if it did, as a phone's page
   * does; `account` goes to Account's voice minutes. Without it, the
   * view opens its own popover, and the link as any other.
   */
  readonly pageCaptions?: {
    open(
      at: ShareAt,
      view: CaptionsView,
      onCaptions: (on: boolean) => void,
    ): Promise<boolean>;
    account(): void;
  };
  /**
   * Set in a view the hosted sandbox endpoint sent (shell.ts), which
   * never voices: its captions popover offers no narration, only the
   * story's page on the site, where the owner can narrate it.
   */
  readonly sandbox?: boolean;
  /**
   * The story's video, made in this browser by the page around the view
   * (relay.ts's VideoHost), which Share then offers, and shows the
   * progress of under its icon.
   */
  readonly video?: {
    /**
     * Whether the page can make one here, false until it says; from then
     * on `onChange` hears where one stands.
     */
    able(onChange: (video: PlayerVideo) => void): Promise<boolean>;
    start(): void;
    stop(): void;
  };
}

export function startViewer(o: ViewerOptions): void {
  const { source, pinned } = o;
  const reply = o.reply ?? null;
  if (o.scriptFace !== undefined) {
    captionFontsFrom(o.scriptFace);
  }
  const openLink = o.openLink;
  if (openLink !== undefined) {
    // Every link the view makes, a linked node's, a caption's and the
    // sources list's, goes through the host, which a sandboxed view
    // cannot get round.
    document.addEventListener(
      "click",
      (e) => {
        const a = (e.target as Element | null)?.closest?.("a[target=_blank]");
        if (a instanceof HTMLAnchorElement && /^https?:$/.test(a.protocol)) {
          e.preventDefault();
          openLink(a.href);
        }
      },
      true,
    );
  }
  /** The replies the session has opened, as of the last state read. */
  let replies: NonNullable<SessionState["replies"]> = [];
  /**
   * The story's narration, as the server last said it to its owner
   * (state reads, and its "voice" messages), which the captions popover
   * shows (showNarration). Null in a visitor's view.
   */
  let voice: ViewerVoice | null = null;
  /**
   * How many times `voice` has been set from state reads and "voice"
   * messages, which arrive in the server's order: so the answer to a
   * narrate request, which can arrive after a later message, is taken
   * only if nothing came in while it was on its way.
   */
  let voiceTold = 0;
  /**
   * Whether this reply's view has had turns of its own, so that once
   * they are all taken back it can say so (`showEmpty`).
   */
  let replyStarted = false;
  // The player is its document's one landmark: the scene and its bar.
  const root = el("main", o.inline === true ? "viewer inline" : "viewer");
  // Framed in another page, as on the site, the page around it keeps
  // clear of the device's edges (style.css).
  if (window.self !== window.top) {
    root.classList.add("framed");
  }
  o.mount.appendChild(root);
  const frame = el("div", "frame");
  const stageHost = el("div", "stage-host");
  const controlsHost = el("div", "controls-host");
  const overlay = el("div", "overlay-host");
  const strip = el("div", "strip-host");
  frame.append(stageHost, controlsHost, overlay);
  root.append(frame, strip);
  // Whether the scene can be seen, which decides whether it works at
  // all (visibility.ts).
  const sight = watch(frame);

  const store = new UiStore();
  if (o.narrate === true) {
    store.set({ askNarration: true });
  }
  // The story's sources as its turns now carry them, for captions.
  let sources: StorySources = store.get().sources;
  const ownShare: UiState["share"] =
    o.share === undefined
      ? null
      : {
          by: o.share.service === undefined ? "site" : "view",
          site: siteName(o.share.site),
        };
  store.set({
    windowUrl: o.windowUrl ?? null,
    fullscreen: fullscreenButton(o.fullscreen),
    downloads: o.downloads ?? null,
    share: o.pageShare === undefined ? ownShare : { by: "asking" },
  });
  o.pageShare?.able().then(
    (able) => store.set({ share: able ? { by: "page" } : ownShare }),
    () => store.set({ share: ownShare }),
  );
  o.video
    ?.able((video) => store.set({ video }))
    .then((able) => {
      if (able && store.get().video === null) {
        store.set({ video: { state: "ready" } });
      }
    })
    .catch(() => undefined);
  o.upNext
    ?.get()
    .then((upNext) => {
      store.set({ upNext });
      if (playback !== undefined) {
        show(playback);
      }
    })
    .catch(() => undefined);
  o.fullscreen?.onChange(() =>
    store.set({ fullscreen: fullscreenButton(o.fullscreen) }),
  );

  const renderer = new Renderer(stageHost);
  const applyTheme = () => {
    const theme = o.theme?.current() ?? "dark";
    renderer.theme = theme;
    document.documentElement.dataset.theme = theme;
  };
  applyTheme();
  o.theme?.onChange(applyTheme);
  const narration = new Narration((key) => source.audio(key));
  // Captions and sound as the user last left them, in this browser, until
  // the server says how they were last set in any view.
  const prefs = loadPrefs(storage);
  narration.muted = prefs.muted;
  store.set(prefs);
  /** Takes the settings another view chose, or the server kept. */
  const adoptPrefs = (p: Prefs | undefined) => {
    if (p === undefined) {
      return;
    }
    const now = store.get();
    if (now.captionsOn !== p.captionsOn || now.muted !== p.muted) {
      narration.muted = p.muted;
      playback?.recheck();
      store.set({ captionsOn: p.captionsOn, muted: p.muted });
      savePrefs(storage, p);
      if (now.muted !== p.muted) {
        if (p.muted) {
          // Muted, nothing waits for sound, as setMuted has it.
          dispatch({ type: "unlock" });
        } else if (narration.locked) {
          // Unmuted in another view, with no gesture here to let sound
          // start: a turn playing pauses, and the Play over the scene
          // asks for the click, rather than Pause over a clock that
          // stands still (audio.ts's now).
          soundLost();
        }
      }
    }
  };
  /**
   * Keeps a change here, and tells the other views through the server,
   * or, framed on the site, the page around the frame, which keeps it.
   */
  const sharePrefs = (p: Prefs) => {
    savePrefs(storage, p);
    const p0 = playback;
    source.send({
      kind: "prefs",
      beat: p0?.entries[Math.max(0, p0.current)]?.id ?? "",
      captionsOn: p.captionsOn,
      muted: p.muted,
    });
  };
  let playback: Playback | undefined;
  /**
   * Whether a catch-up's state is being read, whether to read it once
   * more, and the live messages held meanwhile (catchUp).
   */
  let catching = false;
  let again = false;
  const caught: NumberedMessage[] = [];
  /**
   * The count of the server's messages the view holds: its state's, and
   * each one applied since. Unknown where the source numbers none.
   */
  let heardUpTo: number | undefined;
  /** What waits for the next real need of a part that failed to load. */
  const needs = new Needs();
  /** The credits the story owes for its assets. */
  const credits = new Credits(o.credits, () => {
    if (playback !== undefined) {
      store.set({
        ...turnsOf(playback),
        ...(credits.failed ? { status: PART_FAILED } : {}),
      });
    }
  });
  /**
   * A real need for every part of the player that failed to load: a
   * press of Play, or the connection's return. A new turn is one too
   * (Playback's add), and so is a reload. Each tries again what failed,
   * the fonts the view waits on to open and what a picture left out
   * (Shaper's retryFailed), and the picture is drawn again with it. No
   * clock ever does (#211).
   */
  const retryFailed = (): void => {
    needs.now();
    credits.retry();
    playback?.player.retryFailed();
  };
  addEventListener("online", retryFailed);
  /**
   * Whether a click or Enter on `target` asks the story to play: one on
   * the scene, or on Play or the scrubber, and not on the bar's other
   * controls (captions, sound, chapters, sources, Share, fullscreen),
   * which work while the view opens and are never turned into Play.
   * Space plays wherever it is pressed (the keydown below), so it is
   * held wherever it is pressed.
   */
  const playing = (target: EventTarget | null): boolean =>
    !(target instanceof Element) ||
    target.closest(".strip-host") === null ||
    target.closest(".play-button, .scrubber") !== null;
  /**
   * A press on the view before it could take one, while it opens: held,
   * never dropped, and played once it is ready (`open`). It is the
   * person's own gesture, here, so sound is let start at once.
   */
  let held = false;
  /** The view could not open: no press is held, and clicks go where they would. */
  let broken = false;
  const hold = (e: Event): void => {
    if (tr !== null || broken) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    // A press is a need for the fonts, if they failed to load.
    retryFailed();
    if (!held) {
      held = true;
      void narration.unlock().catch(() => undefined);
      o.onHeld?.();
    }
  };
  root.addEventListener(
    "click",
    (e) => {
      if (playing(e.target)) {
        hold(e);
      }
    },
    true,
  );
  // Space or Enter, as the play button takes them, from the keyboard.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === " " || (e.key === "Enter" && playing(e.target))) {
        hold(e);
      }
    },
    true,
  );
  /**
   * When the latest press in the view began, a pointer going down or a
   * key, as ShareAt's `pressedAt` says it: a click comes only once the
   * pointer is up, after the press has moved the focus into the view.
   */
  let pressBegan: number | undefined;
  const began = (e: Event): void => {
    pressBegan = performance.timeOrigin + e.timeStamp;
  };
  window.addEventListener("pointerdown", began, true);
  window.addEventListener("keydown", began, true);
  const libraries = new Map<number, LibraryVersion>();
  /** The viewer build the server last said it runs. */
  let serverBuild: string | undefined;
  /** What of each turn this build can't draw, by turn. */
  const unable = new Map<string, Set<string>>();
  /** What has been told to the server's log already, as "turn what". */
  const told = new Set<string>();
  /** The build `onStale` was last asked about, so it is asked once each. */
  let reloadedFor: string | undefined;

  /**
   * The play state (transport.ts): the one place that decides what each
   * event does and what the play button says. Null until the view has
   * read its session and opened.
   */
  let tr: Transport | null = null;
  /** This view, to tell its own word of the user's place from another view's. */
  const viewId = Math.random().toString(36).slice(2, 10);
  /** Whether this view has started a play: the view above holds only the first. */
  let started = false;
  /** Whether this reply's view has said it opened, for the reply below to wait on. */
  let announced = false;

  /** Feeds an event to the play state, and carries out what it says. */
  const dispatch = (e: TransportEvent): void => {
    const p = playback;
    if (tr === null || p === undefined) {
      return;
    }
    const [next, effects] = step(tr, e);
    tr = next;
    for (const effect of effects) {
      apply(p, effect);
    }
    show(p);
  };

  /** Whether sound can start now without a gesture, or is not wanted. */
  const soundReady = (): boolean => !narration.locked || narration.muted;
  narration.onUnlocked(() => dispatch({ type: "unlock" }));
  // A context that lost its sound mid-turn, or a turn set playing with no
  // gesture to let sound start: it pauses, as players do when their audio
  // is taken, and the Play over the scene asks for the click that brings
  // sound, which plays on from there.
  const soundLost = (): void => {
    const p = playback;
    if (p !== undefined && !narration.muted) {
      dispatch({ type: "lock", head: p.head });
    }
  };
  narration.onInterrupted((why) => {
    source.report(`audio interrupted: ${why}; ${narration.describe()}`);
    soundLost();
  });
  narration.onWaiting(soundLost);
  narration.onSilent(() => {
    source.report(
      `audio: no sound started on a press of play, so the story plays in silence, with captions; ${narration.describe()}`,
    );
    // As when muted, nothing waits for sound.
    dispatch({ type: "unlock" });
  });
  narration.onHeard(() => playback?.heard());
  narration.onRenewed((why) =>
    source.report(
      `audio: a fresh context replaced one that was interrupted (${why}); ${narration.describe()}`,
    ),
  );

  // Whether the user is here: whether the page can be seen. Keyboard
  // focus does not say. A view in the conversation is a frame of
  // Claude's page, which never has the focus while the user types the
  // next message there; and a browser window beside Claude Code loses
  // it to the terminal the user types in, though they watch the window.
  // The page hidden (another tab, the window minimized or covered) is
  // the user gone, in a window and in a view alike.
  /** When the page was last hidden, and when it was shown again, on the performance clock. */
  let left: { from: number; to: number | null } | null =
    document.visibilityState === "hidden"
      ? { from: performance.now(), to: null }
      : null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      left = { from: performance.now(), to: null };
      dispatch({ type: "blur" });
    } else {
      if (left?.to === null) {
        left.to = performance.now();
      }
      dispatch({ type: "focus" });
    }
  });
  /**
   * Whether the user was gone at `at`: a page hidden then has no frames,
   * so a run that ended while it was learns so only on its return.
   */
  const awayAt = (at: number): boolean =>
    document.visibilityState === "hidden" ||
    (left !== null && at >= left.from && (left.to === null || at <= left.to));

  /** The user's own hand on the player: the poster goes. */
  const takeOver = () => store.set({ cover: null });
  /** Whether the user has started it playing yet (onPlay). */
  let pressedPlay = false;
  /** The user starts it playing: said to the page once (onPlay). */
  const starting = () => {
    if (!pressedPlay) {
      pressedPlay = true;
      o.onPlay?.();
    }
  };
  /**
   * A press is the user's hand off the timeline: a scrub still open,
   * whose end never came, ends where it is, so the press does what the
   * button says instead of waiting on a drag that is over.
   */
  const endScrub = () => {
    if (tr?.phase === "scrubbing") {
      actions.seeked();
    }
  };

  const actions: UiActions = {
    start: () => {
      const p = playback;
      if (p === undefined) {
        return;
      }
      retryFailed();
      if (p.waitingForVoice) {
        takeOver();
        void narration.unlock();
        p.playNow();
        return;
      }
      takeOver();
      endScrub();
      void narration.unlock();
      starting();
      dispatch({ type: "start", head: p.head });
    },
    togglePlay: () => {
      const p = playback;
      if (p === undefined || tr === null) {
        return;
      }
      if (face(tr) !== "pause") {
        // Play, pressed: a need for what a picture left out.
        retryFailed();
      }
      if (p.waitingForVoice) {
        // Play, pressed while a voice is on its way: at once, with
        // captions. The play is already under way, so the play state
        // has nothing to change.
        takeOver();
        void narration.unlock();
        p.playNow();
        return;
      }
      takeOver();
      endScrub();
      void narration.unlock();
      if (face(tr) !== "pause") {
        starting();
      }
      if (face(tr) === "replay" && tr.first < p.entries.length) {
        source.send({ kind: "replay", beat: p.entries[tr.first]!.id });
      }
      dispatch({ type: "press", head: p.head });
    },
    seek: (t) => {
      const p = playback;
      if (p !== undefined) {
        takeOver();
        dispatch({ type: "scrub" });
        scrubbedFrom ??= p.current;
        p.seek(t);
      }
    },
    seeked: () => {
      const p = playback;
      if (p === undefined) {
        return;
      }
      // Claude hears of a scrub that went to another turn, once, where
      // it ended.
      if (
        scrubbedFrom !== null &&
        p.current !== scrubbedFrom &&
        p.current >= 0
      ) {
        source.send({ kind: "seek", beat: p.entries[p.current]!.id });
      }
      scrubbedFrom = null;
      dispatch({ type: "scrubbed", head: p.head });
    },
    playFrom: (i) => {
      const p = playback;
      if (p !== undefined) {
        takeOver();
        void narration.unlock();
        starting();
        source.send({ kind: "seek", beat: p.entries[i]!.id });
        dispatch({ type: "chapter", turn: i });
      }
    },
    setCaptions: (on) => {
      store.set({ captionsOn: on });
      sharePrefs({ captionsOn: on, muted: store.get().muted });
    },
    setMuted: (muted) => {
      narration.muted = muted;
      // Muted, a play waiting for its voice waits no longer.
      playback?.recheck();
      store.set({ muted });
      sharePrefs({ captionsOn: store.get().captionsOn, muted });
      if (muted) {
        // Muted, nothing waits for sound.
        dispatch({ type: "unlock" });
      } else {
        // Unmuting is a gesture, which lets sound start.
        void narration.unlock();
      }
    },
    setParam: (name, value, node, glide) => {
      const p = playback;
      if (p === undefined) {
        return;
      }
      if (p.player.scrubs(Math.max(0, p.current), name)) {
        // The story's own measure: the control takes the story to the
        // moment the param stands there, which the script draws, and
        // never sets the param itself.
        const t = typeof value === "number" ? p.scrub(name, value, node) : null;
        if (t !== null) {
          scrubbing = name;
          actions.seek(t);
        }
      } else {
        p.setParam(name, value, glide);
      }
      throttledSend(name, value);
    },
    commitParam: (name, value) => {
      const p = playback;
      if (scrubbing === name) {
        scrubbing = null;
        actions.seeked();
      }
      if (p !== undefined) {
        source.send({
          kind: "param",
          beat: p.entries[p.current]!.id,
          param: name,
          value,
        });
      }
    },
    toggleFullscreen: () => o.fullscreen?.toggle(),
    sharing: () => shareService().sharing(),
    setShared: (shared) => shareService().setShared(shared),
    embedCode: () => shareService().embed(),
    narrationAsked: () => store.set({ askNarration: false }),
    openOnSite: async (for_) => {
      // Asked now, at the click: a work account's sign-in link works
      // once, for 5 minutes, so none is made before it is wanted.
      const url = await shareService().siteLink(for_);
      if (openLink === undefined) {
        window.open(url, "_blank", "noopener");
      } else {
        openLink(url);
      }
    },
    openShareSite: () => {
      if (o.share === undefined) {
        return;
      }
      if (openLink === undefined) {
        window.open(o.share.page, "_blank", "noopener");
      } else {
        openLink(o.share.page);
      }
    },
    sharePage: (button) =>
      o.pageShare?.open({
        right: Math.max(0, innerWidth - button.right),
        bottom: Math.max(0, innerHeight - button.bottom),
        width: button.width,
        height: button.height,
        ...(pressBegan === undefined ? {} : { pressedAt: pressBegan }),
      }),
    makeVideo: () => o.video?.start(),
    stopVideo: () => o.video?.stop(),
    closeSourcesCard: () => {
      cardClosed = true;
      store.set({ sourcesCard: false });
      // Up next follows the sources card, once it is closed.
      if (playback !== undefined) {
        show(playback);
      }
    },
    captionsSheet: async (button) =>
      o.pageCaptions === undefined
        ? false
        : o.pageCaptions.open(
            {
              right: Math.max(0, innerWidth - button.right),
              bottom: Math.max(0, innerHeight - button.bottom),
              width: button.width,
              height: button.height,
            },
            {
              captionsOn: store.get().captionsOn,
              forced: captionsForced(store.get()),
              narration: store.get().narration,
            },
            (on) => actions.setCaptions(on),
          ),
    narrate: async () => {
      // Never from a sandbox view, whose server voices nothing either.
      if (o.sandbox === true || source.narrate === undefined) {
        return;
      }
      // The server tells its views the request's own state as it takes
      // it, and every change after, in order; its answer is the state
      // as it took the request, so anything heard meanwhile is as new
      // or newer (narrated fast, the badge would otherwise stay up for
      // a request long over).
      const told = voiceTold;
      const now = await source.narrate();
      if (now !== null && voiceTold === told) {
        voice = now;
        showNarration(playback);
      }
    },
    getMinutes: (href) => {
      if (o.pageCaptions !== undefined) {
        o.pageCaptions.account();
      } else if (openLink === undefined) {
        window.open(href, "_blank", "noopener");
      } else {
        openLink(href);
      }
    },
    playNext: (index: number) => o.upNext?.go(index),
    replay: () => {
      if (tr !== null && face(tr) === "replay") {
        actions.togglePlay();
      }
    },
  };

  /**
   * The person closed the sources card the story ended on, to see its
   * last picture: it stays closed until the story plays again.
   */
  let cardClosed = false;

  function shareService(): ShareService {
    if (o.share?.service === undefined) {
      throw new Error("this view shares nothing itself");
    }
    return o.share.service;
  }

  /** The turn on screen when a scrub began, until it ends. */
  let scrubbedFrom: number | null = null;
  /** The param that scrubs the story whose control is moving it, until it settles. */
  let scrubbing: string | null = null;

  let lastSend = 0;
  function throttledSend(name: string, value: number | boolean): void {
    const p = playback;
    const now = performance.now();
    if (p !== undefined && now - lastSend > 250) {
      lastSend = now;
      source.send({
        kind: "param",
        beat: p.entries[p.current]!.id,
        param: name,
        value,
      });
    }
  }

  // The scene's own Sliders and Toggles take the pointer and keyboard here.
  const controls = new SceneControls(controlsHost, renderer.svg, {
    set: (name, value, node, glide) =>
      actions.setParam(name, value, node, glide),
    commit: (name, value) => actions.commitParam(name, value),
    held: (name) => playback?.held(name),
    hold: (taken) => playback?.inHand(taken),
    press: (node, param, value, notes) => {
      const p = playback;
      if (p === undefined || p.current < 0) {
        return;
      }
      if (p.player.scrubs(p.current, param)) {
        // A click that adds to the story's own measure moves the story
        // on by that much, as far as the node clicked stays on screen.
        const t =
          typeof value === "number" ? p.scrub(param, value, node) : null;
        if (t !== null) {
          actions.seek(t);
          actions.seeked();
        }
      } else {
        // A restarted clock is set to 0, from which it counts the time
        // since; Claude hears of the press, not of a value.
        p.setParam(param, value ?? 0);
      }
      source.send({
        kind: "click",
        beat: p.entries[p.current]!.id,
        node,
        param,
        ...(value === null ? {} : { value }),
        ...(notes === undefined ? {} : { notes }),
      });
    },
    // A key the user plays sounds at once, whether the story plays or
    // rests, and never pauses it. Under a line being spoken it dips as
    // the scene's own notes do: the voice is never the one to give way.
    strike: (key, voice, held) => narration.strike(key.freqs, voice, held),
    played: (node, key) => {
      const p = playback;
      if (p === undefined || p.current < 0) {
        return;
      }
      source.send({
        kind: "click",
        beat: p.entries[p.current]!.id,
        node,
        notes: key.label,
      });
    },
    land: (play) => {
      narration.strike(play.freqs, play.voice, false);
    },
    trace: (node, anchor, param, values) =>
      playback?.trace(node, anchor, param, values) ?? values.map(() => null),
  });
  createRoot(overlay).render(createElement(Overlay, { store, actions }));
  createRoot(strip).render(createElement(PlayerBar, { store, actions }));

  // Space toggles playback, unless a control has the keyboard: a
  // scene's button or clickable node takes Space as a press. "c" turns
  // captions on or off, as video players' do: the fast way, beside the
  // captions button's popover, the one that shows.
  window.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    const typing =
      target?.closest(
        "input, textarea, [role=slider], [role=switch], [role=menu], [role=dialog], .scene-control[role=button]",
      ) != null;
    if (e.key === " " && !typing) {
      e.preventDefault();
      actions.togglePlay();
    } else if (
      (e.key === "c" || e.key === "C") &&
      !typing &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      captionsForced(store.get()) === null
    ) {
      e.preventDefault();
      actions.setCaptions(!store.get().captionsOn);
    }
  });

  let lastPosition = 0;

  void begin().catch((err: unknown) => {
    broken = true;
    const message = err instanceof Error ? err.message : String(err);
    store.set({ status: `could not open the session: ${message}` });
    source.report(`could not open the session: ${message}`);
    o.onError?.(message);
  });

  /**
   * Opens the story once it nears the viewport, shown: until then it
   * loads no fonts, reads and compiles no scene and fetches no
   * narration, so a page of many stories, or a long conversation of
   * views, prepares only those near where the person is. A view that
   * may start playing by itself (`startsUnseen`) opens at once instead,
   * since what it plays is heard wherever it is. Whether it is near is
   * known within a frame or two of asking; a view not near by then is
   * taken as away.
   */
  async function begin(): Promise<void> {
    const near = await Promise.race([
      sight.nearing().then(() => true),
      new Promise<boolean>((r) => setTimeout(() => r(false), FIRST_LOOK)),
    ]);
    if (!near && !(await startsUnseen())) {
      await sight.nearing();
    }
    await boot();
  }

  /**
   * Whether this view may start playing with no press of its own: one
   * following the session, or one of the conversation's latest reply
   * or turn, which takes up the story from the view above when that
   * one ends (transport.ts). A finished story never does, nor does a
   * view of an earlier reply, which plays only when pressed, and so
   * only once it has been seen.
   */
  async function startsUnseen(): Promise<boolean> {
    if (o.whole !== undefined) {
      return false;
    }
    if (reply === null && pinned === null) {
      return true;
    }
    const state = await source.state();
    return reply !== null
      ? reply >= (state.replies?.length ?? 0) - 1
      : state.beats.at(-1)?.id === pinned;
  }

  async function boot(): Promise<void> {
    store.set({ status: LOADING });
    // The fonts every story draws in, without which nothing is drawn: a
    // failure is said at once and stays, the view resting as it is,
    // until the next real need tries again (retryFailed).
    const fonts = await untilLoaded(() => o.fonts(), needs, {
      failed: (err) => {
        store.set({ status: PART_FAILED });
        source.report(
          `the fonts did not load: ${err instanceof Error ? err.message : String(err)}`,
        );
      },
      retrying: () => store.set({ status: LOADING }),
    });
    const shaper = await createShaper({
      fonts,
      loadMathModule: (specifier) => o.loadMathModule(specifier),
      loadMathEngine: o.loadMathEngine,
      lazyMath: true,
      ...(o.scriptFace === undefined ? {} : { loadScriptFace: o.scriptFace }),
    });
    const player = new Player(shaper);
    player.searches = new Searches(pageTurns());
    const p = new Playback(player, narration, renderer, source, {
      caption: showCaption,
      status: (text) => store.set({ status: text }),
      chapter: (index, playing) => {
        store.set({ current: index, playing, ...turnsOf(p) });
      },
      drawn: (f) => {
        controls.update(f, renderer.size.width);
        // Drawn whole again after a part failed: it came after all.
        if (
          store.get().status === PART_FAILED &&
          !credits.failed &&
          !f.issues.some((i) => isUnloaded(i.message))
        ) {
          store.set({ status: null });
        }
      },
      failed: () => {
        if (store.get().status !== PART_FAILED) {
          store.set({ status: PART_FAILED });
        }
      },
      unable: noteUnable,
      position: (t, total, state) => {
        // The scrubber does not need every frame; ten updates a second read as smooth.
        const now = performance.now();
        const playing = state === "playing";
        if (
          playing !== store.get().playing ||
          !playing ||
          now - lastPosition > 100
        ) {
          lastPosition = now;
          store.set({ position: t, total, playing });
        }
      },
      timeline: (tl) => store.set({ timeline: tl, own: ownRange(p) }),
      // While a voice is on its way nothing plays, so the button says
      // Play, which plays at once; once playing, Pause.
      waiting: () => show(p),
      rested: (index, at) =>
        dispatch({ type: "end", turn: index, away: awayAt(at) }),
    });
    // A view of a reply, or pinned to a turn, plays its own turns by
    // default, and the turns before them play on up to their last;
    // played from past them, the story plays on to its end.
    p.limit = (from) => {
      const own = ownRange(p);
      return own !== null && from <= own.last ? own.last : p.entries.length - 1;
    };
    // Unseen, it draws nothing and asks for no frame; a run plays on.
    p.visible = sight.visible;
    sight.onChange((visible) => {
      p.visible = visible;
    });
    playback = p;
    // Listen before reading the state; messages wait until the state is
    // in. Every (re)connection catches up from the state. A connection
    // that opens while the state is being read may have opened after
    // that read: a turn committed between the two is in neither, since
    // the server told only the viewers it had then. So the view catches
    // up once more when it is ready (#210).
    const queued: NumberedMessage[] = [];
    let ready = false;
    let reading = false;
    let behind = false;
    source.listen(
      (m) => (ready ? heardLive(p, m) : queued.push(m)),
      () => {
        if (ready) {
          void catchUp(p);
        } else if (reading) {
          behind = true;
        }
      },
      // Lost, the view hears nothing more of the server until it is
      // back, so no voice is on its way as far as it can know: a beat
      // waiting for one plays with captions at once.
      () => lost(p),
    );
    reading = true;
    const state = await source.state();
    // A story that may typeset asks for MathJax now, ahead of its
    // narration, rather than when its first formula is drawn; the
    // drawing waits for it all the same.
    if (mayTypeset(state)) {
      void o.loadMathEngine().catch(() => undefined);
    }
    checkBuild(state);
    if (state.video === false && o.downloads !== undefined) {
      store.set({ downloads: { html: o.downloads.html } });
    }
    o.onStory?.(state);
    store.set({ title: state.title ?? null });
    adoptPrefs(state.prefs);
    p.speech = state.speech;
    store.set({ speech: hasVoice(state) });
    merge(p, state);
    heardUpTo = state.seq;
    ready = true;
    source.report(
      `ready: ${state.beats.length} turns, components run ${executionMode()}, audio ${narration.describe()}`,
    );
    store.set({ status: null, ...turnsOf(p) });
    // Ready once the first picture is drawn whole, or there is none to
    // draw: a page shows the view in place of its poster only then.
    // Until then, a picture waiting on a part still loading (MathJax)
    // says it is loading, in case the page shows the view meanwhile.
    void p.settled().then(() => {
      if (store.get().status === LOADING) {
        store.set({ status: null });
      }
      o.onReady?.();
    });
    requestAnimationFrame(() => {
      if (p.waiting && store.get().status === null) {
        store.set({ status: LOADING });
      }
    });
    // A page the user has touched before may resume sound by itself, as
    // after the browser suspended it in the background; where it can,
    // a turn plays with sound rather than asking for a click.
    void narration.resumeQuietly().catch(() => undefined);
    open(p, state);
    for (const m of queued.splice(0)) {
      heardLive(p, m);
    }
    if (behind) {
      void catchUp(p);
    }
  }

  /**
   * The view as it opens (transport.ts's `opening`): where the user was
   * in the conversation's other views, wanting what they wanted, or
   * after what any view has played. A story played whole rests at its
   * poster, under its name, until played.
   */
  function open(p: Playback, state: SessionState): void {
    const r = range(p);
    heard = state.transport?.at ?? "";
    const [t, effects] = opening({
      ...r,
      played: playedTo(p, state, r),
      focused: document.visibilityState === "visible",
      sound: soundReady(),
      above: holdsAbove(p, state, Date.now()),
      ...(o.whole === undefined ? {} : { whole: true }),
      ...(pinned !== null || o.whole !== undefined ? {} : sharedHead(p, state)),
    });
    tr = t;
    if (o.whole !== undefined) {
      atPoster(p, r, o.whole.poster, pinned === null ? state : {});
      if ((o.play === true || held) && r.last >= r.first) {
        // Asked for by the press of Play next on the story before, or
        // by a press here while the view opened.
        queueMicrotask(() => actions.start());
      } else if (r.last >= r.first) {
        // Pressed on the page while this view loaded: never dropped.
        o.pressed?.().then(
          (yes) => {
            if (yes && !pressedPlay) {
              actions.start();
            }
          },
          () => undefined,
        );
      }
    } else {
      for (const effect of effects) {
        apply(p, effect);
      }
      if (held) {
        // Pressed while the view opened: it plays, unless it already does.
        queueMicrotask(() => actions.start());
      }
    }
    if (pinned !== null) {
      if (r.last < r.first) {
        store.set({
          status:
            p.entries.length === 0
              ? "waiting for the first turn…"
              : `no turn ${pinned}`,
        });
      } else {
        source.send({ kind: "open", beat: pinned });
      }
    } else if (reply === null && o.whole === undefined && r.last < 0) {
      store.set({ status: "waiting for the first turn…" });
    }
    show(p);
  }

  /** The turns the play state treats as this view's (transport.ts). */
  function range(p: Playback): { first: number; last: number; open: boolean } {
    const n = p.entries.length;
    if (reply !== null) {
      const own = ownRange(p);
      const first = own?.first ?? Math.min(replies[reply]?.first ?? n, n);
      return { first, last: own?.last ?? first - 1, open: replyOpen() };
    }
    if (pinned !== null) {
      const i = p.entries.findIndex((e) => e.id === pinned);
      return i < 0
        ? { first: n, last: n - 1, open: false }
        : { first: i, last: i, open: false };
    }
    return { first: 0, last: n - 1, open: o.whole === undefined };
  }

  /**
   * The last turn a view has played that counts for this one, so a view
   * opening with no word from another starts after it: in a reply's
   * view, never before its own first turn, whose view above plays what
   * comes before.
   */
  function playedTo(
    p: Playback,
    state: SessionState,
    r: { first: number },
  ): number {
    const played = new Set(state.played);
    let last = -1;
    p.entries.forEach((e, i) => {
      if (played.has(e.id)) {
        last = i;
      }
    });
    if (pinned !== null) {
      return played.has(pinned) ? r.first : r.first - 1;
    }
    return reply !== null && last < r.first ? r.first - 1 : last;
  }

  /** Where another view last said the user was, and what they wanted. */
  function sharedHead(
    p: Playback,
    state: SessionState,
  ): { shared?: { head: Head; intent: Intent } } {
    const w = state.transport;
    if (w === undefined) {
      return {};
    }
    const turn =
      w.beat === "" ? -1 : p.entries.findIndex((e) => e.id === w.beat);
    if (w.beat !== "" && turn < 0) {
      return {};
    }
    return {
      shared: {
        head: turn < 0 ? START : { turn, t: w.t, end: w.end },
        intent: w.intent,
      },
    };
  }

  /** Carries out what the play state says. */
  function apply(p: Playback, effect: Effect): void {
    switch (effect.do) {
      case "play":
        run(p, effect.head, effect.to);
        break;
      case "pause":
        p.pause(effect.user);
        break;
      case "extend":
        p.extend(effect.to);
        break;
      case "rest":
        rest(p, effect.head);
        break;
      case "share":
        share(p);
        break;
    }
  }

  /**
   * Plays from `head` through `to`. A chapter paused part-way resumes,
   * keeping what the user set on it; anything else plays from the head,
   * a turn following on from the one at rest before it.
   */
  function run(p: Playback, head: Head, to: number): void {
    started = true;
    announce(p, head.turn);
    if (p.paused && p.current === head.turn && head.t > 0) {
      p.extend(to);
      p.resume();
      return;
    }
    void p.play(head.turn, to, head.t);
  }

  /** Shows `head` at rest, unless the playback is there already. */
  function rest(p: Playback, head: Head): void {
    announce(p, head.turn);
    const now = p.head;
    if (
      !p.playing &&
      now.turn === head.turn &&
      now.end === head.end &&
      (head.end || now.t === head.t)
    ) {
      return;
    }
    if (!head.end) {
      p.cue(head.turn, head.t);
    } else if (head.turn >= 0) {
      p.hold(head.turn);
    }
  }

  /**
   * A reply's view says once that it is about to play its turns, for the
   * view below to wait on (`holdsAbove`).
   */
  function announce(p: Playback, turn: number): void {
    if (reply === null || announced || tr === null || turn < tr.first) {
      return;
    }
    const entry = p.entries[turn];
    if (entry !== undefined) {
      announced = true;
      source.send({ kind: "open", beat: entry.id, reply });
    }
  }

  /**
   * The `at` of the last word of the user's intent this view took from
   * another, and when it last gave its own, until it hears it back: a
   * word older than its own, read meanwhile, must not undo what the
   * user just asked for here.
   */
  let heard = "";
  let saidAt: number | null = null;

  /** Tells the other views of the conversation where the user is, and what they want. */
  function share(p: Playback): void {
    if (pinned !== null || o.whole !== undefined || tr === null) {
      return;
    }
    const h = p.head;
    source.send({
      kind: "transport",
      beat: h.turn < 0 ? "" : (p.entries[h.turn]?.id ?? ""),
      t: h.t,
      end: h.end,
      intent: tr.intent,
      view: viewId,
    });
    saidAt = Date.now();
  }

  /** Takes another view's newer word of the user's intent. */
  function hear(state: SessionState): void {
    const w = state.transport;
    if (w === undefined) {
      return;
    }
    if (w.view === viewId) {
      saidAt = null;
      heard = w.at;
      return;
    }
    if ((saidAt !== null && Date.now() - saidAt < 10_000) || w.at <= heard) {
      return;
    }
    heard = w.at;
    dispatch({ type: "inherit", intent: w.intent });
  }

  /** The chrome as the play state has it, and what follows from it. */
  function show(p: Playback): void {
    if (tr === null) {
      return;
    }
    let shown = prompt(tr);
    if (shown === "sound") {
      // A page's audio starts a moment after it is made, where the
      // browser lets it start at all, and a page the user has touched
      // may resume it by itself: the Play for sound shows only once
      // that moment has passed, rather than flashing up and away.
      blockedAt ??= performance.now();
      if (performance.now() - blockedAt < SOUND_GRACE) {
        shown = null;
        setTimeout(() => show(p), SOUND_GRACE);
      }
    } else {
      blockedAt = null;
    }
    if (tr.phase === "playing") {
      cardClosed = false;
    }
    const sourcesCard = !cardClosed && closing(tr, p);
    store.set({
      face: playback?.waitingForVoice === true ? "play" : face(tr),
      prompt: shown,
      sourcesCard,
      upNextCard: store.get().upNext.length > 0 && finishedAtEnd(tr, p),
    });
    if (tr.phase === "behind") {
      void watchAbove(p);
    }
    if (tr.phase === "blocked") {
      // Where the browser allows it, sound starts without the click.
      void narration.resumeQuietly().catch(() => undefined);
    }
    if (reply !== null) {
      showEmpty(p);
    }
  }

  /** Since when a play has waited for sound, while it does. */
  let blockedAt: number | null = null;

  /** Whether this reply's view is the latest, which may still add turns. */
  function replyOpen(): boolean {
    return reply !== null && reply >= replies.length - 1;
  }

  /**
   * The story's narration in the captions popover (narration.ts): who
   * is looking, the owner's state of it from the server, and the lines
   * with none, as this view counts them. The button wears its badge
   * while lines lack narration or are being narrated, never for a
   * visitor, and in a conversation only in the latest view, so it
   * doesn't repeat down the conversation: the latest reply's, or the
   * view pinned to the latest turn.
   */
  function showNarration(p: Playback | undefined): void {
    const latest =
      reply !== null
        ? replyOpen()
        : pinned === null || p === undefined || p.entries.at(-1)?.id === pinned;
    const who: NarrationWho =
      o.sandbox === true ? "sandbox" : voice !== null ? "owner" : "visitor";
    const on = new Set(p?.speaking ?? []);
    let lines = 0;
    let missing = 0;
    for (const b of p?.entries ?? []) {
      for (const l of b.lines) {
        lines++;
        if (l.audio === undefined && !on.has(`${b.id}/${l.id}`)) {
          missing++;
        }
      }
    }
    const shared = store.get().share;
    const next: NarrationState = {
      who,
      voice: who === "visitor" ? null : voice,
      lines,
      missing,
      badge: false,
      site:
        o.share?.service === undefined ||
        shared === null ||
        shared.by === "asking"
          ? null
          : siteName(o.share.site),
    };
    const badged = {
      ...next,
      badge:
        latest &&
        who !== "visitor" &&
        (missingOf(next) > 0 ||
          otherVoiceOf(next) > 0 ||
          next.voice?.narrating !== undefined),
    };
    if (JSON.stringify(store.get().narration) !== JSON.stringify(badged)) {
      store.set({ narration: badged });
    }
  }

  /**
   * A reply's view with no turns of its own, before Claude commits the
   * first or once they are taken back, says calmly why there is nothing
   * more: while the reply may still add to it, that more is coming,
   * looking often for it; once a later reply has begun, that this one
   * added nothing, or that what it added was taken back.
   */
  function showEmpty(p: Playback): void {
    const own = ownRange(p);
    if (own !== null) {
      replyStarted = true;
    }
    const open = replyOpen();
    source.expect?.(open);
    store.set({
      replyEmpty:
        own !== null
          ? null
          : {
              kind: open ? "coming" : replyStarted ? "gone" : "none",
              over: p.current >= 0,
            },
    });
  }

  /**
   * Whether the view above still plays first, before this view's first
   * play, as the views cannot see each other: each tells the server
   * when it opens, plays and ends (see holdForTurnAbove), so the views
   * play as one continuous narration. For a reply, the turn above is the
   * nearest reply above with turns, taken whole. `since` is when this
   * view began to wait.
   */
  function holdsAbove(
    p: Playback,
    state: SessionState,
    since: number,
  ): boolean {
    if (started || o.whole !== undefined) {
      return false;
    }
    let above: { times: TurnTimes | undefined; duration: number } | null = null;
    if (reply !== null) {
      above = replyAbove(p, state);
    } else if (pinned !== null) {
      const i = p.entries.findIndex((e) => e.id === pinned);
      if (i > 0) {
        above = {
          times: state.playback?.[p.entries[i - 1]!.id],
          duration: p.duration(i - 1),
        };
      }
    }
    return (
      above !== null &&
      holdForTurnAbove(above.times, {
        now: Date.now(),
        since,
        duration: above.duration,
      })
    );
  }

  let watching = false;
  /** While a play waits for the view above, looks every half second whether it still must. */
  async function watchAbove(p: Playback): Promise<void> {
    if (watching) {
      return;
    }
    watching = true;
    const since = Date.now();
    try {
      while (tr?.phase === "behind") {
        const state = await source.state().catch(() => null);
        if (state !== null && !holdsAbove(p, state, since)) {
          dispatch({ type: "above", holding: false });
          break;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
    } finally {
      watching = false;
    }
  }

  /**
   * A finished story waits at its poster for the play that starts it
   * from the beginning of its turns (`r`): the story whole under its
   * name, a pinned turn under that turn's end alone. It never plays by
   * itself: a page that spoke the moment it opened would startle
   * whoever opened it, and most browsers hold its sound until a click
   * in any case. A poster whose word the story no longer says shows its
   * beat's end, and one outside the view's turns their last turn's end.
   */
  function atPoster(
    p: Playback,
    r: { readonly first: number; readonly last: number },
    poster: { readonly beat: string; readonly at: string } | undefined,
    story: { readonly title?: string; readonly description?: string },
  ): void {
    const { first, last } = r;
    if (last < first) {
      // A pinned turn the story lacks says so as the view opens.
      if (pinned === null) {
        store.set({ status: "this story has no turns" });
      }
      return;
    }
    const at =
      poster === undefined
        ? -1
        : p.entries.findIndex((e) => e.id === poster.beat);
    const found = at >= first && at <= last ? at : -1;
    const index = found < 0 ? last : found;
    let t = p.player.moment(index, "end");
    if (poster !== undefined && found >= 0) {
      try {
        t = p.player.moment(index, poster.at);
      } catch {
        // The word is gone; the beat's end stands in.
      }
    }
    p.poster(index, t, first, last);
    store.set({
      cover: {
        ...(story.title === undefined ? {} : { title: story.title }),
        ...(story.description === undefined
          ? {}
          : { description: story.description }),
      },
    });
  }

  /**
   * The nearest reply above this one that has turns, as one turn, and
   * the length of its longest turn; null when there is none to wait for.
   */
  function replyAbove(
    p: Playback,
    state: SessionState,
  ): { times: TurnTimes; duration: number } | null {
    for (let k = (reply ?? 0) - 1; k >= 0; k--) {
      const range = replyRange(p, k);
      const own =
        range === null
          ? []
          : Array.from(
              { length: range.last - range.first + 1 },
              (_, i) => range.first + i,
            );
      if (own.length > 0) {
        return {
          times: replyTimes(
            own.map((i) => state.playback?.[p.entries[i]!.id]),
            state.replies?.[k]?.opened,
          ),
          duration: Math.max(...own.map((i) => p.duration(i))),
        };
      }
    }
    return null;
  }

  /**
   * This view's own turns, first to last by index, while there are any:
   * the turn it is pinned to, or its reply's.
   */
  function ownRange(p: Playback): { first: number; last: number } | null {
    if (reply === null) {
      const i = p.entries.findIndex((e) => e.id === pinned);
      return i < 0 ? null : { first: i, last: i };
    }
    return replyRange(p, reply);
  }

  /**
   * A reply's turns: the ones it added, from where its view opened to
   * where the next reply's did. A fix it made to an earlier turn is not
   * among them, so a reply that adds turns and fixes one far back plays
   * only what it added, not the story again from the fix. A reply that
   * only fixed earlier turns has its last run of fixes instead.
   */
  function replyRange(
    p: Playback,
    k: number,
  ): { first: number; last: number } | null {
    const start = replies[k]?.first;
    const end = Math.min(
      (replies[k + 1]?.first ?? p.entries.length) - 1,
      p.entries.length - 1,
    );
    if (start !== undefined && start <= end) {
      return { first: start, last: end };
    }
    let last = -1;
    p.entries.forEach((e, i) => {
      if (e.reply === k) {
        last = i;
      }
    });
    if (last < 0) {
      return null;
    }
    let first = last;
    while (first > 0 && p.entries[first - 1]!.reply === k) {
      first--;
    }
    return { first, last };
  }

  /**
   * Whether the sources card shows: the story closes on one, and has
   * played to the end of its last turn, which is this view's too. Where
   * more turns may still come, as while Claude is still telling it, the
   * card waits a moment first, so a turn on its way plays on without
   * the card flashing up between.
   */
  function closing(t: Transport, p: Playback): boolean {
    const end =
      (t.phase === "finished" || t.phase === "waiting") &&
      t.head.end &&
      t.head.turn === p.entries.length - 1 &&
      t.last === p.entries.length - 1 &&
      sources.card &&
      sources.numbers.size > 0;
    if (!end) {
      endedAt = null;
      return false;
    }
    if (t.phase === "finished") {
      return true;
    }
    endedAt ??= performance.now();
    const left = CARD_GRACE - (performance.now() - endedAt);
    if (left > 0) {
      setTimeout(() => show(p), left + 20);
      return false;
    }
    return true;
  }

  /**
   * Whether a finished story has played to the end of its last turn,
   * where Up next offers the story after it.
   */
  function finishedAtEnd(t: Transport, p: Playback): boolean {
    return (
      t.phase === "finished" &&
      t.head.end &&
      t.head.turn === p.entries.length - 1 &&
      t.last === p.entries.length - 1
    );
  }

  /** When the story came to rest at its end, more turns still possible. */
  let endedAt: number | null = null;

  /**
   * The story's turns, every one, since the timeline spans them all,
   * and the sources they cite, which come and go with them.
   */
  function turnsOf(p: Playback): {
    turns: { id: string; label: string }[];
    sources: StorySources;
    audience: Audience | null;
  } {
    credits.owe(owedSources(p.entries));
    sources = storySources(p.entries, credits.held);
    const table = sources.table;
    controls.sourceOf = (cite) => citedLink(cite, table);
    return {
      turns: p.entries.map((e, i) => ({
        id: e.id,
        label: e.lines[0]?.text ?? `Turn ${i + 1}`,
      })),
      sources,
      // The whole story is told to one audience, which every beat
      // carries as it now stands.
      audience: p.entries.at(-1)?.audience ?? null,
    };
  }

  /**
   * Brings this viewer's turns in line with the session's state: turns
   * taken back, turns replaced or moved to another library version,
   * turns added, and narration that has arrived. None of it moves the
   * playhead but a turn taken back from under it.
   */
  function merge(p: Playback, state: SessionState): void {
    replies = state.replies ?? [];
    voice = state.voice ?? null;
    voiceTold++;
    p.speaking = state.speaking ?? [];
    for (const v of state.libraries) {
      libraries.set(v.version, v);
    }
    mergeBeats(p, state.beats);
    showNarration(p);
  }

  /**
   * Takes the story's beats, in its order: the view's turns from the
   * first whose id differs from the story's are taken back, last first,
   * and the story's from there are added, so a beat added before the
   * end, removed, moved or brought back plays where it now is; a turn
   * that changed in place is put in place, and a line's voice that came
   * meanwhile is taken.
   */
  function mergeBeats(p: Playback, beats: readonly BeatEntry[]): void {
    let same = 0;
    while (
      same < p.entries.length &&
      same < beats.length &&
      p.entries[same]!.id === beats[same]!.id
    ) {
      same++;
    }
    while (p.entries.length > same) {
      removed(p, p.entries.at(-1)!.id);
    }
    const changes: { entry: BeatEntry; library: LibraryVersion | undefined }[] =
      [];
    const added: BeatEntry[] = [];
    for (const entry of beats) {
      const have = p.entries.find((e) => e.id === entry.id);
      if (have === undefined) {
        added.push(entry);
        continue;
      }
      if (changed(have, entry)) {
        changes.push({
          entry: copy(entry),
          library: libraries.get(entry.library),
        });
        continue;
      }
      for (const line of entry.lines) {
        const mine = have.lines.find((l) => l.id === line.id);
        if (
          mine !== undefined &&
          mine.audio === undefined &&
          line.audio !== undefined
        ) {
          mine.audio = line.audio;
          if (line.alignment !== undefined) {
            mine.alignment = line.alignment;
          }
          p.timing(entry.id, line.id);
        }
      }
    }
    if (changes.length > 0) {
      p.replace(changes);
      dispatch({ type: "replace" });
    }
    for (const entry of added) {
      p.add(copy(entry), libraries.get(entry.library));
    }
  }

  /**
   * Tells the play state what changed in the view's turns: more arrived,
   * or its reply ended. A turn arriving waits for the view above only
   * if this view has yet to play; `state`, where there is one, says.
   */
  function grew(p: Playback, state: SessionState | null): void {
    if (tr === null) {
      return;
    }
    const r = range(p);
    if (tr.open && !r.open) {
      dispatch({ type: "close" });
    }
    if (r.last > tr.last) {
      if (reply === null) {
        // "Waiting for the first turn", or a pinned turn's removal.
        store.set({ status: null });
      }
      dispatch({
        type: "above",
        holding: state !== null && holdsAbove(p, state, Date.now()),
      });
      dispatch({ type: "arrive", last: r.last });
    }
    store.set({ ...turnsOf(p) });
    show(p);
  }

  /**
   * Reads the state and merges it, one read at a time, and once more if
   * asked again meanwhile. Live messages heard while it is read wait,
   * and follow it: the server may have read the state before they were
   * sent, and a turn they brought, missing from the older state, would
   * be taken away by it. Those the state holds already are dropped then
   * (heardLive, #210).
   */
  async function catchUp(p: Playback): Promise<void> {
    if (catching) {
      again = true;
      return;
    }
    catching = true;
    try {
      do {
        again = false;
        let state: SessionState;
        try {
          state = await source.state();
        } catch {
          // Not answered: as lost as a socket closing. What the state
          // holds is unknown, so what waits is applied as it comes.
          lost(p);
          heardUpTo = undefined;
          break;
        }
        checkBuild(state);
        o.onStory?.(state);
        store.set({ title: state.title ?? null });
        adoptPrefs(state.prefs);
        store.set({ speech: hasVoice(state) });
        hear(state);
        merge(p, state);
        heardUpTo = state.seq;
        grew(p, state);
      } while (again);
    } finally {
      catching = false;
      for (const m of caught.splice(0)) {
        heardLive(p, m);
      }
    }
  }

  /**
   * A live message: applied now, or once the state being read is in.
   * Where the server numbers its messages, one the state holds already
   * is dropped, and one that comes after a message the view never heard
   * (its socket opened after that one was sent) waits for a catch-up,
   * so the view never acts on a part of what changed: a turn whose word
   * that its voice is on its way was missed would play without it.
   */
  function heardLive(p: Playback, m: NumberedMessage): void {
    if (catching) {
      caught.push(m);
      return;
    }
    if (m.seq !== undefined && heardUpTo !== undefined) {
      if (m.seq <= heardUpTo) {
        return;
      }
      if (m.seq > heardUpTo + 1) {
        caught.push(m);
        void catchUp(p);
        return;
      }
    }
    heardUpTo = m.seq ?? heardUpTo;
    onMessage(p, m);
  }

  /** The connection to the server was lost: nothing is on its way. */
  function lost(p: Playback): void {
    p.speaking = [];
  }

  /**
   * A turn taken back. A view pinned to it shows nothing and says so,
   * rather than another turn, until a turn takes its place. A reply's
   * view that loses its last turn waits for the reply's turns again.
   */
  function removed(p: Playback, id: string): void {
    p.removeLast(id);
    if (pinned === id) {
      p.blank();
      store.set({ status: "this turn was removed" });
    }
    const r = range(p);
    dispatch({ type: "remove", last: r.last, head: p.head });
    store.set({ ...turnsOf(p) });
    // What it couldn't draw went with it.
    if (unable.delete(id)) {
      showStale();
    }
  }

  /** Notes the server's build, which decides what a turn it can't draw means. */
  function checkBuild(state: SessionState): void {
    serverBuild = state.viewerBuild;
    showStale();
  }

  /**
   * Takes what of a turn this build can't draw (Playback's `unable`).
   * What reading the turn found is told to the server's log once,
   * whatever the builds; a node failing as drawn is told as an error
   * event already.
   */
  function noteUnable(beat: string, what: readonly string[], whole: boolean) {
    const fresh = whole ? what.filter((w) => !told.has(`${beat} ${w}`)) : [];
    for (const w of fresh) {
      told.add(`${beat} ${w}`);
    }
    if (fresh.length > 0) {
      source.report(
        `${beat} can't be drawn by this view (build ${__VIZMODE_BUILD__}, the server's ${serverBuild ?? "unnamed"}): ${fresh.join("; ")}`,
      );
    }
    const had = whole ? [] : [...(unable.get(beat) ?? [])];
    const now = new Set([...had, ...what]);
    if (now.size === 0) {
      unable.delete(beat);
    } else {
      unable.set(beat, now);
    }
    showStale();
  }

  /**
   * Says the view is too old for the story, in the bar, once it has met
   * a turn it can't draw and the server runs another build (stale.ts).
   * A page that can load the newer build does, once per build.
   */
  function showStale(): void {
    if (!tooOld(serverBuild, __VIZMODE_BUILD__, unable.size)) {
      if (store.get().notice !== null) {
        store.set({ notice: null });
      }
      return;
    }
    if (reloadedFor !== serverBuild) {
      reloadedFor = serverBuild;
      if (o.onStale?.(serverBuild) === true) {
        return;
      }
    }
    store.set({ notice: o.staleNotice ?? STALE_IN_CLAUDE });
  }

  function onMessage(p: Playback, m: ViewerMessage): void {
    switch (m.type) {
      case "story": {
        o.onStory?.(m);
        store.set({ title: m.title ?? null });
        break;
      }
      case "beat": {
        if (p.entries.some((e) => e.id === m.entry.id)) {
          return;
        }
        libraries.set(m.library.version, m.library);
        p.add(copy(m.entry), m.library.version === 0 ? undefined : m.library);
        grew(p, null);
        break;
      }
      case "replace": {
        for (const v of m.libraries) {
          libraries.set(v.version, v);
        }
        // Skipped when already in hand, from a state read meanwhile.
        const changes = m.entries
          .filter((e) => {
            const have = p.entries.find((x) => x.id === e.id);
            return have !== undefined && changed(have, e);
          })
          .map((e) => ({ entry: copy(e), library: libraries.get(e.library) }));
        if (changes.length === 0) {
          return;
        }
        p.replace(changes);
        dispatch({ type: "replace" });
        store.set({ ...turnsOf(p) });
        break;
      }
      case "remove":
        removed(p, m.beat);
        break;
      case "beats": {
        for (const v of m.libraries) {
          libraries.set(v.version, v);
        }
        mergeBeats(p, m.entries);
        grew(p, null);
        break;
      }
      case "line": {
        const entry = p.entries.find((e) => e.id === m.beat);
        const line = entry?.lines.find((l) => l.id === m.line);
        if (line !== undefined) {
          line.audio = m.audio;
          line.alignment = m.alignment;
          p.timing(m.beat, m.line);
        }
        break;
      }
      case "prefs": {
        adoptPrefs(m);
        break;
      }
      case "voice": {
        voice = m.voice;
        voiceTold++;
        showNarration(p);
        break;
      }
      case "speaking": {
        p.speaking = m.lines;
        break;
      }
      case "reset":
        location.reload();
        break;
    }
  }

  function showCaption(frame: Pick<PlayFrame, "caption"> | null): void {
    const c = frame?.caption ?? null;
    const now = store.get().caption;
    if (c === null) {
      if (now !== null) {
        store.set({ caption: null });
      }
    } else {
      // A line with no voice of its own, its narration never made or
      // lost, or with no sound to hear it by, is followed by its caption
      // alone.
      const p = playback;
      const entry = p?.entries[p.current];
      const silent =
        narration.silent ||
        (entry !== undefined && p?.captionsOnly(entry.id, c.line) === true);
      if (
        now === null ||
        now.text !== c.text ||
        now.word !== c.word ||
        (now.silent === true) !== silent
      ) {
        store.set({
          caption: {
            text: c.text,
            word: c.word,
            ...(c.cite === undefined
              ? {}
              : { cite: captionCite(c.cite, sources) }),
            ...(silent ? { silent } : {}),
          },
        });
      }
    }
  }

  // Clicking the scene pauses and resumes, as a video does.
  stageHost.onclick = () => actions.togglePlay();
}

/** What the view says while it loads. */
const LOADING = "loading…";

/**
 * How long a view waits, as it opens, to learn whether it is near the
 * viewport before it is taken as away, in ms: an IntersectionObserver
 * says within a frame or two, and a frame not shown says nothing.
 */
const FIRST_LOOK = 250;

/** How long a play waits for sound to start by itself before asking for a click, in ms. */
const SOUND_GRACE = 300;

/**
 * How long a story at rest at its end, with more turns still possible,
 * waits before its sources card shows, in ms.
 */
const CARD_GRACE = 4000;

/**
 * What the view says when a part of the player failed to load (chunks/
 * loader.ts): a picture drawn without a formula or a script's letters,
 * or nothing drawn yet, for want of the fonts. It stays failed until a
 * real need tries again (retryFailed), and a press of Play is one.
 */
const PART_FAILED =
  "Part of this story could not be loaded. Press play to try again.";

/**
 * What a view in Claude says, in its bar, once it meets a turn its
 * build can't draw while the server runs another (stale.ts): the
 * conversation keeps the view from when it first showed it.
 */
const STALE_IN_CLAUDE =
  "This view is from an older VizMode and can't show part of this scene. Reopen the conversation to see all of it.";

/** A turn of its own for this viewer, whose lines take narration as it lands. */
function copy(entry: BeatEntry): BeatEntry {
  return { ...entry, lines: entry.lines.map((l) => ({ ...l })) };
}

/**
 * Whether the session holds another version of a turn than this viewer:
 * replaced, with a new commit time, or moved to another library version
 * by an edit before it.
 */
function changed(have: BeatEntry, now: BeatEntry): boolean {
  return have.committed !== now.committed || have.library !== now.library;
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

/**
 * This page's own storage, where it has one: a sandboxed view, in
 * Claude or framed on the site, has none, and only reading it says so.
 */
function storage(): Storage | null {
  return localStorage;
}

/**
 * Whether the story has a voice to hear: a speech service to make it,
 * or narration made before, as a session whose service is off now may
 * still carry. Without either, captions are the only way to follow it.
 */
function hasVoice(state: SessionState): boolean {
  return (
    state.speech ||
    state.beats.some((b) => b.lines.some((l) => l.audio !== undefined))
  );
}
