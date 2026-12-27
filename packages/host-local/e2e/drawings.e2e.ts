/**
 * The code of the drawings a story uses, in real browsers (#244), in
 * Playwright's Chromium and WebKit: the local viewer's window loads it
 * from the server for a story that uses a drawing, and none for one
 * that uses none, and an exported page opened from disk carries it and
 * draws with no network. The site's sandboxed player is
 * sandbox.e2e.ts's, the in-chat view app.e2e.ts's, a beat committed
 * live live.e2e.ts's, and a video video.e2e.ts's. The pictures go to
 * $VIZMODE_E2E_OUT, or a temporary folder.
 *
 *     node --test packages/host-local/e2e/drawings.e2e.ts
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import type { DrawingTable } from "@vizmode/scene";
import type { Page } from "playwright-core";
import { VIEWER_CHUNKS, writePage } from "../src/export.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { LocalServer } from "../src/server.ts";
import { tempDir } from "../test/temp.ts";
import { launchChromium, launchWebkit } from "./launch.ts";
import { settled } from "./settled.ts";

const ENGINES = [
  ["chromium", launchChromium],
  ["webkit", launchWebkit],
] as const;

/** A worm the story's own component draws with, beside a cell. */
const PAIR = `
import { component, z, use } from "vizmode";
export default component({
  props: z.object({}),
  render: () => [use("Annelid", {}, { key: "worm" })],
});`;

const PLAIN = {
  script: [
    { say: "Levers trade distance for force." },
    { add: { id: "t", use: "Text", props: { text: "Levers" } } },
  ],
};

const DRAWN = {
  library: { Pair: PAIR },
  script: [
    { say: "A cell, and a worm." },
    { add: { id: "cell", use: "Cell", place: { at: "left" } } },
    { add: { id: "pair", use: "Pair", place: { at: "right" } } },
  ],
};

async function session(
  root: string,
  id: string,
  beat: unknown,
): Promise<Session> {
  const s = await Session.open(
    id,
    localHost({ session: id, shaper: await loadShaper(), tts: null, root }),
  );
  const r = await s.submit(beat);
  assert.ok(r.ok, JSON.stringify(r));
  return s;
}

/** The families of the drawings' chunks a story of DRAWN needs, sorted. */
async function wanted(): Promise<string[]> {
  const { drawings } = JSON.parse(
    await fs.readFile(path.join(VIEWER_CHUNKS, "drawings.json"), "utf8"),
  ) as DrawingTable;
  return [...new Set([...drawings["Cell"]!, ...drawings["Annelid"]!])].sort();
}

/** The families of the drawings' chunks among requests, sorted. */
const fetched = (requests: readonly string[]): string[] =>
  requests
    .map((u) => /\/viewer\/lib\/(drawing\w+)-/.exec(u)?.[1])
    .filter((f): f is string => f !== undefined)
    .sort();

/** Plays the story, wherever it waits for Play, to its end. */
async function playThrough(page: Page): Promise<void> {
  const button = page.locator('.transport button[aria-label$="(space)"]');
  await button.waitFor();
  const deadline = Date.now() + 60_000;
  while (
    (await button.getAttribute("aria-label"))?.startsWith("Replay") !== true
  ) {
    assert.ok(Date.now() < deadline, "the story never ended");
    if (
      (await button.getAttribute("aria-label"))?.startsWith("Play") === true
    ) {
      await button.click();
    }
    await page.waitForTimeout(250);
  }
  await settled(page);
}

void suite("the code of the drawings a story uses", () => {
  void test("the viewer's window loads it from the server, each part once, and none for a story that uses none", async () => {
    const home = await tempDir("vizmode-drawings-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const root = path.join(home, "sessions");
    await session(root, "plain", PLAIN);
    await session(root, "drawn", DRAWN);
    const server = new LocalServer({ port: 0, root });
    const url = await server.start();
    try {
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
          await page.goto(`${url}/s/plain`);
          await playThrough(page);
          assert.deepEqual(fetched(requests), [], engine);

          requests.length = 0;
          await page.goto(`${url}/s/drawn`);
          await playThrough(page);
          assert.deepEqual(fetched(requests), await wanted(), engine);
          const paths = await page.locator("svg.stage path").count();
          assert.ok(paths > 20, `${engine}: only ${paths} paths drawn`);
          assert.equal(await page.locator(".status").count(), 0);
          await page.screenshot({
            path: path.join(out, `drawings-viewer-${engine}.png`),
          });
          assert.deepEqual(errors, [], engine);
        } finally {
          await browser.close();
        }
      }
    } finally {
      await server.stop();
    }
  });

  void test("an exported page carries it, and draws with no network", async () => {
    const home = await tempDir("vizmode-drawings-");
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const s = await session(path.join(home, "sessions"), "exported", DRAWN);
    const { file } = await writePage(s, path.join(home, "drawn.html"));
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
        await page.click(".cover .start");
        await playThrough(page);
        const paths = await page.locator("svg.stage path").count();
        assert.ok(paths > 20, `${engine}: only ${paths} paths drawn`);
        assert.equal(await page.locator(".status").count(), 0);
        await page.screenshot({
          path: path.join(out, `drawings-export-${engine}.png`),
        });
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
});
