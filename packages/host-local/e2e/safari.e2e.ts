/**
 * An exported story in real Safari (#169): the Safari on this Mac, and
 * Safari on an iPad simulator, driven through safaridriver (safari.ts).
 * Playwright's WebKit stands in for Safari everywhere else; these are
 * the checks it can't stand in for.
 *
 * Skipped unless `VIZMODE_E2E_SAFARI` names its lanes, so a run of every
 * e2e file never opens Safari:
 *
 *     VIZMODE_E2E_SAFARI=desktop pnpm test:file packages/host-local/e2e/safari.e2e.ts
 *     VIZMODE_E2E_SAFARI=ipad    (or "desktop,ipad", or "both")
 *
 * Each session opens an automation window of its own, apart from the
 * person's own Safari windows. It needs `sudo safaridriver --enable`
 * once. The iPad lane boots an iPad simulator, `VIZMODE_E2E_SIM_UDID`
 * or an iPad Pro 11-inch (M5) on the newest iOS, and shuts it down at
 * the end if it booted it.
 *
 * WebDriver's touches on the simulator are not a finger's (notebooks/
 * ci.md, 2026-12-12): they reach the page as touch events, but every
 * pointerup says (0, 0), a tap seldom becomes a click, and none lets
 * sound start. So the iPad test turns the card by its buttons' clicks,
 * reaches the end by the scrubber's End, and records what WebDriver's
 * taps and swipes did, as evidence, without asserting it.
 *
 * The story is narrated by a fake voice, a quiet tone, and exported by
 * `vizmode export html` from a temporary home; nothing calls ElevenLabs.
 * The tone is heard from the computer's speakers while a story plays.
 *
 * Screenshots go to $VIZMODE_E2E_OUT (default: the suite's temporary home).
 */

import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { TestContext } from "node:test";
import { before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session as Story } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "../test/temp.ts";
import { PRELOAD, refused, serverEnv } from "./offline.ts";
import type { Session } from "./safari.ts";
import { pickIpad, withSafari } from "./safari.ts";

const run = promisify(execFile);

/** The lanes asked for: "desktop", "ipad", or both. */
const lanes = new Set(
  (process.env.VIZMODE_E2E_SAFARI ?? "")
    .split(/[\s,]+/)
    .filter((l) => l !== "")
    .flatMap((l) => (l === "both" ? ["desktop", "ipad"] : [l])),
);
const why = (lane: string): string | false =>
  process.platform !== "darwin"
    ? "real Safari runs on macOS only"
    : lanes.has(lane)
      ? false
      : `real Safari only when VIZMODE_E2E_SAFARI names "${lane}" (it opens a Safari automation window)`;

/** Speech that says each line as a quiet tone, a tenth of a second a character. */
const tts: TTSProvider = {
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
      Math.round(400 * Math.sin((2 * Math.PI * 220 * i) / rate)),
      44 + 2 * i,
    );
  }
  return new Uint8Array(out);
}

/** The story's lines, in order. */
const LINES = [
  "Here is a loss curve: a bowl.",
  "Drag the slider to change the rate.",
  "Too large, and it diverges.",
];

/** Fourteen long sources, more than an iPad's card holds on one page. */
const SOURCES = Object.fromEntries(
  Array.from({ length: 14 }, (_, i) => [
    `s${i + 1}`,
    {
      title: `Seasonal movements of the Arctic tern across the North Atlantic, a tracking study, part ${i + 1}`,
      by: "Egevang, C., Stenhouse, I. J., Phillips, R. A. and others",
      year: 2010 + i,
      url: `https://www.example-journal.org/articles/2010/arctic-tern-tracking-part-${i + 1}/full-text`,
    },
  ]),
);

/**
 * A narrated story of two turns, its first line citing fourteen
 * sources, closing on its sources card; committed in `home` and
 * exported by `vizmode export html`, as a person exports one.
 */
async function exported(home: string): Promise<string> {
  const id = "safari";
  const root = path.join(home, "sessions");
  const s = await Story.open(
    id,
    localHost({ session: id, shaper: await loadShaper(), tts, root }),
  );
  for (const beat of [
    {
      story: {
        title: "Gradient descent",
        description: "Why a learning rate too large diverges.",
        sources: SOURCES,
        sourcesCard: true,
      },
      params: { lr: { value: 0.3, min: 0, max: 1.2, label: "learning rate" } },
      script: [
        { say: LINES[0], cite: Object.keys(SOURCES) },
        {
          add: {
            id: "loss",
            use: "Plot",
            props: { f: "x^2", x: [-3, 3], y: [-0.5, 9] },
          },
          at: "bowl",
        },
      ],
    },
    {
      script: [
        { say: LINES[1] },
        {
          add: {
            id: "rate",
            use: "Slider",
            props: { param: "lr" },
            place: { at: "bottom", margin: 1.6 },
          },
        },
        { say: LINES[2] },
      ],
    },
  ]) {
    const r = await s.submit(beat);
    assert.ok(r.ok, JSON.stringify(r));
    await s.speech(r.beat);
  }
  const file = path.join(home, "story.html");
  const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
  await run(
    process.execPath,
    [...PRELOAD, cli, "export", "html", "-o", file, "-s", id],
    {
      env: serverEnv({ VIZMODE_HOME: home, VIZMODE_TTS: "off" }),
      timeout: 120_000,
    },
  );
  return file;
}

/**
 * Watches the page's sound from inside it, installed before the page's
 * own script: every AudioContext made and each change of its state;
 * every source started, and whether its context was running then; and
 * the loudest sample reaching the speakers from each context, read by
 * an analyser on whatever connects to its destination. Also the page's
 * errors and its visibility. All under `window.probe`.
 */
function probe(): void {
  const t0 = performance.now();
  const at = (): string => ((performance.now() - t0) / 1000).toFixed(2);
  const p = {
    contexts: [] as AudioContext[],
    analysers: [] as (AnalyserNode | null)[],
    peak: [] as number[],
    started: 0,
    running: 0,
    log: [] as string[],
    errors: [] as string[],
  };
  (window as unknown as { probe: typeof p }).probe = p;
  addEventListener("error", (e) => p.errors.push(String(e.message)));
  addEventListener("unhandledrejection", (e) =>
    p.errors.push(String(e.reason)),
  );
  document.addEventListener("visibilitychange", () =>
    p.log.push(`${at()} page ${document.visibilityState}`),
  );
  const index = (ctx: BaseAudioContext): number =>
    p.contexts.indexOf(ctx as AudioContext);
  const Base = window.AudioContext;
  window.AudioContext = class extends Base {
    constructor(options?: AudioContextOptions) {
      super(options);
      const i = p.contexts.push(this) - 1;
      p.analysers.push(null);
      p.peak.push(0);
      p.log.push(`${at()} context ${i} made, ${this.state}`);
      this.addEventListener("statechange", () =>
        p.log.push(`${at()} context ${i} ${this.state}`),
      );
    }
  };
  // Applied only to the node it was called on.
  // oxlint-disable-next-line typescript/unbound-method
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (
    this: AudioNode,
    ...args: unknown[]
  ): unknown {
    const to = args[0];
    if (to instanceof AudioDestinationNode) {
      const i = index(this.context);
      if (i >= 0) {
        let a = p.analysers[i] ?? null;
        if (a === null) {
          a = this.context.createAnalyser();
          a.fftSize = 2048;
          p.analysers[i] = a;
        }
        (connect as (n: AudioNode) => AudioNode).call(this, a);
      }
    }
    return (connect as (...a: unknown[]) => unknown).apply(this, args);
  } as typeof connect;
  // oxlint-disable-next-line typescript/unbound-method
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (
    this: AudioBufferSourceNode,
    ...args: Parameters<AudioBufferSourceNode["start"]>
  ) {
    p.started++;
    if (this.context.state === "running") {
      p.running++;
    }
    start.apply(this, args);
  };
  const samples = new Float32Array(2048);
  setInterval(() => {
    p.contexts.forEach((ctx, i) => {
      const a = p.analysers[i];
      if (a === null || a === undefined || ctx.state !== "running") {
        return;
      }
      a.getFloatTimeDomainData(samples);
      let peak = 0;
      for (const v of samples) {
        peak = Math.max(peak, Math.abs(v));
      }
      p.peak[i] = Math.max(p.peak[i] ?? 0, peak);
    });
  }, 40);
}

/**
 * Serves the exported page on 127.0.0.1, with {@link probe} run first:
 * the page's own policy allows inline script, and nothing else changes.
 */
async function serve(
  file: string,
): Promise<{ url: string; close: () => Promise<void> }> {
  const html = await fs.readFile(file, "utf8");
  const head = '<meta charset="utf-8" />';
  assert.ok(html.includes(head), "the page opens with its charset");
  const page = html.replace(
    head,
    `${head}<script>(${String(probe)})();</script>`,
  );
  const server = http.createServer((req, res) => {
    if (new URL(req.url ?? "/", "http://here").pathname === "/") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(page);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

/** What the probe holds now. */
interface Probed {
  contexts: number;
  states: string[];
  peak: number[];
  started: number;
  running: number;
  log: string[];
  errors: string[];
}

const PROBED = `const p = window.probe;
return {
  contexts: p.contexts.length,
  states: p.contexts.map((c) => c.state),
  peak: p.peak,
  started: p.started,
  running: p.running,
  log: p.log,
  errors: p.errors,
};`;

/** The loudest sample a context must reach for its narration to count as heard. */
const HEARD = 1e-3;

/** The rectangle of the first element `css` matches, in the viewport, or null. */
async function rectOf(
  s: Session,
  css: string,
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return s.execute(
    `const el = document.querySelector(arguments[0]);
     if (el === null) return null;
     const r = el.getBoundingClientRect();
     return { x: r.x, y: r.y, width: r.width, height: r.height };`,
    css,
  );
}

/** Clicks the first element `css` matches, as WebDriver clicks. */
async function click(s: Session, css: string): Promise<void> {
  // Safari's WebDriver answers a click it never delivered when another
  // app is in front: the page hears no event at all (seen 2026-12-12, on
  // a Mac in use). Neither switching to the window nor minimizing and
  // restoring it brought Safari back, since macOS lets no app take the
  // front from the one in use. So the tests click only where a gesture
  // is what they test; an undelivered click is sent again, twice, and
  // then fails saying so. A click the page heard and ignored is the
  // page's failure, and the test's next wait says so.
  for (let attempt = 1; ; attempt++) {
    await s.execute(
      `window.clicks = 0;
       if (!window.countsClicks) {
         window.countsClicks = true;
         for (const kind of ["pointerdown", "click"]) document.addEventListener(kind, () => window.clicks++, true);
       }`,
    );
    const el = await s.find(css);
    assert.ok(el !== null, `nothing matches ${css}`);
    await s.click(el);
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      if (await s.execute<boolean>("return window.clicks > 0;")) {
        if (attempt > 1) {
          console.error(
            `safari.e2e: ${css} heard its click on attempt ${attempt}`,
          );
        }
        return;
      }
      await pause(100);
    }
    if (attempt >= 3) {
      const page = await s.execute<unknown>(
        "return { focused: document.hasFocus(), visibility: document.visibilityState };",
      );
      assert.fail(
        `Safari delivered no click to ${css} in 3 attempts: the page heard no pointerdown or click (${JSON.stringify(page)}); WebDriver's clicks reach Safari only while no other app is in front`,
      );
    }
  }
}

/**
 * The button's own click, from the page's script: no gesture, and no
 * need of the window being in front.
 */
async function press(s: Session, css: string): Promise<void> {
  await s.execute(
    `const el = document.querySelector(arguments[0]);
     if (el === null) throw new Error("nothing matches " + arguments[0]);
     el.click();`,
    css,
  );
}

/** A finger's tap at the middle of the first element `css` matches. */
async function tapOn(s: Session, css: string): Promise<void> {
  const r = await rectOf(s, css);
  assert.ok(r !== null, `nothing matches ${css}`);
  await s.tap(r.x + r.width / 2, r.y + r.height / 2);
}

/** Waits until the caption says `line`, with any footnote marks after it. */
async function captioned(s: Session, line: string, timeout = 15_000) {
  try {
    await s.until(
      `the caption "${line}"`,
      `return document.querySelector(".caption")?.textContent?.startsWith(arguments[0]) === true;`,
      timeout,
      line,
    );
  } catch (e) {
    // What the player showed instead, for the failure to say.
    const player = await s.execute<unknown>(
      `return {
        caption: document.querySelector(".caption")?.textContent ?? null,
        time: document.querySelector(".time")?.textContent ?? null,
        buttons: [...document.querySelectorAll(".transport button")].map((b) => b.getAttribute("aria-label") + (b.getAttribute("aria-pressed") === null ? "" : "=" + b.getAttribute("aria-pressed"))),
        play: document.querySelector(".start") !== null,
        pressed: window.pressed === undefined ? "no touchend" : window.pressed === null ? "no Play to press" : window.pressed.isConnected ? "pressed" : "pressed, detached",
        audio: window.probe.log,
      };`,
    );
    throw new Error(
      `${(e as Error).message}; the player: ${JSON.stringify(player)}`,
      {
        cause: e,
      },
    );
  }
}

/** Saves the page's screenshot as `name` in `out`; gives its path. */
async function shoot(s: Session, out: string, name: string): Promise<string> {
  const file = path.join(out, name);
  await fs.writeFile(file, await s.screenshot());
  return file;
}

/**
 * The media-playback claims Safari's web content processes hold against
 * idle sleep, as `pmset -g assertions` lists them: each names the
 * process by its uuid. One is held while a page sounds.
 */
function playbackClaims(): Set<string> {
  const said = execFileSync("pmset", ["-g", "assertions"], {
    encoding: "utf8",
  });
  const claims = new Set<string>();
  for (const line of said.split("\n")) {
    const m =
      /WebKit\.WebContent.*\[uuid:([0-9A-F-]+)\].*WebKit Media Playback/.exec(
        line,
      );
    if (m !== null) {
      claims.add(m[1]!);
    }
  }
  return claims;
}

/** Waits until `holds` holds, polling `read`; fails naming `what` with the last value. */
async function until<T>(
  what: string,
  read: () => T | Promise<T>,
  holds: (value: T) => boolean,
  timeout: number,
): Promise<T> {
  const deadline = Date.now() + timeout;
  let value = await read();
  while (!holds(value)) {
    if (Date.now() > deadline) {
      throw new Error(
        `${what}: not within ${timeout / 1000} s (last: ${JSON.stringify(value instanceof Set ? [...value] : value)})`,
      );
    }
    await new Promise((r) => setTimeout(r, 250));
    value = await read();
  }
  return value;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

void suite("an exported story in real Safari (#169)", () => {
  let home = "";
  let out = "";
  let file = "";
  before(async () => {
    if (why("desktop") !== false && why("ipad") !== false) {
      return;
    }
    home = await tempDir("vizmode-safari-");
    out = process.env.VIZMODE_E2E_OUT ?? home;
    await fs.mkdir(out, { recursive: true });
    file = await exported(home);
  });

  void test(
    "on this Mac, Play starts it, its captions show and its voice sounds, and it plays to its end",
    { skip: why("desktop"), timeout: 180_000 },
    async (t: TestContext) => {
      const page = await serve(file);
      try {
        await withSafari(
          { kind: "desktop" },
          async (s) => {
            await s.navigate(page.url);
            await s.until(
              "the poster's Play",
              `return document.querySelector(".cover .start") !== null;`,
              30_000,
            );
            assert.equal(
              await s.execute<string>("return document.title;"),
              "Gradient descent",
            );
            const total = await s.until<string>(
              "the scrubber's length",
              `return /^0:00 \\/ (\\d+:\\d\\d)$/.exec(document.querySelector(".time")?.textContent ?? "")?.[1] ?? null;`,
            );
            await pause(500);
            t.diagnostic(`poster: ${await shoot(s, out, "safari-poster.png")}`);
            const resting = await s.execute<Probed>(PROBED);
            assert.equal(resting.started, 0, "no narration before Play");

            await click(s, ".cover .start");
            await captioned(s, LINES[0]!);
            const playing = await s.until<Probed>(
              "the first line sounding",
              `${PROBED.replace("return {", "const v = {")}
               return v.started > 0 && v.peak.some((x) => x > ${HEARD}) ? v : null;`,
            );
            t.diagnostic(
              `playing: ${playing.running} of ${playing.started} sources started on a running context, peak ${Math.max(...playing.peak).toFixed(4)}`,
            );
            t.diagnostic(
              `playing: ${await shoot(s, out, "safari-playing.png")}`,
            );
            // Each later line is heard too, not only its caption shown.
            for (const line of LINES.slice(1)) {
              await captioned(s, line, 30_000);
              await s.execute("window.probe.peak.fill(0);");
              await s.until(
                `the voice of "${line}"`,
                `return window.probe.peak.some((x) => x > ${HEARD});`,
              );
            }
            await s.until(
              "Replay at the end",
              `return document.querySelector('.transport button[aria-label^="Replay"]') !== null;`,
              30_000,
            );
            assert.equal(
              await s.execute<string>(
                `return document.querySelector(".time")?.textContent;`,
              ),
              `${total} / ${total}`,
            );
            await s.until(
              "the sources card at the end",
              `return document.querySelector(".sources-card") !== null;`,
            );
            t.diagnostic(`ended: ${await shoot(s, out, "safari-ended.png")}`);
            const ended = await s.execute<Probed>(PROBED);
            assert.equal(
              ended.started,
              LINES.length,
              "every line's voice started",
            );
            assert.deepEqual(ended.errors, []);
            const elsewhere = await s.execute<string[]>(
              `return performance.getEntriesByType("resource").map((e) => e.name).filter((u) => !/^(data|blob):/.test(u) && !u.startsWith(location.origin));`,
            );
            assert.deepEqual(elsewhere, [], "nothing from the network");
          },
          (line) => t.diagnostic(line),
        );
      } finally {
        await page.close();
      }
      assert.deepEqual(refused(), []);
    },
  );

  void test(
    "on this Mac, its narration comes back after the page idles, and after it was hidden a minute (#28)",
    { skip: why("desktop"), timeout: 300_000 },
    async (t: TestContext) => {
      const page = await serve(file);
      try {
        await withSafari(
          { kind: "desktop" },
          async (s) => {
            await s.navigate(page.url);
            await s.until(
              "the poster's Play",
              `return document.querySelector(".cover .start") !== null;`,
              30_000,
            );
            const before = playbackClaims();
            await click(s, ".cover .start");
            await captioned(s, LINES[0]!);
            // Safari claims the audio output for the page while it sounds.
            const ours = await until(
              "Safari's media-playback claim for the page",
              () =>
                new Set([...playbackClaims()].filter((c) => !before.has(c))),
              (c) => c.size > 0,
              10_000,
            );
            t.diagnostic(`playing: Safari holds ${[...ours].join(", ")}`);
            await s.until(
              "the story's end",
              `return document.querySelector('.transport button[aria-label^="Replay"]') !== null;`,
              40_000,
            );
            const ended = Date.now();
            // Idle, the page suspends its sound after 5 s with nothing to
            // say, and Safari lets go of the output (#28).
            await s.until(
              "the idle page suspending its sound",
              `const p = window.probe; return p.contexts.length > 0 && p.contexts.at(-1).state === "suspended";`,
              15_000,
            );
            const parked = (Date.now() - ended) / 1000;
            await until(
              "Safari letting go of the page's claim",
              () => [...playbackClaims()].filter((c) => ours.has(c)),
              (held) => held.length === 0,
              15_000,
            );
            t.diagnostic(
              `idle: suspended ${parked.toFixed(1)} s after the end, and Safari let go of the output`,
            );
            // Idle a while longer, then Replay: the same context wakes and
            // the voice sounds again.
            await pause(30_000);
            await press(
              s,
              '.sources-card button[aria-label="Close the sources"]',
            );
            await s.until(
              "the sources card closed",
              `return document.querySelector(".sources-card") === null;`,
            );
            const idle = await s.execute<Probed>(PROBED);
            await s.execute("window.probe.peak.fill(0);");
            // Pressed with no gesture: a context the page suspended itself
            // wakes when sound is wanted, needing none (audio.ts).
            await press(s, '.transport button[aria-label^="Replay"]');
            await captioned(s, LINES[0]!);
            const woke = await s.until<Probed>(
              "the voice sounding after idling",
              `${PROBED.replace("return {", "const v = {")}
               return v.started > ${idle.started} && v.peak.at(-1) > ${HEARD} ? v : null;`,
            );
            assert.equal(woke.contexts, idle.contexts, "the same context woke");
            assert.equal(woke.states.at(-1), "running");
            await until(
              "Safari's claim again",
              () => [...playbackClaims()].filter((c) => !before.has(c)),
              (held) => held.length > 0,
              10_000,
            );
            t.diagnostic(
              `after ${((Date.now() - ended) / 1000).toFixed(0)} s idle: the voice sounds again, peak ${woke.peak.at(-1)?.toFixed(4)}`,
            );
            t.diagnostic(`woke: ${await shoot(s, out, "safari-woke.png")}`);
            await s.until(
              "the story's end again",
              `return document.querySelector('.transport button[aria-label^="Replay"]') !== null;`,
              40_000,
            );

            // Hidden a minute, the page no longer trusts its context
            // (audio.ts's HIDDEN_TOO_LONG): the next click replaces it
            // with a fresh one, which sounds.
            const rect = await s.rect();
            await s.minimize();
            await s.until(
              "the page hidden",
              `return document.visibilityState === "hidden";`,
            );
            await pause(62_000);
            await s.setRect(rect);
            await s.until(
              "the page shown again",
              `return document.visibilityState === "visible";`,
            );
            // Read before any click: the first one, closing the card, is
            // the gesture that replaces the context.
            const shown = await s.execute<Probed>(PROBED);
            await press(
              s,
              '.sources-card button[aria-label="Close the sources"]',
            );
            await s.until(
              "the sources card closed",
              `return document.querySelector(".sources-card") === null;`,
            );
            await click(s, '.transport button[aria-label^="Replay"]');
            await captioned(s, LINES[0]!);
            const renewed = await s.until<Probed>(
              "a fresh context sounding after the page was hidden",
              `${PROBED.replace("return {", "const v = {")}
               return v.contexts > ${shown.contexts} && v.started > ${shown.started} && v.peak.at(-1) > ${HEARD} ? v : null;`,
            );
            assert.equal(renewed.states.at(-1), "running");
            assert.equal(
              renewed.states[shown.contexts - 1],
              "closed",
              "the context it no longer trusted was closed",
            );
            t.diagnostic(
              `after a minute hidden: context ${renewed.contexts - 1} replaced the old, and sounds, peak ${renewed.peak.at(-1)?.toFixed(4)}`,
            );
            t.diagnostic(
              `renewed: ${await shoot(s, out, "safari-renewed.png")}`,
            );
            assert.deepEqual(renewed.errors, []);
            t.diagnostic(`audio log: ${renewed.log.join("; ")}`);
          },
          (line) => t.diagnostic(line),
        );
      } finally {
        await page.close();
      }
      assert.deepEqual(refused(), []);
    },
  );

  void test(
    "on an iPad simulator, its sources card lays out in whole pages and turns by Next and Previous; WebDriver's taps and swipes on it are recorded, not trusted",
    { skip: why("ipad"), timeout: 600_000 },
    async (t: TestContext) => {
      const page = await serve(file);
      try {
        const udid = await pickIpad();
        await withSafari(
          { kind: "ipad", udid, url: page.url },
          async (s) => {
            await s.navigate(page.url);
            await s.until(
              "the poster's Play",
              `return document.querySelector(".cover .start") !== null;`,
              60_000,
            );
            const device = await s.execute<Record<string, unknown>>(
              `return { width: innerWidth, height: innerHeight, touch: navigator.maxTouchPoints, ua: navigator.userAgent };`,
            );
            t.diagnostic(`device: ${JSON.stringify(device)}`);
            // With no gesture yet, nothing sounds: iPadOS Safari's
            // autoplay policy, as on an iPad.
            const resting = await s.execute<Probed>(PROBED);
            assert.equal(resting.started, 0, "no narration before a gesture");
            assert.ok(
              resting.states.every((state) => state !== "running"),
              `no sound running before a gesture: ${JSON.stringify(resting.states)}`,
            );
            t.diagnostic(`before a gesture: ${resting.log.join("; ")}`);

            // WebDriver's taps on the simulator reach the page as touches
            // but seldom as a click (the gestures below). Whether a tap is
            // a gesture that lets sound start: Play is pressed from within
            // its own touchend, the tap's click held back, and what sounded
            // is recorded. It never has (2026-12-12): WebDriver's touches
            // are not user gestures there.
            await s.execute(
              `document.addEventListener("touchend", (e) => {
                 e.preventDefault();
                 window.pressed = document.querySelector(".start");
                 window.pressed?.click();
               }, { once: true, capture: true });`,
            );
            await tapOn(s, ".cover .start");
            await pause(3000);
            const sound = await s.execute<Probed>(PROBED);
            const tapSound = {
              pressed: await s.execute<string>(
                `return window.pressed === undefined ? "no touchend" : window.pressed === null ? "no Play to press" : "pressed";`,
              ),
              caption: await s.execute<string | null>(
                `return document.querySelector(".caption")?.textContent ?? null;`,
              ),
              started: sound.started,
              peak: Math.max(0, ...sound.peak),
              audio: sound.log,
            };
            t.diagnostic(
              `a tap's touchend pressing Play: ${JSON.stringify(tapSound)}`,
            );
            // The end, by the scrubber's End key, where the closing card
            // shows, whether or not the tap started the story.
            await s.execute(
              `const thumb = document.querySelector(".slider-thumb");
               thumb.focus();
               thumb.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));`,
            );
            await s.until(
              "the sources card at the story's end",
              `return document.querySelector(".sources-card-page") !== null;`,
              30_000,
            );
            const marker = () =>
              s.execute<string | null>(
                `return document.querySelector(".sources-card-page")?.textContent ?? null;`,
              );
            const first = await marker();
            const pages = Number(/^1 of (\d+)$/.exec(first ?? "")?.[1]);
            assert.ok(pages >= 2, `the card is in pages: ${first}`);
            /** The card's page: its sources' numbers, and whether all of it is in sight. */
            const card = () =>
              s.execute<{ numbers: number[]; whole: boolean }>(`
                const el = document.querySelector(".sources-card");
                const list = el.querySelector(".sources-card-list");
                const room = list.getBoundingClientRect();
                const rows = [...list.querySelectorAll(".vm-list-row")].map((r) => r.getBoundingClientRect());
                const box = el.getBoundingClientRect();
                return {
                  numbers: [...list.querySelectorAll(".source-n")].map((n) => Number(n.textContent)),
                  whole:
                    rows.every((r) => r.top >= room.top - 0.5 && r.bottom <= room.bottom + 0.5) &&
                    list.scrollHeight <= list.clientHeight + 1 &&
                    el.scrollHeight <= el.clientHeight + 1 &&
                    box.top >= -0.5 && box.bottom <= innerHeight + 0.5,
                };`);
            const showing = (want: string, timeout = 3000) =>
              until(
                `the card showing ${want}`,
                marker,
                (m) => m === want,
                timeout,
              );
            const next = '.sources-card button[aria-label="Next sources"]';
            const previous =
              '.sources-card button[aria-label="Previous sources"]';
            // Every source once, in order, each page whole: by Next to the
            // end, and by Previous back.
            const seen: number[] = [];
            for (let n = 1; n <= pages; n++) {
              await showing(`${n} of ${pages}`);
              const shown = await card();
              assert.ok(shown.whole, `page ${n} whole`);
              seen.push(...shown.numbers);
              t.diagnostic(
                `page ${n}: ${await shoot(s, out, `safari-ipad-card-${n}.png`)}`,
              );
              if (n < pages) {
                await press(s, next);
              }
            }
            assert.deepEqual(
              seen,
              Array.from({ length: 14 }, (_, i) => i + 1),
              "every source once",
            );
            for (let n = pages - 1; n >= 1; n--) {
              await press(s, previous);
              await showing(`${n} of ${pages}`);
            }

            // What WebDriver's touches deliver, recorded as evidence of
            // whether they stand in for a finger (#169's open question).
            await s.execute(`
              window.heard = [];
              for (const kind of ["pointerdown", "pointermove", "pointerup", "pointercancel", "touchstart", "touchend", "touchcancel", "mousedown", "mouseup", "click"]) {
                document.addEventListener(kind, (e) => {
                  const at = e.clientX === undefined ? (e.changedTouches?.[0] ?? {}) : e;
                  window.heard.push(e.type + (e.pointerType ? " " + e.pointerType : "") + " " + Math.round(at.clientX ?? -1) + "," + Math.round(at.clientY ?? -1));
                }, true);
              }`);
            const heard = () =>
              s.execute<string[]>(
                `const h = window.heard; window.heard = []; return h.filter((e, i) => !e.startsWith("pointermove") || !h[i + 1]?.startsWith("pointermove"));`,
              );
            const pageNow = async () =>
              Number(/^(\d+)/.exec((await marker()) ?? "")?.[1]);
            const evidence: Record<string, unknown> = {
              device,
              pages,
              tapSound,
            };
            const gestures = path.join(out, "safari-ipad-gestures.json");
            /** Does `act` on page `from`, and keeps what the page heard and where the card went. */
            const gesture = async (
              name: string,
              from: number,
              act: () => Promise<void>,
            ) => {
              while ((await pageNow()) < from) {
                await press(s, next);
              }
              while ((await pageNow()) > from) {
                await press(s, previous);
              }
              await showing(`${from} of ${pages}`);
              await heard();
              await act();
              await pause(1500);
              const result = {
                from: `${from} of ${pages}`,
                to: await marker(),
                heard: await heard(),
              };
              evidence[name] = result;
              t.diagnostic(
                `${name}: ${result.from} → ${result.to}; heard ${result.heard.join(", ")}`,
              );
            };
            await gesture("tap on Next", 1, () => tapOn(s, next));
            await gesture("tap on Previous", 2, () => tapOn(s, previous));
            const list = await rectOf(s, ".sources-card-list");
            assert.ok(list !== null);
            const cx = list.x + list.width / 2;
            const cy = list.y + list.height / 2;
            await gesture("swipe left", 1, () => s.swipe(cx, cy, -160, 0));
            await gesture("swipe right", 2, () => s.swipe(cx, cy, 160, 0));
            await fs.writeFile(gestures, JSON.stringify(evidence, null, 2));
            t.diagnostic(`gestures: ${gestures}`);
            assert.deepEqual((await s.execute<Probed>(PROBED)).errors, []);
          },
          (line) => t.diagnostic(line),
        );
      } finally {
        await page.close();
      }
      assert.deepEqual(refused(), []);
    },
  );
});
