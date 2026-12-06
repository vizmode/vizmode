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
import type { BeatEntry, LibraryVersion, ViewerMessage } from "@vizmode/core";
import type { TurnTimes } from "@vizmode/core/order";
import { holdForTurnAbove, replyTimes } from "@vizmode/core/order";
import type { Audience, PlayFrame } from "@vizmode/scene";
import { Player, createShaper } from "@vizmode/scene";
import { Narration } from "./audio.ts";
import { executionMode } from "./library.ts";
import { Playback } from "./playback.ts";
import { Renderer } from "./renderer.ts";
import type { Theme } from "./renderer.ts";
import type { SessionState, Source } from "./source.ts";
import { Overlay, PlayerBar } from "./ui/Chrome.tsx";
import type { UiActions } from "./ui/store.ts";
import { SceneControls } from "./controls.ts";
import { UiStore } from "./ui/store.ts";
import type { StorySources } from "./ui/sources.ts";
import { captionCite, storySources } from "./ui/sources.ts";

/** A host that can show the player fullscreen, such as Claude Desktop. */
export interface FullscreenHost {
  active(): boolean;
  toggle(): void;
  /** Calls back when the host's display mode changes. */
  onChange(callback: () => void): void;
}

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
  /** Where "Open in a window" goes, when there is a window to open. */
  readonly windowUrl?: string;
  /**
   * Opens a page beside the view, for a host that must be asked to, as
   * an MCP App's host is: a linked node, a source in a caption or in
   * the sources list. Without it, links open in a new tab.
   */
  readonly openLink?: (url: string) => void;
  readonly fullscreen?: FullscreenHost;
  /** Dark when absent: the scene's own palette. */
  readonly theme?: ThemeHost;
  readonly onReady?: () => void;
  /**
   * The server has a newer viewer build than this page runs: a scene may
   * need what this bundle lacks. A page that can reload does, and
   * returns true; otherwise the view says so.
   */
  readonly onStale?: (build: string) => boolean;
  /** The story was named or renamed: a page shows it as its title. */
  readonly onStory?: (story: { title?: string; description?: string }) => void;
  readonly onError?: (message: string) => void;
  /**
   * Plays the story whole, as an exported page does: it rests at its
   * poster, under its name, until played; then it plays, and replays,
   * from its first turn to its last. Without a poster, the last turn's
   * end stands for it.
   */
  readonly whole?: {
    readonly poster?: { readonly beat: string; readonly at: string };
  };
  /** Where the story downloads from, in a browser window the server serves. */
  readonly downloads?: { readonly html: string; readonly video: string };
}

export function startViewer(o: ViewerOptions): void {
  const { source, pinned } = o;
  const reply = o.reply ?? null;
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
   * Whether this reply's view has had turns of its own: until then it
   * waits for them, and the first to come plays after the reply above.
   */
  let replyStarted = false;
  const root = el("div", o.inline === true ? "viewer inline" : "viewer");
  o.mount.appendChild(root);
  const frame = el("div", "frame");
  const stageHost = el("div", "stage-host");
  const controlsHost = el("div", "controls-host");
  const overlay = el("div", "overlay-host");
  const strip = el("div", "strip-host");
  frame.append(stageHost, controlsHost, overlay);
  root.append(frame, strip);

  const store = new UiStore();
  // The story's sources as its turns now carry them, for captions.
  let sources: StorySources = store.get().sources;
  store.set({
    windowUrl: o.windowUrl ?? null,
    fullscreen:
      o.fullscreen === undefined ? null : { active: o.fullscreen.active() },
    downloads: o.downloads ?? null,
  });
  o.fullscreen?.onChange(() =>
    store.set({ fullscreen: { active: o.fullscreen!.active() } }),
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
  const prefs = loadPrefs();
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
      store.set({ captionsOn: p.captionsOn, muted: p.muted });
      savePrefs(p);
    }
  };
  /** Keeps a change here, and tells the other views through the server. */
  const sharePrefs = (p: Prefs) => {
    savePrefs(p);
    const p0 = playback;
    source.send({
      kind: "prefs",
      beat: p0?.entries[Math.max(0, p0.current)]?.id ?? "",
      captionsOn: p.captionsOn,
      muted: p.muted,
    });
  };
  let playback: Playback | undefined;
  const libraries = new Map<number, LibraryVersion>();
  let unlock: (() => void) | null = null;
  /**
   * Sound is available, by whatever means: the Play overlay goes, and a
   * turn held for it goes on. The overlay never outlives the lock.
   */
  const released = () => {
    store.set({ needsStart: false });
    unlock?.();
    unlock = null;
  };
  narration.onUnlocked(released);
  // A turn that would play on in silence pauses, as players do when
  // their audio is taken, and asks for the click that brings sound,
  // which plays on from there.
  const askForSound = () => {
    const p = playback;
    if (narration.muted) {
      return;
    }
    // A turn held for sound already waits on the click; it resumes what
    // is paused here when it comes (see `begin`).
    if (p?.playing === true) {
      p.pause(false);
      unlock ??= () => p.resume();
    }
    store.set({ needsStart: true });
  };
  // A context that lost its sound mid-turn.
  narration.onInterrupted((why) => {
    source.report(`audio interrupted: ${why}; ${narration.describe()}`);
    askForSound();
  });
  // A turn set playing with no click to let sound start, as by a play
  // the browser did not take for a gesture: the Play prompt shows, as
  // it does for a turn that waits for sound before it starts.
  narration.onWaiting(askForSound);
  narration.onRenewed((why) =>
    source.report(
      `audio: a fresh context replaced one that was interrupted (${why}); ${narration.describe()}`,
    ),
  );
  let skipWait: (() => void) | null = null;
  /**
   * How many times the user has taken playback in hand: played, paused,
   * scrubbed or chosen a chapter. A turn waiting to play by itself (for
   * the turn above, say) stops waiting and does not play over that.
   */
  let moves = 0;
  const takeOver = () => {
    moves++;
    skipWait?.();
    skipWait = null;
    store.set({ cover: null });
  };

  const actions: UiActions = {
    start: () => {
      if (store.get().cover !== null) {
        // The poster rests at the story's start: the play button plays.
        actions.togglePlay();
        return;
      }
      store.set({ waiting: false });
      skipWait?.();
      skipWait = null;
      void narration.unlock().then(released);
    },
    togglePlay: () => {
      const p = playback;
      if (p === undefined) {
        return;
      }
      takeOver();
      void narration.unlock().then(released);
      if (p.playing) {
        p.pause();
      } else if (p.paused) {
        p.resume();
      } else if (o.whole !== undefined && p.entries.length > 0) {
        // A story played whole replays from its start.
        void p.play(0, p.entries.length - 1);
      } else if (p.current >= 0) {
        // At the end of a turn the same button replays it.
        source.send({ kind: "replay", beat: p.entries[p.current]!.id });
        void p.play(p.current, p.current);
      }
    },
    seek: (t) => {
      const p = playback;
      if (p !== undefined) {
        takeOver();
        scrubbedFrom ??= p.current;
        p.seek(t);
      }
    },
    seeked: () => {
      // Claude hears of a scrub that went to another turn, once, where
      // it ended.
      const p = playback;
      if (
        p !== undefined &&
        scrubbedFrom !== null &&
        p.current !== scrubbedFrom &&
        p.current >= 0
      ) {
        source.send({ kind: "seek", beat: p.entries[p.current]!.id });
      }
      scrubbedFrom = null;
    },
    playFrom: (i) => {
      const p = playback;
      if (p !== undefined) {
        takeOver();
        source.send({ kind: "seek", beat: p.entries[i]!.id });
        void begin(p, p.limit(i), i);
      }
    },
    setCaptions: (on) => {
      store.set({ captionsOn: on });
      sharePrefs({ captionsOn: on, muted: store.get().muted });
    },
    setMuted: (muted) => {
      narration.muted = muted;
      store.set({ muted });
      sharePrefs({ captionsOn: store.get().captionsOn, muted });
    },
    setParam: (name, value) => {
      playback?.setParam(name, value);
      throttledSend(name, value);
    },
    commitParam: (name, value) => {
      const p = playback;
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
  };

  /** The turn on screen when a scrub began, until it ends. */
  let scrubbedFrom: number | null = null;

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
    set: (name, value) => actions.setParam(name, value),
    commit: (name, value) => actions.commitParam(name, value),
    press: (node, param, value, notes) => {
      const p = playback;
      if (p === undefined || p.current < 0) {
        return;
      }
      // A restarted clock is set to 0, from which it counts the time
      // since; Claude hears of the press, not of a value.
      p.setParam(param, value ?? 0);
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
  // scene's button or clickable node takes Space as a press.
  window.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    const typing =
      target?.closest(
        "input, textarea, [role=slider], [role=switch], [role=menu], .scene-control[role=button]",
      ) != null;
    if (e.key === " " && !typing) {
      e.preventDefault();
      actions.togglePlay();
    }
  });

  let lastPosition = 0;

  void boot().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    store.set({ status: `could not open the session: ${message}` });
    source.report(`could not open the session: ${message}`);
    o.onError?.(message);
  });

  async function boot(): Promise<void> {
    store.set({ status: "loading…" });
    const shaper = await createShaper({
      fonts: await o.fonts(),
      loadMathModule: (specifier) => o.loadMathModule(specifier),
    });
    const p = new Playback(new Player(shaper), narration, renderer, source, {
      caption: showCaption,
      status: (text) => store.set({ status: text }),
      chapter: (index, playing) => {
        store.set({ current: index, playing, ...turnsOf(p) });
      },
      drawn: (f) => controls.update(f, renderer.size.width),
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
          store.set({ position: t, total, playing, ended: state === "ended" });
        }
      },
      timeline: (tl) => store.set({ timeline: tl, own: ownRange(p) }),
    });
    // A view of a reply, or pinned to a turn, plays its own turns by
    // default, and the turns before them play on up to their last;
    // played from past them, the story plays on to its end.
    p.limit = (from) => {
      const own = ownRange(p);
      return own !== null && from <= own.last ? own.last : p.entries.length - 1;
    };
    playback = p;
    // Listen before reading the state, so nothing committed meanwhile is
    // missed; messages wait until the state is in. Every (re)connection
    // catches up from the state.
    const queued: ViewerMessage[] = [];
    let ready = false;
    source.listen(
      (m) => (ready ? onMessage(p, m) : queued.push(m)),
      () => void (ready ? catchUp(p) : undefined),
    );
    const state = await source.state();
    checkBuild(state);
    if (state.video === false && o.downloads !== undefined) {
      store.set({ downloads: { html: o.downloads.html } });
    }
    o.onStory?.(state);
    adoptPrefs(state.prefs);
    p.speech = state.speech;
    merge(p, state);
    ready = true;
    source.report(
      `ready: ${state.beats.length} turns, components run ${executionMode()}, audio ${narration.describe()}`,
    );
    o.onReady?.();
    for (const m of queued.splice(0)) {
      onMessage(p, m);
    }
    store.set({ status: null, ...turnsOf(p) });
    if (o.whole !== undefined) {
      atPoster(p, o.whole.poster, state);
      return;
    }
    if (reply !== null) {
      openReply(p, state);
      return;
    }
    const target =
      pinned === null
        ? p.entries.length - 1
        : p.entries.findIndex((b) => b.id === pinned);
    if (target < 0) {
      store.set({
        status:
          p.entries.length === 0
            ? "waiting for the first turn…"
            : `no turn ${pinned}`,
      });
    } else if (!p.playing) {
      p.hold(target);
      if (pinned !== null) {
        source.send({ kind: "open", beat: pinned });
      }
      // Narration plays on its own only once: for a turn no viewer has played yet.
      if (!state.played.includes(p.entries[target]!.id)) {
        const before = moves;
        await waitForTurnAbove(p, target);
        if (moves === before) {
          await begin(p, target);
        }
      }
    }
  }

  /**
   * A story played whole waits at its poster, under its name, for the
   * play that starts it from the beginning. It never plays by itself: a
   * page that spoke the moment it opened would startle whoever opened
   * it, and most browsers hold its sound until a click in any case. A
   * poster whose word the story no longer says shows its beat's end.
   */
  function atPoster(
    p: Playback,
    poster: { readonly beat: string; readonly at: string } | undefined,
    story: { readonly title?: string; readonly description?: string },
  ): void {
    const last = p.entries.length - 1;
    if (last < 0) {
      store.set({ status: "this story has no turns" });
      return;
    }
    const found =
      poster === undefined
        ? -1
        : p.entries.findIndex((e) => e.id === poster.beat);
    const index = found < 0 ? last : found;
    let t = p.player.moment(index, "end");
    if (poster !== undefined && found >= 0) {
      try {
        t = p.player.moment(index, poster.at);
      } catch {
        // The word is gone; the beat's end stands in.
      }
    }
    p.poster(index, t, last);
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
   * A reply's view as it opens. It plays the reply's turns that no view
   * has played yet, after the reply above; once they have all played,
   * as when the host remounts it, it rests at the end of the last. With
   * none yet, it waits for them.
   */
  function openReply(p: Playback, state: SessionState): void {
    const own = ownRange(p);
    if (own === null) {
      awaitReply(p);
      return;
    }
    replyStarted = true;
    const played = new Set(state.played);
    const unplayed = p.entries.findIndex(
      (e, i) => i >= own.first && i <= own.last && !played.has(e.id),
    );
    if (unplayed < 0) {
      p.hold(own.last);
      return;
    }
    void playReply(p, unplayed);
  }

  /** Whether this view's reply is the latest, which may still add turns. */
  function replyOpen(): boolean {
    return reply !== null && reply >= replies.length - 1;
  }

  /**
   * A reply's view with no turns of its own: before Claude has committed
   * the first, or once they are taken back. It shows the scene as the
   * reply found it, the end of the turn before, and says calmly why
   * there is nothing more: while the reply may still add to it, that
   * more is coming, looking often for it; once a later reply has begun,
   * that this one added nothing, or that what it added was taken back.
   */
  function awaitReply(p: Playback): void {
    if (reply === null) {
      return;
    }
    const found = replies[reply]?.first ?? p.entries.length;
    const before = Math.min(found, p.entries.length) - 1;
    if (p.current < 0 && before >= 0) {
      p.hold(before);
    }
    const open = replyOpen();
    store.set({
      replyEmpty: {
        kind: open ? "coming" : replyStarted ? "gone" : "none",
        over: p.current >= 0,
      },
    });
    source.expect?.(open);
  }

  /**
   * Plays a reply's turns from `from` through its last, after the reply
   * above has played, resting meanwhile where it will begin, so that
   * the play button plays the whole reply from there. Turns of the
   * reply that arrive during the wait extend it.
   */
  async function playReply(p: Playback, from: number): Promise<void> {
    const own = ownRange(p);
    if (own === null || reply === null) {
      return;
    }
    store.set({ replyEmpty: null });
    p.cue(from);
    p.extend(own.last);
    source.send({ kind: "open", beat: p.entries[from]!.id, reply });
    const before = moves;
    await waitForTurnAbove(p, from);
    const now = ownRange(p);
    // Superseded meanwhile, as by the user pressing play. The turn it
    // was to start from may have been taken back during the wait.
    if (moves === before && now !== null) {
      await begin(p, now.last, Math.min(from, now.last));
    }
  }

  /**
   * Turns of this reply that arrived, the first at `index`: new ones, or
   * replacements Claude made in this reply. The first to come plays after
   * the reply above; later ones carry on from whatever this view is
   * doing, as the browser window does, never cutting anything off.
   */
  function followReply(p: Playback, index: number | null): void {
    const own = ownRange(p);
    if (own === null) {
      awaitReply(p);
      return;
    }
    source.expect?.(replyOpen());
    if (index === null) {
      return;
    }
    store.set({ replyEmpty: null });
    if (!replyStarted) {
      replyStarted = true;
      void playReply(p, index);
      return;
    }
    follow(p, own.last, index);
  }

  /**
   * A view of a reply, or one pinned to a turn, holds its new turns while
   * the turn above plays, since the views cannot see each other: each
   * tells the server when it opens, plays and ends (see holdForTurnAbove),
   * so the views play as one continuous narration. For a reply, the turn
   * above is the nearest reply above with turns, taken whole. "Play now"
   * skips the wait.
   */
  async function waitForTurnAbove(p: Playback, index: number): Promise<void> {
    if (reply === null && (pinned === null || index === 0)) {
      return;
    }
    const aboveOf = (
      state: SessionState,
    ): { times: TurnTimes | undefined; duration: number } | null =>
      reply === null
        ? {
            times: state.playback?.[p.entries[index - 1]!.id],
            duration: p.duration(index - 1),
          }
        : replyAbove(p, state);
    let skipped = false;
    const skip = new Promise<void>((resolve) => {
      skipWait = () => {
        skipped = true;
        resolve();
      };
    });
    const since = Date.now();
    while (!skipped) {
      const state = await source.state().catch(() => null);
      const above = state === null ? null : aboveOf(state);
      if (
        above === null ||
        !holdForTurnAbove(above.times, {
          now: Date.now(),
          since,
          duration: above.duration,
        })
      ) {
        break;
      }
      store.set({ waiting: true });
      await Promise.race([skip, new Promise((r) => setTimeout(r, 500))]);
    }
    skipWait = null;
    store.set({ waiting: false });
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

  /** Whether a turn is this view's own: of its reply, or the one it is pinned to. */
  function isOwn(entry: BeatEntry): boolean {
    return reply !== null ? entry.reply === reply : entry.id === pinned;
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
   * Whether the turn at `index` is new to this view in a way it should
   * play: committed by its own reply (or the turn it is pinned to) and
   * among its own turns. A later reply's fix to one of this reply's
   * turns changes the picture here but plays in the later reply's view.
   */
  function ownAnew(p: Playback, index: number): boolean {
    const own = ownRange(p);
    const entry = p.entries[index];
    return (
      entry !== undefined &&
      isOwn(entry) &&
      own !== null &&
      index >= own.first &&
      index <= own.last
    );
  }

  /** The turn this view is pinned to, by index, while it exists. */
  function ownTurn(p: Playback): number | null {
    return pinned === null ? null : (ownRange(p)?.first ?? null);
  }

  /**
   * The story's turns, every one, since the timeline spans them all,
   * and the sources they cite, which come and go with them.
   */
  function turnsOf(p: Playback): {
    turns: { id: string; label: string }[];
    sources: StorySources;
    audience: Audience | null;
  } {
    sources = storySources(p.entries);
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
   * turns added, and narration that has arrived. Returns the first turn
   * added, what putting replacements in place did, and the first of
   * this view's own turns that is a new commit (added, or replaced), for
   * the caller to follow.
   */
  function merge(
    p: Playback,
    state: SessionState,
  ): {
    added: number | null;
    edited: number | null;
    idle: boolean;
    ownAnew: number | null;
  } {
    replies = state.replies ?? [];
    for (const v of state.libraries) {
      libraries.set(v.version, v);
    }
    const ids = new Set(state.beats.map((b) => b.id));
    while (p.entries.length > 0 && !ids.has(p.entries.at(-1)!.id)) {
      removed(p, p.entries.at(-1)!.id);
    }
    const changes: { entry: BeatEntry; library: LibraryVersion | undefined }[] =
      [];
    const added: BeatEntry[] = [];
    const anew = new Set<string>();
    for (const entry of state.beats) {
      const have = p.entries.find((e) => e.id === entry.id);
      if (have === undefined) {
        added.push(entry);
        anew.add(entry.id);
        continue;
      }
      if (changed(have, entry)) {
        if (have.committed !== entry.committed) {
          anew.add(entry.id);
        }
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
    const replaced =
      changes.length > 0 ? p.replace(changes) : { edited: null, idle: false };
    const first = added.length > 0 ? p.entries.length : null;
    for (const entry of added) {
      p.add(copy(entry), libraries.get(entry.library));
    }
    const own = p.entries.findIndex((e, i) => anew.has(e.id) && ownAnew(p, i));
    return { added: first, ...replaced, ownAnew: own < 0 ? null : own };
  }

  async function catchUp(p: Playback): Promise<void> {
    const state = await source.state();
    checkBuild(state);
    o.onStory?.(state);
    adoptPrefs(state.prefs);
    const m = merge(p, state);
    store.set({ ...turnsOf(p) });
    if (reply !== null) {
      followReply(p, m.ownAnew);
    } else if (pinned !== null) {
      if (m.ownAnew !== null) {
        playAnew(p);
      } else {
        showPinned(p);
      }
    } else if (m.added !== null) {
      follow(p, p.entries.length - 1, m.added);
    } else if (m.edited !== null && m.idle) {
      follow(p, m.edited);
    }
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
    } else if (reply !== null && ownRange(p) === null) {
      awaitReply(p);
    }
    store.set({ ...turnsOf(p) });
  }

  /** A pinned view showing nothing shows its turn once there is one. */
  function showPinned(p: Playback): void {
    const index = p.entries.findIndex((e) => e.id === pinned);
    if (index >= 0 && p.current < 0) {
      p.hold(index);
      store.set({ status: null });
    }
  }

  /**
   * The pinned turn was committed anew: replaced, or removed and then
   * committed again. Claude was told the user is watching it play, so it
   * plays as a new turn does when its view opens: after the turn above,
   * and once sound is unlocked. A view the user has paused, or that is
   * playing or about to, is left as it is (a replaced turn playing
   * starts over by itself; see Playback.replace).
   */
  function playAnew(p: Playback): void {
    const index = ownTurn(p);
    if (index === null) {
      return;
    }
    store.set({ status: null });
    if (p.playing || p.paused || pendingTo !== null) {
      return;
    }
    p.hold(index);
    source.send({ kind: "open", beat: p.entries[index]!.id });
    const before = moves;
    void waitForTurnAbove(p, index).then(() => {
      // Superseded meanwhile, as by the user pressing play.
      if (moves === before && ownTurn(p) === index) {
        void begin(p, index);
      }
    });
  }

  /** Notices a newer viewer build on the server than this page runs. */
  function checkBuild(state: SessionState): void {
    if (state.build === undefined || state.build === __VIZMODE_BUILD__) {
      return;
    }
    if (o.onStale?.(state.build) !== true) {
      store.set({
        notice:
          "VizMode was updated since this view opened; reopen Claude to see the scene as it is now",
      });
    }
  }

  /** While waiting for the click that unlocks sound: the turn to play up to. */
  let pendingTo: number | null = null;

  /** Plays a turn, asking for the click that unlocks sound when needed. */
  async function begin(
    p: Playback,
    index: number,
    from = index,
  ): Promise<void> {
    if (narration.locked && !narration.muted) {
      // A page the user has touched before may resume sound by itself, as
      // after the browser suspended it in the background: try that first,
      // where it is safe (see Narration.resumeQuietly).
      await Promise.race([
        narration.resumeQuietly().catch(() => undefined),
        new Promise((r) => setTimeout(r, 300)),
      ]);
    }
    if (narration.locked && !narration.muted) {
      if (pendingTo !== null) {
        pendingTo = Math.max(pendingTo, index);
        return;
      }
      pendingTo = index;
      p.cue(from);
      store.set({ needsStart: true });
      const before = moves;
      await new Promise<void>((resolve) => {
        unlock = resolve;
      });
      index = Math.max(index, pendingTo);
      pendingTo = null;
      // Playback may have started another way meanwhile (the play
      // button): join it rather than restart. The cue itself is a pause,
      // which must not count, or the overlay's own Play would play
      // nothing; but a moment the user moved to meanwhile plays from
      // there.
      if (p.playing) {
        p.extend(index);
        return;
      }
      if (moves !== before && p.paused) {
        p.extend(index);
        p.resume();
        return;
      }
    }
    await p.play(from, index);
  }

  /**
   * A new turn, in a view that follows the session: it plays after what
   * is playing or paused, never cutting it off, so a viewer watching an
   * earlier turn sees the new one follow on.
   */
  function follow(p: Playback, index: number, from = index): void {
    if (p.extend(index)) {
      return;
    }
    if (pendingTo !== null) {
      pendingTo = Math.max(pendingTo, index);
      return;
    }
    void begin(p, index, from);
  }

  function onMessage(p: Playback, m: ViewerMessage): void {
    switch (m.type) {
      case "story": {
        o.onStory?.(m);
        break;
      }
      case "beat": {
        if (p.entries.some((e) => e.id === m.entry.id)) {
          return;
        }
        libraries.set(m.library.version, m.library);
        p.add(copy(m.entry), m.library.version === 0 ? undefined : m.library);
        store.set({ ...turnsOf(p) });
        if (reply !== null) {
          const at = p.entries.length - 1;
          followReply(p, ownAnew(p, at) ? at : null);
        } else if (pinned === null) {
          store.set({ status: null });
          follow(p, p.entries.length - 1);
        } else if (m.entry.id === pinned) {
          playAnew(p);
        }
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
        const anew = changes
          .filter(
            (c) =>
              isOwn(c.entry) &&
              p.entries.find((e) => e.id === c.entry.id)?.committed !==
                c.entry.committed,
          )
          .map((c) => c.entry.id);
        const r = p.replace(changes);
        store.set({ ...turnsOf(p) });
        if (reply !== null) {
          const first = p.entries.findIndex(
            (e, i) => anew.includes(e.id) && ownAnew(p, i),
          );
          followReply(p, first < 0 ? null : first);
        } else if (pinned === null && r.edited !== null && r.idle) {
          follow(p, r.edited);
        } else if (anew.length > 0) {
          playAnew(p);
        }
        break;
      }
      case "remove":
        removed(p, m.beat);
        break;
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
      case "reset":
        location.reload();
        break;
    }
  }

  function showCaption(frame: PlayFrame | null): void {
    const c = frame?.caption ?? null;
    const now = store.get().caption;
    if (c === null) {
      if (now !== null) {
        store.set({ caption: null });
      }
    } else if (now === null || now.text !== c.text || now.word !== c.word) {
      store.set({
        caption: {
          text: c.text,
          word: c.word,
          ...(c.cite === undefined
            ? {}
            : { cite: captionCite(c.cite, sources.table) }),
        },
      });
    }
  }

  // Clicking the scene pauses and resumes, as a video does.
  stageHost.onclick = () => actions.togglePlay();
}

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

/** The viewer's settings the user chooses, kept across visits. */
interface Prefs {
  readonly captionsOn: boolean;
  readonly muted: boolean;
}

const PREFS_KEY = "vizmode-prefs";

/**
 * Reads the user's settings. Storage can be missing or refused (a
 * sandboxed view inside Claude has none), so the defaults stand in.
 */
function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(
      localStorage.getItem(PREFS_KEY) ?? "{}",
    ) as Partial<Prefs>;
    return {
      captionsOn: typeof raw.captionsOn === "boolean" ? raw.captionsOn : true,
      muted: typeof raw.muted === "boolean" ? raw.muted : false,
    };
  } catch {
    return { captionsOn: true, muted: false };
  }
}

function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // No storage here: the settings last for this visit only.
  }
}
