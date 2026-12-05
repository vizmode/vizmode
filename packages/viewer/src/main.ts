/**
 * The viewer page: /s/<session> follows the session, /s/<session>?beat=b3
 * is pinned to one turn.
 */

import type { BeatEntry, LibraryVersion, ViewerMessage } from "@vizmode/core";
import type { PlayFrame } from "@vizmode/scene";
import { FONT_FILES, Player, createShaper } from "@vizmode/scene";
import { Narration } from "./audio.ts";
import { Connection } from "./connection.ts";
import type { SessionState } from "./connection.ts";
import { Playback } from "./playback.ts";
import { Renderer } from "./renderer.ts";
import "./style.css";

// MathJax loads rarer glyphs on demand; give it the bundled font modules.
const mathFonts = import.meta.glob(
  "../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/*.js",
);

const query = new URLSearchParams(location.search);
const session =
  /\/s\/([\w-]+)/.exec(location.pathname)?.[1] ?? query.get("session") ?? "dev";
const pinned = query.get("beat");
const connection = new Connection(
  query.get("server") ?? location.origin,
  session,
);
// Inside Claude, the viewer is framed by the MCP App shell, which wants to
// know when it is ready and what the user does, for the model's context.
const embedded = query.get("embed") === "1" && window.parent !== window;
if (embedded) {
  connection.onSend = (event) =>
    window.parent.postMessage({ vizmode: "event", event }, "*");
}

const root = el("div", "viewer");
document.body.appendChild(root);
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
const narration = new Narration();
let playback: Playback;
let started = false;
let captionsOn = true;
const libraries = new Map<number, LibraryVersion>();

void boot().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  setStatus(`could not open the session: ${message}`);
  if (embedded) {
    window.parent.postMessage({ vizmode: "error", message }, "*");
  }
});

async function boot(): Promise<void> {
  setStatus("loading…");
  const fonts = Object.fromEntries(
    await Promise.all(
      Object.entries(FONT_FILES).map(async ([face, file]) => {
        const res = await fetch(connection.font(file));
        return [face, new Uint8Array(await res.arrayBuffer())] as const;
      }),
    ),
  );
  const shaper = await createShaper({
    fonts,
    loadMathModule: (specifier) => {
      const name = specifier.split("/").pop()!;
      const key = Object.keys(mathFonts).find((k) => k.endsWith(`/${name}`));
      return key === undefined
        ? Promise.reject(new Error(`no font module ${name}`))
        : mathFonts[key]!();
    },
  });
  started = true;
  playback = new Playback(new Player(shaper), narration, renderer, connection, {
    caption: showCaption,
    status: setStatus,
    chapter: (index) => {
      renderControls(index);
      renderMenu(index);
    },
  });
  // Listen before reading the state, so nothing committed meanwhile is
  // missed; messages wait until the state is in. Every (re)connection
  // catches up from the state, for whatever was sent while disconnected.
  const queued: ViewerMessage[] = [];
  let ready = false;
  connection.listen(
    (m) => (ready ? onMessage(m) : queued.push(m)),
    () => void (ready ? catchUp() : undefined),
  );
  const state = await connection.state();
  playback.speech = state.speech;
  merge(state);
  ready = true;
  if (embedded) {
    window.parent.postMessage({ vizmode: "ready" }, "*");
  }
  for (const m of queued.splice(0)) {
    onMessage(m);
  }
  setStatus(null);
  const target =
    pinned === null
      ? playback.entries.length - 1
      : playback.entries.findIndex((b) => b.id === pinned);
  if (target < 0) {
    setStatus(
      playback.entries.length === 0
        ? "waiting for the first turn…"
        : `no turn ${pinned}`,
    );
  } else if (!playback.playing) {
    playback.hold(target);
    // Narration plays on its own only once: for a turn no viewer has played yet.
    if (!state.played.includes(playback.entries[target]!.id)) {
      await begin(target);
    }
  }
}

/** Takes in beats and line audio from the session's state that this page lacks. */
function merge(state: SessionState): void {
  for (const v of state.libraries) {
    libraries.set(v.version, v);
  }
  for (const entry of state.beats) {
    const have = playback.entries.find((e) => e.id === entry.id);
    if (have === undefined) {
      playback.add(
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
        playback.timing(entry.id, line.id);
      }
    }
  }
}

async function catchUp(): Promise<void> {
  const before = playback.entries.length;
  merge(await connection.state());
  if (pinned === null && playback.entries.length > before) {
    void begin(playback.entries.length - 1);
  }
  renderMenu(playback.current);
}

/** Plays a turn, asking for the click that unlocks sound when needed. */
async function begin(index: number, from = index): Promise<void> {
  if (narration.locked && !narration.muted) {
    start.hidden = false;
    await new Promise<void>((resolve) => {
      start.onclick = () => {
        start.hidden = true;
        void narration.unlock().then(resolve);
      };
    });
  }
  await playback.play(from, index);
}

function onMessage(m: ViewerMessage): void {
  switch (m.type) {
    case "beat": {
      if (playback.entries.some((e) => e.id === m.entry.id)) {
        return;
      }
      libraries.set(m.library.version, m.library);
      const entry: BeatEntry = {
        ...m.entry,
        lines: m.entry.lines.map((l) => ({ ...l })),
      };
      playback.add(entry, m.library.version === 0 ? undefined : m.library);
      if (pinned === null) {
        setStatus(null);
        void begin(playback.entries.length - 1);
      }
      renderMenu(playback.current);
      break;
    }
    case "line": {
      const entry = playback.entries.find((e) => e.id === m.beat);
      const line = entry?.lines.find((l) => l.id === m.line);
      if (line !== undefined) {
        line.audio = m.audio;
        line.alignment = m.alignment;
        playback.timing(m.beat, m.line);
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
  const words = c.text.split(/(\s+)/);
  let w = -1;
  caption.innerHTML = words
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
  const entry = playback.entries[index];
  if (entry === undefined) {
    return;
  }
  const params = playback.player.params(index);
  // Only the params this turn's picture reads; a slider left over from an
  // earlier scene would move nothing.
  const used = playback.player.end(index).paramsRead;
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
        playback.setParam(name, v);
        const now = performance.now();
        if (now - last > 250) {
          last = now;
          connection.send({
            kind: "param",
            beat: entry.id,
            param: name,
            value: v,
          });
        }
      };
      input.onchange = () => {
        connection.send({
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
        playback.setParam(name, input.checked);
        connection.send({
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
  menu.replaceChildren();
  const list = el("ol", "turns");
  const last =
    pinned === null
      ? playback.entries.length - 1
      : playback.entries.findIndex((e) => e.id === pinned);
  playback.entries.forEach((entry, i) => {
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
      connection.send({ kind: "replay", beat: entry.id });
      void begin(i);
    };
    const from = el("button", "turn-from");
    from.textContent = "⏵⏵";
    from.title = "Play from here";
    from.onclick = () => {
      menu.hidden = true;
      connection.send({ kind: "seek", beat: entry.id });
      void begin(last, i);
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
  if (pinned !== null) {
    const open = el("a", "option") as HTMLAnchorElement;
    open.textContent = "Open in a window";
    open.href = `${connection.base}/s/${session}`;
    open.target = "_blank";
    options.appendChild(open);
  }
  menu.append(list, options);
}

menuButton.onclick = () => {
  menu.hidden = menu.hidden !== true;
};
stageHost.onclick = () => {
  if (started && playback.playing) {
    playback.pause();
  }
};

function setStatus(text: string | null): void {
  status.hidden = text === null;
  status.textContent = text ?? "";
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
