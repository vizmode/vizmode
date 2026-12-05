/**
 * The viewer, wherever it runs: a browser window following the session,
 * or a view inside Claude pinned to one turn. What differs between them
 * is only where the session comes from (a Source) and where the fonts
 * come from.
 */

import type { BeatEntry, LibraryVersion, ViewerMessage } from "@vizmode/core";
import type { PlayFrame } from "@vizmode/scene";
import { Player, createShaper } from "@vizmode/scene";
import { Narration } from "./audio.ts";
import { executionMode } from "./library.ts";
import { Playback } from "./playback.ts";
import { Renderer } from "./renderer.ts";
import type { SessionState, Source } from "./source.ts";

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
  readonly onReady?: () => void;
  readonly onError?: (message: string) => void;
}

export function startViewer(o: ViewerOptions): void {
  const { source, pinned } = o;
  const root = el("div", o.inline === true ? "viewer inline" : "viewer");
  o.mount.appendChild(root);
  const stageHost = el("div", "stage-host");
  root.appendChild(stageHost);
  const caption = el("div", "caption");
  const controls = el("div", "controls");
  const status = el("div", "status");
  const menuButton = el("button", "menu-button");
  menuButton.textContent = "⋯";
  menuButton.title = "Turns";
  const menu = el("div", "menu");
  const start = el("button", "start");
  start.innerHTML = `<span class="start-icon">▶</span><span>Play</span>`;
  root.append(caption, controls, status, menuButton, menu, start);
  start.hidden = true;
  menu.hidden = true;

  const renderer = new Renderer(stageHost);
  const narration = new Narration((key) => source.audio(key));
  let playback: Playback | undefined;
  let captionsOn = true;
  const libraries = new Map<number, LibraryVersion>();

  void boot().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    setStatus(`could not open the session: ${message}`);
    source.report(`could not open the session: ${message}`);
    o.onError?.(message);
  });

  async function boot(): Promise<void> {
    setStatus("loading…");
    const shaper = await createShaper({
      fonts: await o.fonts(),
      loadMathModule: (specifier) => o.loadMathModule(specifier),
    });
    const p = new Playback(new Player(shaper), narration, renderer, source, {
      caption: showCaption,
      status: setStatus,
      chapter: (index) => {
        renderControls(index);
        renderMenu(index);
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
    setStatus(null);
    const target =
      pinned === null
        ? p.entries.length - 1
        : p.entries.findIndex((b) => b.id === pinned);
    if (target < 0) {
      setStatus(
        p.entries.length === 0
          ? "waiting for the first turn…"
          : `no turn ${pinned}`,
      );
    } else if (!p.playing) {
      p.hold(target);
      // Narration plays on its own only once: for a turn no viewer has played yet.
      if (!state.played.includes(p.entries[target]!.id)) {
        await begin(p, target);
      }
    }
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
    if (pinned === null && p.entries.length > before) {
      void begin(p, p.entries.length - 1);
    }
    renderMenu(p.current);
  }

  /** Plays a turn, asking for the click that unlocks sound when needed. */
  async function begin(
    p: Playback,
    index: number,
    from = index,
  ): Promise<void> {
    if (narration.locked && !narration.muted) {
      start.hidden = false;
      await new Promise<void>((resolve) => {
        start.onclick = () => {
          start.hidden = true;
          void narration.unlock().then(resolve);
        };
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
        if (pinned === null) {
          setStatus(null);
          void begin(p, p.entries.length - 1);
        }
        renderMenu(p.current);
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
    if (!captionsOn || c === null) {
      caption.hidden = true;
      return;
    }
    caption.hidden = false;
    const key = `${c.line}:${c.word}`;
    if (caption.dataset.key === key) {
      return;
    }
    caption.dataset.key = key;
    let w = -1;
    caption.innerHTML = c.text
      .split(/(\s+)/)
      .map((part) => {
        if (/^\s+$/.test(part)) {
          return part;
        }
        w++;
        return `<span class="${w <= c.word ? "said" : ""}">${escapeHtml(part)}</span>`;
      })
      .join("");
  }

  function renderControls(index: number): void {
    controls.replaceChildren();
    const p = playback;
    const entry = p?.entries[index];
    if (p === undefined || entry === undefined) {
      return;
    }
    const params = p.player.params(index);
    // Only the params this turn's picture reads; a slider left over from an
    // earlier scene would move nothing.
    const used = p.player.end(index).paramsRead;
    for (const [name, def] of Object.entries(params)) {
      if (def.control === undefined || !used.has(name)) {
        continue;
      }
      const row = el("label", "control");
      const label = el("span", "control-label");
      label.textContent = def.label ?? name;
      const value = el("span", "control-value");
      if (def.control === "slider" && typeof def.value === "number") {
        const input = document.createElement("input");
        input.type = "range";
        input.min = String(def.min ?? 0);
        input.max = String(def.max ?? 1);
        input.step = String(
          def.step ?? niceStep((def.max ?? 1) - (def.min ?? 0)),
        );
        input.value = String(def.value);
        value.textContent = format(def.value);
        let last = 0;
        input.oninput = () => {
          const v = Number(input.value);
          value.textContent = format(v);
          p.setParam(name, v);
          const now = performance.now();
          if (now - last > 250) {
            last = now;
            source.send({
              kind: "param",
              beat: entry.id,
              param: name,
              value: v,
            });
          }
        };
        input.onchange = () => {
          source.send({
            kind: "param",
            beat: entry.id,
            param: name,
            value: Number(input.value),
          });
        };
        row.append(label, input, value);
      } else {
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = def.value === true;
        input.onchange = () => {
          p.setParam(name, input.checked);
          source.send({
            kind: "param",
            beat: entry.id,
            param: name,
            value: input.checked,
          });
        };
        row.append(input, label);
      }
      controls.appendChild(row);
    }
  }

  function renderMenu(current: number): void {
    const p = playback;
    menu.replaceChildren();
    if (p === undefined) {
      return;
    }
    const list = el("ol", "turns");
    const last =
      pinned === null
        ? p.entries.length - 1
        : p.entries.findIndex((e) => e.id === pinned);
    p.entries.forEach((entry, i) => {
      if (i > last) {
        return;
      }
      const item = el("li", i === current ? "turn current" : "turn");
      const name = el("span", "turn-name");
      name.textContent = entry.lines[0]?.text ?? `turn ${i + 1}`;
      const replay = el("button", "turn-play");
      replay.textContent = "▶";
      replay.title = "Play this turn";
      replay.onclick = () => {
        menu.hidden = true;
        source.send({ kind: "replay", beat: entry.id });
        void begin(p, i);
      };
      const from = el("button", "turn-from");
      from.textContent = "⏵⏵";
      from.title = "Play from here";
      from.onclick = () => {
        menu.hidden = true;
        source.send({ kind: "seek", beat: entry.id });
        void begin(p, last, i);
      };
      item.append(name, replay, from);
      list.appendChild(item);
    });
    const options = el("div", "menu-options");
    const cap = el("button", "option");
    cap.textContent = captionsOn ? "Hide captions" : "Show captions";
    cap.onclick = () => {
      captionsOn = !captionsOn;
      renderMenu(current);
    };
    const mute = el("button", "option");
    mute.textContent = narration.muted ? "Unmute" : "Mute";
    mute.onclick = () => {
      narration.muted = !narration.muted;
      renderMenu(current);
    };
    options.append(cap, mute);
    if (o.windowUrl !== undefined) {
      const open = el("a", "option") as HTMLAnchorElement;
      open.textContent = "Open in a window";
      open.href = o.windowUrl;
      open.target = "_blank";
      options.appendChild(open);
    }
    menu.append(list, options);
  }

  menuButton.onclick = () => {
    menu.hidden = menu.hidden !== true;
  };
  stageHost.onclick = () => {
    if (playback?.playing === true) {
      playback.pause();
    }
  };

  function setStatus(text: string | null): void {
    status.hidden = text === null;
    status.textContent = text ?? "";
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function escapeHtml(s: string): string {
  return s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** A round slider step, about a two-hundredth of the range: 1, 2 or 5 times a power of ten. */
function niceStep(range: number): number {
  const raw = range / 200;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : 5) * p;
}

function format(v: number): string {
  return String(Number(v.toPrecision(3)));
}
