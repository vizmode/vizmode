/**
 * The whole local loop, in a real browser: Claude's MCP calls commit
 * beats, the open viewer receives them live, narration arrives, and the
 * page plays it. Needs Playwright's Chromium. The narration comes from
 * a fake voice on this computer (fake-voice.ts), never ElevenLabs: no
 * server here holds a key, and nothing reaches the network
 * (offline.ts), which the suite checks as it ends.
 *
 *     node --test packages/host-local/e2e/live.e2e.ts
 *
 * Screenshots go to $VIZMODE_E2E_OUT (default: a temp directory).
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { after, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "playwright-core";
import { VOICES } from "@vizmode/core";
import type { Beat } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  REST,
  foldBeat,
  notesOf,
  schedule,
  timingFromAlignment,
} from "@vizmode/scene";
import { autoplayPolicy } from "./autoplay.ts";
import { FAKE_KEY, fakeTiming, fakeVoice } from "./fake-voice.ts";
import * as Launch from "./launch.ts";
import { PRELOAD, refused, serverEnv, watch } from "./offline.ts";
import { press as pressKey } from "./press.ts";
import { settled } from "./settled.ts";
import { stop } from "./stop.ts";
import { tempDir } from "../test/temp.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const run = promisify(execFile);

/**
 * How long a test waits for a state, such as a page loaded, a turn
 * played or a button shown, before it fails: two minutes, an outer
 * bound a loaded machine stays far inside, never what a test asserts.
 * The tests failed a different one each run with the machine loaded to
 * 50–200 while each waited 3 to 30 s (#210). Where time is the point,
 * a test says so.
 */
const STATE_MS = 120_000;

/** The suite's one voice, for every server that speaks. */
const voice = await fakeVoice();

/**
 * The environment of a server serving from `home`: speaking through
 * the fake voice, or with no voice at all.
 */
function envOf(
  home: string,
  speech: boolean,
  more: Record<string, string> = {},
): Record<string, string> {
  return serverEnv({
    VIZMODE_HOME: home,
    ...(speech
      ? { ELEVENLABS_API_KEY: FAKE_KEY, VIZMODE_ELEVENLABS_URL: voice.url }
      : { VIZMODE_TTS: "off" }),
    ...more,
  });
}

/**
 * The browsers a test borrows: Playwright's Chromium, with the browser's
 * own autoplay policy or with sound let start (`autoplay`), and its
 * WebKit, their pages watched for the network.
 */
type Kind = "chromium" | "autoplay" | "webkit";

/**
 * The file's browsers, one of each kind, launched when a test first
 * asks and closed as the file ends: a launch took 0.3–0.7 s, about 30
 * times a run.
 */
const browsers = new Map<Kind, Promise<Browser>>();

after(async () => {
  for (const browser of browsers.values()) {
    await (await browser.catch(() => null))?.close();
  }
});

/** A browser a test opens contexts in, and closes them with `close`. */
interface Borrowed {
  newContext(options?: BrowserContextOptions): Promise<BrowserContext>;
  newPage(options?: BrowserContextOptions): Promise<Page>;
  /** Closes every context the test opened, and its pages. */
  close(): Promise<void>;
}

/**
 * The file's browser of `kind`, for one test. Each page the test opens
 * has a context of its own, as `Browser.newPage` gives it, and `close`
 * closes them all, as closing a browser launched for the test did.
 */
async function borrow(kind: Kind): Promise<Borrowed> {
  let launched = browsers.get(kind);
  if (launched === undefined) {
    launched = (
      kind === "webkit"
        ? Launch.launchWebkit()
        : Launch.launchChromium(
            kind === "autoplay"
              ? { args: ["--autoplay-policy=no-user-gesture-required"] }
              : {},
          )
    ).then(watch);
    browsers.set(kind, launched);
  }
  const browser = await launched;
  const contexts: BrowserContext[] = [];
  const newContext = async (options?: BrowserContextOptions) => {
    const context = await browser.newContext(options);
    contexts.push(context);
    return context;
  };
  return {
    newContext,
    newPage: async (options) => (await newContext(options)).newPage(),
    close: async () => {
      for (const context of contexts.splice(0)) {
        await context.close();
      }
    },
  };
}

/**
 * A port nothing is listening on. Fixed ports collided when several
 * checkouts ran these tests at once, and the runs hung.
 */
async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as net.AddressInfo;
  await new Promise((r) => server.close(r));
  return port;
}

/** A viewer event as the session's log keeps it. */
interface LoggedEvent {
  readonly kind: string;
  readonly beat: string;
  readonly at: string;
  readonly sound?: string;
  readonly message?: string;
}

/**
 * A session served over MCP from a fresh home, its event log, a wait
 * for something to show up in that log, and a way to commit beats.
 */
async function liveSession(
  name: string,
  speech = false,
  env: Record<string, string> = {},
) {
  const home = await tempDir("vizmode-e2e-");
  const port = await freePort();
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      ...PRELOAD,
      cli,
      "serve",
      "--no-open",
      "-s",
      name,
      "--port",
      String(port),
    ],
    env: envOf(home, speech, env),
    stderr: "pipe",
  });
  const client = new Client({ name: "e2e", version: "0" });
  await client.connect(transport);
  const events = async (): Promise<LoggedEvent[]> =>
    (
      await fs
        .readFile(path.join(home, "sessions", name, "events.jsonl"), "utf8")
        .catch(() => "")
    )
      .split("\n")
      .filter((l) => l.trim() !== "")
      .map((l) => JSON.parse(l) as LoggedEvent);
  const until = async (
    what: string,
    done: (log: LoggedEvent[]) => boolean,
  ): Promise<LoggedEvent[]> => {
    const deadline = Date.now() + STATE_MS;
    while (true) {
      const log = await events();
      if (done(log)) {
        return log;
      }
      assert.ok(
        Date.now() < deadline,
        `${what}: ${log.map((e) => `${e.at.slice(17, 23)} ${e.kind} ${e.beat}`).join(", ")}`,
      );
      await new Promise((r) => setTimeout(r, 200));
    }
  };
  const beat = async (args: Record<string, unknown>): Promise<void> => {
    const r = await client.callTool({ name: "scene_beat", arguments: args });
    assert.equal(r.isError ?? false, false, JSON.stringify(r.content));
  };
  return {
    home,
    url: `http://127.0.0.1:${port}/s/${name}`,
    client,
    events,
    until,
    beat,
  };
}

/**
 * Reads `read` until `holds` says its value does, or 30 s pass, and
 * answers the last value read. A control says the value of the last
 * frame drawn, and a slow machine draws a frame later than a fast one:
 * a test asserts on what it waits for, never on a fixed time.
 */
async function eventually<T>(
  read: () => Promise<T>,
  holds: (value: T) => boolean,
): Promise<T> {
  const until = Date.now() + 30_000;
  let value = await read();
  while (!holds(value) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    value = await read();
  }
  return value;
}

/** Presses the button at `selector` from the keyboard (press.ts). */
function press(page: Page, selector: string): Promise<void> {
  return pressKey(page.locator(selector));
}

/** What `watchSocket` counts in a page. */
interface Watched {
  opened: number;
  messages: number;
}

/**
 * An init script that counts in the page the opens and messages of a
 * socket routed by Playwright, whose stand-in for the socket dispatches
 * them as a script would: so a test knows the page has heard them.
 */
function watchSocket(): void {
  const w = window as unknown as Watched;
  w.opened = 0;
  w.messages = 0;
  // oxlint-disable-next-line typescript/unbound-method -- called with its own `this` below
  const dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (this: EventTarget, e) {
    if (e.type === "open") {
      w.opened++;
    } else if (e.type === "message") {
      w.messages++;
    }
    return dispatch.call(this, e);
  };
}

/** What the player says while a beat waits for its voice. */
const ON_ITS_WAY = "narration is on its way…";

/** The text of the page's status line. */
function statusOf(page: Page): Promise<string | null> {
  return page.evaluate(
    () => document.querySelector(".status")?.textContent ?? null,
  );
}

/**
 * Waits until the page says a voice is on its way, for up to two
 * minutes: an outer bound on a state a busy machine reaches later. A
 * test holds the voice meanwhile (fake-voice.ts), so it can't come and
 * end the wait first.
 */
async function untilOnItsWay(
  page: Page,
  events: () => Promise<readonly LoggedEvent[]>,
): Promise<void> {
  try {
    await page.waitForFunction(
      (text) => document.querySelector(".status")?.textContent === text,
      ON_ITS_WAY,
      { timeout: STATE_MS },
    );
  } catch (err) {
    // What the page showed instead, and what it told the server.
    const shown = await page.evaluate(() => ({
      status: document.querySelector(".status")?.textContent ?? null,
      start: document.querySelector(".start") !== null,
      button: document
        .querySelector(".transport button[aria-label$='(space)']")
        ?.getAttribute("aria-label"),
      length: document
        .querySelector(".scrubber [role=slider]")
        ?.getAttribute("aria-valuemax"),
    }));
    const told = (await events()).map((e) => `${e.kind} ${e.beat}`);
    throw new Error(
      `never said ${ON_ITS_WAY}: ${JSON.stringify(shown)}, ${JSON.stringify(told)}`,
      { cause: err },
    );
  }
}

/**
 * The environment of a server whose voice is given up only after ten
 * minutes with nothing arriving, where it is 20 s: a test that holds the
 * voice ends the wait itself, and nothing else may.
 */
const PATIENT = { VIZMODE_TTS_STALL_MS: String(10 * 60_000) };

void suite("live loop", () => {
  // Nothing any test did reached another computer: not the voice, not
  // a model, not a page.
  after(async () => {
    await voice.close();
    assert.deepEqual(refused(), [], "requests that left this computer");
  });

  void test("a server here can reach neither ElevenLabs nor Anthropic, and the attempt is written down", async () => {
    const dir = await tempDir("vizmode-e2e-");
    const log = path.join(dir, "refused.log");
    const probe = `
      const https = await import("node:https");
      const tried = [];
      await fetch("https://api.elevenlabs.io/v1/voices").catch((e) => tried.push(String(e.cause ?? e)));
      await new Promise((r) => https.get("https://api.anthropic.com/v1/models", r).on("error", (e) => { tried.push(String(e)); r(); }));
      console.log(JSON.stringify({ tried, keys: [process.env.ELEVENLABS_API_KEY ?? null, process.env.ANTHROPIC_API_KEY ?? null] }));
    `;
    const { stdout } = await run(
      process.execPath,
      [...PRELOAD, "--input-type=module", "-e", probe],
      {
        timeout: 30_000,
        env: {
          ...envOf(dir, false),
          // As a developer's shell might hold them.
          ELEVENLABS_API_KEY: "a-real-looking-key",
          ANTHROPIC_API_KEY: "a-real-looking-key",
          VIZMODE_E2E_NETWORK_LOG: log,
        },
      },
    );
    const seen = JSON.parse(stdout) as { tried: string[]; keys: unknown[] };
    assert.equal(seen.tried.length, 2, stdout);
    for (const e of seen.tried) {
      assert.match(e, /refused in a test/);
    }
    assert.deepEqual(seen.keys, [null, null], "the keys were taken away");
    assert.deepEqual(
      (await fs.readFile(log, "utf8"))
        .trim()
        .split("\n")
        .map((l) => l.replace(/^process \d+/, "")),
      [
        " tried to reach api.elevenlabs.io:443",
        " tried to reach api.anthropic.com:443",
      ],
    );
  });

  void test("a beat committed over MCP plays in an open viewer", async () => {
    const home =
      process.env.VIZMODE_E2E_HOME ?? (await tempDir("vizmode-e2e-"));
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const port1 = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        ...PRELOAD,
        cli,
        "serve",
        "--no-open",
        "-s",
        "e2e",
        "--port",
        String(port1),
      ],
      env: envOf(home, true),
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await borrow("autoplay");
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const frames: string[] = [];
      page.on("websocket", (ws) => {
        ws.on("framereceived", (f) =>
          frames.push(String(f.payload).slice(0, 60)),
        );
      });
      await page.goto(`http://127.0.0.1:${port1}/s/e2e`);
      await page.waitForSelector(".status:not([hidden])");

      const first = await client.callTool({
        name: "scene_beat",
        arguments: {
          story: {
            title: "Gradient descent",
            description: "Why a learning rate too large diverges.",
          },
          params: {
            lr: {
              value: 0.3,
              min: 0,
              max: 1.2,
              label: "learning rate",
            },
          },
          script: [
            { say: "Here is a loss curve: a bowl, lowest in the middle." },
            {
              add: {
                id: "loss",
                use: "Plot",
                props: { f: "x^2", x: [-3, 3], y: [-0.5, 9] },
                place: { at: "left", margin: 0.8 },
              },
              at: "bowl",
            },
            {
              say: "Each step moves against the slope, scaled by the learning rate.",
            },
            {
              add: {
                id: "rule",
                use: "Math",
                props: {
                  tex: "\\theta \\leftarrow \\theta - \\cssId{lr}{\\eta}\\,\\nabla L",
                  colors: { lr: "yellow" },
                },
                place: { beside: "loss", gap: 1 },
              },
              at: "step",
            },
            {
              add: {
                id: "lrSlider",
                use: "Slider",
                props: { param: "lr", color: "yellow" },
                place: { beside: "rule", side: "below", gap: 0.8 },
              },
              at: "learning",
            },
          ],
        },
      });
      assert.equal(
        first.isError ?? false,
        false,
        JSON.stringify(first.content),
      );

      // The viewer receives the beat live and starts drawing.
      try {
        await page.waitForFunction(
          () => document.querySelectorAll("svg.stage path").length > 0,
          null,
          {
            timeout: STATE_MS,
          },
        );
      } catch (err) {
        await page.screenshot({ path: path.join(out, "live-timeout.png") });
        const state = await page.evaluate(() => ({
          paths: document.querySelectorAll("svg.stage path").length,
          status: document.querySelector(".status")?.textContent,
          start:
            (document.querySelector(".start") as HTMLElement).hidden !== true,
        }));
        throw new Error(
          `viewer never drew: ${JSON.stringify(state)}; page errors: ${errors.join(" | ")}`,
          { cause: err },
        );
      }
      const t0 = Date.now();
      const shots: string[] = [];
      for (const at of [1, 3, 5, 8]) {
        await page.waitForTimeout(Math.max(0, at * 1000 - (Date.now() - t0)));
        const file = path.join(out, `live-${at}s.png`);
        await page.screenshot({ path: file });
        shots.push(file);
      }
      const audio = await page.evaluate(
        () =>
          performance
            .getEntriesByType("resource")
            .filter((e) => e.name.includes("/assets/audio/")).length,
      );
      assert.equal(
        audio,
        2,
        `both lines' narration was fetched; frames: ${frames.join(" || ")}`,
      );
      assert.equal(
        voice.spoken.filter((l) => l.text.startsWith("Here is a loss")).length,
        1,
        "the first line was spoken by the fake voice",
      );
      // The story's name is the page's title.
      assert.equal(await page.title(), "Gradient descent");
      // The slider enters on the word "learning", near the end of the turn.
      await page.waitForSelector(".scene-control", { timeout: STATE_MS });
      const controls = await page.$$eval(".scene-control", (els) =>
        els.map((e) => e.getAttribute("aria-label")),
      );
      assert.deepEqual(
        controls,
        ["learning rate"],
        "the scene's slider takes input",
      );
      assert.deepEqual(errors, []);
      console.log(shots.join("\n"));
    } finally {
      await browser.close();
      await stop(client);
    }
  });

  void test("a word said otherwise by <say> is captioned as written, and a step at it starts as the voice begins it", async () => {
    const live = await liveSession("say", true);
    const browser = await borrow("autoplay");
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(live.url);
      await page.waitForSelector(".status:not([hidden])");
      const say =
        'An old sign, the star: its Sumerian word was <say ipa="ɑːn" as="ahn">an</say>, meaning sky.';
      const caption =
        "An old sign, the star: its Sumerian word was an, meaning sky.";
      const beat = {
        script: [
          { say },
          {
            add: {
              id: "sky",
              use: "Text",
              props: { text: "an = sky", size: 0.5 },
            },
            at: "an#2",
          },
        ],
      };
      await live.beat(beat);
      // While the line plays, the viewer captions the text inside the
      // markup, never the markup.
      await page.waitForFunction(
        () =>
          (document.querySelector(".caption")?.textContent ?? "").includes(
            "Sumerian",
          ),
        null,
        { timeout: STATE_MS },
      );
      assert.equal(
        await page.evaluate(
          () => document.querySelector(".caption")?.textContent ?? "",
        ),
        caption,
      );
      await live.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      // The voice, ElevenLabs' own client talking to the fake, was sent
      // the IPA in slashes inside double quotes, as v4 Turbo takes it, in
      // the default voice's id on its model, from the catalog.
      const elise = VOICES.voices[VOICES.default]!;
      const sent =
        'An old sign, the star: its Sumerian word was "/ɑːn/", meaning sky.';
      assert.deepEqual(
        voice.spoken.filter((l) => l.text.startsWith("An old sign")),
        [{ voice: elise.id, model: elise.model, text: sent }],
      );
      // The step at the caption's second "an" starts when the voice
      // begins what it was sent for it, the opening quote.
      const record = JSON.parse(
        await fs.readFile(
          path.join(live.home, "sessions", "say", "session.json"),
          "utf8",
        ),
      ) as {
        beats: {
          lines: {
            id: string;
            text: string;
            say?: string;
            audio?: string;
            alignment?: { chars: string[]; starts: number[]; ends: number[] };
          }[];
        }[];
      };
      const line = record.beats[0]!.lines[0]!;
      assert.equal(line.text, caption);
      assert.equal(line.say, say);
      assert.notEqual(line.audio, undefined);
      const folded = foldBeat(EMPTY_SCENE, beat);
      const timed = schedule(
        folded,
        new Map([[line.id, timingFromAlignment(line.text, line.alignment!)]]),
      );
      const quote = fakeTiming(sent).starts[sent.indexOf('"/ɑːn/"')]!;
      assert.ok(
        Math.abs(timed.changes[0]!.start - (timed.lines[0]!.start + quote)) <
          1e-6,
        `the step starts ${timed.changes[0]!.start.toFixed(3)} s in; the voice begins the word at ${quote.toFixed(3)} s of its line, which starts ${timed.lines[0]!.start.toFixed(3)} s in`,
      );
      // And not on the first "an", the article that opens the line.
      assert.ok(quote > fakeTiming(sent).starts[sent.indexOf("An")]! + 2);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a turn committed while one plays follows it, without cutting it off", async () => {
    const home = await tempDir("vizmode-e2e-");
    const port2 = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        ...PRELOAD,
        cli,
        "serve",
        "--no-open",
        "-s",
        "follow",
        "--port",
        String(port2),
      ],
      env: envOf(home, false),
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await borrow("autoplay");
    const events = async () =>
      (
        await fs
          .readFile(
            path.join(home, "sessions", "follow", "events.jsonl"),
            "utf8",
          )
          .catch(() => "")
      )
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map(
          (l) => JSON.parse(l) as { kind: string; beat: string; at: string },
        );
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      await page.goto(`http://127.0.0.1:${port2}/s/follow`);
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            {
              say: "Here is the first idea, said slowly enough to take a while to play.",
            },
            {
              add: {
                id: "a",
                use: "Dot",
                props: { at: [-2, 0], label: "first" },
              },
            },
            {
              say: "And it goes on a little longer, so the second turn arrives mid-sentence.",
            },
          ],
        },
      });
      await page.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length > 0,
      );
      // Claude adds the next turn while the viewer is still playing the
      // first: once it has said it plays b1, whose line takes a while.
      const playing = await eventually(events, (log) =>
        log.some((e) => e.kind === "play" && e.beat === "b1"),
      );
      assert.ok(
        playing.some((e) => e.kind === "play" && e.beat === "b1"),
        `b1 never played: ${JSON.stringify(playing)}`,
      );
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "Then the second." },
            {
              add: {
                id: "b",
                use: "Dot",
                props: { at: [2, 0], label: "second" },
              },
            },
          ],
        },
      });
      const deadline = Date.now() + STATE_MS;
      while (
        !(await events()).some((e) => e.kind === "play" && e.beat === "b2")
      ) {
        assert.ok(
          Date.now() < deadline,
          `b2 never played: ${JSON.stringify(await events())}`,
        );
        await page.waitForTimeout(250);
      }
      const log = await events();
      const order = log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
      assert.deepEqual(
        order.slice(0, 3),
        ["play b1", "ended b1", "play b2"],
        log.map((e) => `${e.at.slice(17, 23)} ${e.kind} ${e.beat}`).join(", "),
      );
      const played = Date.parse(
        log.find((e) => e.kind === "play" && e.beat === "b1")!.at,
      );
      const ended = Date.parse(
        log.find((e) => e.kind === "ended" && e.beat === "b1")!.at,
      );
      assert.ok(
        ended - played > 5000,
        `b1 played in full, ${ended - played} ms`,
      );

      // A slider in the scene, dragged while its turn plays: playback goes on.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { k: { value: 1, min: 0, max: 4, label: "size" } },
          script: [
            {
              add: {
                id: "k",
                use: "Slider",
                props: { param: "k" },
                place: { at: "bottom", margin: 1.3 },
              },
            },
            {
              say: "Drag the size while this sentence keeps playing, and it keeps on playing to the end.",
            },
            {
              add: {
                id: "c",
                use: "Dot",
                props: { at: [0, 1.5], r: { $: "0.1 * k" }, color: "teal" },
              },
            },
          ],
        },
      });
      const slider = await page.waitForSelector(
        '.scene-control[role="slider"]',
        { timeout: STATE_MS },
      );
      await page.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') !==
          null,
        null,
        { timeout: STATE_MS },
      );
      const box = (await slider.boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2, {
        steps: 5,
      });
      await page.mouse.up();
      assert.ok(
        (await page.$('.transport button[aria-label^="Pause"]')) !== null,
        "still playing after the drag",
      );
      assert.notEqual(await slider.getAttribute("aria-valuenow"), "1");

      // The chapters menu marks the chapter on screen.
      await page.click('.transport button[aria-label="Chapters"]');
      const current = await page.$$eval(
        '.vm-menu [role=menuitem][aria-current="true"]',
        (els) => els.map((e) => e.textContent ?? ""),
      );
      assert.equal(current.length, 1);
      assert.match(current[0]!, /Drag the size/);
      const shots = process.env.VIZMODE_E2E_OUT ?? home;
      await page.screenshot({ path: path.join(shots, "follow-menu.png") });
      await page.keyboard.press("Escape");

      // Light mode follows the system's color scheme.
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await settled(page);
      await page.screenshot({ path: path.join(shots, "follow-light.png") });

      // Direct manipulation: the point on the curve is the control.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { a: { value: 0.5, min: -2, max: 2, label: "a" } },
          scene: { name: "drag", transition: "cut" },
          script: [
            {
              add: {
                id: "curve",
                use: "Plot",
                props: {
                  f: [{ name: "parabola", f: "x^2" }],
                  x: [-2.5, 2.5],
                  y: [-0.5, 5],
                  // On the curve by its x alone, the way a point reads
                  // published figures.
                  points: { pt: { x: { $: "a" }, on: "parabola" } },
                },
                place: { center: [0, 0.6] },
                drag: { param: "a", anchor: "pt" },
              },
            },
            { say: "Grab the point and slide it along the curve." },
            // The point is a part, so the line can show which to grab.
            { pulse: "curve.pt", at: "Grab" },
          ],
        },
      });
      const handle = await page.waitForSelector(".scene-control.handle", {
        timeout: STATE_MS,
      });
      // It says it can be dragged: a ring, and a hint the first time.
      const hint = await handle.$(".drag-hint");
      assert.ok(hint !== null, "a hint says the point can be dragged");
      assert.equal(await hint.textContent(), "Drag");
      assert.notEqual(
        await handle.evaluate((el) => getComputedStyle(el).boxShadow),
        "none",
        "a ring marks the point",
      );
      await page.screenshot({ path: path.join(shots, "follow-drag-hint.png") });
      const before = (await handle.boundingBox())!;
      const cx = before.x + before.width / 2;
      const cy = before.y + before.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 160, cy - 200, { steps: 8 });
      await page.mouse.up();
      const value = await eventually(
        async () => Number(await handle.getAttribute("aria-valuenow")),
        (v) => v > 1,
      );
      assert.ok(value > 1, `dragging right raised a (${value})`);
      const after = (await handle.boundingBox())!;
      assert.ok(after.y < before.y - 40, "the point rode up the parabola");
      assert.ok(
        await hint.evaluate((el) => el.classList.contains("gone")),
        "the hint goes at the first touch",
      );
      await page.screenshot({ path: path.join(shots, "follow-drag.png") });

      // Orbiting a 3D drawing: dragging across it turns its yaw and pitch.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: {
            yaw: { value: 30, min: -180, max: 180 },
            pitch: { value: 25 },
          },
          library: {
            Cube: `import { component, z, polyline, camera3d } from "vizmode";
export default component({
  props: z.object({ yaw: z.number(), pitch: z.number() }),
  render(p) {
    const cam = camera3d({ yaw: p.yaw, pitch: p.pitch, scale: 1.6 });
    const c = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
    const faces = [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,3,7,4]];
    return faces.map((f, i) => {
      const pts = f.map((k) => cam.project(c[k]));
      const depth = pts.reduce((t, q) => t + q[2], 0) / 4;
      return polyline(pts.map((q) => [q[0], q[1]]), { key: "f" + i, depth, color: "teal", fill: "#123", width: 0.04 });
    });
  },
});`,
          },
          scene: { name: "cube", transition: "cut" },
          script: [
            {
              add: {
                id: "cube",
                use: "Cube",
                props: { yaw: { $: "yaw" }, pitch: { $: "pitch" } },
                place: { center: [0, 0.8] },
                orbit: { yaw: "yaw", pitch: "pitch" },
              },
            },
            { say: "Turn the cube to see it from any side." },
          ],
        },
      });
      const orbit = await page.waitForSelector(".scene-control.orbit", {
        timeout: STATE_MS,
      });
      const ob = (await orbit.boundingBox())!;
      await page.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
      await page.mouse.down();
      await page.mouse.move(
        ob.x + ob.width / 2 + 120,
        ob.y + ob.height / 2 + 40,
        { steps: 6 },
      );
      await page.mouse.up();
      // The final value is sent on release and stored a moment later;
      // until then the log holds only the throttled values sent mid-drag.
      const lastYaw = async () =>
        (await events())
          .filter(
            (e) =>
              e.kind === "param" && (e as { param?: string }).param === "yaw",
          )
          .at(-1) as { value?: number } | undefined;
      const turnedBy = Date.now() + STATE_MS;
      let yaw = await lastYaw();
      while ((yaw?.value ?? 0) <= 60 && Date.now() < turnedBy) {
        await page.waitForTimeout(100);
        yaw = await lastYaw();
      }
      assert.ok(
        yaw !== undefined && (yaw.value ?? 0) > 60,
        `yaw turned: ${JSON.stringify(yaw)}`,
      );
      // A mouse drag shows no keyboard focus ring, and the drawing says
      // it can be turned.
      const ring = await orbit.evaluate((el) => getComputedStyle(el).boxShadow);
      assert.equal(ring, "none", "no focus ring after a mouse drag");
      assert.ok(
        (await orbit.$(".orbit-hint")) !== null,
        "a hint says the drawing turns",
      );
      await page.screenshot({ path: path.join(shots, "follow-orbit.png") });

      // A clock keeps the scene moving once its turn has ended.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { t: { value: 0, clock: true } },
          scene: { name: "moon", transition: "cut" },
          script: [
            { say: "The moon keeps circling." },
            {
              add: {
                id: "moon",
                use: "Dot",
                props: { at: { $: "[2 * cos(2 * t), 2 * sin(2 * t)]" } },
              },
            },
          ],
        },
      });
      const endedBy = Date.now() + STATE_MS;
      while (
        !(await events()).some((e) => e.kind === "ended" && e.beat === "b6")
      ) {
        assert.ok(Date.now() < endedBy, "b6 never ended");
        await page.waitForTimeout(250);
      }
      const drawing = () =>
        page.$$eval("svg.stage path", (els) =>
          els.map((el) => el.getAttribute("d")).join(" "),
        );
      // The moon moves on after its turn ends: drawn anew, with no one
      // playing anything.
      const resting = await drawing();
      await page.waitForFunction(
        (before) =>
          [...document.querySelectorAll("svg.stage path")]
            .map((el) => el.getAttribute("d"))
            .join(" ") !== before,
        resting,
        { timeout: STATE_MS },
      );
    } finally {
      await browser.close();
      await stop(client);
    }
  });

  void test("an open viewer shows a replaced beat in place, keeping its place, and drops a removed one", async () => {
    const home = await tempDir("vizmode-e2e-");
    const port = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        ...PRELOAD,
        cli,
        "serve",
        "--no-open",
        "-s",
        "edit",
        "--port",
        String(port),
      ],
      env: envOf(home, false),
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await borrow("autoplay");
    const events = async () =>
      (
        await fs
          .readFile(path.join(home, "sessions", "edit", "events.jsonl"), "utf8")
          .catch(() => "")
      )
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map(
          (l) => JSON.parse(l) as { kind: string; beat: string; at: string },
        );
    const until = async (what: string, done: () => Promise<boolean>) => {
      const deadline = Date.now() + STATE_MS;
      while (!(await done())) {
        assert.ok(
          Date.now() < deadline,
          `${what}: ${JSON.stringify(await events())}`,
        );
        await new Promise((r) => setTimeout(r, 200));
      }
    };
    const plays = async (beat: string) =>
      (await events()).filter((e) => e.kind === "play" && e.beat === beat);
    const ended = async (beat: string, after = "") =>
      (await events()).some(
        (e) => e.kind === "ended" && e.beat === beat && e.at > after,
      );
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${port}/s/edit`);
      const drawing = () =>
        page.$$eval("svg.stage path", (els) =>
          els.map((el) => el.getAttribute("d")).join(" "),
        );
      const chapters = async () => {
        await page.click('.transport button[aria-label="Chapters"]');
        const items = await page.$$eval(".vm-menu [role=menuitem]", (els) =>
          els.map((e) => e.textContent ?? ""),
        );
        await page.keyboard.press("Escape");
        await page.waitForSelector(".vm-menu", { state: "detached" });
        return items;
      };
      const dot = (say: string, x: number) => ({
        script: [
          { say },
          { add: { id: "a", use: "Dot", props: { at: [x, 0], r: 0.4 } } },
        ],
      });
      await client.callTool({
        name: "scene_beat",
        arguments: dot("The first version of this turn.", -4),
      });
      await until("b1 never ended", () => ended("b1"));
      const first = await drawing();
      assert.match((await chapters())[0]!, /The first version/);

      // Claude fixes the turn the user just watched: the window, at
      // rest at its end, shows the new version's end in place of the
      // old, and stays there. The user never loses their place.
      const replaced = await client.callTool({
        name: "scene_beat",
        arguments: { replace: "b1", ...dot("The fixed version.", 4) },
      });
      assert.equal(
        replaced.isError ?? false,
        false,
        JSON.stringify(replaced.content),
      );
      await page.waitForFunction(
        (before) =>
          [...document.querySelectorAll("svg.stage path")]
            .map((el) => el.getAttribute("d"))
            .join(" ") !== before,
        first,
        { timeout: STATE_MS },
      );
      const fixed = await drawing();
      assert.notEqual(fixed, first, "the dot moved");
      const items = await chapters();
      assert.equal(items.length, 1);
      assert.match(items[0]!, /The fixed version/);

      // A second turn, then taken back: the window drops it and shows
      // the end of the turn before.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "A second dot." },
            { add: { id: "b", use: "Dot", props: { at: [0, 2] } } },
          ],
        },
      });
      await until(
        "b2 never played",
        async () => (await plays("b2")).length > 0,
      );
      // The view says what it plays in order, so a replay of b1 after
      // its fix would have come before b2's play: none did.
      assert.equal((await plays("b1")).length, 1, "b1 did not play again");
      const removed = await client.callTool({
        name: "scene_beat",
        arguments: { remove: "b2" },
      });
      assert.equal(
        removed.isError ?? false,
        false,
        JSON.stringify(removed.content),
      );
      await page.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') ===
          null,
      );
      assert.equal((await chapters()).length, 1);
      assert.equal(
        await eventually(drawing, (now) => now === fixed),
        fixed,
        "back at the end of b1",
      );

      // An opening put in front, and a turn moved: the window takes the
      // story's order whole, and undo puts it back.
      const opened = await client.callTool({
        name: "scene_beat",
        arguments: {
          beats: [
            {
              id: "opening",
              before: "b1",
              script: [{ say: "Before anything, an opening." }],
            },
            {
              id: "closing",
              script: [{ say: "And a closing word." }],
            },
          ],
        },
      });
      assert.equal(
        opened.isError ?? false,
        false,
        JSON.stringify(opened.content),
      );
      await until("the window never took the new order", async () => {
        const items = await chapters();
        return (
          items.length === 3 &&
          /Before anything/.test(items[0]!) &&
          /The fixed version/.test(items[1]!) &&
          /closing word/.test(items[2]!)
        );
      });
      const moved = await client.callTool({
        name: "scene_beat",
        arguments: { move: "closing", before: "opening" },
      });
      assert.equal(
        moved.isError ?? false,
        false,
        JSON.stringify(moved.content),
      );
      await until("the window never took the move", async () => {
        const items = await chapters();
        return items.length === 3 && /closing word/.test(items[0]!);
      });
      const undone = await client.callTool({
        name: "scene_beat",
        arguments: { undo: true },
      });
      assert.equal(
        undone.isError ?? false,
        false,
        JSON.stringify(undone.content),
      );
      await until("the window never took the undo", async () => {
        const items = await chapters();
        return items.length === 3 && /Before anything/.test(items[0]!);
      });
      assert.deepEqual(errors, []);
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "edit.png"),
      });
    } finally {
      await browser.close();
      await stop(client);
    }
  });

  // A window reads the story and opens its live connection together.
  // A turn committed after the read and before the connection opened
  // reached it by neither, since the server tells only the viewers it
  // has: the window showed nothing, and logged nothing (#210). Here each
  // step is held until the one before it is done.
  void test("a turn committed between a window's read of the story and its connection opening plays", async () => {
    const live = await liveSession("between");
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) =>
      log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
    try {
      const page = await browser.newPage();
      await page.addInitScript(watchSocket);
      const read = Promise.withResolvers<void>();
      const answer = Promise.withResolvers<void>();
      const committed = Promise.withResolvers<void>();
      let first = true;
      await page.route(/\/api\/sessions\/between$/, async (route) => {
        if (!first) {
          await route.continue();
          return;
        }
        first = false;
        // The server reads the story now, and the page hears it later.
        const response = await route.fetch();
        read.resolve();
        await answer.promise;
        await route.fulfill({ response });
      });
      await page.routeWebSocket(/\/live$/, async (ws) => {
        await committed.promise;
        ws.connectToServer();
      });
      await page.goto(live.url);
      await read.promise;
      await live.beat({
        script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      });
      committed.resolve();
      await page.waitForFunction(
        () => (window as unknown as Watched).opened > 0,
        null,
        { timeout: STATE_MS },
      );
      answer.resolve();
      const log = await live.until("b1 never ended", (l) =>
        plays(l).includes("ended b1"),
      );
      assert.deepEqual(plays(log), ["play b1", "ended b1"]);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  // A beat that brings in a drawing waits for its code, and what is on
  // screen stays meanwhile (#244): here the server's answer is held.
  void test("a beat committed with a new drawing keeps the last picture until its code has come, then draws it whole", async () => {
    const live = await liveSession("drawing");
    const browser = await borrow("autoplay");
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const asked = Promise.withResolvers<void>();
      const answer = Promise.withResolvers<void>();
      await page.route(/\/viewer\/lib\/drawingannelid-/, async (route) => {
        asked.resolve();
        await answer.promise;
        await route.continue();
      });
      await page.goto(live.url);
      await live.beat({
        script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      });
      const paths = () => page.locator("svg.stage path").count();
      await live.until("b1 never ended", (l) =>
        l.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      const before = await paths();
      assert.ok(before >= 1, "the dot is drawn");
      await live.beat({
        script: [
          { add: { id: "worm", use: "Annelid", place: { at: "bottom" } } },
          { say: "And a worm." },
        ],
      });
      await asked.promise;
      await settled(page);
      assert.equal(await paths(), before, "the last picture stays");
      answer.resolve();
      await page.waitForFunction(
        (n) => document.querySelectorAll("svg.stage path").length > n,
        before,
        { timeout: STATE_MS },
      );
      assert.equal(await page.locator(".status").count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  // Catching up, a window reads the story while its socket brings what
  // happens meanwhile. The server may read the story before a turn and
  // send the turn before the page has the story: applied as it came,
  // the turn was then taken away by the older story (#210).
  void test("a turn heard while a window catches up stays, not taken away by the older story it reads", async () => {
    const live = await liveSession("caught");
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) =>
      log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
    try {
      const page = await browser.newPage();
      await page.addInitScript(watchSocket);
      const read = Promise.withResolvers<void>();
      const answer = Promise.withResolvers<void>();
      let asked = 0;
      await page.route(/\/api\/sessions\/caught$/, async (route) => {
        asked++;
        const response = await route.fetch();
        if (asked === 1) {
          // Answered once the socket is open, so the window catches up.
          await page.waitForFunction(
            () => (window as unknown as Watched).opened > 0,
            null,
            { timeout: STATE_MS },
          );
        } else if (asked === 2) {
          // The catch-up's read, before the turn, heard after it.
          read.resolve();
          await answer.promise;
        }
        await route.fulfill({ response });
      });
      // What the server sends, passed on to the page one by one.
      let sent = 0;
      let beatSent = 0;
      await page.routeWebSocket(/\/live$/, (ws) => {
        const server = ws.connectToServer();
        server.onMessage((m) => {
          ws.send(m);
          sent++;
          if (beatSent === 0 && String(m).includes('"type":"beat"')) {
            beatSent = sent;
          }
        });
      });
      await page.goto(live.url);
      await read.promise;
      await live.beat({
        script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      });
      // The turn has reached the page, and the older story has not.
      const by = Date.now() + STATE_MS;
      while (beatSent === 0) {
        assert.ok(Date.now() < by, "the server never sent b1");
        await new Promise((r) => setTimeout(r, 50));
      }
      await page.waitForFunction(
        (n) => (window as unknown as Watched).messages >= n,
        beatSent,
        { timeout: STATE_MS, polling: 50 },
      );
      answer.resolve();
      const log = await live.until("b1 never ended", (l) =>
        plays(l).includes("ended b1"),
      );
      assert.deepEqual(plays(log), ["play b1", "ended b1"]);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  // A turn's word that its voice is on its way is sent before the turn.
  // A socket that reached the server between the two heard the turn and
  // not the word, and the turn played at once, with captions, while its
  // voice came (#210). The server numbers its messages, so the window
  // knows it missed one. Here the test keeps the word from the page.
  void test("a window that missed the word that a turn's voice is on its way waits for the voice all the same", async () => {
    const live = await liveSession("missed", true, PATIENT);
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) => log.filter((e) => e.kind === "play");
    voice.hold();
    try {
      const page = await browser.newPage();
      let kept = false;
      await page.routeWebSocket(/\/live$/, (ws) => {
        const server = ws.connectToServer();
        server.onMessage((m) => {
          if (!kept && /"type":"speaking","lines":\["b1\//.test(String(m))) {
            kept = true;
            return;
          }
          ws.send(m);
        });
      });
      await page.goto(live.url);
      // The window is ready, its socket open.
      const logged = path.join(live.home, "logs", "server.log");
      const by = Date.now() + STATE_MS;
      while (
        !/view missed: ready/.test(
          await fs.readFile(logged, "utf8").catch(() => ""),
        )
      ) {
        assert.ok(Date.now() < by, "the window was never ready");
        await new Promise((r) => setTimeout(r, 100));
      }
      await live.beat({
        script: [
          { say: "A dot, whose word of its voice the window missed." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await untilOnItsWay(page, live.events);
      assert.ok(kept, "the word was kept from the page");
      assert.deepEqual(plays(await live.events()), [], "waiting");
      const released = Date.now();
      voice.release();
      const log = await live.until(
        "b1 never played",
        (l) => plays(l).length > 0,
      );
      const play = plays(log)[0]!;
      assert.equal(play.sound, "on", `voiced: ${play.message ?? ""}`);
      assert.ok(Date.parse(play.at) >= released, "played once its voice came");
    } finally {
      voice.release();
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a page running an older viewer build says nothing while it draws the story, and meeting a turn it can't, reloads once, then says so in its bar", async () => {
    const home = await tempDir("vizmode-e2e-");
    const stamp = fileURLToPath(
      new URL("../../viewer/.build-id", import.meta.url),
    );
    const real = await fs.readFile(stamp, "utf8");
    // A build on disk that no bundle carries: as if the bundles failed to build.
    await fs.writeFile(stamp, "a-newer-build\n");
    const port3 = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        ...PRELOAD,
        cli,
        "serve",
        "--no-open",
        "-s",
        "stale",
        "--port",
        String(port3),
      ],
      env: envOf(home, false),
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await borrow("chromium");
    try {
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "One dot." }, { add: { id: "d", use: "Dot" } }],
        },
      });
      const page = await browser.newPage();
      let loads = 0;
      // Count navigations, not loads: the reload can come before the first
      // page has finished loading.
      page.on("framenavigated", (f) => {
        if (f === page.mainFrame()) {
          loads++;
        }
      });
      await page.goto(`http://127.0.0.1:${port3}/s/stale`);
      // A story of what this page knows plays as it would on any build.
      await page.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length > 0,
        null,
        { timeout: STATE_MS },
      );
      // A reload is decided as a turn loads, before it is drawn, and
      // marked in sessionStorage before the page goes: drawn, unmarked,
      // the page stays.
      assert.equal(
        await page.evaluate(() =>
          sessionStorage.getItem("vizmode-reloaded-for"),
        ),
        null,
        "no reload for a build difference alone",
      );
      assert.equal(loads, 1, "no reload for a build difference alone");
      assert.equal(await page.locator(".bar-notice").count(), 0);

      // The same story, as a newer build committed it: a component and a
      // prop this page does not know. Served from disk, as any session is.
      const dir = path.join(home, "sessions");
      const record = JSON.parse(
        await fs.readFile(path.join(dir, "stale", "session.json"), "utf8"),
      ) as { id: string; beats: Record<string, unknown>[] };
      const b1 = record.beats[0]!;
      record.id = "stale-newer";
      record.beats[0] = {
        ...b1,
        beat: {
          script: [
            { say: "One dot." },
            { add: { id: "d", use: "Dot", props: { glow: 0.5 } } },
            { add: { id: "h", use: "Hologram" } },
          ],
        },
        standardProps: { Dot: ["glow"], Hologram: [] },
      };
      await fs.mkdir(path.join(dir, "stale-newer"));
      await fs.writeFile(
        path.join(dir, "stale-newer", "session.json"),
        JSON.stringify(record),
      );
      await page.goto(`http://127.0.0.1:${port3}/s/stale-newer`);
      await page.waitForFunction(
        () =>
          document
            .querySelector(".bar .bar-notice")
            ?.textContent?.includes("This window is from an older VizMode") ===
          true,
        null,
        { timeout: STATE_MS },
      );
      assert.equal(loads, 3, "reloaded once for the newer build, and no more");
      // The dot it knows is drawn as the turn plays.
      await page.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length > 0,
        null,
        { timeout: STATE_MS },
      );
    } finally {
      await fs.writeFile(stamp, real);
      await browser.close();
      await stop(client);
    }
  });

  void test("a turn that arrives while the window waits for sound plays after the one waiting", async () => {
    const live = await liveSession("waiting");
    const browser = await borrow("chromium");
    const plays = (log: LoggedEvent[]) =>
      log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
    try {
      const page = await browser.newPage();
      await page.addInitScript(autoplayPolicy);
      await page.goto(live.url);
      await live.beat({
        script: [
          { say: "A dot, and a sentence to say while it shows." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      // The window waits at the first turn's start for the click.
      await page.waitForSelector(".start", { timeout: STATE_MS });
      const length = () =>
        page.evaluate(() =>
          Number(
            document
              .querySelector(".scrubber [role=slider]")
              ?.getAttribute("aria-valuemax"),
          ),
        );
      const one = await length();
      await live.beat({
        script: [
          { say: "A second dot, beside the first one." },
          { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
        ],
      });
      // The window has the second turn before anyone clicks.
      await page.waitForFunction(
        (before) =>
          Number(
            document
              .querySelector(".scrubber [role=slider]")
              ?.getAttribute("aria-valuemax"),
          ) > before,
        one,
        { timeout: STATE_MS },
      );
      // The overlay's own Play: the first turn, then the one that came
      // while it waited, not the first alone.
      await page.click(".start");
      const log = await live.until("the second turn never ended", (l) =>
        plays(l).includes("ended b2"),
      );
      assert.deepEqual(plays(log), [
        "play b1",
        "ended b1",
        "play b2",
        "ended b2",
      ]);
      // At the end of what has come, which may still grow: Replay, at once.
      await page.waitForSelector(
        '.transport button[aria-label="Replay (space)"]',
        { timeout: 3000 },
      );
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  // The player waits on the server's word of each line's voice, never a
  // clock: a voice on its way however long it takes, and no voice
  // coming at all (failed, held back, or the connection lost) not at all.
  //
  // In these the voice is held until the test lets it go (fake-voice.ts),
  // and the server never gives it up (PATIENT): what ends a wait is the
  // thing under test, and each assertion is of what came before what.
  // Only a wait whose length is the point is timed.
  void test("a beat whose voice takes longer than 6 s waits for it, and plays voiced", async () => {
    const live = await liveSession("slow-voice", true, PATIENT);
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) => log.filter((e) => e.kind === "play");
    voice.hold();
    try {
      const page = await browser.newPage();
      // The page's clock is the test's to move: the waits below are
      // the player's timers run forward, not time slept out.
      await page.clock.install();
      await page.goto(live.url);
      await live.beat({
        script: [
          { say: "A dot, whose voice is slow to come." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await untilOnItsWay(page, live.events);
      // Past the 4 s the player once gave up after, and past 9: waiting.
      await page.clock.fastForward(9500);
      assert.deepEqual(plays(await live.events()), [], "still waiting");
      assert.equal(await statusOf(page), ON_ITS_WAY);
      const released = Date.now();
      voice.release();
      const log = await live.until(
        "b1 never played",
        (l) => plays(l).length > 0,
      );
      const play = plays(log)[0]!;
      assert.equal(play.sound, "on", `voiced: ${play.message ?? ""}`);
      assert.ok(Date.parse(play.at) >= released, "played once its voice came");
    } finally {
      voice.release();
      await browser.close();
      await stop(live.client);
    }
  });

  void test("Play pressed while a voice is on its way plays at once with captions, and the voice plays on replay", async () => {
    const live = await liveSession("play-now", true, PATIENT);
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) => log.filter((e) => e.kind === "play");
    voice.hold();
    try {
      const page = await browser.newPage();
      await page.goto(live.url);
      await live.beat({
        script: [
          { say: "A dot, whose voice the viewer won't wait for." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await untilOnItsWay(page, live.events);
      // Nothing plays while it waits, so the button says Play.
      const button = page.locator(".transport button[aria-label$='(space)']");
      assert.match((await button.getAttribute("aria-label")) ?? "", /^Play/);
      assert.deepEqual(plays(await live.events()), [], "waiting");
      const pressed = Date.now();
      await press(page, ".transport button[aria-label^='Play']");
      // Pause, as it plays: on the press, since the voice is held.
      await page.waitForSelector(".transport button[aria-label^='Pause']", {
        timeout: STATE_MS,
      });
      const log = await live.until(
        "b1 never played",
        (l) => plays(l).length > 0,
      );
      const first = plays(log)[0]!;
      assert.equal(first.sound, "off", "with captions");
      assert.ok(Date.parse(first.at) >= pressed, "played on the press");
      assert.notEqual(await statusOf(page), ON_ITS_WAY, "no longer on its way");
      // The voice lands, and the page fetches it; the turn plays on to
      // its end with captions, then a replay plays it voiced.
      voice.release();
      await live.until("b1 never ended", (l) =>
        l.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      await page.waitForFunction(
        () =>
          performance
            .getEntriesByType("resource")
            .some((e) => e.name.includes("/assets/audio/")),
        null,
        { timeout: STATE_MS },
      );
      await press(page, '.transport button[aria-label="Replay (space)"]');
      const again = await live.until(
        "b1 never replayed",
        (l) => plays(l).length > 1,
      );
      assert.equal(plays(again)[1]!.sound, "on", "voiced on replay");
    } finally {
      voice.release();
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a beat whose voice is not coming plays with captions at once", async () => {
    const live = await liveSession("refused-voice", true, PATIENT);
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) => log.filter((e) => e.kind === "play");
    // The voice takes longer than the 4 s the player once gave up after,
    // then refuses: the server says the line failed when it does, and
    // the player plays it then, not before and not later. Nothing else
    // can end the wait: the server gives the voice up only after ten
    // minutes, longer than any wait here lasts.
    voice.hold();
    voice.refusing = true;
    try {
      const page = await browser.newPage();
      // The page's clock is the test's to move: the waits below are
      // the player's timers run forward, not time slept out.
      await page.clock.install();
      await page.goto(live.url);
      await live.beat({
        script: [
          { say: "A dot, whose voice never comes." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await untilOnItsWay(page, live.events);
      await page.clock.fastForward(6000);
      assert.deepEqual(plays(await live.events()), [], "still waiting");
      const refused = Date.now();
      voice.release();
      const log = await live.until(
        "b1 never played",
        (l) => plays(l).length > 0,
      );
      const play = plays(log)[0]!;
      assert.equal(play.sound, "off", "captions");
      assert.ok(Date.parse(play.at) >= refused, "on the server's word");
    } finally {
      voice.release();
      voice.refusing = false;
      await browser.close();
      await stop(live.client);
    }
    // With no voice at all, nothing is on its way: it plays at once,
    // never saying it waits.
    const silent = await liveSession("no-voice");
    const quiet = await borrow("autoplay");
    try {
      const page = await quiet.newPage();
      await page.addInitScript(() => {
        const seen: string[] = [];
        (window as unknown as { statuses: string[] }).statuses = seen;
        new MutationObserver(() => {
          const now = document.querySelector(".status")?.textContent ?? "";
          if (now !== "" && seen.at(-1) !== now) {
            seen.push(now);
          }
        }).observe(document, {
          subtree: true,
          childList: true,
          characterData: true,
        });
      });
      await page.goto(silent.url);
      await silent.beat({
        script: [
          { say: "A dot, in captions." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await silent.until("b1 never played", (l) => plays(l).length > 0);
      const statuses = await page.evaluate(
        () => (window as unknown as { statuses: string[] }).statuses,
      );
      assert.ok(!statuses.includes(ON_ITS_WAY), statuses.join(", "));
    } finally {
      await quiet.close();
      await stop(silent.client);
    }
  });

  void test("a voice that stalls has failed, and its beat plays with captions", async () => {
    // A request that hangs would hold its line on its way forever: the
    // server gives it up once nothing has arrived for the stall
    // deadline, 1.5 s here (VIZMODE_TTS_STALL_MS) where it is 20 s.
    for (const how of ["silent", "headers"] as const) {
      const live = await liveSession(`stalled-${how}`, true, {
        VIZMODE_TTS_STALL_MS: "1500",
      });
      const browser = await borrow("autoplay");
      const plays = (log: LoggedEvent[]) =>
        log.filter((e) => e.kind === "play");
      voice.stalling = how;
      try {
        const page = await browser.newPage();
        await page.goto(live.url);
        const committed = Date.now();
        await live.beat({
          script: [
            { say: `A dot, whose voice stalls (${how}).` },
            { add: { id: "d", use: "Dot" } },
          ],
        });
        const log = await live.until(
          `b1 never played (${how})`,
          (l) => plays(l).length > 0,
        );
        const play = plays(log)[0]!;
        assert.equal(play.sound, "off", `captions (${how})`);
        const after = Date.parse(play.at) - committed;
        assert.ok(after >= 1500, `once the voice was given up (${after} ms)`);
      } finally {
        voice.stalling = false;
        await browser.close();
        await stop(live.client);
      }
    }
  });

  void test("a lost connection doesn't hold a beat waiting for its voice", async () => {
    const live = await liveSession("lost-voice", true, PATIENT);
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) => log.filter((e) => e.kind === "play");
    // Held, and never given up by the server: only the lost connection
    // can end the wait.
    voice.hold();
    try {
      const page = await browser.newPage();
      // The page's clock is the test's to move: the wait below is the
      // player's timers run forward, not time slept out.
      await page.clock.install();
      // The page's live socket, which the test closes from the server's
      // side as a network drop would.
      const sockets: { close(): Promise<void> }[] = [];
      await page.routeWebSocket(/\/live$/, (ws) => {
        const server = ws.connectToServer();
        sockets.push({ close: () => server.close() });
      });
      await page.goto(live.url);
      await live.beat({
        script: [
          { say: "A dot, whose voice is held." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await untilOnItsWay(page, live.events);
      await page.clock.fastForward(1000);
      assert.deepEqual(plays(await live.events()), [], "waiting");
      const lostAt = Date.now();
      for (const s of sockets.splice(0)) {
        await s.close();
      }
      // It plays with captions once the connection is lost, the voice
      // still held; its play reaches the server once the socket is back.
      const log = await live.until(
        "b1 never played",
        (l) => plays(l).length > 0,
      );
      const play = plays(log)[0]!;
      assert.equal(play.sound, "off", "captions");
      assert.ok(Date.parse(play.at) >= lostAt, "on losing it");
    } finally {
      voice.release();
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a window left at the end holds the next turn for Play, which plays it rather than starting over", async () => {
    const live = await liveSession("held");
    // A window whose sound the browser lets start, as Chrome does for a
    // site the user has played sound on before.
    const browser = await borrow("autoplay");
    const plays = (log: LoggedEvent[]) =>
      log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
    try {
      const page = await browser.newPage();
      // The page's clock is the test's to move: the wait below is the
      // player's timers run forward, not time slept out.
      await page.clock.install();
      await page.goto(live.url);
      await live.beat({
        script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      });
      await live.until("b1 never ended", (l) => plays(l).includes("ended b1"));
      // At the end of what has come, which may still grow: Replay, at once.
      await page.waitForSelector(
        '.transport button[aria-label="Replay (space)"]',
        { timeout: 3000 },
      );
      // The user switches to another tab, and back.
      await page.evaluate(() => {
        for (const state of ["hidden", "visible"]) {
          Object.defineProperty(document, "visibilityState", {
            configurable: true,
            get: () => state,
          });
          document.dispatchEvent(new Event("visibilitychange"));
        }
      });
      await live.beat({
        script: [
          { say: "A second dot." },
          { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
        ],
      });
      await page.waitForSelector(".start", { timeout: STATE_MS });
      // The turn that came turns Replay back into Play.
      await page.waitForSelector(
        '.transport button[aria-label="Play (space)"]',
        { timeout: 3000 },
      );
      await page.clock.fastForward(1000);
      assert.ok(!plays(await live.events()).includes("play b2"), "b2 waits");
      await page.click('.transport button[aria-label="Play (space)"]');
      const log = await live.until("b2 never ended", (l) =>
        plays(l).includes("ended b2"),
      );
      // b2, and not b1 again.
      assert.deepEqual(plays(log), [
        "play b1",
        "ended b1",
        "play b2",
        "ended b2",
      ]);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("the Play overlay goes whenever sound is unlocked, not only by its own button", async () => {
    const home = await tempDir("vizmode-e2e-");
    const port = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        ...PRELOAD,
        cli,
        "serve",
        "--no-open",
        "-s",
        "overlay",
        "--port",
        String(port),
      ],
      env: envOf(home, false),
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await borrow("chromium");
    try {
      const page = await browser.newPage();
      await page.addInitScript(autoplayPolicy);
      await page.goto(`http://127.0.0.1:${port}/s/overlay`);
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            {
              say: "A dot, and a long sentence so the turn is still playing when we look.",
            },
            { add: { id: "d", use: "Dot" } },
          ],
        },
      });
      await page.waitForSelector(".start", { timeout: STATE_MS });
      // While it waits for sound, the turn rests at its start, ready.
      await page.waitForSelector('.transport button[aria-label^="Play"]');
      // The bar's play button, not the overlay's: sound unlocks, so the
      // overlay must go and the turn play.
      await page.click('.transport button[aria-label^="Play"]');
      await page.waitForSelector(".start", {
        state: "detached",
        timeout: STATE_MS,
      });
      await page.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: STATE_MS,
      });
      // And the overlay's own button: one click must unlock sound and
      // play the turn, not leave it resting at its start.
      const fresh = await browser.newPage();
      await fresh.addInitScript(autoplayPolicy);
      await fresh.goto(`http://127.0.0.1:${port}/s/overlay`);
      await fresh.waitForSelector(".transport");
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "A second dot, with a sentence long enough to watch." },
            { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
          ],
        },
      });
      await fresh.click(".start", { timeout: STATE_MS });
      await fresh.waitForSelector(".start", {
        state: "detached",
        timeout: STATE_MS,
      });
      await fresh.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: STATE_MS,
      });
      // A click on the scene with the chapters open closes the menu and
      // nothing else: the turn plays on.
      await fresh.click('.transport button[aria-label="Chapters"]');
      // Radix listens for an outside click from a timer it sets as the
      // menu opens, so the click that opened it cannot close it. Input
      // goes before timers, so wait out that timer as a person would.
      await fresh.waitForSelector(".vm-menu");
      await fresh.evaluate(() => new Promise((r) => setTimeout(r, 0)));
      await fresh.mouse.click(200, 200);
      await fresh.waitForSelector(".vm-menu", { state: "detached" });
      // The click is handled as it lands; a pause would show by the
      // frames after.
      await settled(fresh);
      assert.ok(
        await fresh.$('.transport button[aria-label^="Pause"]'),
        "still playing after the click that closed the menu",
      );
    } finally {
      await browser.close();
      await stop(client);
    }
  });

  void test("a click on the bar plays with sound, and a play no click allowed asks for one", async () => {
    const live = await liveSession("prompt", true);
    const browser = await borrow("chromium");
    const plays = (log: LoggedEvent[], beat: string) =>
      log.filter((e) => e.kind === "play" && e.beat === beat);
    // Played before its voice is made, a turn plays without it; the
    // play is wanted once the voice is on disk, and once the page has
    // heard so: it fetches a line's audio as its word of it arrives, which
    // a busy machine delivers later. The speech service has taken over
    // 30 s to answer while other sessions used it.
    const voiced = async (page: Page, beat: string) => {
      const file = path.join(live.home, "sessions", "prompt", "session.json");
      const deadline = Date.now() + STATE_MS;
      let audio: string[];
      while (true) {
        const s = JSON.parse(await fs.readFile(file, "utf8")) as {
          beats: { id: string; lines: { audio?: string }[] }[];
        };
        const lines = s.beats.find((b) => b.id === beat)?.lines ?? [];
        if (lines.length > 0 && lines.every((l) => l.audio !== undefined)) {
          audio = lines.map((l) => l.audio!);
          break;
        }
        assert.ok(Date.now() < deadline, `${beat} was never voiced`);
        await new Promise((r) => setTimeout(r, 200));
      }
      await page.waitForFunction(
        (keys) => {
          const fetched = performance
            .getEntriesByType("resource")
            .map((e) => e.name);
          return keys.every((k) => fetched.some((name) => name.includes(k)));
        },
        audio,
        { timeout: STATE_MS, polling: 100 },
      );
    };
    try {
      // The bar's play button clicked while the overlay asks for sound:
      // the browser starts sound a moment after the click, and Claude
      // must hear that the turn sounded, not that it waited for a click.
      const page = await browser.newPage();
      await page.addInitScript(autoplayPolicy);
      await page.goto(live.url);
      await live.beat({
        script: [
          { say: "A dot, and a sentence long enough to hear it play." },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      await page.waitForSelector(".start", { timeout: STATE_MS });
      await voiced(page, "b1");
      await page.click('.transport button[aria-label^="Play"]');
      const heard = await live.until(
        "b1 never played",
        (log) => plays(log, "b1").length > 0,
      );
      assert.equal(
        plays(heard, "b1")[0]!.sound,
        "on",
        JSON.stringify(plays(heard, "b1")),
      );
      await page.close();

      // A play the browser takes for no gesture, as a script's click on
      // the button: sound cannot start, so rather than play on unheard
      // the turn pauses and the Play prompt shows.
      const fresh = await browser.newPage();
      await fresh.addInitScript(autoplayPolicy);
      await fresh.goto(live.url);
      await live.beat({
        script: [
          { say: "A second dot, with a sentence as long as the first." },
          { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
        ],
      });
      await fresh.waitForSelector(".start", { timeout: STATE_MS });
      await voiced(fresh, "b2");
      await fresh.$eval('.transport button[aria-label^="Play"]', (b) =>
        (b as HTMLElement).click(),
      );
      const silent = await live.until(
        "b2 never played",
        (log) => plays(log, "b2").length > 0,
      );
      assert.equal(plays(silent, "b2")[0]!.sound, "off");
      await fresh.waitForSelector(".start", { timeout: STATE_MS });
      await fresh.waitForSelector('.transport button[aria-label^="Play"]', {
        timeout: STATE_MS,
      });
      // The prompt's own button, a real click, plays it with sound.
      await fresh.click(".start");
      const after = await live.until("b2 never played with sound", (log) =>
        plays(log, "b2").some((e) => e.sound === "on"),
      );
      assert.ok(plays(after, "b2").length >= 2);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  // With no speech service (VIZMODE_TTS off) a story has no voice, and
  // its captions stay on whatever the stored choice: so this test holds
  // the sound setting across a reload and between windows, and that the
  // captions button says why it is held. Remembering captions off, with
  // a voice, is export.e2e.ts's two-frame test.
  void test("sound stays as the user left it across a reload, and captions held on say why", async () => {
    const home = await tempDir("vizmode-e2e-");
    const port = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        ...PRELOAD,
        cli,
        "serve",
        "--no-open",
        "-s",
        "prefs",
        "--port",
        String(port),
      ],
      env: envOf(home, false),
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await borrow("chromium");
    try {
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
        },
      });
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${port}/s/prefs`);
      // No voice on this computer: captions are held on, and the
      // captions popover says why.
      await page.waitForSelector(
        '.transport .captions-button[data-captions="on"]',
        { timeout: STATE_MS },
      );
      await page.click(".transport .captions-button");
      const held = page.getByRole("dialog", { name: /^Captions/ });
      const captions = held.getByRole("switch", { name: /^Captions/ });
      await captions.waitFor({ timeout: STATE_MS });
      assert.equal(await captions.getAttribute("aria-checked"), "true");
      assert.equal(await captions.isDisabled(), true);
      await held
        .getByText("Narration is off on this computer.")
        .waitFor({ timeout: STATE_MS });
      await page.keyboard.press("Escape");
      await held.waitFor({ state: "detached" });
      await page.click(
        '.transport button[aria-label="Mute"][aria-pressed="false"]',
      );
      await page.reload();
      await page.waitForSelector(
        '.transport button[aria-label="Mute"][aria-pressed="true"]',
        {
          timeout: STATE_MS,
        },
      );
      // Another window, in a browser context with storage of its own,
      // takes the setting from the server and follows a change in the
      // first, as the views in a conversation do.
      const elsewhere = await browser.newContext();
      const other = await elsewhere.newPage();
      await other.goto(`http://127.0.0.1:${port}/s/prefs`);
      await other.waitForSelector(
        '.transport button[aria-label="Mute"][aria-pressed="true"]',
        {
          timeout: STATE_MS,
        },
      );
      await page.click(
        '.transport button[aria-label="Mute"][aria-pressed="true"]',
      );
      await other.waitForSelector(
        '.transport button[aria-label="Mute"][aria-pressed="false"]',
        {
          timeout: STATE_MS,
        },
      );
    } finally {
      await browser.close();
      await stop(client);
    }
  });

  void test("one timeline spans the story: it snaps to turns, steps by them, and plays on", async () => {
    const live = await liveSession("scrub");
    const browser = await borrow("autoplay");
    try {
      const dot = (say: string, x: number, scene?: string) => ({
        ...(scene === undefined
          ? {}
          : { scene: { name: scene, transition: "cut" } }),
        script: [
          { say },
          { add: { id: `d${x + 5}`, use: "Dot", props: { at: [x, 0] } } },
        ],
      });
      await live.beat(dot("A first dot, on the left of the frame.", -3));
      await live.beat(dot("A second dot, on the right side of it.", 3));
      await live.beat(dot("A new scene opens with one dot.", 0, "two"));
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(live.url);
      // The window plays the turns no one has heard, from the first,
      // then rests at the end, where more may come: Replay, at once.
      await live.until("b3 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b3"),
      );
      await page.waitForSelector(
        '.transport button[aria-label="Replay (space)"]',
        { timeout: 3000 },
      );

      // A tick between each pair of turns, the scene's the stronger.
      const ticks = await page.$$eval(".scrubber .tick", (els) =>
        els.map((e) => ({
          at: parseFloat((e as HTMLElement).style.left) / 100,
          scene: e.classList.contains("scene"),
        })),
      );
      assert.deepEqual(
        ticks.map((t) => t.scene),
        [false, true],
      );
      const thumb = page.locator(".slider-thumb");
      const total = Number(await thumb.getAttribute("aria-valuemax"));
      const value = async () =>
        Number(await thumb.getAttribute("aria-valuenow"));
      const text = async () =>
        (await thumb.getAttribute("aria-valuetext")) ?? "";
      /** The scrubber's value once it is within `within` of `target`. */
      const near = (target: number, within: number) =>
        eventually(value, (v) => Math.abs(v - target) < within);
      assert.equal(await value(), total, "at rest at the story's end");
      assert.match(await text(), /turn 3 of 3$/);
      const [b2, b3] = ticks.map((t) => t.at * total) as [number, number];

      // A drag near a turn's start lands on it; away from one, or with
      // Shift held, it goes where the pointer is.
      const box = (await page.locator(".scrubber").boundingBox())!;
      const x = (t: number) => box.x + (box.width * t) / total;
      const y = box.y + box.height / 2;
      const perPixel = total / box.width;
      await page.mouse.move(x(total * 0.02), y);
      await page.mouse.down();
      await page.mouse.move(x(b2) + 5, y, { steps: 4 });
      assert.ok(Math.abs((await near(b2, 0.02)) - b2) < 0.02, "snapped to b2");
      await page.mouse.move(x(b2) + 40, y, { steps: 2 });
      const away = await near(b2 + 40 * perPixel, 3 * perPixel);
      assert.ok(
        Math.abs(away - (b2 + 40 * perPixel)) < 3 * perPixel,
        `away from a boundary it does not snap (${away})`,
      );
      await page.keyboard.down("Shift");
      await page.mouse.move(x(b2) + 5, y, { steps: 2 });
      const free = await near(b2 + 5 * perPixel, 2 * perPixel);
      assert.ok(
        Math.abs(free - (b2 + 5 * perPixel)) < 2 * perPixel,
        `with Shift it scrubs freely (${free})`,
      );
      await page.keyboard.up("Shift");
      await page.mouse.up();
      assert.match(await text(), /turn 2 of 3$/);
      await live.until("the scrub to b2 was never reported", (log) =>
        log.some((e) => e.kind === "seek" && e.beat === "b2"),
      );

      // The keys step by turns, and with Shift by a second.
      await thumb.focus();
      await page.keyboard.press("ArrowRight");
      assert.ok(
        Math.abs((await near(b3, 0.02)) - b3) < 0.02,
        "on to b3's start",
      );
      assert.match(await text(), /turn 3 of 3$/);
      await page.keyboard.press("ArrowLeft");
      assert.ok(
        Math.abs((await near(b2, 0.02)) - b2) < 0.02,
        "back to b2's start",
      );
      await page.keyboard.press("Shift+ArrowRight");
      assert.ok(
        Math.abs((await near(b2 + 1, 0.05)) - (b2 + 1)) < 0.05,
        "a second on",
      );

      // Play goes on from there through the rest of the story.
      const pressed = new Date().toISOString();
      await page.click('.transport button[aria-label^="Play"]');
      const log = await live.until("b3 never played after b2", (l) =>
        l.some((e) => e.kind === "play" && e.beat === "b3" && e.at > pressed),
      );
      assert.deepEqual(
        log
          .filter(
            (e) => e.at > pressed && (e.kind === "play" || e.kind === "ended"),
          )
          .map((e) => `${e.kind} ${e.beat}`)
          .slice(0, 3),
        ["play b2", "ended b2", "play b3"],
      );
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? live.home, "scrub.png"),
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a line that rests leaves a quiet before the next, its caption up, and a slider held holds the story until let go (#219)", async () => {
    // Voiced in Chromium, captions only in WebKit: a rest and a hold
    // behave the same either way.
    const engines: {
      name: string;
      kind: Kind;
      speech: boolean;
      optional: boolean;
    }[] = [
      {
        name: "rest-chromium",
        kind: "autoplay",
        speech: true,
        optional: false,
      },
      { name: "rest-webkit", kind: "webkit", speech: false, optional: true },
    ];
    const first = "Drag the size, and watch the dot grow.";
    const second = "The dot grows with the size, as far as you drag it.";
    const third =
      "And the story goes on from wherever you let go, a while longer.";
    const beat: Beat = {
      params: { k: { value: 1, min: 0, max: 4, label: "size" } },
      script: [
        { say: first, rest: true },
        {
          add: {
            id: "k",
            use: "Slider",
            props: { param: "k" },
            place: { at: "bottom", margin: 1.3 },
          },
          at: "Drag",
        },
        {
          add: {
            id: "c",
            use: "Dot",
            props: { at: [0, 1.5], r: { $: "0.1 * k" }, color: "teal" },
          },
        },
        { say: second },
        { say: third },
      ],
    };
    for (const engine of engines) {
      const browser = await borrow(engine.kind).catch((e: unknown) => {
        if (engine.optional) {
          return null;
        }
        throw e;
      });
      if (browser === null) {
        continue;
      }
      const live = await liveSession(engine.name, engine.speech).catch(
        async (e: unknown) => {
          await browser.close();
          throw e;
        },
      );
      try {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 720 },
        });
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        // Every change of caption and of the playhead, as the page draws
        // them, and every narration source started and stopped.
        await page.addInitScript(() => {
          const w = window as unknown as {
            captions: { at: number; text: string }[];
            heads: { at: number; t: number }[];
            sources: { started: number; stopped: number };
          };
          w.captions = [];
          w.heads = [];
          w.sources = { started: 0, stopped: 0 };
          // oxlint-disable-next-line typescript/unbound-method
          const start = AudioBufferSourceNode.prototype.start;
          AudioBufferSourceNode.prototype.start = function (
            this: AudioBufferSourceNode,
            ...args: Parameters<AudioBufferSourceNode["start"]>
          ) {
            w.sources.started++;
            start.apply(this, args);
          };
          // oxlint-disable-next-line typescript/unbound-method
          const stop = AudioBufferSourceNode.prototype.stop;
          AudioBufferSourceNode.prototype.stop = function (
            this: AudioBufferSourceNode,
            ...args: Parameters<AudioBufferSourceNode["stop"]>
          ) {
            w.sources.stopped++;
            stop.apply(this, args);
          };
          let caption: string | null = null;
          let head: number | null = null;
          const look = () => {
            const at = performance.now();
            const text = document.querySelector(".caption")?.textContent ?? "";
            if (text !== caption) {
              caption = text;
              w.captions.push({ at, text });
            }
            const t = Number(
              document
                .querySelector('[aria-label="Position in the story"]')
                ?.getAttribute("aria-valuenow") ?? Number.NaN,
            );
            if (t !== head && !Number.isNaN(t)) {
              head = t;
              w.heads.push({ at, t });
            }
            requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        });
        await page.goto(live.url);
        await live.beat(beat as unknown as Record<string, unknown>);
        // WebKit keeps sound for a click, and may ask for one.
        await page.waitForSelector(
          '.start, .transport button[aria-label^="Pause"]',
          { timeout: STATE_MS },
        );
        if ((await page.$(".start")) !== null) {
          await press(page, ".start");
        }
        const captions = () =>
          page.evaluate(
            () =>
              (
                window as unknown as {
                  captions: { at: number; text: string }[];
                }
              ).captions,
          );
        const shown = await eventually(captions, (c) =>
          c.some((x) => x.text === second),
        );
        // The first line's caption stays up through its rest, straight
        // into the second's.
        const said = shown.filter((x) => x.text !== "");
        const one = said.findIndex((x) => x.text === first);
        assert.ok(one >= 0, `${engine.name}: ${JSON.stringify(shown)}`);
        assert.equal(said[one + 1]?.text, second, JSON.stringify(shown));
        assert.equal(
          shown[shown.indexOf(said[one + 1]!) - 1]?.text,
          first,
          `${engine.name}: no blank between them: ${JSON.stringify(shown)}`,
        );
        // The second line starts a rest after the first's end, timed by
        // the first's real audio where it has one.
        const record = JSON.parse(
          await fs.readFile(
            path.join(live.home, "sessions", engine.name, "session.json"),
            "utf8",
          ),
        ) as {
          beats: {
            lines: {
              id: string;
              text: string;
              alignment?: Parameters<typeof timingFromAlignment>[1];
            }[];
          }[];
        };
        const lines = record.beats[0]!.lines;
        assert.equal(
          lines.every((l) => l.alignment !== undefined),
          engine.speech,
          `${engine.name}: voiced only where there is a voice`,
        );
        const timed = schedule(
          foldBeat(EMPTY_SCENE, beat),
          new Map(
            lines.flatMap((l) =>
              l.alignment === undefined
                ? []
                : [[l.id, timingFromAlignment(l.text, l.alignment)] as const],
            ),
          ),
        );
        const [l1, l2] = timed.lines;
        assert.ok(l2!.start - l1!.end >= REST - 1e-9);
        const between = (said[one + 1]!.at - said[one]!.at) / 1000;
        const expected = l2!.start - l1!.start;
        // Captions are sampled on the page's frames, which a loaded
        // WebKit paints late, by a quarter second once on GitHub. The
        // lower bound tells a rest kept from a rest lost (REST short),
        // not the paint's precision; the upper is as before.
        assert.ok(
          between > expected - REST / 2 && between < expected + 2,
          `${engine.name}: the second line came ${between.toFixed(2)} s after the first, against ${expected.toFixed(2)} s, a ${REST} s rest included`,
        );

        // A slider held, with the second line playing: the story holds.
        const slider = await page.waitForSelector(
          '.scene-control[role="slider"]',
          { timeout: STATE_MS },
        );
        const heads = () =>
          page.evaluate(
            () =>
              (window as unknown as { heads: { at: number; t: number }[] })
                .heads,
          );
        const sources = () =>
          page.evaluate(
            () =>
              (
                window as unknown as {
                  sources: { started: number; stopped: number };
                }
              ).sources,
          );
        const box = (await slider.boundingBox())!;
        const unheld = await sources();
        await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, {
          steps: 4,
        });
        // Taken once the page has drawn since the press, however late it
        // draws. `look` reads each frame before the player draws it, so
        // the first frame after the press still shows the position the
        // story last ran at, and the next the one it was held at.
        const took = await page.evaluate(async () => {
          for (let i = 0; i < 3; i++) {
            await new Promise((r) => requestAnimationFrame(r));
          }
          return performance.now();
        });
        const before = await sources();
        // Held for a second and a half: time is the point here.
        await page.waitForTimeout(1500);
        // Held, the playhead takes one position at most: the one it was
        // held at, should its words be painted later still. A second
        // position would be the story going on.
        const during = (await heads()).filter((h) => h.at > took);
        assert.ok(
          new Set(during.map((h) => h.t)).size <= 1,
          `${engine.name}: the playhead moved while held: ${JSON.stringify(during)}`,
        );
        const now = await captions();
        assert.equal(now.at(-1)?.text, second, "the line on screen stays");
        // It is no pause: the button still offers Pause.
        assert.ok(
          (await page.$('.transport button[aria-label^="Pause"]')) !== null,
          `${engine.name}: still playing while held`,
        );
        assert.notEqual(await slider.getAttribute("aria-valuenow"), "1");
        const letGo = await page.evaluate(() => performance.now());
        await page.mouse.up();
        // Let go, the story goes on from that moment.
        const on = await eventually(heads, (h) => h.some((x) => x.at > letGo));
        const held = (await heads()).filter((h) => h.at <= took + 100).at(-1)!;
        const next = on.find((x) => x.at > letGo)!;
        assert.ok(
          next.t > held.t && next.t < held.t + 1,
          `${engine.name}: on from ${held.t} s, not from elsewhere: ${next.t} s`,
        );
        if (engine.speech) {
          // The voice stopped as the hand took hold, and started again
          // where it was once let go.
          const after = await eventually(
            sources,
            (s) => s.started > before.started,
          );
          assert.ok(
            before.stopped > unheld.stopped,
            `${engine.name}: narration stopped: ${JSON.stringify([unheld, before])}`,
          );
          assert.ok(
            after.started > before.started,
            `${engine.name}: narration went on: ${JSON.stringify(after)}`,
          );
        }
        const log = await live.until(`${engine.name}: b1 never ended`, (l) =>
          l.some((e) => e.kind === "ended" && e.beat === "b1"),
        );
        // Claude heard of no pause.
        assert.deepEqual(
          log
            .filter((e) => ["play", "pause", "ended"].includes(e.kind))
            .map((e) => `${e.kind} ${e.beat}`),
          ["play b1", "ended b1"],
        );
        assert.equal(
          (await captions()).filter((c) => c.text === third).length,
          1,
          "the third line played once",
        );
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
        await stop(live.client);
      }
    }
  });

  void test("a Slider on a param that scrubs the story moves the story to where it holds that value, across scenes", async () => {
    const live = await liveSession("measure");
    const browser = await borrow("autoplay");
    try {
      await live.beat({
        params: {
          since: { value: 0, min: 0, max: 10, label: "since", scrub: true },
        },
        script: [
          { say: "In the first scene the hours run from none up to four." },
          {
            add: [
              {
                id: "dial",
                use: "Slider",
                props: { param: "since", width: 4 },
                place: { center: [0, -2] },
              },
              {
                id: "one",
                use: "Text",
                props: { text: "scene one" },
                place: { center: [0, 2] },
              },
            ],
          },
          {
            animate: "since",
            to: 4,
            at: "hours",
            over: "line",
            ease: "linear",
          },
        ],
      });
      await live.beat({
        scene: { name: "two", transition: "cut", carry: ["dial"] },
        script: [
          { say: "In the second scene they run on from four up to ten." },
          {
            add: {
              id: "two",
              use: "Text",
              props: { text: "scene two" },
              place: { center: [0, 2] },
            },
          },
          { animate: "since", to: 10, at: "run", over: "line", ease: "linear" },
        ],
      });
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(live.url);
      await live.until("b2 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b2"),
      );
      const dial = page.locator(
        '.scene-control[role="slider"][aria-label="since"]',
      );
      const since = async () =>
        Number(await dial.getAttribute("aria-valuenow"));
      const turn = async () =>
        (await page.locator(".slider-thumb").getAttribute("aria-valuetext")) ??
        "";
      const words = async () =>
        page.evaluate(
          () => document.querySelector(".caption")?.textContent ?? "",
        );
      assert.equal(await since(), 10, "at rest at the story's end");

      // Dragged back to 2, the story goes back into the first scene, to
      // the moment the script had it at 2: the slider came along.
      const box = (await dial.boundingBox())!;
      const px = (box.width - 12) / (4 + 2 * 0.13);
      const x = (v: number) => box.x + 6 + 0.13 * px + (v / 10) * 4 * px;
      const y = box.y + 6 + (0.13 + 0.1 + 0.26 * 1.25) * px;
      await page.mouse.move(x(10), y);
      await page.mouse.down();
      await page.mouse.move(x(2), y, { steps: 6 });
      await page.mouse.up();
      const at = await eventually(since, (v) => Math.abs(v - 2) <= 0.1);
      assert.ok(Math.abs(at - 2) <= 0.1, `at ${at}`);
      assert.match(
        await eventually(turn, (t) => /turn 1 of 2$/.test(t)),
        /turn 1 of 2$/,
      );
      assert.match(
        await eventually(words, (w) => /first scene/.test(w)),
        /first scene/,
      );

      await live.until("the move was never reported", (log) =>
        log.some(
          (e) =>
            e.kind === "param" &&
            e.beat === "b1" &&
            (e as { param?: string }).param === "since",
        ),
      );

      // The keys move it too: End is the end of its stretch, in scene two.
      await dial.focus();
      await page.keyboard.press("End");
      assert.equal(await eventually(since, (v) => v === 10), 10);
      assert.match(
        await eventually(turn, (t) => /turn 2 of 2$/.test(t)),
        /turn 2 of 2$/,
      );

      await page.keyboard.press("Home");
      assert.equal(await eventually(since, (v) => v === 0), 0);
      assert.match(
        await eventually(turn, (t) => /turn 1 of 2$/.test(t)),
        /turn 1 of 2$/,
      );
      await page.screenshot({
        path: path.join(
          process.env.VIZMODE_E2E_OUT ?? live.home,
          "measure.png",
        ),
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a pinned turn removed and committed again plays as new", async () => {
    const live = await liveSession("again");
    const browser = await borrow("chromium");
    try {
      const b2 = {
        script: [
          { say: "The second turn, which is taken back and made again." },
          { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
        ],
      };
      await live.beat({
        script: [{ say: "The first turn." }, { add: { id: "a", use: "Dot" } }],
      });
      await live.beat(b2);
      const page = await browser.newPage();
      await page.addInitScript(autoplayPolicy);
      await page.goto(`${live.url}?beat=b2`);
      // Sound needs a click: the view asks, and plays once it has one.
      await page.click(".start", { timeout: STATE_MS });
      await live.until("b2 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b2"),
      );

      const removed = await live.client.callTool({
        name: "scene_beat",
        arguments: { remove: "b2" },
      });
      assert.equal(removed.isError ?? false, false);
      await page.waitForFunction(
        () =>
          document.querySelector(".status")?.textContent ===
          "this turn was removed",
      );
      const again = new Date().toISOString();
      await live.beat(b2);
      // It plays, with no second click: sound is already unlocked.
      await live.until("the new b2 never played", (log) =>
        log.some((e) => e.kind === "play" && e.beat === "b2" && e.at > again),
      );
      await page.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: STATE_MS,
      });
      assert.equal(await page.$(".start"), null);
      await live.until("the new b2 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b2" && e.at > again),
      );
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("in WebKit, sound cut off mid-turn pauses, and a click brings a fresh context", async (t) => {
    const browser = await borrow("webkit").catch(() => null);
    if (browser === null) {
      t.skip("Playwright's WebKit is not installed");
      return;
    }
    const live = await liveSession("webkit", true).catch(async (e: unknown) => {
      await browser.close();
      throw e;
    });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      // Every context the page makes, and the context each source it
      // starts belongs to.
      await page.addInitScript(() => {
        const w = window as unknown as {
          contexts: AudioContext[];
          started: number[];
        };
        w.contexts = [];
        w.started = [];
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          constructor(options?: AudioContextOptions) {
            super(options);
            w.contexts.push(this);
          }
        };
        // Sources come from the context's factory, not a class this can
        // extend, so the prototype is patched; the original is only ever
        // applied to the node it was called on.
        // oxlint-disable-next-line typescript/unbound-method
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (
          this: AudioBufferSourceNode,
          ...args: Parameters<AudioBufferSourceNode["start"]>
        ) {
          w.started.push(w.contexts.indexOf(this.context as AudioContext));
          start.apply(this, args);
        };
      });
      await page.goto(live.url);
      await live.beat({
        script: [
          {
            say: "A dot, and a long sentence about it, so that the turn is still playing when its sound is cut off, and goes on for a while after it comes back.",
          },
          { add: { id: "d", use: "Dot" } },
        ],
      });
      // WebKit, unlike Chrome under automation, keeps sound for a
      // click, and asks for one once the turn is ready to play.
      await page.waitForSelector(
        '.start, .transport button[aria-label^="Pause"]',
        { timeout: STATE_MS },
      );
      if ((await page.$(".start")) !== null) {
        await press(page, ".start");
      }
      await live.until("b1 never played", (log) =>
        log.some((e) => e.kind === "play" && e.beat === "b1"),
      );
      await page.waitForSelector('.transport button[aria-label^="Pause"]');
      // Its narration under way in the first context.
      await page.waitForFunction(
        () => (window as unknown as { started: number[] }).started.length > 0,
        null,
        { timeout: STATE_MS },
      );

      // The output is taken away, as when the machine sleeps.
      await page.evaluate(() =>
        (window as unknown as { contexts: AudioContext[] }).contexts
          .at(-1)!
          .suspend(),
      );
      // Rather than play on in silence, the view pauses and asks for a
      // click.
      await page.waitForSelector(".start", { timeout: STATE_MS });
      await page.waitForSelector('.transport button[aria-label^="Play"]');
      const resumed = new Date().toISOString();
      await press(page, ".start");
      await page.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: STATE_MS,
      });
      const log = await live.until("b1 never played again", (l) =>
        l.some((e) => e.kind === "play" && e.beat === "b1" && e.at > resumed),
      );
      const audio = await page.evaluate(() => {
        const w = window as unknown as {
          contexts: AudioContext[];
          started: number[];
        };
        return {
          states: w.contexts.map((c) => c.state as string),
          started: w.started,
        };
      });
      assert.deepEqual(audio.states, ["closed", "running"], "a fresh context");
      assert.ok(
        audio.started.includes(1),
        `narration scheduled in the fresh context: ${JSON.stringify(audio)}`,
      );
      const play = log.filter((e) => e.kind === "play").at(-1)!;
      assert.equal(play.sound, "on", JSON.stringify(play));
      // The server's log holds the page's account of its audio, which
      // reaches it apart from the play, and may come after it.
      const logged = path.join(live.home, "logs", "server.log");
      const deadline = Date.now() + STATE_MS;
      let report = await fs.readFile(logged, "utf8");
      while (!/a fresh context replaced one/.test(report)) {
        if (Date.now() > deadline) {
          break;
        }
        await page.waitForTimeout(200);
        report = await fs.readFile(logged, "utf8");
      }
      assert.match(report, /view webkit: ready: .*audio /);
      assert.match(
        report,
        /view webkit: audio interrupted: the audio output was suspended/,
      );
      assert.match(report, /view webkit: audio: a fresh context replaced one/);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("sound idle lets the audio device go, and the next turn takes it back with no click", async () => {
    const engines: { name: string; kind: Kind; optional: boolean }[] = [
      { name: "idle-chromium", kind: "chromium", optional: false },
      { name: "idle-webkit", kind: "webkit", optional: true },
    ];
    for (const engine of engines) {
      const browser = await borrow(engine.kind).catch((e: unknown) => {
        if (engine.optional) {
          return null;
        }
        throw e;
      });
      if (browser === null) {
        continue;
      }
      const live = await liveSession(engine.name, true).catch(
        async (e: unknown) => {
          await browser.close();
          throw e;
        },
      );
      const plays = (log: LoggedEvent[], beat: string) =>
        log.filter((e) => e.kind === "play" && e.beat === beat);
      try {
        const page = await browser.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.addInitScript(autoplayPolicy);
        await page.addInitScript(() => {
          const w = window as unknown as { contexts: AudioContext[] };
          w.contexts = [];
          const Base = window.AudioContext;
          window.AudioContext = class extends Base {
            constructor(options?: AudioContextOptions) {
              super(options);
              w.contexts.push(this);
            }
          };
        });
        const states = () =>
          page.evaluate(() =>
            (window as unknown as { contexts: AudioContext[] }).contexts.map(
              (c) => c.state as string,
            ),
          );
        await page.goto(live.url);
        await live.beat({
          script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
        });
        await page.waitForSelector(".start", { timeout: STATE_MS });
        await press(page, ".start");
        await live.until(`${engine.name}: b1 never played with sound`, (log) =>
          plays(log, "b1").some((e) => e.sound === "on"),
        );
        // The turn over, the page lets the device go a few seconds on,
        // as its own suspension: no interruption, no prompt for a click.
        const deadline = Date.now() + STATE_MS;
        while ((await states()).at(-1) !== "suspended") {
          assert.ok(
            Date.now() < deadline,
            `${engine.name}: never suspended: ${JSON.stringify(await states())}`,
          );
          await page.waitForTimeout(250);
        }
        assert.equal(await page.$(".start"), null, "no prompt for a click");
        // The next turn, with no gesture, takes the same context back
        // and is heard. Its line was spoken before, so its voice comes
        // from the cache at once, as the turn starts.
        await live.beat({
          script: [{ say: "A dot." }, { set: "d", props: { at: [2, 0] } }],
        });
        const log = await live.until(`${engine.name}: b2 never played`, (l) =>
          plays(l, "b2").some((e) => e.sound !== undefined),
        );
        assert.deepEqual(
          plays(log, "b2").map((e) => e.sound),
          ["on"],
          JSON.stringify(plays(log, "b2")),
        );
        assert.deepEqual(await states(), ["running"], "the same context");
        const report = await fs.readFile(
          path.join(live.home, "logs", "server.log"),
          "utf8",
        );
        assert.doesNotMatch(report, /audio interrupted/);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
        await stop(live.client);
      }
    }
  });

  void test("played notes start on their words once a click lets sound in", async () => {
    const live = await liveSession("notes");
    const browser = await borrow("chromium");
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(autoplayPolicy);
      // Every source the page starts: when it is due, the context's
      // time then, and the start of its samples, to tell its pitch.
      await page.addInitScript(() => {
        const w = window as unknown as {
          started: {
            when: number;
            now: number;
            rate: number;
            samples: number[];
          }[];
        };
        w.started = [];
        // Over the autoplay policy's context, which this one extends.
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          override createBufferSource(): AudioBufferSourceNode {
            const src = super.createBufferSource();
            const start = src.start.bind(src);
            src.start = (when?: number, offset?: number) => {
              const b = src.buffer;
              w.started.push({
                when: when ?? 0,
                now: this.currentTime,
                rate: b?.sampleRate ?? 0,
                samples: Array.from(
                  b?.getChannelData(0).subarray(0, 8192) ?? [],
                ),
              });
              start(when, offset);
            };
            return src;
          }
        };
      });
      await page.goto(live.url);
      const beat = {
        script: [
          { say: "Listen to the low note, and then to the high one." },
          { play: { notes: ["C4"], wave: "sine" }, at: "low" },
          { play: { notes: ["G5"], wave: "sine" }, at: "high" },
        ],
      };
      await live.beat(beat);
      // Nothing sounds until the page has had a click.
      await page.waitForSelector(".start", { timeout: STATE_MS });
      // Held for the click: the view has decided, and a frame after it
      // nothing has started.
      await settled(page);
      const started = () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                started: {
                  when: number;
                  now: number;
                  rate: number;
                  samples: number[];
                }[];
              }
            ).started,
        );
      assert.deepEqual(await started(), [], "no sound before the click");
      await page.click(".start");
      await live.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      const sources = await started();
      assert.equal(
        sources.length,
        2,
        JSON.stringify(sources.map((s) => s.when)),
      );
      // Due on their words: with no voice, on the estimated timing the
      // page plays by, which the schedule gives here too.
      const folded = foldBeat(EMPTY_SCENE, beat as Beat);
      const [low, high] = notesOf(folded.script, schedule(folded, new Map()));
      const [a, b] = sources as [(typeof sources)[0], (typeof sources)[0]];
      assert.ok(
        Math.abs(a.when - a.now - low!.start) < 0.1,
        `C4 due ${(a.when - a.now).toFixed(3)} s into the turn, planned ${low!.start.toFixed(3)}`,
      );
      assert.ok(
        Math.abs(b.when - a.when - (high!.start - low!.start)) < 0.005,
        `G5 ${(b.when - a.when).toFixed(3)} s after C4, planned ${(high!.start - low!.start).toFixed(3)}`,
      );
      // And each is its note: the synthesizer's samples cross zero at
      // twice its frequency.
      const pitch = (s: (typeof sources)[0]) => {
        let crossings = 0;
        for (let i = 1; i < s.samples.length; i++) {
          if (s.samples[i - 1]! < 0 !== s.samples[i]! < 0) {
            crossings++;
          }
        }
        return (crossings / 2) * (s.rate / s.samples.length);
      };
      assert.ok(Math.abs(pitch(a) - 261.6) < 12, `C4 at ${pitch(a)} Hz`);
      assert.ok(Math.abs(pitch(b) - 784) < 12, `G5 at ${pitch(b)} Hz`);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("clicking a node tops up a param that drains, a Button sets off a moment, and a Slider snaps to its stops", async () => {
    const live = await liveSession("interact");
    const browser = await borrow("autoplay");
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      // Every oscillator the page makes, and the gain it plays through,
      // to hear the note a clicked key plays.
      await page.addInitScript(() => {
        const w = window as unknown as {
          oscs: { osc: OscillatorNode; gain: GainNode | null }[];
        };
        w.oscs = [];
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          override createOscillator(): OscillatorNode {
            const osc = super.createOscillator();
            const entry = { osc, gain: null as GainNode | null };
            w.oscs.push(entry);
            const connect = osc.connect.bind(osc) as (
              d: AudioNode,
            ) => AudioNode;
            osc.connect = ((destination: AudioNode) => {
              entry.gain = destination as GainNode;
              return connect(destination);
            }) as typeof osc.connect;
            return osc;
          }
        };
      });
      const sounding = () =>
        page.evaluate(() =>
          (
            window as unknown as {
              oscs: { osc: OscillatorNode; gain: GainNode | null }[];
            }
          ).oscs
            .filter(({ gain }) => (gain?.gain.value ?? 0) > 0.03)
            .map(({ osc }) => Math.round(osc.frequency.value)),
        );
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(live.url);
      await live.beat({
        params: {
          admiration: {
            value: 0.9,
            min: 0,
            max: 1,
            relax: { to: 0, rate: 0.1 },
            label: "admiration",
          },
          swing: { value: 99, clock: true },
          hitC: { value: 99, clock: true },
          fold: { value: 0, min: 0, max: 1, label: "fold" },
        },
        script: [
          {
            say: "Admiration leaks away by itself, so click praise to top it up, press swing, play the key, and slide the fold from stage to stage while this goes on.",
          },
          {
            add: [
              {
                id: "level",
                use: "Slider",
                props: { param: "admiration" },
                place: { center: [-4, 2] },
              },
              {
                id: "praise",
                use: "Box",
                props: { label: "praise", color: "teal" },
                click: { param: "admiration", add: 0.3 },
                place: { center: [-4, 0] },
              },
              {
                id: "go",
                use: "Button",
                props: { param: "swing", label: "Swing!" },
                place: { center: [0, 0] },
              },
              {
                id: "keyC",
                use: "Box",
                props: { label: "C" },
                click: { param: "hitC" },
                place: { center: [0, 2] },
              },
              {
                id: "noteC",
                use: "Tone",
                props: {
                  freq: 262,
                  wave: "sine",
                  gain: { $: "hitC < 1 ? 0.3 * (1 - hitC) : 0" },
                },
              },
              {
                id: "foldSlider",
                use: "Slider",
                props: {
                  param: "fold",
                  width: 4,
                  stops: [
                    { value: 0.4, label: "square base" },
                    { value: 1, label: "bird base" },
                  ],
                },
                place: { center: [4.5, 0] },
              },
            ],
          },
        ],
      });
      const level = page.locator(
        '.scene-control[role="slider"][aria-label="admiration"]',
      );
      await level.waitFor({ timeout: STATE_MS });
      await page.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') !==
          null,
        null,
        { timeout: STATE_MS },
      );
      const admiration = async () =>
        Number(await level.getAttribute("aria-valuenow"));
      const playing = async () =>
        (await page.$('.transport button[aria-label^="Pause"]')) !== null;

      // It drains by itself while the turn plays, to below 0.6, where a
      // top-up of 0.3 has room under its max of 1 to show whole.
      const first = await admiration();
      const drained = await eventually(
        admiration,
        (v) => v < first - 0.05 && v < 0.6,
      );
      assert.ok(
        drained < first - 0.05 && drained < 0.6,
        `admiration drained: ${first} → ${drained}`,
      );

      // A click on praise tops it up, and playback goes on.
      const praise = page.locator('.scene-control.press[aria-label^="praise"]');
      assert.equal(
        await praise.getAttribute("aria-label"),
        "praise: adds 0.3 to admiration",
      );
      const before = await admiration();
      await praise.click();
      // The control says the value of the last frame drawn, so it shows
      // the click at the next frame, however long that takes.
      const after = await eventually(admiration, (v) => v > before + 0.2);
      assert.ok(
        after > before + 0.2,
        `praise topped it up: ${before} → ${after}`,
      );
      assert.ok(await playing(), "still playing after the click");
      await live.until("the click never reached the log", (log) =>
        log.some(
          (e) =>
            e.kind === "click" && (e as { node?: string }).node === "praise",
        ),
      );
      assert.ok(
        (await eventually(admiration, (v) => v < after - 0.04)) < after - 0.04,
        "and it drains again from there",
      );

      // The Button, pressed with the pointer and then with the keyboard,
      // restarts its clock each time; neither pauses playback.
      const go = page.locator('.scene-control.press.button[role="button"]');
      await go.click();
      assert.ok(await playing(), "still playing after the press");
      await go.focus();
      await page.keyboard.press("Space");
      assert.ok(await playing(), "Space on the Button pressed it");
      await live.until(
        "the presses never reached the log",
        (log) =>
          log.filter(
            (e) => e.kind === "click" && (e as { node?: string }).node === "go",
          ).length === 2,
      );

      // The fold slider snaps to a stop dragged near it, says its name,
      // and Page Up goes on to the next.
      const fold = page.locator(
        '.scene-control[role="slider"][aria-label="fold"]',
      );
      const box = (await fold.boundingBox())!;
      // The control covers the Slider's box, 4 units of track and a
      // thumb's radius (0.13) past each end, padded by 6 px. 0.4 of the
      // way along, missed by 5 px, still lands on the stop.
      const px = (box.width - 12) / (4 + 2 * 0.13);
      const x0 = box.x + 6 + 0.13 * px;
      const near = x0 + 0.4 * 4 * px + 5;
      const y = box.y + 6 + (0.13 + 0.1 + 0.26 * 1.25) * px;
      await page.mouse.move(x0 + 10, y);
      await page.mouse.down();
      await page.mouse.move(near, y, { steps: 4 });
      await page.mouse.up();
      const folded = () => fold.getAttribute("aria-valuenow");
      assert.equal(await eventually(folded, (v) => v === "0.4"), "0.4");
      assert.equal(
        await fold.getAttribute("aria-valuetext"),
        "0.4, square base",
      );
      await page.keyboard.press("PageUp");
      assert.equal(await eventually(folded, (v) => v === "1"), "1");
      assert.ok(await playing(), "still playing after the slide");
      const shots = process.env.VIZMODE_E2E_OUT ?? live.home;
      await page.screenshot({ path: path.join(shots, "interact-dark.png") });

      // At rest once the turn has ended, a click on the key plays its
      // note: the Tone's gain falls over the clock the click restarted.
      await live.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      assert.deepEqual(
        await eventually(sounding, (now) => now.length === 0),
        [],
        "quiet at rest",
      );
      await page.locator('.scene-control.press[aria-label^="keyC"]').click();
      let heard: number[] = [];
      for (let i = 0; i < 20 && heard.length === 0; i++) {
        await page.waitForTimeout(50);
        heard = await sounding();
      }
      assert.deepEqual(heard, [262], "the key's note sounds");
      // And the scene is still at rest: a click never starts it either.
      assert.ok(!(await playing()), "a click does not replay the turn");

      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await praise.hover();
      await settled(page);
      await page.screenshot({ path: path.join(shots, "interact-light.png") });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a Toggle on a number swings it, and what integrates it speeds up from rest and coasts to a stop; a true/false Toggle flips as before (#197)", async () => {
    const live = await liveSession("glide");
    const browser = await borrow("chromium");
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(live.url);
      // Two electrons, opposite each other on a loop of radius 2: the
      // middle between them is the loop's center, so their angle reads
      // how far pos has gone.
      const electron = (id: string, color: string, phase: string) => ({
        id,
        use: "Dot",
        props: {
          r: 0.15,
          color,
          at: { $: `[2 * cos(pos + ${phase}), 2 * sin(pos + ${phase})]` },
        },
      });
      await live.beat({
        params: {
          closed: { value: 0, min: 0, max: 1, label: "switch" },
          sound: { value: false, label: "sound" },
          pos: { value: 0, integrate: "1.5 * closed" },
        },
        script: [
          { say: "Close the switch." },
          {
            add: [
              electron("a", "#e0109f", "0"),
              electron("b", "#10c0e0", "PI"),
              {
                id: "sw",
                use: "Toggle",
                props: { param: "closed", glide: 0.8 },
                place: { center: [5, 1] },
              },
              {
                id: "level",
                use: "Slider",
                props: { param: "closed" },
                place: { center: [5, -0.5] },
              },
              {
                id: "snd",
                use: "Toggle",
                props: { param: "sound" },
                place: { center: [5, -2] },
              },
            ],
          },
        ],
      });
      const sw = page.locator(
        '.scene-control[role="switch"][aria-label="switch"]',
      );
      await sw.waitFor({ timeout: STATE_MS });
      await live.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      /**
       * Clicks the switch at once, unless `click` is false, then for
       * `ms` reads at every frame the electrons' angle, unwrapped, and
       * the slider's value.
       */
      const sample = (ms: number, click = true) =>
        page.evaluate(
          async ([ms, click]) => {
            const center = (fill: string): [number, number] | null => {
              const el = [...document.querySelectorAll("path")].find(
                (p) => p.getAttribute("fill") === fill,
              );
              if (el === undefined) {
                return null;
              }
              const r = el.getBoundingClientRect();
              return [r.x + r.width / 2, r.y + r.height / 2];
            };
            const angle = () => {
              const a = center("#e0109f");
              const b = center("#10c0e0");
              if (a === null || b === null) {
                return Number.NaN;
              }
              const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
              // Screen y runs down; the scene's runs up.
              return Math.atan2(-(a[1] - mid[1]), a[0] - mid[0]);
            };
            const slider = document.querySelector(
              '.scene-control[role="slider"][aria-label="switch"]',
            )!;
            const toggle = document.querySelector<HTMLElement>(
              '.scene-control[role="switch"][aria-label="switch"]',
            )!;
            // The next animation frame, once every callback of it has run,
            // and when it came. The scene draws in a callback of its own,
            // so a reading taken in ours could be of the frame before,
            // which on a loaded machine is a second ago.
            const drawn = () =>
              new Promise<number>((resolve) => {
                requestAnimationFrame(() => {
                  const at = performance.now();
                  const { port1, port2 } = new MessageChannel();
                  port1.onmessage = () => {
                    port1.close();
                    resolve(at);
                  };
                  port2.postMessage(null);
                });
              });
            const out: { t: number; angle: number; value: number }[] = [];
            const start = performance.now();
            if (click) {
              toggle.click();
            }
            let turns = 0;
            let last: number | null = null;
            while (performance.now() - start < ms) {
              const at = await drawn();
              let a = angle();
              if (last !== null) {
                while (a + 2 * Math.PI * turns < last - Math.PI) {
                  turns++;
                }
                while (a + 2 * Math.PI * turns > last + Math.PI) {
                  turns--;
                }
              }
              a += 2 * Math.PI * turns;
              last = a;
              out.push({
                t: (at - start) / 1000,
                angle: a,
                value: Number(slider.getAttribute("aria-valuenow")),
              });
            }
            return out;
          },
          [ms, click] as const,
        );

      // At rest, the switch open, the electrons stand still.
      const rest = await sample(300, false);
      assert.ok(rest.length > 0 && rest.every((s) => Number.isFinite(s.angle)));
      assert.ok(
        Math.abs(rest.at(-1)!.angle - rest[0]!.angle) < 1e-3,
        "still while the switch is open",
      );
      // Closed: the slider follows the glide through values between its
      // ends, and the electrons speed up from rest, never jumping.
      const closing = await sample(2500);
      assert.ok(
        closing.some((s) => s.value > 0.1 && s.value < 0.9),
        `the switch glides: ${closing.map((s) => s.value).join(" ")}`,
      );
      assert.equal(closing.at(-1)!.value, 1);
      assert.equal(await sw.getAttribute("aria-checked"), "true");
      const steps = closing.slice(1).map((s, i) => ({
        t: s.t,
        dt: s.t - closing[i]!.t,
        // The interval before, from the click for the first: the scene may
        // take a while to draw before our callback notes the time, so a
        // frame slow to draw moves some of its time from one step to the
        // next.
        before: i === 0 ? closing[0]!.t : closing[i]!.t - closing[i - 1]!.t,
        d: s.angle - closing[i]!.angle,
      }));
      for (const s of steps) {
        // Never faster than its top speed over either interval, with
        // room for a late frame.
        assert.ok(
          s.d >= -1e-3 && s.d <= 1.5 * Math.max(s.dt, s.before) * 1.5 + 0.02,
          `a jump of ${s.d.toFixed(3)} rad in ${s.dt.toFixed(3)} s (${s.before.toFixed(3)} s before it) at ${s.t.toFixed(2)} s`,
        );
      }
      // Slow at first: from where they stood at rest, the average speed
      // up to the first reading 0.2 s on is well short of the top speed,
      // however late that reading comes; a switch that snapped to full
      // speed would average 1.5 there.
      const after = closing.find((s) => s.t >= 0.2)!;
      const early = (after.angle - rest.at(-1)!.angle) / after.t;
      assert.ok(early < 0.5, `slow at first: ${early} rad/s by ${after.t} s`);
      // The slope of the line that fits every reading best: from the
      // first and the last alone, one of them drawn late would be the
      // whole answer.
      const late = closing.filter((s) => s.t > 1.5);
      const mean = (of: (s: (typeof late)[number]) => number) =>
        late.reduce((a, s) => a + of(s), 0) / late.length;
      const [t, angle] = [mean((s) => s.t), mean((s) => s.angle)];
      const speed =
        mean((s) => (s.t - t) * (s.angle - angle)) /
        mean((s) => (s.t - t) ** 2);
      assert.ok(
        Math.abs(speed - 1.5) < 0.15,
        `then at full speed: ${speed}, from ${late.length} readings`,
      );
      // Opened: they slow to a stop and stay there.
      const opening = await sample(2500);
      assert.equal(await sw.getAttribute("aria-checked"), "false");
      const first = opening[0]!.angle;
      const stopped = opening.filter((s) => s.t > 1.2).map((s) => s.angle);
      assert.ok(
        Math.max(...stopped) - Math.min(...stopped) < 1e-3,
        "stopped where they are",
      );
      const coasted = stopped[0]! - first;
      assert.ok(
        coasted > 0.2 && coasted < 1.5 * 1.2,
        `coasted ${coasted} rad as the switch opened`,
      );

      // The true/false Toggle flips at once, as it always has.
      const snd = page.locator(
        '.scene-control[role="switch"][aria-label="sound"]',
      );
      assert.equal(await snd.getAttribute("aria-checked"), "false");
      await snd.click();
      assert.equal(
        await eventually(
          () => snd.getAttribute("aria-checked"),
          (v) => v === "true",
        ),
        "true",
      );
      await live.until(
        "the flips never reached the log",
        (log) =>
          log.some(
            (e) =>
              e.kind === "param" &&
              (e as { param?: string }).param === "sound" &&
              (e as { value?: unknown }).value === true,
          ) &&
          log.some(
            (e) =>
              e.kind === "param" &&
              (e as { param?: string }).param === "closed" &&
              (e as { value?: unknown }).value === 1,
          ),
      );
      const shots = process.env.VIZMODE_E2E_OUT ?? live.home;
      await page.screenshot({ path: path.join(shots, "glide-dark.png") });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a key clicked sounds its note at once, never pausing the story, and Claude hears what was played", async () => {
    const live = await liveSession("keys");
    const browser = await borrow("chromium");
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(autoplayPolicy);
      // Every source the page starts, with the pitch of its samples:
      // with no voice in this session, each one is a key's note.
      await page.addInitScript(() => {
        const w = window as unknown as { heard: number[] };
        w.heard = [];
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          override createBufferSource(): AudioBufferSourceNode {
            const src = super.createBufferSource();
            const start = src.start.bind(src);
            src.start = (when?: number, offset?: number) => {
              const b = src.buffer;
              const d = b?.getChannelData(0).subarray(0, 8192) ?? [];
              let crossings = 0;
              for (let i = 1; i < d.length; i++) {
                if (d[i - 1]! < 0 !== d[i]! < 0) {
                  crossings++;
                }
              }
              w.heard.push((crossings / 2) * ((b?.sampleRate ?? 0) / 8192));
              start(when, offset);
            };
            return src;
          }
        };
      });
      const heard = () =>
        page.evaluate(() => (window as unknown as { heard: number[] }).heard);
      /**
       * The notes heard since `from`, as MIDI numbers: counting zero
       * crossings over a short stretch tells a pitch to within a few Hz,
       * well within the half step to the next note.
       */
      const notesSince = async (from: number) =>
        (await heard())
          .slice(from)
          .map((hz) => Math.round(69 + 12 * Math.log2(hz / 440)));
      await page.goto(live.url);
      await live.beat({
        params: { k: { value: 0, min: 0, max: 6, step: 1, label: "key" } },
        script: [
          {
            say: "Play the keys yourself while this goes on, as long as you like, and then slide the key along.",
          },
          {
            add: [
              {
                id: "kb",
                use: "Keyboard",
                props: { from: "C4", to: "B4" },
                click: { play: true },
                place: { center: [-3, 0.5] },
              },
              {
                id: "clock",
                use: "PitchClock",
                props: { fifths: 1 },
                click: { play: true },
                place: { center: [3.5, 0.5] },
              },
              {
                id: "ks",
                use: "Slider",
                props: {
                  param: "k",
                  play: { notes: { $: "chord('I', circle(k) + '4')" } },
                },
                place: { center: [-3, -2.2] },
              },
            ],
          },
        ],
      });
      // Nothing sounds until the page has had a click.
      await page.waitForSelector(".start", { timeout: STATE_MS });
      await page.click(".start");
      await page.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') !==
          null,
        null,
        { timeout: STATE_MS },
      );
      const playing = async () =>
        (await page.$('.transport button[aria-label^="Pause"]')) !== null;
      const key = (label: string) =>
        page.locator(`.scene-control.key[aria-label="${label}"]`);

      // While the turn plays: E4, then G on the clock, each heard as it
      // is pressed, and the story plays on.
      const before = (await heard()).length;
      await key("kb: play E4").click();
      await key("clock: play G4").click();
      await eventually(heard, (h) => h.length >= before + 2);
      assert.deepEqual(await notesSince(before), [64, 67], "E4, then G4");
      assert.ok(await playing(), "still playing after the keys");
      await live.until("the keys never reached the log", (log) =>
        log.some(
          (e) => e.kind === "click" && (e as { notes?: string }).notes === "G4",
        ),
      );

      // A key held down sounds until it comes up; the black key takes
      // the pointer where it lies over its white neighbors.
      const fs4 = (await key("kb: play F#4").boundingBox())!;
      const held = (await heard()).length;
      await page.mouse.move(fs4.x + fs4.width / 2, fs4.y + 8);
      await page.mouse.down();
      await page.waitForSelector(".scene-control.key.down");
      assert.equal(
        await page.evaluate(
          () => document.querySelector(".scene-control.key.down")?.ariaLabel,
        ),
        "kb: play F#4",
      );
      await page.mouse.up();
      assert.deepEqual(await notesSince(held), [66], "F#4");

      // From the keyboard: the keys are one stop, the arrows walk them
      // by pitch, and Enter plays.
      const walked = (await heard()).length;
      await key("kb: play F#4").focus();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await eventually(heard, (h) => h.length >= walked + 1);
      assert.deepEqual(await notesSince(walked), [67], "G4");
      assert.equal(
        await page.locator(".scene-control.key[tabindex='0']").count(),
        2,
        "one stop for each played node",
      );

      // The Slider sounds its key's tonic chord where it lands.
      const landed = (await heard()).length;
      await page.locator('.scene-control[role="slider"]').focus();
      await page.keyboard.press("ArrowRight");
      await eventually(heard, (h) => h.length >= landed + 3);
      assert.deepEqual(
        (await notesSince(landed)).toSorted((a, b) => a - b),
        [67, 71, 74],
        "G major, G4 B4 D5",
      );
      assert.ok(await playing(), "still playing after it all");

      // Claude hears what the user played, as one line per node.
      const log = await live.until("the played notes never arrived", (l) =>
        l.some(
          (e) =>
            e.kind === "click" &&
            (e as { notes?: string }).notes === "G4" &&
            (e as { node?: string }).node === "kb",
        ),
      );
      assert.ok(log.length > 0);
      const read = await live.client.callTool({
        name: "scene_get",
        arguments: {},
      });
      assert.match(
        JSON.stringify(read.content),
        /played E4 on kb \(on b1\).*played G4 on clock \(on b1\).*played F#4 G4 on kb \(on b1\)/,
      );
      const shots = process.env.VIZMODE_E2E_OUT ?? live.home;
      await page.screenshot({ path: path.join(shots, "keys.png") });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });

  void test("a Tone sounds while its turn plays, and at rest follows its slider as the user moves it", async () => {
    const live = await liveSession("tone");
    const browser = await borrow("autoplay");
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      // Every oscillator the page makes, and the gain it plays through.
      await page.addInitScript(() => {
        const w = window as unknown as {
          oscs: { osc: OscillatorNode; gain: GainNode | null }[];
        };
        w.oscs = [];
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          override createOscillator(): OscillatorNode {
            const osc = super.createOscillator();
            const entry = { osc, gain: null as GainNode | null };
            w.oscs.push(entry);
            const connect = osc.connect.bind(osc) as (
              d: AudioNode,
            ) => AudioNode;
            osc.connect = ((destination: AudioNode) => {
              entry.gain = destination as GainNode;
              return connect(destination);
            }) as typeof osc.connect;
            return osc;
          }
        };
      });
      /** Each oscillator's pitch and level now, newest last. */
      const tones = () =>
        page.evaluate(() =>
          (
            window as unknown as {
              oscs: { osc: OscillatorNode; gain: GainNode | null }[];
            }
          ).oscs.map(({ osc, gain }) => ({
            freq: osc.frequency.value,
            level: gain?.gain.value ?? 0,
          })),
        );
      await page.goto(live.url);
      await live.beat({
        params: {
          ratio: { value: 1.5, min: 1, max: 2, step: 0.01, label: "ratio" },
        },
        script: [
          {
            say: "Here the upper tone sits a fifth above the lower, and stays there for a while.",
          },
          {
            add: [
              { id: "low", use: "Tone", props: { freq: 264, wave: "sine" } },
              {
                id: "high",
                use: "Tone",
                props: { freq: { $: "264 * ratio" }, wave: "sine" },
              },
              {
                id: "knob",
                use: "Slider",
                props: { param: "ratio" },
                place: { at: "center" },
              },
            ],
            at: "upper",
          },
        ],
      });
      await live.until("b1 never played", (log) =>
        log.some((e) => e.kind === "play" && e.beat === "b1"),
      );
      // While the turn plays, both tones sound.
      let now: Awaited<ReturnType<typeof tones>> = [];
      for (let i = 0; i < 50; i++) {
        now = await tones();
        if (now.filter((x) => x.level > 0.06).length === 2) {
          break;
        }
        await page.waitForTimeout(100);
      }
      const freqs = now
        .filter((x) => x.level > 0.06)
        .map((x) => Math.round(x.freq))
        .sort((x, y) => x - y);
      assert.deepEqual(freqs, [264, 396], JSON.stringify(now));
      await live.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      // At rest, a drone would wear on the listener: they fall quiet.
      const quiet = (now: Awaited<ReturnType<typeof tones>>) =>
        now.every((x) => x.level < 0.01);
      const resting = await eventually(tones, quiet);
      assert.ok(quiet(resting), JSON.stringify(resting));
      // The user moves the slider: the upper tone sounds, at its pitch.
      await page.focus('[role="slider"]');
      // A key at a time, as a person presses them: the control reads
      // its value from the frame drawn since the last.
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press("ArrowRight");
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
      }
      // Its value is the frame's, and the tone follows it at the next.
      const moved = await eventually(tones, (now) => {
        const on = now.filter((x) => x.level > 0.06);
        return on.length === 1 && Math.abs(on[0]!.freq - 264 * 1.55) < 0.5;
      });
      const sounding = moved.filter((x) => x.level > 0.06);
      assert.equal(sounding.length, 1, JSON.stringify(moved));
      assert.ok(
        Math.abs(sounding[0]!.freq - 264 * 1.55) < 0.5,
        `the upper tone at ${sounding[0]!.freq} Hz, for a ratio of 1.55`,
      );
      // And lets go a moment after the user does.
      const after = await eventually(tones, quiet);
      assert.ok(quiet(after), JSON.stringify(after));
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await stop(live.client);
    }
  });
});
