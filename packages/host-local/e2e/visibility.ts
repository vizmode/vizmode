/**
 * What a story costs while it can't be seen, for the visibility bench
 * (visibility-bench.ts) and its end-to-end test (visibility.e2e.ts).
 *
 * Exported stories, made here with a speech stub on this computer, are
 * served from 127.0.0.1 on their own and framed in pages that put them
 * where a person might not see them: below the fold, in a frame with no
 * size or none shown, or many to a page. A probe added to every frame
 * counts what each does: animation frames, timers fired, the viewer's
 * own scene evaluations and draws (packages/viewer's work.ts), network
 * fetches, and audio nodes.
 */

import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session } from "@vizmode/core";
import type { CDPSession, Frame, Page } from "playwright-core";
import { exportPage } from "../src/export.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

/** Speech that says each line as a quiet tone, a tenth of a second a character. */
const tts: TTSProvider = {
  voiceKey: "tone",
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: tone(chars.length / 10),
      type: "audio/wav",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  },
};

/** A mono 16-bit WAV of a quiet 220 Hz tone. */
function tone(seconds: number): Uint8Array {
  const rate = 8000;
  const n = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + 2 * n);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + 2 * n, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(2 * rate, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(
      Math.round(800 * Math.sin((2 * Math.PI * 220 * i) / rate)),
      44 + 2 * i,
    );
  }
  return new Uint8Array(out);
}

/** The stories measured, each one exported page. */
export type StoryName = "still" | "tub" | "tone" | "long";

/** A tub of 24 dots, circling on a clock that runs on past the turn's end. */
const TUB = Array.from({ length: 24 }, (_, k) => {
  const a = ((2 * Math.PI * k) / 24).toFixed(4);
  const r = (1.2 + (k % 3) * 0.5).toFixed(1);
  return {
    add: {
      id: `dot${k}`,
      use: "Dot",
      props: { at: { $: `[${r} * cos(t + ${a}), ${r} * sin(t + ${a})]` } },
    },
  };
});

const BEATS: Record<StoryName, readonly Record<string, unknown>[]> = {
  // Nothing moves once the turn has played.
  still: [
    {
      story: { title: "Still" },
      script: [
        { say: "A bowl." },
        {
          add: {
            id: "loss",
            use: "Plot",
            props: { f: "x^2", x: [-3, 3], y: [-0.5, 9] },
          },
        },
      ],
    },
  ],
  // Moves for ever on its clock, at rest as while playing.
  tub: [
    {
      story: { title: "Tub" },
      params: { t: { value: 0, clock: true } },
      script: [{ say: "Dots circulate." }, ...TUB],
    },
  ],
  // A Tone whose pitch follows a clock: it sounds at rest, since its
  // sound keeps changing (packages/viewer's tones.ts).
  tone: [
    {
      story: { title: "Tone" },
      params: { t: { value: 0, clock: true } },
      script: [
        { say: "A hum." },
        {
          add: {
            id: "hum",
            use: "Tone",
            props: { freq: { $: "300 + 40 * sin(3 * t)" }, gain: 0.2 },
          },
        },
        { add: { id: "d", use: "Dot", props: { at: { $: "[cos(t), 0]" } } } },
      ],
    },
  ],
  // Three turns of about four seconds each, to play through.
  long: ["one", "two", "three"].map((n, i) => ({
    ...(i === 0 ? { story: { title: "Long" } } : {}),
    params: { t: { value: 0, clock: true } },
    scene: { name: `s${n}`, transition: "cut" },
    script: [
      { say: `Turn ${n} says a sentence of about four seconds.` },
      ...TUB.slice(0, 8),
    ],
  })),
};

/** Exports each story, as its page's HTML. */
export async function stories(
  root: string,
): Promise<Record<StoryName, string>> {
  const shaper = await loadShaper();
  const out: Partial<Record<StoryName, string>> = {};
  for (const name of Object.keys(BEATS) as StoryName[]) {
    const s = await Session.open(
      name,
      localHost({ session: name, shaper, tts, root: path.join(root, name) }),
    );
    for (const beat of BEATS[name]) {
      const r = await s.submit(beat);
      assert.ok(r.ok, JSON.stringify(r));
      await s.speech(r.beat);
    }
    out[name] = (await exportPage(s)).html;
  }
  return out as Record<StoryName, string>;
}

/**
 * Where a host page puts its frames:
 * - `seen`: one frame in view at the top;
 * - `below`: one frame below two screens of text, out of view;
 * - `none`: one frame with `display: none`;
 * - `zero`: one frame 0 by 0;
 * - `many`: `n` frames down a page, a screen apart, the first in view.
 */
export type Layout = "seen" | "below" | "none" | "zero" | "many";

/**
 * Serves the stories, at /story/<name>, and the host pages, at
 * /host?story=<name>&layout=<layout>&n=<frames>&sandbox=<0|1>. A framed
 * story is cross-origin when sandboxed (an opaque origin, as on the
 * site and in Claude), and same-origin otherwise.
 */
export async function serve(
  pages: Record<StoryName, string>,
): Promise<{ readonly url: string; close(): Promise<void> }> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const story = /^\/story\/(\w+)$/.exec(url.pathname)?.[1] as
      | StoryName
      | undefined;
    if (story !== undefined && pages[story] !== undefined) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(pages[story]);
      return;
    }
    if (url.pathname === "/host") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(host(url.searchParams));
      return;
    }
    if (url.pathname === "/blank") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<!doctype html><title>Another tab</title><p>Another tab.");
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

function host(q: URLSearchParams): string {
  const story = q.get("story") ?? "still";
  const layout = (q.get("layout") ?? "seen") as Layout;
  const n = layout === "many" ? Number(q.get("n") ?? "20") : 1;
  // Sandboxed without allow-same-origin, as the site frames a story,
  // the frame's origin is opaque: cross-origin to the page.
  const sandbox = q.get("sandbox") === "0" ? "" : ` sandbox="allow-scripts"`;
  const style =
    layout === "none"
      ? "display:none"
      : layout === "zero"
        ? "width:0;height:0;border:0"
        : "width:640px;height:400px;border:0;display:block";
  const frames = Array.from(
    { length: n },
    (_, i) =>
      `${layout === "below" || (layout === "many" && i > 0) ? `<div class="gap"></div>` : ""}<iframe id="f${i}" title="story ${i}" src="/story/${story}"${sandbox} allow="autoplay; fullscreen" style="${style}"></iframe>`,
  ).join("\n");
  // Room below the last frame, to scroll any of them out of view.
  return `<!doctype html><meta charset="utf-8"><title>Host</title>
<style>body{margin:0;font:16px sans-serif} .gap{height:${layout === "below" ? 2000 : 900}px} .end{height:3000px}</style>
${frames}
<div class="end"></div>`;
}

/** What a frame did, as the probe counts it. */
export interface Counts {
  /** Animation frame callbacks run. */
  raf: number;
  /** setTimeout and setInterval callbacks run. */
  timers: number;
  /** setTimeout calls made: timers set. */
  set: number;
  /** The viewer's ticks, scene evaluations and frames drawn. */
  ticks: number;
  evaluations: number;
  draws: number;
  /** fetch and XMLHttpRequest calls. */
  fetches: number;
  /** Audio nodes made, and oscillators started but not yet stopped. */
  audioNodes: number;
  oscillators: number;
  /** Audio buffer sources started: narration lines and notes. */
  sources: number;
}

export const ZERO: Counts = {
  raf: 0,
  timers: 0,
  set: 0,
  ticks: 0,
  evaluations: 0,
  draws: 0,
  fetches: 0,
  audioNodes: 0,
  oscillators: 0,
  sources: 0,
};

/**
 * The probe, added to every frame with `addInitScript` before anything
 * of the page runs: it wraps what schedules work and counts what runs,
 * and asks the viewer for its own counts (work.ts).
 */
export function probe(): void {
  const w = window as unknown as {
    vizmodeWork: { ticks: number; evaluations: number; draws: number };
    vizmodeProbe: Record<string, number>;
  };
  w.vizmodeWork = { ticks: 0, evaluations: 0, draws: 0 };
  const c: Record<string, number> = {
    raf: 0,
    timers: 0,
    set: 0,
    fetches: 0,
    audioNodes: 0,
    oscillators: 0,
    sources: 0,
  };
  w.vizmodeProbe = c;
  // A hidden page, as `hide` makes one: headless Chromium never hides a
  // page, so the probe does what a browser does for a hidden document,
  // which is to run no animation frames until it is shown again.
  const held: (() => void)[] = [];
  (w as unknown as { vizmodeShow: () => void }).vizmodeShow = () => {
    for (const f of held.splice(0)) {
      f();
    }
  };
  const raf = window.requestAnimationFrame.bind(window);
  const unraf = window.cancelAnimationFrame.bind(window);
  const cancelled = new Set<number>();
  window.requestAnimationFrame = (cb) => {
    const frame = (t: number) => {
      if (cancelled.has(id)) {
        return;
      }
      if (document.visibilityState === "hidden") {
        held.push(() => raf(frame));
        return;
      }
      c.raf!++;
      cb(t);
    };
    const id = raf(frame);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    cancelled.add(id);
    unraf(id);
  };
  const later = window.setTimeout.bind(window);
  // Each timer that fired, by where it was set, to tell them apart.
  const fired: string[] = [];
  (w as unknown as { vizmodeTimers: string[] }).vizmodeTimers = fired;
  window.setTimeout = ((cb: unknown, ms?: number, ...rest: unknown[]) => {
    c.set!++;
    const where = `${ms ?? 0} ms ${(new Error().stack ?? "").split("\n")[2]?.trim() ?? ""}`;
    return later(
      typeof cb === "function"
        ? (...a: unknown[]) => {
            c.timers!++;
            fired.push(where);
            (cb as (...a: unknown[]) => void)(...a);
          }
        : (cb as string),
      ms,
      ...rest,
    );
  }) as typeof window.setTimeout;
  const every = window.setInterval.bind(window);
  window.setInterval = ((cb: unknown, ms?: number, ...rest: unknown[]) =>
    every(
      typeof cb === "function"
        ? (...a: unknown[]) => {
            c.timers!++;
            (cb as (...a: unknown[]) => void)(...a);
          }
        : (cb as string),
      ms,
      ...rest,
    )) as typeof window.setInterval;
  const get = window.fetch.bind(window);
  window.fetch = (...a) => {
    c.fetches!++;
    return get(...a);
  };
  // oxlint-disable-next-line typescript/unbound-method
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    ...a: unknown[]
  ) {
    c.fetches!++;
    (open as (...a: unknown[]) => void).apply(this, a);
  };
  const proto = BaseAudioContext.prototype as unknown as Record<
    string,
    (...a: unknown[]) => unknown
  >;
  for (const name of [
    "createOscillator",
    "createBufferSource",
    "createGain",
    "createWaveShaper",
  ]) {
    const made = proto[name]!;
    proto[name] = function (this: BaseAudioContext, ...a: unknown[]) {
      c.audioNodes!++;
      return made.apply(this, a);
    };
  }
  // oxlint-disable-next-line typescript/unbound-method
  const start = OscillatorNode.prototype.start;
  // oxlint-disable-next-line typescript/unbound-method
  const stop = OscillatorNode.prototype.stop;
  const live = new WeakSet<OscillatorNode>();
  OscillatorNode.prototype.start = function (this: OscillatorNode, when) {
    live.add(this);
    c.oscillators!++;
    start.call(this, when);
  };
  OscillatorNode.prototype.stop = function (this: OscillatorNode, when) {
    if (live.has(this)) {
      live.delete(this);
      c.oscillators!--;
    }
    stop.call(this, when);
  };
  // oxlint-disable-next-line typescript/unbound-method
  const play = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (
    this: AudioBufferSourceNode,
    ...a: Parameters<AudioBufferSourceNode["start"]>
  ) {
    c.sources!++;
    play.apply(this, a);
  };
}

/** A frame's counts so far; zero for a frame without the probe. */
export async function countsOf(frame: Frame): Promise<Counts> {
  const got = await frame
    .evaluate(() => {
      const w = window as unknown as {
        vizmodeWork?: { ticks: number; evaluations: number; draws: number };
        vizmodeProbe?: Record<string, number>;
      };
      return { ...w.vizmodeProbe, ...w.vizmodeWork };
    })
    .catch(() => ({}));
  return { ...ZERO, ...got };
}

/** The story frames of a page, or the page itself when it is a story. */
export function storyFrames(page: Page): Frame[] {
  const framed = page.frames().filter((f) => f.url().includes("/story/"));
  return framed.length > 0 ? framed : [page.mainFrame()];
}

/** The counts of every story on the page, summed. */
export async function totals(page: Page): Promise<Counts> {
  const each = await Promise.all(storyFrames(page).map(countsOf));
  return sum(each);
}

export function sum(all: readonly Counts[]): Counts {
  const out = { ...ZERO };
  for (const c of all) {
    for (const k of Object.keys(out) as (keyof Counts)[]) {
      out[k] += c[k];
    }
  }
  return out;
}

/**
 * Counts of `after` less `before`, but oscillators, which are a level:
 * how many sound now.
 */
export function delta(before: Counts, after: Counts): Counts {
  const out = { ...ZERO };
  for (const k of Object.keys(out) as (keyof Counts)[]) {
    out[k] = k === "oscillators" ? after[k] : after[k] - before[k];
  }
  return out;
}

/** The renderer's main-thread time, from CDP, in ms. */
export async function cpu(cdp: CDPSession): Promise<number> {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const task = metrics.find((m) => m.name === "TaskDuration")?.value ?? 0;
  return task * 1000;
}

/**
 * Hides a story's document, as another tab or a minimized window does:
 * it says it is hidden, and runs no animation frames (the probe holds
 * them). Headless Chromium never hides a page, whatever the tabs and
 * windows, so this is the only way to a hidden page here.
 */
export async function hide(frame: Frame): Promise<void> {
  await frame.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

/** Shows a story's document `hide` hid. */
export async function show(frame: Frame): Promise<void> {
  await frame.evaluate(() => {
    delete (document as { visibilityState?: unknown }).visibilityState;
    delete (document as { hidden?: unknown }).hidden;
    document.dispatchEvent(new Event("visibilitychange"));
    (window as unknown as { vizmodeShow: () => void }).vizmodeShow();
  });
}

/** Clicks a story's Play, in its frame. */
export async function play(frame: Frame): Promise<void> {
  await frame.waitForSelector(".cover .start, .transport button", {
    timeout: 20_000,
  });
  const start = await frame.$(".cover .start");
  if (start !== null) {
    await start.click();
  } else {
    await frame.click('.transport button[aria-label^="Play"]');
  }
  await frame.waitForSelector('.transport button[aria-label^="Pause"]', {
    timeout: 10_000,
  });
}

/** Whether a story's bar says it is playing. */
export async function playing(frame: Frame): Promise<boolean> {
  return (await frame.$('.transport button[aria-label^="Pause"]')) !== null;
}
