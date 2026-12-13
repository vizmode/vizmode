/**
 * Text in every script VizMode draws, in real browsers (#208): the
 * local viewer's window and an exported page opened from disk, each in
 * Playwright's Chromium and WebKit, and an MP4 with its captions drawn
 * in. Each draws the whole story's picture and its captions, loading
 * the fonts of the scripts it uses and no others; a story in English
 * loads none. The pictures are saved to look at, right to left and
 * Indic shaping above all: $VIZMODE_E2E_OUT, or a temporary folder.
 * The in-chat view is app.e2e.ts's.
 *
 *     node --test packages/host-local/e2e/scripts.e2e.ts
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { promisify } from "node:util";
import type { Speech, StoryPageData, TTSProvider } from "@vizmode/core";
import { Session, storyVideo } from "@vizmode/core";
import { STORY_ELEMENT } from "@vizmode/core/story";
import type { Browser, Page } from "playwright-core";
import { writePage } from "../src/export.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { LocalServer } from "../src/server.ts";
import { exportVideo, findFfmpeg } from "../src/video.ts";
import { launchChromium, launchWebkit } from "./launch.ts";
import { SCRIPTS_BEAT, SCRIPT_LINES } from "./scripts-story.ts";
import { settled } from "./settled.ts";
import { tempDir } from "../test/temp.ts";

const run = promisify(execFile);
const ffmpeg = await findFfmpeg().catch(() => null);

/** Speech that says each line as silence, a tenth of a second a character. */
const tts: TTSProvider = {
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: silence(chars.length / 10),
      type: "audio/wav",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  },
};

/** A mono 16-bit WAV of silence. */
function silence(seconds: number): Uint8Array {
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
  return new Uint8Array(out);
}

/** A session on disk with one narrated beat. */
async function session(
  root: string,
  id: string,
  beat: unknown,
): Promise<Session> {
  const s = await Session.open(
    id,
    localHost({ session: id, shaper: await loadShaper(), tts, root }),
  );
  const r = await s.submit(beat);
  assert.ok(r.ok, JSON.stringify(r));
  await s.speech(r.beat);
  return s;
}

const ENGINES = [
  ["chromium", launchChromium],
  ["webkit", launchWebkit],
] as const;

/** The scripts' font files a page fetched from the local server. */
function scriptFiles(requests: readonly string[]): string[] {
  return requests
    .map((u) => /\/fonts\/(Noto[\w-]+\.(?:ttf|otf))$/.exec(u)?.[1])
    .filter((f): f is string => f !== undefined);
}

/**
 * Plays the story from its start, saving a picture as each of its
 * captioned lines shows, under `prefix`: `<prefix>-<line>.png`.
 */
async function captureLines(page: Page, prefix: string): Promise<void> {
  const button = page.locator('.transport button[aria-label$="(space)"]');
  for (const [name, line] of Object.entries(SCRIPT_LINES)) {
    // Played on wherever it waits for Play, as a window the browser
    // keeps silent may, however the first press landed.
    const deadline = Date.now() + 30_000;
    while (true) {
      const shown = await page.evaluate(
        () => document.querySelector(".caption")?.textContent ?? null,
      );
      if (shown === line) {
        break;
      }
      assert.ok(Date.now() < deadline, `"${line}" never captioned; "${shown}"`);
      if (
        (await button.count()) > 0 &&
        (await button.getAttribute("aria-label"))?.startsWith("Play") === true
      ) {
        await button.click();
      }
      await page.waitForTimeout(250);
    }
    // The caption's own font, where the system has none, comes a moment later.
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    await page.screenshot({ path: `${prefix}-${name}.png` });
  }
}

/**
 * Plays the story until its picture is drawn: a window the browser
 * keeps silent until a click waits, at its first turn's start, for
 * Play, and a press while it opens may land before it can play.
 */
async function play(page: Page): Promise<void> {
  const button = page.locator('.transport button[aria-label$="(space)"]');
  await button.waitFor();
  const deadline = Date.now() + 30_000;
  while ((await page.$$("svg.stage path")).length === 0) {
    assert.ok(Date.now() < deadline, "the story never drew");
    if (
      (await button.getAttribute("aria-label"))?.startsWith("Play") === true
    ) {
      await button.click();
    }
    await page.waitForTimeout(250);
  }
}

void suite("text in every script", () => {
  void test("the viewer's window draws each script, loading only the fonts its story uses", async () => {
    const home = await tempDir("vizmode-scripts-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const root = path.join(home, "sessions");
    await session(root, "scripts", SCRIPTS_BEAT);
    await session(root, "english", {
      script: [
        { say: "Levers trade distance for force." },
        {
          add: {
            id: "t",
            use: "Text",
            props: { text: "Levers → force × distance" },
          },
        },
      ],
    });
    const server = new LocalServer({ port: 0, root });
    const url = await server.start();
    try {
      for (const [engine, launch] of ENGINES) {
        const browser: Browser = await launch();
        try {
          const page = await browser.newPage({
            viewport: { width: 1280, height: 800 },
          });
          const errors: string[] = [];
          page.on("pageerror", (e) => errors.push(e.message));
          const requests: string[] = [];
          page.on("request", (r) => requests.push(r.url()));

          // A story in English asks for no script's fonts.
          await page.goto(`${url}/s/english`);
          // Played and captioned, its text is shaped, which is when a
          // script's fonts are asked for; the frames after, the requests
          // have been heard.
          await play(page);
          await settled(page);
          assert.deepEqual(scriptFiles(requests), [], engine);

          requests.length = 0;
          await page.goto(`${url}/s/scripts`);
          await play(page);
          await captureLines(page, path.join(out, `viewer-${engine}`));
          await page.waitForSelector(
            '.transport button[aria-label^="Replay"]',
            {
              timeout: 30_000,
            },
          );
          await page.screenshot({
            path: path.join(out, `viewer-${engine}.png`),
          });
          const files = scriptFiles(requests);
          for (const want of [
            "NotoSansHebrew-Regular.ttf",
            "NotoSansArabic-Regular.ttf",
            "NotoSansDevanagari-Regular.ttf",
            "NotoSansCJK-Regular.otf",
            "NotoSansPhoenician-Regular.ttf",
            "NotoSansCuneiform-Regular.ttf",
            "NotoSansEgyptianHieroglyphs-Regular.ttf",
          ]) {
            assert.ok(files.includes(want), `${engine}: ${want} not fetched`);
          }
          // Each once, however many texts and captions draw from it.
          assert.equal(new Set(files).size, files.length, files.join(", "));
          // The picture has every row: none of its texts was left out.
          const rows = await page.$$eval(
            "svg.stage path",
            (paths) => paths.length,
          );
          assert.ok(rows > 200, `${engine}: only ${rows} paths drawn`);
          assert.deepEqual(errors, [], engine);
        } finally {
          await browser.close();
        }
      }
    } finally {
      await server.stop();
    }
  });

  void test("an exported page carries the fonts of the scripts it draws, cut to its text, and draws them with no network", async () => {
    const home = await tempDir("vizmode-scripts-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const root = path.join(home, "sessions");
    const s = await session(root, "exported", SCRIPTS_BEAT);
    const { file, bytes } = await writePage(s, path.join(home, "scripts.html"));
    const english = await session(root, "plain", {
      script: [
        { say: "Levers trade distance for force." },
        { add: { id: "t", use: "Text", props: { text: "Levers" } } },
      ],
    });
    const plain = await writePage(english, path.join(home, "plain.html"));
    const carried = async (f: string) => {
      const html = await fs.readFile(f, "utf8");
      const json = new RegExp(
        `<script type="application/json" id="${STORY_ELEMENT}">(.*?)</script>`,
        "s",
      ).exec(html)![1]!;
      return Object.keys((JSON.parse(json) as StoryPageData).scriptFaces ?? {});
    };
    assert.deepEqual(await carried(plain.file), []);
    const faces = await carried(file);
    for (const want of [
      "hebrew/sans-regular",
      "hanzi/sans-regular",
      "cuneiform/sans-regular",
    ]) {
      assert.ok(faces.includes(want), faces.join(", "));
    }
    // Cut to the story's text: the whole CJK font is 6 MB.
    console.log(
      `scripts page ${bytes} bytes, English page ${plain.bytes} bytes; faces: ${faces.join(", ")}`,
    );
    assert.ok(
      bytes - plain.bytes < 1_500_000,
      `${bytes - plain.bytes} bytes more`,
    );
    for (const [engine, launch] of ENGINES) {
      const browser = await launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 800 },
        });
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        const requests: string[] = [];
        page.on("request", (r) => requests.push(r.url()));
        await page.goto(`file://${file}`);
        await page.waitForSelector(".cover .start");
        await page.waitForSelector("svg.stage path", { state: "attached" });
        await settled(page);
        await page.screenshot({
          path: path.join(out, `export-${engine}-poster.png`),
        });
        await page.click(".cover .start");
        await captureLines(page, path.join(out, `export-${engine}`));
        assert.deepEqual(
          requests.filter((u) => !/^(file|data|blob):/.test(u)),
          [],
          "nothing from the network",
        );
        assert.deepEqual(errors, [], engine);
      } finally {
        await browser.close();
      }
    }
  });

  void test(
    "a video draws each script, with its captions burned in",
    { skip: ffmpeg === null && "no ffmpeg" },
    async () => {
      const home = await tempDir("vizmode-scripts-");
      const out = process.env.VIZMODE_E2E_OUT ?? home;
      const s = await session(
        path.join(home, "sessions"),
        "filmed",
        SCRIPTS_BEAT,
      );
      const file = path.join(home, "scripts.mp4");
      const made = await exportVideo(s, {
        out: file,
        width: 1280,
        fps: 10,
        captions: "burn",
      });
      assert.ok(made.frames > 0);
      // A frame in the middle of each line, where its caption shows.
      const { cues } = (await storyVideo(s, { width: 1280, fps: 10 })).plan;
      for (const [name, line] of Object.entries(SCRIPT_LINES)) {
        const cue = cues.find((c) => c.text === line);
        assert.ok(cue !== undefined, line);
        await run(ffmpeg!, [
          "-v",
          "error",
          "-ss",
          String((cue.start + cue.end) / 2),
          "-i",
          file,
          "-frames:v",
          "1",
          "-y",
          path.join(out, `video-${name}.png`),
        ]);
      }
    },
  );
});
