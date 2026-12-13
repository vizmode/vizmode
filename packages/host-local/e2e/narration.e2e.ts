/**
 * Narration on request in the local window (notebooks/costs.md,
 * 2026-12-11), in Chromium and WebKit, at a desktop's width and a
 * phone's, light and dark:
 *
 * - with no voice on this computer (no ElevenLabs key, or
 *   VIZMODE_TTS=off), the captions button wears its badge, and its
 *   popover says "This story is captions-only" and that narration is
 *   off on this computer, with no button;
 * - the server started again with a voice (the fake one on this
 *   computer, never ElevenLabs): opening the window voices nothing,
 *   and the popover offers "Narrate this story", with no minutes to
 *   spend; pressed, the story is narrated, and the badge goes;
 * - a fully narrated story's popover holds only the captions switch,
 *   and "c" turns captions off and on.
 *
 * axe finds nothing in any of it. Needs `pnpm build` (the viewer).
 * Pictures go to $VIZMODE_SHOTS, when it is set.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { Session } from "@vizmode/core";
import type { Browser, Page } from "playwright-core";
import { audit } from "../../mcp/test/axe.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost, ttsFromEnv } from "../src/host.ts";
import { LocalServer, VIEWER_DIST } from "../src/server.ts";
import { tempDir } from "../test/temp.ts";
import { FAKE_KEY, fakeVoice } from "./fake-voice.ts";
import type { FakeVoice } from "./fake-voice.ts";
import { launchChromium, launchWebkit } from "./launch.ts";
import { press } from "./press.ts";

const shots = process.env["VIZMODE_SHOTS"];
const built = fs.existsSync(path.join(VIEWER_DIST, "index.html"));

const SETTINGS = [
  { name: "desktop-light", width: 1280, height: 820, scheme: "light" },
  { name: "desktop-dark", width: 1280, height: 820, scheme: "dark" },
  { name: "phone-light", width: 390, height: 760, scheme: "light" },
  { name: "phone-dark", width: 390, height: 760, scheme: "dark" },
] as const;

const BEAT = {
  story: { title: "How a cell makes a protein" },
  script: [
    { add: { id: "dot", use: "Dot", props: { at: [0, 0] } } },
    { say: "A ribosome sits on a copy of a gene." },
    { say: "It reads the copy three letters at a time." },
  ],
};

void suite(
  "narration in the local window",
  { skip: !built && "run pnpm build first" },
  () => {
    let root: string;
    let voice: FakeVoice;
    let browsers: { name: string; b: Browser }[];
    let server: LocalServer;
    let id: string;

    before(async () => {
      root = await tempDir("vizmode-narration-e2e-");
      voice = await fakeVoice();
      browsers = [
        { name: "chromium", b: await launchChromium({ scale: 2 }) },
        { name: "webkit", b: await launchWebkit() },
      ];
    });

    after(async () => {
      for (const b of browsers ?? []) {
        await b.b.close();
      }
      await server?.stop();
      await voice?.close();
    });

    /** Starts a server with `tts`, its session live, as `vizmode serve` does. */
    async function serve(tts: ReturnType<typeof ttsFromEnv>): Promise<Session> {
      await server?.stop();
      server = new LocalServer({ root, port: 0 });
      await server.start();
      id ??= "narration-local";
      const host = localHost({
        session: id,
        shaper: await loadShaper(),
        channel: server.channel(id),
        tts,
        root,
      });
      const session = await Session.open(id, host);
      server.attach(session);
      return session;
    }

    async function snap(page: Page, name: string): Promise<void> {
      if (shots === undefined) {
        return;
      }
      fs.mkdirSync(shots, { recursive: true });
      await page.evaluate(() =>
        Promise.all(
          document.getAnimations().map((a) => a.finished.catch(() => null)),
        ),
      );
      await page.screenshot({ path: path.join(shots, `${name}.png`) });
    }

    async function clean(page: Page, what: string): Promise<void> {
      await page.evaluate(() =>
        Promise.all(
          document.getAnimations().map((a) => a.finished.catch(() => null)),
        ),
      );
      const found = await audit(page);
      assert.deepEqual(found, [], `${what}: ${JSON.stringify(found)}`);
    }

    /** The window on the session in each browser and setting. */
    async function each(
      run: (page: Page, where: string, name: string) => Promise<void>,
    ): Promise<void> {
      for (const b of browsers) {
        for (const s of SETTINGS) {
          const context = await b.b.newContext({
            viewport: { width: s.width, height: s.height },
            colorScheme: s.scheme,
            deviceScaleFactor: 2,
          });
          const page = await context.newPage();
          try {
            await page.goto(`${server.url}/s/${id}`);
            await page.locator(".transport").waitFor({ timeout: 60_000 });
            await run(page, `${s.name} ${b.name}`, `${s.name}-${b.name}`);
          } finally {
            await context.close();
          }
        }
      }
    }

    /** The captions button, pressed as a person would. */
    async function openCaptions(page: Page) {
      const button = page.locator(".captions-button");
      await press(button);
      const popover = page.getByRole("dialog", {
        name: /^Captions and narration$|^Captions$/,
      });
      await popover.waitFor();
      return popover;
    }

    void test("no voice on this computer: captions-only, and narration is off here", async () => {
      const session = await serve(null);
      const r = await session.submit(BEAT);
      assert.equal(r.ok, true);
      await session.speech("b1");
      assert.deepEqual(session.voice().why, { none: 2 });
      await each(async (page, where, name) => {
        const button = page.locator(".captions-button[data-badge]");
        await button.waitFor();
        assert.equal(
          await button.getAttribute("aria-label"),
          "Captions and narration: this story is captions-only",
        );
        await clean(page, `no voice, ${where}`);
        await snap(page, `local-off-${name}`);
        const popover = await openCaptions(page);
        await popover.getByText("This story is captions-only").waitFor();
        await popover.getByText("Narration is off on this computer.").waitFor();
        assert.equal(await popover.getByRole("button").count(), 0);
        // No voice at all: captions stay on, and say why.
        const captions = popover.getByRole("switch", { name: /Captions/ });
        assert.equal(await captions.isDisabled(), true);
        await clean(page, `no voice popover, ${where}`);
        await snap(page, `local-off-popover-${name}`);
      });
    });

    void test("with a voice: opening voices nothing; asked, the story is narrated, and the badge goes", async () => {
      const session = await serve(
        ttsFromEnv({
          ELEVENLABS_API_KEY: FAKE_KEY,
          VIZMODE_ELEVENLABS_URL: voice.url,
        }),
      );
      await each(async (page, where, name) => {
        const button = page.locator(".captions-button[data-badge]");
        await button.waitFor();
        const popover = await openCaptions(page);
        await popover.getByText("This story is captions-only").waitFor();
        await popover.getByText("It was made with no voice set up.").waitFor();
        const narrate = popover.getByRole("button", {
          name: "Narrate this story",
        });
        await narrate.waitFor();
        await clean(page, `with a voice, ${where}`);
        await snap(page, `local-narrate-${name}`);
        // A download narrates nothing: Share offers to narrate first, or
        // to download with captions.
        await page.keyboard.press("Escape");
        await popover.waitFor({ state: "detached" });
        await press(page.getByRole("button", { name: "Share" }));
        const menu = page.getByRole("menu");
        await menu.waitFor();
        await menu.getByRole("menuitem", { name: /^Narrate first/ }).waitFor();
        await menu.getByText("Or download with captions, as").waitFor();
        await clean(page, `share, ${where}`);
        await snap(page, `local-share-${name}`);
        await page.keyboard.press("Escape");
      });
      // Opening the window, in every browser and setting, voiced nothing.
      assert.equal(voice.spoken.length, 0);
      let narrated = false;
      await each(async (page, where, name) => {
        if (narrated) {
          // Narrated: no badge, and the popover holds only the switch.
          await page.locator(".captions-button:not([data-badge])").waitFor();
          const popover = await openCaptions(page);
          assert.equal(await popover.locator(".narration-section").count(), 0);
          await clean(page, `narrated, ${where}`);
          await snap(page, `local-voiced-popover-${name}`);
          // "c" turns captions off, and on again.
          await page.keyboard.press("Escape");
          await popover.waitFor({ state: "detached" });
          await page.keyboard.press("c");
          await page.locator(".captions-button[data-captions=off]").waitFor();
          await page.keyboard.press("c");
          await page.locator(".captions-button[data-captions=on]").waitFor();
          return;
        }
        // The answer to the request is held until the badge has gone:
        // while it is held, only the socket's word that the narration
        // is over can take the badge away. So the answer comes after
        // that word, as a loaded machine can deliver them with two
        // lines narrated fast, and it must not bring the badge back
        // (it once stayed up for good).
        /** `promise`, or a failure naming `what` after 30 s. */
        const within = <T>(promise: Promise<T>, what: string) =>
          Promise.race([
            promise,
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error(`${what}, ${where}`)),
                30_000,
              ).unref(),
            ),
          ]);
        let release: () => void;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let delivered: () => void;
        const answered = new Promise<void>((resolve) => {
          delivered = resolve;
        });
        const narrate = /\/api\/sessions\/[\w-]+\/narrate$/;
        await page.route(narrate, async (route) => {
          const answer = await route.fetch();
          await released;
          await route.fulfill({ response: answer });
          delivered();
        });
        const popover = await openCaptions(page);
        await press(
          popover.getByRole("button", { name: "Narrate this story" }),
        );
        await page
          .locator(".captions-button:not([data-badge])")
          .waitFor({ timeout: 30_000 });
        release!();
        await within(answered, "the request's answer never went to the page");
        // Two frames for the view to read the answer and draw it.
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        assert.equal(
          await page.locator(".captions-button[data-badge]").count(),
          0,
          `the badge came back with the request's late answer, ${where}`,
        );
        await page.unroute(narrate);
        narrated = true;
      });
      assert.deepEqual(
        voice.spoken.map((s) => s.text),
        [
          "A ribosome sits on a copy of a gene.",
          "It reads the copy three letters at a time.",
        ],
      );
      assert.equal(session.voice().missing, 0);
    });
  },
);
