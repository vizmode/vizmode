/**
 * The viewer, wherever it runs: a browser window following the session,
 * or a view inside Claude pinned to one turn. What differs between them
 * is only where the session comes from (a Source) and where the fonts
 * come from.
 *
 * The scene is drawn frame by frame into an SVG outside React; the
 * chrome around it is React, fed from a small store.
 */

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type { BeatEntry, LibraryVersion, ViewerMessage } from "@vizmode/core";
import type { PlayFrame } from "@vizmode/scene";
import { Player, createShaper } from "@vizmode/scene";
import { Narration } from "./audio.ts";
import { executionMode } from "./library.ts";
import { Playback } from "./playback.ts";
import { Renderer } from "./renderer.ts";
import type { SessionState, Source } from "./source.ts";
import { Overlay, PlayerBar } from "./ui/Chrome.tsx";
import type { ControlItem, UiActions } from "./ui/store.ts";
import { UiStore } from "./ui/store.ts";

/** A host that can show the player fullscreen, such as Claude Desktop. */
export interface FullscreenHost {
  active(): boolean;
  toggle(): void;
  /** Calls back when the host's display mode changes. */
  onChange(callback: () => void): void;
}

export interface ViewerOptions {
  readonly mount: HTMLElement;
  readonly source: Source;
  /** Show one turn and stop there; null follows the session. */
  readonly pinned: string | null;
  /** Drawn in the flow of the page at 16:9, rather than filling the window. */
  readonly inline?: boolean;
  /** The font files the shaper needs, by face. */
  fonts(): Promise<Record<string, Uint8Array>>;
  loadMathModule(specifier: string): Promise<unknown>;
  /** Where "Open in a window" goes, when there is a window to open. */
  readonly windowUrl?: string;
  readonly fullscreen?: FullscreenHost;
  readonly onReady?: () => void;
  readonly onError?: (message: string) => void;
}

export function startViewer(o: ViewerOptions): void {
  const { source, pinned } = o;
  const root = el("div", o.inline === true ? "viewer inline" : "viewer");
  o.mount.appendChild(root);
  const frame = el("div", "frame");
  const stageHost = el("div", "stage-host");
  const overlay = el("div", "overlay-host");
  const strip = el("div", "strip-host");
  frame.append(stageHost, overlay);
  root.append(frame, strip);

  const store = new UiStore();
  store.set({
    windowUrl: o.windowUrl ?? null,
    fullscreen:
      o.fullscreen === undefined ? null : { active: o.fullscreen.active() },
  });
  o.fullscreen?.onChange(() =>
    store.set({ fullscreen: { active: o.fullscreen!.active() } }),
  );

  const renderer = new Renderer(stageHost);
  const narration = new Narration((key) => source.audio(key));
  let playback: Playback | undefined;
  const libraries = new Map<number, LibraryVersion>();
  let unlock: (() => void) | null = null;
  let skipWait: (() => void) | null = null;

  const actions: UiActions = {
    start: () => {
      store.set({ needsStart: false, waiting: false });
      skipWait?.();
      skipWait = null;
      void narration.unlock().then(() => {
        unlock?.();
        unlock = null;
      });
    },
    togglePlay: () => {
      const p = playback;
      if (p === undefined) {
        return;
      }
      if (p.playing) {
        p.pause();
      } else {
        void narration.unlock();
        p.resume();
      }
    },
    replay: () => {
      const p = playback;
      if (p !== undefined && p.current >= 0) {
        source.send({ kind: "replay", beat: p.entries[p.current]!.id });
        void narration.unlock();
        void p.play(p.current, p.current);
      }
    },
    seek: (t) => playback?.seek(t),
    playFrom: (i) => {
      const p = playback;
      if (p !== undefined) {
        source.send({ kind: "seek", beat: p.entries[i]!.id });
        void begin(p, lastTurn(p), i);
      }
    },
    setCaptions: (on) => store.set({ captionsOn: on }),
    setMuted: (muted) => {
      narration.muted = muted;
      store.set({ muted });
    },
    setParam: (name, value) => {
      playback?.setParam(name, value);
      store.set({
        controls: store
          .get()
          .controls.map((c) => (c.name === name ? { ...c, value } : c)),
      });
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

  createRoot(overlay).render(createElement(Overlay, { store, actions }));
  createRoot(strip).render(createElement(PlayerBar, { store, actions }));

  // Space toggles playback, unless a control has the keyboard.
  window.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    const typing =
      target?.closest(
        "input, textarea, [role=slider], [role=switch], [role=menu]",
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
        store.set({
          current: index,
          playing,
          controls: controlsFor(p, index),
          turns: turnsOf(p),
          duration: p.duration(index),
        });
      },
      position: (t, duration, playing) => {
        // The scrubber does not need every frame; ten updates a second read as smooth.
        const now = performance.now();
        if (
          playing !== store.get().playing ||
          !playing ||
          now - lastPosition > 100
        ) {
          lastPosition = now;
          store.set({ position: t, duration, playing });
        }
      },
    });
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
    p.speech = state.speech;
    merge(p, state);
    ready = true;
    source.report(
      `ready: ${state.beats.length} turns, components run ${executionMode()}, audio ${narration.locked ? "locked until a click" : "unlocked"}`,
    );
    o.onReady?.();
    for (const m of queued.splice(0)) {
      onMessage(p, m);
    }
    store.set({ status: null, turns: turnsOf(p) });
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
      // Narration plays on its own only once: for a turn no viewer has played yet.
      if (!state.played.includes(p.entries[target]!.id)) {
        await waitForTurnAbove(p, target);
        await begin(p, target);
      }
    }
  }

  /**
   * When Claude commits several turns in one reply, each gets its own view,
   * and the views cannot talk to each other. They all talk to the server,
   * though, so a view waits until the turn above it has played (or was
   * never going to: nobody started it soon after it was made), and the
   * turns play in order, one continuous narration. "Play now" skips it.
   */
  async function waitForTurnAbove(p: Playback, index: number): Promise<void> {
    if (pinned === null || index === 0) {
      return;
    }
    const above = p.entries[index - 1]!;
    let skipped = false;
    const skip = new Promise<void>((resolve) => {
      skipWait = () => {
        skipped = true;
        resolve();
      };
    });
    const expected = (p.duration(index - 1) + 15) * 1000;
    while (!skipped) {
      const state = await source.state().catch(() => null);
      const times = state?.playback?.[above.id];
      const now = Date.now();
      const done =
        times?.ended !== undefined &&
        (times.played === undefined || times.ended >= times.played);
      const neverStarted =
        times?.played === undefined &&
        now - Date.parse(above.committed) > 30_000;
      const stale =
        times?.played !== undefined &&
        now - Date.parse(times.played) > expected;
      if (state === null || done || neverStarted || stale) {
        break;
      }
      store.set({ waiting: true });
      await Promise.race([skip, new Promise((r) => setTimeout(r, 700))]);
    }
    skipWait = null;
    store.set({ waiting: false });
  }

  /** The last turn this viewer may show: its pinned turn, or the newest. */
  function lastTurn(p: Playback): number {
    return pinned === null
      ? p.entries.length - 1
      : p.entries.findIndex((e) => e.id === pinned);
  }

  function turnsOf(p: Playback): { id: string; label: string }[] {
    return p.entries.slice(0, lastTurn(p) + 1).map((e, i) => ({
      id: e.id,
      label: e.lines[0]?.text ?? `Turn ${i + 1}`,
    }));
  }

  /** Controls for the params this turn's picture reads; leftovers from earlier scenes move nothing. */
  function controlsFor(p: Playback, index: number): ControlItem[] {
    const params = p.player.params(index);
    const used = p.player.end(index).paramsRead;
    const out: ControlItem[] = [];
    for (const [name, def] of Object.entries(params)) {
      if (def.control === undefined || !used.has(name)) {
        continue;
      }
      const min = def.min ?? 0;
      const max = def.max ?? 1;
      out.push({
        name,
        label: def.label ?? name,
        kind: def.control,
        min,
        max,
        step: def.step ?? niceStep(max - min),
        value: def.value,
      });
    }
    return out;
  }

  /** Takes in beats and line audio from the session's state that this viewer lacks. */
  function merge(p: Playback, state: SessionState): void {
    for (const v of state.libraries) {
      libraries.set(v.version, v);
    }
    for (const entry of state.beats) {
      const have = p.entries.find((e) => e.id === entry.id);
      if (have === undefined) {
        p.add(
          { ...entry, lines: entry.lines.map((l) => ({ ...l })) },
          libraries.get(entry.library),
        );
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
  }

  async function catchUp(p: Playback): Promise<void> {
    const before = p.entries.length;
    merge(p, await source.state());
    store.set({ turns: turnsOf(p) });
    if (pinned === null && p.entries.length > before) {
      void begin(p, p.entries.length - 1);
    }
  }

  /** Plays a turn, asking for the click that unlocks sound when needed. */
  async function begin(
    p: Playback,
    index: number,
    from = index,
  ): Promise<void> {
    if (narration.locked && !narration.muted) {
      store.set({ needsStart: true });
      await new Promise<void>((resolve) => {
        unlock = resolve;
      });
    }
    await p.play(from, index);
  }

  function onMessage(p: Playback, m: ViewerMessage): void {
    switch (m.type) {
      case "beat": {
        if (p.entries.some((e) => e.id === m.entry.id)) {
          return;
        }
        libraries.set(m.library.version, m.library);
        const entry: BeatEntry = {
          ...m.entry,
          lines: m.entry.lines.map((l) => ({ ...l })),
        };
        p.add(entry, m.library.version === 0 ? undefined : m.library);
        store.set({ turns: turnsOf(p) });
        if (pinned === null) {
          store.set({ status: null });
          void begin(p, p.entries.length - 1);
        }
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
      store.set({ caption: { text: c.text, word: c.word } });
    }
  }

  // Clicking the scene pauses and resumes, as a video does.
  stageHost.onclick = () => actions.togglePlay();
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

/** A round slider step, about a two-hundredth of the range: 1, 2 or 5 times a power of ten. */
function niceStep(range: number): number {
  const raw = range / 200;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : 5) * p;
}
