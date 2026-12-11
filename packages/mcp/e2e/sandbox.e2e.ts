/**
 * The sandbox's in-chat view, driven as Claude drives it
 * (notebooks/hosting.md, 2026-12-11, "The sandbox"): a client that
 * shows views adds `/sandbox`, shows a reply and commits a beat, and
 * Claude's host mounts the view the endpoint serves (claude-view.ts).
 * The beat's line has no narration, so the player shows "Captions
 * only", whose sheet says new lines are narrated with the full VizMode
 * added as a custom connector, and whose one button asks the host to
 * open the site's section on it, /mcp#narration. The root's view of the same
 * person shows no such pill. In Chromium and WebKit, at a desktop's
 * width and a phone's, light and dark, axe finding nothing.
 *
 * Needs `pnpm build`. VIZMODE_SHOTS=<dir> keeps a picture of the pill
 * and of its sheet in each setting.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome, Locator, Page } from "playwright-core";
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { press } from "../../host-local/e2e/press.ts";
import { audit } from "../test/axe.ts";
import type { Stack } from "../test/stack.ts";
import {
  SANDBOX_URL,
  built,
  call,
  person,
  refused,
  stack,
} from "../test/stack.ts";
import type { Mount } from "./claude-view.ts";
import { hostServer, openView } from "./claude-view.ts";

const shots = process.env["VIZMODE_SHOTS"];

const BEAT = {
  story: {
    title: "Three dots in a row",
    description: "A story told with captions.",
    category: "math",
  },
  script: [
    { say: "One dot sits alone in the middle of the frame." },
    { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    { say: "Then two more join it, one on each side." },
    { add: { id: "b", use: "Dot", props: { at: [-2, 0] } } },
    { add: { id: "c", use: "Dot", props: { at: [2, 0] } } },
  ],
};

const SHEET =
  "This version of VizMode makes no narration, so new lines play with captions. Narration recorded with the full VizMode still plays. To hear new lines narrated, add the full VizMode as a custom connector: it takes a minute.";

/** The browsers each setting is looked at in. */
type Named = { readonly name: "chromium" | "webkit"; readonly b: Chrome };

/** A person's view of one reply: their client, and its scene_show result. */
interface Shown {
  readonly client: Awaited<ReturnType<typeof person>>["client"];
  readonly html: string;
  readonly shown: { content: unknown; structured: unknown };
}

/** Shows a reply and commits a beat in it, as Claude does. */
async function reply(p: Awaited<ReturnType<typeof person>>): Promise<Shown> {
  const shown = await call(p.client, "scene_show");
  const session = shown.structured?.["session"] as string;
  const r = await call(p.client, "scene_beat", { ...BEAT, session });
  assert.equal(r.isError, false, r.text);
  const html = (
    (await p.client.readResource({ uri: "ui://vizmode/scene.html" }))
      .contents[0] as { text: string }
  ).text;
  return { client: p.client, html, shown };
}

/** Once what opened has landed, as voice-minutes.e2e.ts waits. */
async function landed(page: Page): Promise<void> {
  for (const f of page.frames()) {
    await f
      .evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .map((a) => a.finished.catch(() => undefined)),
        ),
      )
      .catch(() => undefined);
  }
}

/** A picture of the page as it shows now, where pictures are kept. */
async function snap(page: Page, name: string): Promise<void> {
  if (shots === undefined) {
    return;
  }
  fs.mkdirSync(shots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await landed(page);
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
}

/** A press as a person makes it: a click, a tap, or in WebKit a key. */
async function push(button: Locator): Promise<void> {
  const page = button.page();
  if (page.context().browser()?.browserType().name() === "webkit") {
    await press(button);
  } else if (page.viewportSize()!.width < 500) {
    await button.tap();
  } else {
    await button.click();
  }
}

void suite(
  "the sandbox's view",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let browsers: Named[];
    let hostPort: http.Server;
    let sandbox: Shown;
    let voiced: Shown;

    before(async () => {
      s = await stack();
      browsers = [
        { name: "chromium", b: await launchChromium({ scale: 2 }) },
        { name: "webkit", b: await launchWebkit() },
      ];
      hostPort = await hostServer();
      sandbox = await reply(
        await person(s, "ada@example.com", true, "claude-ai", SANDBOX_URL),
      );
      voiced = await reply(
        await person(s, "ada@example.com", true, "claude-ai"),
      );
    });

    after(async () => {
      await sandbox?.client.close();
      await voiced?.client.close();
      for (const b of browsers ?? []) {
        await b.b.close();
      }
      hostPort?.close();
      await s?.server.close();
    });

    void test("captions only, its sheet, and its one button to the site's section on narration", async () => {
      for (const b of browsers) {
        for (const [size, mount] of [
          ["desktop", { viewport: { width: 1280, height: 900 }, width: 720 }],
          [
            "phone",
            { viewport: { width: 390, height: 844 }, width: 330, phone: true },
          ],
        ] as const) {
          for (const theme of ["light", "dark"] as const) {
            const o: Mount = { ...mount, theme };
            const where = `${size} ${theme} ${b.name}`;
            // The root's view shows none.
            const root = await openView(
              b.b,
              hostPort,
              voiced.client,
              voiced.html,
              voiced.shown,
              o,
            );
            await root.view.locator(".transport").waitFor();
            assert.equal(
              await root.view.locator(".minutes-pill").count(),
              0,
              where,
            );
            await root.host.context().close();
            const v = await openView(
              b.b,
              hostPort,
              sandbox.client,
              sandbox.html,
              sandbox.shown,
              o,
            );
            const pill = v.view.locator(
              '.minutes-pill[data-minutes="sandbox"]',
            );
            await pill.waitFor({ timeout: 30_000 });
            if (size === "desktop") {
              assert.equal((await pill.innerText()).trim(), "Captions only");
            }
            assert.match(
              (await pill.getAttribute("aria-label")) ?? "",
              /^Captions only/,
            );
            await landed(v.host);
            const found = await audit(v.view);
            assert.deepEqual(
              found,
              [],
              `the pill, ${where}: ${JSON.stringify(found)}`,
            );
            const shot = (state: string) =>
              snap(
                v.host,
                `chat-${size === "phone" ? "phone-" : ""}${state}-${theme}-${b.name}`,
              );
            await shot("sandbox");
            await push(pill);
            const sheet = v.view.getByRole("dialog", { name: "Captions only" });
            await sheet.waitFor();
            await sheet.getByText(SHEET).waitFor();
            // Contrast is measured once the sheet has finished fading in,
            // not on a color halfway through its transition.
            await landed(v.host);
            const inSheet = await audit(v.view);
            assert.deepEqual(
              inSheet,
              [],
              `the sheet, ${where}: ${JSON.stringify(inSheet)}`,
            );
            await shot("sandbox-sheet");
            // Its one button asks the host to open the site's section.
            const buttons = sheet.getByRole("link");
            assert.equal(await buttons.count(), 1);
            await press(sheet.getByRole("link", { name: "Add narration" }));
            await v.host.waitForFunction(() =>
              (window as unknown as { opened: string[] }).opened.some((u) =>
                u.endsWith("/mcp#narration"),
              ),
            );
            // WebKit reports the view's interpreter trying the host's
            // window as it copies globals (share-view.e2e.ts): nothing
            // of the pill's.
            assert.deepEqual(
              v.errors.filter((e) => !/^Blocked a frame at "null"/.test(e)),
              [],
              where,
            );
            await v.host.context().close();
          }
        }
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
