/**
 * The exported story, in a real browser: a narrated session written out
 * as one HTML file and opened from disk with no server running. It must
 * show its poster under its name, stay silent until a click, then play
 * the whole story through with its voice and captions, asking nothing
 * of the network. And the browser window's Share must hand over the
 * same page, as a download, and its bar's menus must open to a finger,
 * in WebKit as on an iPad. Needs Playwright's Chromium.
 *
 *     node --test packages/host-local/e2e/export.e2e.ts
 *
 * Screenshots go to $VIZMODE_E2E_OUT (default: a temp directory).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { build } from "esbuild";
import type { Frame, Page } from "playwright-core";
import { STORY_CSP, STORY_SANDBOX } from "../../site/src/security.ts";
import { writePage } from "../src/export.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { LocalServer } from "../src/server.ts";
import { launchChromium, launchWebkit } from "./launch.ts";
import { outlasting } from "./outlast.ts";
import { settled } from "./settled.ts";
import { tempDir } from "../test/temp.ts";

/** How fast the fake voice speaks, in characters a second. */
const PACE = 10;

/** Speech that says each line as a soft tone, at `PACE`. */
const tts: TTSProvider = {
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: tone(chars.length / PACE),
      type: "audio/wav",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / PACE),
        ends: chars.map((_, i) => (i + 1) / PACE),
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

/**
 * A narrated story of two turns, named, with a slider; `cited`, its
 * first line cites a source; `long`, each turn says its first line until
 * it outlasts the test.
 */
async function story(
  root: string,
  id: string,
  { cited = false, long = false } = {},
): Promise<Session> {
  const times = <T extends { readonly say: string }>(line: T): T[] =>
    long ? outlasting(line, PACE) : [line];
  const [bowl, ...bowls] = times({
    say: "Here is a loss curve: a bowl.",
    ...(cited ? { cite: "cauchy" } : {}),
  });
  const [drag, ...drags] = times({
    say: "Drag the slider to change the rate.",
  });
  const s = await Session.open(
    id,
    localHost({ session: id, shaper: await loadShaper(), tts, root }),
  );
  for (const beat of [
    {
      story: {
        title: "Gradient descent",
        description: "Why a learning rate too large diverges.",
        ...(cited
          ? {
              sources: {
                cauchy: {
                  title: "Méthode générale pour la résolution des systèmes",
                  by: "Augustin Cauchy",
                  year: 1847,
                },
              },
            }
          : {}),
      },
      params: { lr: { value: 0.3, min: 0, max: 1.2, label: "learning rate" } },
      script: [
        bowl,
        {
          add: {
            id: "loss",
            use: "Plot",
            props: { f: "x^2", x: [-3, 3], y: [-0.5, 9] },
          },
          at: "bowl",
        },
        ...bowls,
      ],
    },
    {
      story: { poster: { at: "slider" } },
      script: [
        drag,
        {
          add: {
            id: "rate",
            use: "Slider",
            props: { param: "lr" },
            place: { at: "bottom", margin: 1.6 },
          },
        },
        ...drags,
        { say: "Too large, and it diverges." },
      ],
    },
  ]) {
    const r = await s.submit(beat);
    assert.ok(r.ok, JSON.stringify(r));
    await s.speech(r.beat);
  }
  return s;
}

/**
 * The policy browsers apply to pages: sound starts suspended, and
 * resumes only once the page has had a real user gesture. Chrome under
 * automation lets audio run from the start, so the page gets the policy
 * from this script, which also counts the narration started.
 */
function autoplayPolicy(): void {
  let gestured = false;
  for (const kind of ["pointerdown", "keydown"]) {
    window.addEventListener(kind, () => (gestured = true), true);
  }
  window.AudioContext = class extends window.AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options);
      void this.suspend();
    }

    override resume(): Promise<void> {
      return gestured ? super.resume() : Promise.resolve();
    }
  };
  const started = { count: 0, running: 0 };
  (window as unknown as { started: typeof started }).started = started;
  // A page makes its sources with the context's factory, not a class this
  // can extend, so the prototype is patched; the original is only ever
  // applied to the node it was called on.
  // oxlint-disable-next-line typescript/unbound-method
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (
    this: AudioBufferSourceNode,
    ...args: Parameters<AudioBufferSourceNode["start"]>
  ) {
    started.count++;
    if (this.context.state === "running") {
      started.running++;
    }
    start.apply(this, args);
  };
}

/**
 * Keeps what a page's captions say, in order, each once for each time it
 * shows, and only once a word of it is lit as said: a caption is gone
 * within seconds, so a test reads what was said, not what still shows.
 */
function keepCaptions(): void {
  const said: string[] = [];
  (window as unknown as { said: string[] }).said = said;
  let now: string | null = null;
  new MutationObserver(() => {
    const caption = document.querySelector(".caption");
    const text =
      caption?.querySelector(".said") == null ? null : caption.textContent;
    if (caption !== null && text === null) {
      return;
    }
    if (text !== now) {
      now = text;
      if (text !== null) {
        said.push(text);
      }
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class"],
  });
}

/**
 * Waits until `where` has captioned `count` lines (keepCaptions), for up
 * to `timeout` ms, and gives them all.
 */
async function saidIn(
  where: Page | Frame,
  count: number,
  timeout = 5000,
): Promise<string[]> {
  await where.waitForFunction(
    (n) => (window as unknown as { said: string[] }).said.length >= n,
    count,
    { timeout },
  );
  return where.evaluate(() => (window as unknown as { said: string[] }).said);
}

/** What `read` gives once `holds` holds of it, or after 5 s, whatever it is. */
async function eventually<T>(
  read: () => Promise<T>,
  holds: (value: T) => boolean,
): Promise<T> {
  const until = Date.now() + 5000;
  let value = await read();
  while (!holds(value) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    value = await read();
  }
  return value;
}

void suite("an exported story", () => {
  void test("whose component imports the story's data draws it from disk, the JSON inside the page (#200)", async () => {
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const id = "exported-data";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper: await loadShaper(),
        tts: null,
        root: path.join(home, "sessions"),
      }),
    );
    const islands = [
      [
        [-3, -1],
        [-1, -1.5],
        [-0.5, 1],
        [-2.5, 1.5],
      ],
      [
        [1, -1],
        [3, -0.5],
        [2, 1.5],
      ],
    ];
    const r = await s.submit({
      story: { title: "Two islands" },
      library: {
        Coast: `import coasts from "data:coasts";
import { component, z, polygon } from "vizmode";
export default component({
  props: z.object({}),
  render: () => coasts.map((c, i) => polygon(c, { key: "c" + i, fill: "teal" })),
});`,
      },
      data: { coasts: islands },
      script: [
        { say: "Two islands." },
        { add: { id: "map", use: "Coast", props: {} } },
      ],
    });
    assert.ok(r.ok, JSON.stringify(r));
    const { file } = await writePage(s, path.join(home, "islands.html"));
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 628 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const requests: string[] = [];
      page.on("request", (q) => requests.push(q.url()));
      await page.goto(`file://${file}`);
      await page.waitForSelector(".cover .start");
      await page.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length >= 2,
        undefined,
        { timeout: 10_000 },
      );
      await page.screenshot({ path: path.join(out, "export-data.png") });
      assert.deepEqual(errors, []);
      assert.deepEqual(
        requests.filter(
          (u) => !u.startsWith("file:") && !u.startsWith("data:"),
        ),
        [],
        "the page asks nothing of the network",
      );
    } finally {
      await browser.close();
    }
  });

  void test("plays whole from disk, with no server, after a click", async () => {
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const s = await story(path.join(home, "sessions"), "exported");
    const { file } = await writePage(s, path.join(home, "story.html"));
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 628 },
      });
      await page.addInitScript(autoplayPolicy);
      await page.addInitScript(keepCaptions);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const requests: string[] = [];
      page.on("request", (r) => requests.push(r.url()));
      await page.goto(`file://${file}`);

      assert.equal(await page.title(), "Gradient descent");
      assert.equal(
        await page.getAttribute('meta[property="og:description"]', "content"),
        "Why a learning rate too large diverges.",
      );
      // The poster, under the story's name, waits for a click.
      await page.waitForSelector(".cover .start");
      assert.equal(await page.textContent(".cover-title"), "Gradient descent");
      await page.waitForSelector("svg.stage path", { state: "attached" });
      await settled(page);
      await page.screenshot({ path: path.join(out, "export-poster.png") });
      const before = await page.evaluate(
        () => (window as unknown as { started: { count: number } }).started,
      );
      assert.equal(before.count, 0, "no narration before the click");
      assert.equal(await page.$(".caption"), null, "a poster has no caption");
      // The scrubber reads the start, where Play begins.
      const total = /^0:00 \/ (\d+:\d\d)$/.exec(
        (await page.textContent(".time")) ?? "",
      )?.[1];
      assert.ok(total !== undefined && total !== "0:00");
      // The poster is the slider's turn: its control is there to drag.
      assert.ok(await page.$('.scene-control[role="slider"]'));

      await page.click(".cover .start");
      await page.waitForSelector(".cover", { state: "detached" });
      assert.deepEqual((await saidIn(page, 1)).slice(0, 1), [
        "Here is a loss curve: a bowl.",
      ]);
      await page.waitForFunction(
        () =>
          (window as unknown as { started: { running: number } }).started
            .running > 0,
        undefined,
        { timeout: 5000 },
      );
      await page.screenshot({ path: path.join(out, "export-playing.png") });
      // The second turn follows on, its lines captioned in turn.
      assert.deepEqual(await saidIn(page, 3, 15_000), [
        "Here is a loss curve: a bowl.",
        "Drag the slider to change the rate.",
        "Too large, and it diverges.",
      ]);
      // And the story ends at its end, ready to play again from the start.
      await page.waitForSelector('.transport button[aria-label^="Replay"]', {
        timeout: 15_000,
      });
      assert.equal(await page.textContent(".time"), `${total} / ${total}`);
      // Every line's voice was started: one, then two.
      const after = await page.evaluate(
        () =>
          (window as unknown as { started: { count: number } }).started.count,
      );
      assert.equal(after, 3);
      // The scene's own slider answers the user, with no server to tell.
      const slider = page.locator('.scene-control[role="slider"]');
      await slider.focus();
      await page.keyboard.press("End");
      await page.waitForFunction(
        () =>
          document
            .querySelector('.scene-control[role="slider"]')
            ?.getAttribute("aria-valuenow") === "1.2",
        undefined,
        { timeout: 5000 },
      );
      await page.screenshot({ path: path.join(out, "export-ended.png") });
      // Replay plays the story from its start, not the last turn alone.
      await page.click('.transport button[aria-label^="Replay"]');
      assert.equal((await saidIn(page, 4))[3], "Here is a loss curve: a bowl.");

      assert.deepEqual(
        requests.filter((u) => !/^(file|data|blob):/.test(u)),
        [],
        "nothing from the network",
      );
      assert.deepEqual(errors, []);
      // Nor may the story's code reach it, wherever the page is put:
      // what a component would try, refused by the page's own policy.
      // A request the policy stops never reaches the browser's routing.
      const sent: string[] = [];
      await page.route("https://attacker.example/**", (route) => {
        sent.push(route.request().url());
        return route.fulfill({ status: 204 });
      });
      const reached = await page.evaluate(async () => {
        const out: string[] = [];
        try {
          await fetch("https://attacker.example/x");
          out.push("fetch");
        } catch {
          // Refused.
        }
        const img = new Image();
        img.src = "https://attacker.example/pixel";
        await new Promise((r) => setTimeout(r, 300));
        return out;
      });
      assert.deepEqual(reached, []);
      assert.deepEqual(
        sent,
        [],
        "the page's policy kept the story's code off the network",
      );
    } finally {
      await browser.close();
    }
  });

  void test("muted, a play started with no gesture moves on, its captions in turn, with no sound", async () => {
    const home = await tempDir("vizmode-e2e-");
    const s = await story(path.join(home, "sessions"), "exported");
    const { file } = await writePage(s, path.join(home, "story.html"));
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 628 },
      });
      await page.addInitScript(autoplayPolicy);
      await page.addInitScript(keepCaptions);
      // The person muted the player before, in this browser.
      await page.addInitScript(() =>
        localStorage.setItem(
          "vizmode-prefs",
          JSON.stringify({ captionsOn: true, muted: true }),
        ),
      );
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`file://${file}`);
      await page.waitForSelector(".cover .start");
      // Pressed by a script, not a person: no gesture, so the page's
      // audio can't start. Muted, none is wanted, and the story plays:
      // its clock moves, not a Pause over a picture standing still.
      await page.evaluate(() =>
        document.querySelector<HTMLElement>(".cover .start")!.click(),
      );
      await page.waitForSelector(".cover", { state: "detached" });
      await page.waitForFunction(
        () =>
          !/^0:00 /.test(document.querySelector(".time")?.textContent ?? ""),
        undefined,
        { timeout: 5000 },
      );
      assert.equal((await saidIn(page, 1))[0], "Here is a loss curve: a bowl.");
      const started = await page.evaluate(
        () => (window as unknown as { started: { count: number } }).started,
      );
      assert.equal(started.count, 0, "muted, no narration started");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  void test("played by a click with no audio output to start, it plays in silence with its captions, and takes up its sound once there is one", async () => {
    const home = await tempDir("vizmode-e2e-");
    const s = await story(path.join(home, "sessions"), "exported", {
      long: true,
    });
    const { file } = await writePage(s, path.join(home, "story.html"));
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 628 },
      });
      await page.addInitScript(autoplayPolicy);
      await page.addInitScript(keepCaptions);
      // No output: a resume neither settles nor fails, until `connect`.
      await page.addInitScript(() => {
        const w = window as unknown as { connect: () => void };
        let connected = false;
        const waiting: (() => void)[] = [];
        w.connect = () => {
          connected = true;
          for (const go of waiting.splice(0)) {
            go();
          }
        };
        window.AudioContext = class extends window.AudioContext {
          override resume(): Promise<void> {
            return connected
              ? super.resume()
              : new Promise((resolve, reject) => {
                  waiting.push(() => {
                    super.resume().then(resolve, reject);
                  });
                });
          }
        };
      });
      // The person turned captions off before, in this browser.
      await page.addInitScript(() =>
        localStorage.setItem(
          "vizmode-prefs",
          JSON.stringify({ captionsOn: false, muted: false }),
        ),
      );
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`file://${file}`);
      await page.click(".cover .start");
      // The captions show all the same: nothing else says the words.
      await page.waitForSelector(".caption .said");
      await page.waitForFunction(
        () =>
          !/^0:00 /.test(document.querySelector(".time")?.textContent ?? ""),
      );
      assert.equal(await page.$(".start"), null, "no second click is asked");
      await page.waitForSelector('.transport button[aria-label^="Pause"]');
      const running = () =>
        page.evaluate(
          () =>
            (window as unknown as { started: { running: number } }).started
              .running,
        );
      assert.equal(await running(), 0, "in silence");
      await page.evaluate(() =>
        (window as unknown as { connect: () => void }).connect(),
      );
      await page.waitForFunction(
        () =>
          (window as unknown as { started: { running: number } }).started
            .running > 0,
      );
      // Heard, the story keeps its captions off again, as chosen.
      await page.waitForSelector(".caption", { state: "detached" });
      // For longer than one line, so not only between two.
      await page.evaluate(() => {
        const w = window as unknown as { said: string[]; from: number };
        w.said.length = 0;
        w.from = Number(
          document
            .querySelector(".scrubber [role=slider]")
            ?.getAttribute("aria-valuenow"),
        );
      });
      await page.waitForFunction(
        () =>
          Number(
            document
              .querySelector(".scrubber [role=slider]")
              ?.getAttribute("aria-valuenow"),
          ) >
          (window as unknown as { from: number }).from + 4,
      );
      assert.deepEqual(await saidIn(page, 0), []);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  void test("a formatted slider says its value as shown, and a reversed one runs right to left, to the pointer and the keys (vizmode#195)", async () => {
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const id = "formatted";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper: await loadShaper(),
        tts,
        root: path.join(home, "sessions"),
      }),
    );
    const r = await s.submit({
      story: { title: "Rates and ages" },
      params: {
        r: { value: 0.05, min: 0, max: 0.1, step: 0.001, label: "rate" },
        ma: { value: 50, min: 0, max: 200, step: 1, label: "age" },
      },
      script: [
        { say: "Try them." },
        {
          add: {
            id: "rate",
            use: "Slider",
            props: { param: "r", width: 4, format: { style: "percent" } },
            place: { at: "center", offset: [0, 1] },
          },
        },
        {
          add: {
            id: "age",
            use: "Slider",
            props: {
              param: "ma",
              width: 4,
              reverse: true,
              format: { $: "format(ma, {digits: 0}) + ' Ma'" },
            },
            place: { at: "center", offset: [0, -1] },
          },
        },
      ],
    });
    assert.ok(r.ok, JSON.stringify(r));
    await s.speech(r.beat);
    const { file } = await writePage(s, path.join(home, "story.html"));
    for (const [name, launch] of [
      ["chromium", launchChromium],
      ["webkit", launchWebkit],
    ] as const) {
      const browser = await launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1024, height: 628 },
        });
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(`file://${file}`);
        const rate = page.locator(
          '.scene-control[role="slider"][aria-label="rate"]',
        );
        const age = page.locator(
          '.scene-control[role="slider"][aria-label="age"]',
        );
        await rate.waitFor();
        const said = (control: typeof rate) => () =>
          control.getAttribute("aria-valuetext");
        assert.equal(await said(rate)(), "5.0%", name);
        assert.equal(await said(age)(), "50 Ma", name);
        await rate.focus();
        await page.keyboard.press("End");
        assert.equal(
          await eventually(said(rate), (v) => v === "10.0%"),
          "10.0%",
          `${name}: End takes the rate to 10.0%`,
        );
        // The reversed slider's control covers its box, 4 units of track
        // and a thumb's radius past each end, padded by 6 px; a press a
        // quarter of the way from its left end, where max is, sets 150.
        const box = (await age.boundingBox())!;
        const px = (box.width - 12) / (4 + 2 * 0.13);
        const x0 = box.x + 6 + 0.13 * px;
        const y = box.y + 6 + (0.13 + 0.1 + 0.26 * 1.25) * px;
        await page.mouse.move(x0 + px, y);
        await page.mouse.down();
        await page.mouse.up();
        const value = () => age.getAttribute("aria-valuenow");
        const pressed = Number(
          await eventually(value, (v) => Math.abs(Number(v) - 150) <= 2),
        );
        assert.ok(
          Math.abs(pressed - 150) <= 2,
          `${name}: a press near the left end set ${pressed}`,
        );
        // Right points to the lower ages, and up still raises the value.
        await age.focus();
        await page.keyboard.press("ArrowRight");
        assert.equal(
          await eventually(value, (v) => v === String(pressed - 1)),
          String(pressed - 1),
          `${name}: ArrowRight lowers a reversed slider`,
        );
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("ArrowUp");
        assert.equal(
          await eventually(value, (v) => v === String(pressed + 1)),
          String(pressed + 1),
          `${name}: ArrowUp raises it`,
        );
        assert.equal(await said(age)(), `${pressed + 1} Ma`);
        await page.screenshot({
          path: path.join(out, `formatted-${name}.png`),
        });
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    }
  });

  void test("a footnote mark, the closing card and a cited node's badge each open their source in a new tab", async () => {
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const id = "footnoted";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper: await loadShaper(),
        tts,
        root: path.join(home, "sessions"),
      }),
    );
    const r = await s.submit({
      story: {
        title: "Footnoted",
        sources: {
          guide: {
            title: "A field guide",
            by: "A. Author",
            year: 2020,
            url: "https://example.org/guide",
          },
          book: { title: "A book with no page", by: "B. Writer", year: 1990 },
        },
        sourcesCard: true,
      },
      script: [
        {
          add: {
            id: "claim",
            use: "Box",
            props: { label: "A claim" },
            cite: "guide",
          },
        },
        // Said until the mark has been read and clicked.
        ...outlasting(
          {
            say: "A claim from a field guide and a book.",
            cite: ["guide", "book"],
          },
          PACE,
        ),
      ],
    });
    assert.ok(r.ok, JSON.stringify(r));
    const last = await s.submit({ script: [{ say: "So it is." }] });
    assert.ok(last.ok, JSON.stringify(last));
    await s.narrate();
    const { file } = await writePage(s, path.join(home, "story.html"));
    const browser = await launchChromium();
    try {
      const context = await browser.newContext({
        viewport: { width: 1024, height: 628 },
      });
      // Nothing leaves this computer: a source's page is answered here.
      await context.route("https://example.org/**", (route) =>
        route.fulfill({
          body: "<title>guide</title>",
          contentType: "text/html",
        }),
      );
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`file://${file}`);
      await page.click(".cover .start");
      const mark = page.locator(".caption a.mark");
      await mark.waitFor({ timeout: 10_000 });
      assert.equal(await mark.getAttribute("rel"), "noopener noreferrer");
      assert.equal(await mark.getAttribute("target"), "_blank");
      await page.screenshot({ path: path.join(out, "export-footnote.png") });
      /** Opens a tab with `click`, and says where it went and whether it knows its opener. */
      const opens = async (click: () => Promise<void>) => {
        const [tab] = await Promise.all([
          context.waitForEvent("page"),
          click(),
        ]);
        await tab.waitForLoadState();
        const opener = await tab.evaluate(() => window.opener !== null);
        const url = tab.url();
        await tab.close();
        return { url, opener };
      };
      assert.deepEqual(await opens(() => mark.click()), {
        url: "https://example.org/guide",
        opener: false,
      });
      // A tap on the mark opened a tab and left the story playing: gone
      // on to its last turn, it plays to its end by itself.
      assert.equal(await page.$(".cover"), null);
      await page.locator(".scrubber [role=slider]").press("ArrowRight");
      const card = page.getByRole("dialog", { name: "Sources" });
      await card.waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(out, "export-sources-card.png"),
      });
      assert.deepEqual(
        await opens(() => card.locator("a.vm-list-row").click()),
        {
          url: "https://example.org/guide",
          opener: false,
        },
      );
      // The source with no page is listed, and is no link.
      assert.equal(await card.locator(".vm-list-row[data-static]").count(), 1);
      // Escape closes it, as the system's panels close.
      await page.keyboard.press("Escape");
      await card.waitFor({ state: "detached" });
      assert.deepEqual(await opens(() => page.locator(".cite-link").click()), {
        url: "https://example.org/guide",
        opener: false,
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  void test("a touch on the scrubber that ends where it began leaves the play button working", async () => {
    // As on vizmode.ai's home page, on a phone: one turn of the story,
    // resting at its start under its end, as a video under its poster,
    // which is a turn boundary the scrubber snaps to. A finger on the
    // thumb that drifts a pixel or two scrubs to that same boundary;
    // then Play, and later Play again, must still answer.
    const home = await tempDir("vizmode-e2e-");
    const s = await story(path.join(home, "sessions"), "touched", {
      long: true,
    });
    const { file } = await writePage(s, path.join(home, "story.html"));
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 300 },
        hasTouch: true,
        isMobile: true,
      });
      await page.addInitScript(autoplayPolicy);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`file://${file}#turn=b2`);
      const cdp = await page.context().newCDPSession(page);
      /** A finger on the thumb, drifting by `dx`, then lifted or cancelled. */
      const brush = async (dx: number, end: "touchEnd" | "touchCancel") => {
        const box = (await page.locator(".slider-thumb").boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const touch = (
          type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
          points: { x: number; y: number }[],
        ) =>
          cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
        // A frame between each, as a finger's events come.
        await touch("touchStart", [{ x, y }]);
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        await touch("touchMove", [{ x: x + dx, y }]);
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        await touch(end, []);
      };
      const play = page.locator(".transport button").first();
      await page.waitForSelector(
        '.transport button[aria-label="Play (space)"]',
      );
      await page.locator(".cover .start").waitFor();
      assert.match(
        (await page.locator(".slider-thumb").getAttribute("aria-valuetext")) ??
          "",
        /, turn 2 of 2$/,
      );

      await brush(2, "touchEnd");
      await play.tap();
      await page.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: 3000,
      });

      // Paused, then a scrub the system cancels: no finger lifts, and
      // Radix ends no slide. Play must still play.
      await play.tap();
      await page.waitForSelector('.transport button[aria-label^="Play"]');
      await brush(-30, "touchCancel");
      await play.tap();
      await page.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: 3000,
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  void test("the browser window's Share hands over the page", async () => {
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const root = path.join(home, "sessions");
    await story(root, "download");
    const server = new LocalServer({ port: 0, root });
    const url = await server.start();
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 628 },
        acceptDownloads: true,
      });
      await page.goto(`${url}/s/download`);
      const button = page.locator('.transport button[aria-label="Share"]');
      await button.waitFor();
      // Among the bar's buttons: after the chapters, before fullscreen,
      // and no Download of its own: the files are Share's.
      const order = await page.$$eval(".transport button", (bs) =>
        bs.map((b) => b.getAttribute("aria-label")),
      );
      assert.deepEqual(order.slice(-3), ["Chapters", "Share", "Fullscreen"]);
      assert.ok(!order.includes("Download"), order.join(", "));
      await button.click();
      await page.waitForSelector(".vm-menu");
      const items = await page.$$eval(".vm-menu a", (as) =>
        as.map((a) => [a.textContent, a.getAttribute("href")]),
      );
      assert.deepEqual(items, [
        ["Web page (HTML)", `${url}/api/sessions/download/export.html`],
        ["Video (MP4)", `${url}/api/sessions/download/export.mp4`],
      ]);
      await page.screenshot({ path: path.join(out, "share-menu.png") });
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.click("text=Web page (HTML)"),
      ]);
      assert.equal(download.suggestedFilename(), "gradient-descent.html");
      const saved = path.join(home, download.suggestedFilename());
      await download.saveAs(saved);
      assert.match(
        await fs.readFile(saved, "utf8"),
        /<title>Gradient descent<\/title>/,
      );
    } finally {
      await browser.close();
      await server.stop();
    }
  });

  void test("in WebKit, a finger opens the bar's menus on their buttons and just beside them, inline and fullscreen", async () => {
    // As on an iPad: beside a small button, WebKit gives a tap's
    // pointerdown to the bar under the finger and moves only its click
    // onto the button, a click Radix's DropdownMenu never answered.
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const root = path.join(home, "sessions");
    await story(root, "tapped", { cited: true });
    const server = new LocalServer({ port: 0, root });
    const url = await server.start();
    const browser = await launchWebkit();
    try {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 628 },
        hasTouch: true,
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${url}/s/tapped`);
      const menus = ["Chapters", "Share", "Sources"];
      /** Each menu, tapped on its button and just beside it: open, then closed. */
      const tapEach = async (mode: string) => {
        for (const name of menus) {
          const box = (await page
            .locator(`.transport button[aria-label="${name}"]`)
            .boundingBox())!;
          const y = box.y + box.height / 2;
          for (const [where, x] of [
            ["on it", box.x + box.width / 2],
            ["beside it", box.x + box.width + 3],
          ] as const) {
            const under = await page.evaluate(
              ([px, py]) =>
                document.elementFromPoint(px!, py!)?.closest("button") ?? null,
              [x, y],
            );
            assert.equal(under === null, where === "beside it", where);
            const said = `${mode}, ${name}: a tap ${where}`;
            await page.touchscreen.tap(x, y);
            await page
              .getByRole("menu")
              .waitFor({ timeout: 5000 })
              .catch(() => assert.fail(`${said} opened no menu`));
            if (where === "beside it") {
              await page.screenshot({
                path: path.join(out, `tapped-${mode}-${name}.png`),
              });
            }
            await page.touchscreen.tap(x, y);
            await page
              .getByRole("menu")
              .waitFor({ state: "detached", timeout: 5000 })
              .catch(() => assert.fail(`${said}, then another, left it open`));
          }
        }
      };
      await page.waitForSelector('.transport button[aria-label="Sources"]');
      await tapEach("inline");
      const full = (await page
        .locator('.transport button[aria-label="Fullscreen"]')
        .boundingBox())!;
      await page.touchscreen.tap(
        full.x + full.width / 2,
        full.y + full.height / 2,
      );
      await page.waitForFunction(() => document.fullscreenElement !== null);
      await tapEach("fullscreen");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server.stop();
    }
  });

  void test("framed as the site frames it, it plays in the system's theme, and the page keeps the person's captions", async () => {
    const home = await tempDir("vizmode-e2e-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const s = await story(path.join(home, "sessions"), "framed", {
      long: true,
    });
    const { file } = await writePage(s, path.join(home, "story.html"));
    const play = await fs.readFile(file);
    // The site's own keeper of the person's settings (packages/site's
    // prefs.ts), bundled as the site bundles it.
    const site = fileURLToPath(new URL("../../site/", import.meta.url));
    const keeper = await build({
      stdin: {
        contents: `
          import { keepPrefs } from "./src/prefs.ts";
          for (const frame of document.querySelectorAll("iframe")) {
            keepPrefs(frame);
            frame.src = frame.dataset.src;
          }`,
        resolveDir: site,
        loader: "ts",
      },
      bundle: true,
      format: "esm",
      write: false,
      target: "es2022",
    });
    // Two players on one page, as the home page's conversation has.
    const sitePage = `<!doctype html><meta charset="utf-8"><title>The site</title>
<style>iframe{border:0;width:640px;height:404px;display:block}</style>
<iframe id="a" sandbox="${STORY_SANDBOX}" allow="autoplay" data-src="/play#turn=b1"></iframe>
<iframe id="b" sandbox="${STORY_SANDBOX}" allow="autoplay" data-src="/play#turn=b2"></iframe>
<script type="module" src="/keeper.js"></script>`;
    const server = http.createServer((req, res) => {
      const at = new URL(req.url ?? "/", "http://site").pathname;
      if (at === "/play") {
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": STORY_CSP,
        });
        res.end(play);
      } else if (at === "/keeper.js") {
        res.writeHead(200, { "content-type": "text/javascript" });
        res.end(keeper.outputFiles[0]!.text);
      } else {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(sitePage);
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const browser = await launchChromium();
    try {
      const context = await browser.newContext({
        viewport: { width: 700, height: 860 },
        colorScheme: "light",
      });
      const page = await context.newPage();
      await page.addInitScript(autoplayPolicy);
      await page.addInitScript(keepCaptions);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${origin}/`);
      const [a, b] = await players(page);

      // The system's light, then its dark, as it changes: no setting of
      // the site's own holds a story dark.
      for (const f of [a, b]) {
        await f.waitForFunction(
          () => document.documentElement.dataset.theme === "light",
        );
        await settled(f);
      }
      await settled(page);
      await page.screenshot({ path: path.join(out, "framed-light.png") });
      await page.emulateMedia({ colorScheme: "dark" });
      for (const f of [a, b]) {
        await f.waitForFunction(
          () => document.documentElement.dataset.theme === "dark",
        );
        await settled(f);
      }
      await settled(page);
      await page.screenshot({ path: path.join(out, "framed-dark.png") });

      // Captions are on until the person turns them off. Turned off in
      // one player, they go off in the other, and the page keeps them.
      await captionsAre(a, true);
      await setCaptions(a, false);
      await captionsAre(a, false);
      await captionsAre(b, false);
      assert.deepEqual(
        JSON.parse(
          (await page.evaluate(() => localStorage.getItem("vizmode-prefs"))) ??
            "null",
        ),
        { captionsOn: false, muted: false },
      );

      // A new page, as every page of the site is: still off, in both.
      await page.reload();
      const [a2, b2] = await players(page);
      await captionsAre(a2, false);
      await captionsAre(b2, false);
      // Played, it shows no captions, though its lines are spoken.
      // The turn rests at its start, as a video does, so its one button
      // plays it.
      await a2.click('.transport button[aria-label="Play (space)"]');
      await a2.waitForSelector('.transport button[aria-label="Pause (space)"]');
      // A second into its first line, its voice started, and no caption,
      // then or before.
      await a2.waitForFunction(
        () =>
          (window as unknown as { started: { count: number } }).started.count >
            0 &&
          Number(
            document
              .querySelector(".scrubber [role=slider]")
              ?.getAttribute("aria-valuenow"),
          ) >= 1,
        undefined,
        { timeout: 5000 },
      );
      assert.deepEqual(await saidIn(a2, 0), [], "no captions, as chosen");
      assert.equal(await a2.$(".caption"), null, "no captions, as chosen");
      // Muted, nothing of it can be heard: its words show, and the
      // captions switch, held on, says why, without changing the choice.
      await a2.click(
        '.transport button[aria-label="Mute"][aria-pressed="false"]',
      );
      await captionsAre(a2, true);
      await captionsHeld(a2, "Always on while muted.");
      assert.equal(
        (await saidIn(a2, 1, 2000))[0],
        "Here is a loss curve: a bowl.",
      );
      await page.screenshot({ path: path.join(out, "framed-muted.png") });
      await a2.click(
        '.transport button[aria-label="Mute"][aria-pressed="true"]',
      );
      await captionsAre(a2, false);

      // Turned back on, they stay on.
      await setCaptions(b2, true);
      await captionsAre(a2, true);
      await page.reload();
      const [a3] = await players(page);
      await captionsAre(a3, true);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      server.close();
    }
  });
});

/** The page's two story frames, once each has drawn its bar. */
async function players(page: Page): Promise<[Frame, Frame]> {
  const frames: Frame[] = [];
  for (const id of ["a", "b"]) {
    const handle = await page.waitForSelector(`iframe#${id}`);
    const frame = await handle.contentFrame();
    assert.ok(frame !== null);
    await frame.waitForSelector(".transport");
    frames.push(frame);
  }
  return [frames[0]!, frames[1]!];
}

/** Waits until the player's captions show (`on`) or not, as its button says. */
async function captionsAre(frame: Frame, on: boolean): Promise<void> {
  await frame
    .locator(
      `.transport .captions-button[data-captions="${on ? "on" : "off"}"]`,
    )
    .waitFor();
}

/**
 * Opens the captions button's popover, as a person does: it holds the
 * captions switch. Answers the switch, and a way to close it again.
 */
async function captionsPopover(frame: Frame) {
  await frame.click(".transport .captions-button");
  const popover = frame.getByRole("dialog", { name: /^Captions/ });
  await popover.waitFor();
  const captions = popover.getByRole("switch", { name: /^Captions/ });
  await captions.waitFor();
  return {
    popover,
    captions,
    close: async () => {
      await frame.page().keyboard.press("Escape");
      await popover.waitFor({ state: "detached" });
    },
  };
}

/** Turns captions on or off with the switch in the captions popover. */
async function setCaptions(frame: Frame, on: boolean): Promise<void> {
  const { captions, close } = await captionsPopover(frame);
  if ((await captions.getAttribute("aria-checked")) !== String(on)) {
    await captions.click();
  }
  await close();
}

/**
 * The captions switch held on, as it is when nothing can be heard: on,
 * not to be turned off, and saying why.
 */
async function captionsHeld(frame: Frame, why: string): Promise<void> {
  const { popover, captions, close } = await captionsPopover(frame);
  assert.equal(await captions.getAttribute("aria-checked"), "true");
  assert.equal(await captions.isDisabled(), true);
  await popover.getByText(why).waitFor();
  await close();
}
