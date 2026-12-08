/**
 * A story does no work while it can't be seen (packages/viewer's
 * visibility.ts), in a real browser: scrolled out of view, in a hidden
 * page, or never yet in view on a page of twenty. It draws nothing,
 * works out no frame and asks for none; a Tone at rest goes quiet; and
 * when it can be seen again it draws the moment it is at then. A story
 * playing keeps its narration going out of view, as a video does.
 * Exported stories with a speech stub, served from this computer
 * (visibility.ts); nothing reaches the network. Needs Playwright's
 * Chromium and WebKit.
 *
 *     node --test packages/host-local/e2e/visibility.e2e.ts
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Browser, Frame, Page } from "playwright-core";
import * as Launch from "./launch.ts";
import { refused, watch } from "./offline.ts";
import type { Counts, StoryName } from "./visibility.ts";
import {
  countsOf,
  delta,
  hide,
  play,
  probe,
  serve,
  show,
  stories,
  storyFrames,
  sum,
} from "./visibility.ts";

let server: Awaited<ReturnType<typeof serve>>;
let chromium: Browser;

before(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-"));
  server = await serve(await stories(home));
  chromium = watch(await Launch.launchChromium());
});

after(async () => {
  await chromium?.close();
  await server?.close();
  assert.deepEqual(refused(), [], "requests that left this computer");
});

/** Errors thrown on each page, its frames' too. */
const thrown = new WeakMap<Page, string[]>();

/** A page with the probe in every frame. */
async function open(b: Browser, url: string): Promise<Page> {
  const context = await b.newContext({
    viewport: { width: 1024, height: 700 },
  });
  await context.addInitScript(probe);
  const page = await context.newPage();
  const errors: string[] = [];
  thrown.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  return page;
}

/** Closes a page, which threw nothing. */
async function close(page: Page): Promise<void> {
  await page.context().close();
  assert.deepEqual(thrown.get(page), [], "errors on the page");
}

/**
 * Waits until a frame's story starts another line of narration, and
 * returns what it did meanwhile.
 */
async function nextLine(frame: Frame): Promise<Counts> {
  const a = await countsOf(frame);
  await frame.waitForFunction(
    (n) =>
      (window as unknown as { vizmodeProbe: { sources: number } }).vizmodeProbe
        .sources > n,
    a.sources,
    { timeout: 15_000, polling: 100 },
  );
  return delta(a, await countsOf(frame));
}

/** What `frame` does over `ms`. */
async function over(frame: Frame, ms: number): Promise<Counts> {
  const a = await countsOf(frame);
  await frame.page().waitForTimeout(ms);
  return delta(a, await countsOf(frame));
}

/** Waits for a frame's story to work out a frame past its `from`th. */
async function resumed(frame: Frame, from: number): Promise<void> {
  await frame.waitForFunction(
    (n) =>
      (window as unknown as { vizmodeWork: { evaluations: number } })
        .vizmodeWork.evaluations > n,
    from,
    { timeout: 10_000 },
  );
}

/** Plays a story through to its end, where it rests. */
async function playThrough(frame: Frame): Promise<void> {
  await play(frame);
  await frame.waitForSelector('.transport button[aria-label^="Replay"]', {
    timeout: 20_000,
  });
}

/** The scene's drawing, as its paths. */
function drawing(frame: Frame): Promise<string> {
  return frame.$$eval("svg.stage path", (els) =>
    els.map((el) => el.getAttribute("d")).join(" "),
  );
}

/** Seconds on the bar's clock, "0:07 / 0:18" read as 7. */
async function barTime(frame: Frame): Promise<number> {
  const m = /^(\d+):(\d\d)/.exec((await frame.textContent(".time")) ?? "");
  assert.ok(m !== null);
  return Number(m[1]) * 60 + Number(m[2]);
}

function host(story: StoryName, layout: string, extra = ""): string {
  return `${server.url}/host?story=${story}&layout=${layout}${extra}`;
}

void suite("a story that can't be seen", () => {
  for (const [what, extra] of [
    ["a sandboxed frame", ""],
    ["a same-origin frame, which the browser never slows", "&sandbox=0"],
  ] as const) {
    void test(`scrolled out of view in ${what}, does no work, and draws now's moment when back`, async () => {
      const page = await open(chromium, host("tub", "seen", extra));
      try {
        const frame = storyFrames(page)[0]!;
        await playThrough(frame);
        // At rest, its clock runs: it draws every frame.
        const resting = await over(frame, 500);
        assert.ok(resting.evaluations > 10, `at rest: ${resting.evaluations}`);
        const left = await drawing(frame);
        await page.evaluate(() => scrollTo(0, 2500));
        await page.waitForTimeout(300);
        const away = await over(frame, 6000);
        assert.equal(away.evaluations, 0, "no frame worked out");
        assert.equal(away.draws, 0, "none drawn");
        assert.equal(away.raf, 0, "none asked for");
        // Timers set while it could be seen may still come due, such as
        // the one that lets the audio output go 5 s after the sound
        // stopped (audio.ts), but none is set.
        assert.equal(away.set, 0, "no timer set");
        const was = (await countsOf(frame)).evaluations;
        await page.evaluate(() => scrollTo(0, 0));
        await resumed(frame, was);
        const back = await over(frame, 500);
        assert.ok(back.evaluations > 10, "and on from there");
        assert.notEqual(
          await drawing(frame),
          left,
          "the dots are where they are now, not where they were left",
        );
      } finally {
        await close(page);
      }
    });
  }

  void test("in a hidden page, does no work, and its Tone goes quiet and comes back", async () => {
    const page = await open(chromium, `${server.url}/story/tone`);
    try {
      const frame = page.mainFrame();
      await playThrough(frame);
      await page.waitForTimeout(300);
      assert.equal(
        (await countsOf(frame)).oscillators,
        1,
        "the Tone hums at rest, its pitch on a clock",
      );
      await hide(frame);
      await page.waitForTimeout(300);
      const away = await over(frame, 2000);
      assert.equal(away.ticks, 0);
      assert.equal(away.evaluations, 0);
      assert.equal(away.draws, 0);
      assert.equal(away.oscillators, 0, "the Tone is quiet");
      await show(frame);
      await page.waitForTimeout(300);
      const back = await over(frame, 500);
      assert.ok(back.evaluations > 10);
      assert.equal(back.oscillators, 1, "and hums again");
    } finally {
      await close(page);
    }
  });

  void test("playing, keeps its narration going out of view and in a hidden page, drawing nothing", async () => {
    const page = await open(chromium, host("long", "seen"));
    try {
      const frame = storyFrames(page)[0]!;
      await play(frame);
      await page.waitForTimeout(500);
      const started = await barTime(frame);
      await page.evaluate(() => scrollTo(0, 2500));
      // Out of view at the end of the first turn: the second's line
      // starts, and nothing is drawn.
      const away = await nextLine(frame);
      assert.equal(away.evaluations, 0);
      assert.equal(away.raf, 0);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(400);
      const at = await barTime(frame);
      assert.ok(
        at >= started + 4,
        `the bar reads where the story is now: ${at} s`,
      );
      assert.ok(
        (await frame.$('.transport button[aria-label^="Pause"]')) !== null,
        "still playing",
      );
      // Hidden, as in another tab: the third turn's line starts too.
      await hide(frame);
      const hidden = await nextLine(frame);
      assert.equal(hidden.evaluations, 0);
      assert.equal(hidden.ticks, 0);
      await show(frame);
      await page.waitForTimeout(400);
      assert.ok((await barTime(frame)) >= at + 4);
    } finally {
      await close(page);
    }
  });

  void test("never yet in view, on a page of twenty, costs nothing: the page costs one story", async () => {
    const one = await open(chromium, host("tub", "seen"));
    const many = await open(chromium, host("tub", "many", "&n=20"));
    try {
      await one.waitForTimeout(3000);
      const single = await over(storyFrames(one)[0]!, 2000);
      const frames = storyFrames(many);
      assert.equal(frames.length, 20);
      const counts = async () => Promise.all(frames.map(countsOf));
      const at = await counts();
      await many.waitForTimeout(2000);
      const then = await counts();
      const each = then.map((c, i) => delta(at[i]!, c));
      const whole = sum(each);
      assert.ok(
        whole.evaluations <= single.evaluations * 1.25,
        `twenty cost ${whole.evaluations} evaluations against one's ${single.evaluations}`,
      );
      for (const [i, c] of then.entries()) {
        if (i === 0) {
          continue;
        }
        // Since the page opened: never prepared, never drawn, no sound.
        assert.equal(c.evaluations, 0, `frame ${i} worked out a frame`);
        assert.equal(c.ticks, 0, `frame ${i} ticked`);
        assert.equal(c.audioNodes, 0, `frame ${i} made audio nodes`);
      }
      // Scrolled to, the tenth opens and draws.
      await many.evaluate(() =>
        document.getElementById("f9")!.scrollIntoView(),
      );
      await frames[9]!.waitForSelector(".cover .start", { timeout: 20_000 });
      await resumed(frames[9]!, 0);
    } finally {
      await close(one);
      await close(many);
    }
  });

  void test("in WebKit, scrolled out of view in a sandboxed frame, does no work", async () => {
    const webkit = watch(await Launch.launchWebkit());
    try {
      const page = await open(webkit, host("tub", "seen"));
      const frame = storyFrames(page)[0]!;
      await frame.waitForSelector(".cover .start", { timeout: 20_000 });
      assert.ok((await over(frame, 500)).evaluations > 0);
      await page.evaluate(() => scrollTo(0, 2500));
      await page.waitForTimeout(300);
      const away = await over(frame, 2000);
      assert.equal(away.evaluations, 0);
      assert.equal(away.raf, 0);
      const was = (await countsOf(frame)).evaluations;
      await page.evaluate(() => scrollTo(0, 0));
      await resumed(frame, was);
    } finally {
      await webkit.close();
    }
  });
});
