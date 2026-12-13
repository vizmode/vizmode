/**
 * The sandbox endpoint's in-chat view , driven as
 * Claude drives it (notebooks/hosting.md, 2026-12-10; notebooks/costs.md,
 * 2026-12-11): a client that shows views adds the endpoint, shows a
 * reply and commits a beat, and Claude's host mounts the view the
 * endpoint serves (claude-view.ts). The endpoint never voices, so the
 * story is captions-only, its lines kept as made there; asked to narrate
 * through it, the server voices nothing. The captions button wears its
 * badge, and its popover says why and offers one button, Narrate on
 * vizmode.ai: the story's page on the site, opening on its Narrate
 * choice, where its owner can narrate it; never narration here. In
 * Chromium and WebKit, at a desktop's width and a phone's, light and
 * dark, axe finding nothing.
 *
 * Needs `pnpm build`. VIZMODE_SHOTS=<dir> keeps a picture of the badge
 * and of the popover in each setting.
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

const REASON =
  "This version of VizMode makes no narration. Narrate this story on its page, or add the full VizMode as a custom connector.";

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
  "the sandbox endpoint's view",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let browsers: Named[];
    let hostPort: http.Server;
    let unvoiced: Shown;
    let voiced: Shown;

    before(async () => {
      s = await stack();
      browsers = [
        { name: "chromium", b: await launchChromium({ scale: 2 }) },
        { name: "webkit", b: await launchWebkit() },
      ];
      hostPort = await hostServer();
      unvoiced = await reply(
        await person(s, "ada@example.com", true, "claude-ai", SANDBOX_URL),
      );
      voiced = await reply(
        await person(s, "ada@example.com", true, "claude-ai"),
      );
    });

    after(async () => {
      await unvoiced?.client.close();
      await voiced?.client.close();
      for (const b of browsers ?? []) {
        await b.b.close();
      }
      hostPort?.close();
      await s?.server.close();
    });

    void test("captions-only: the badge, and a popover that offers the story's page on the site, never narration", async () => {
      // Asked to narrate through the sandbox, the server voices nothing.
      const session = (unvoiced.shown.structured as { session: string })
        .session;
      const asked = await call(unvoiced.client, "scene_view_narrate", {
        session,
      });
      assert.equal(asked.isError, false, asked.text);
      const state = await call(unvoiced.client, "scene_view_state", {
        session,
        known: "",
      });
      const voice = state.structured?.["voice"] as {
        speaks: boolean;
        missing: number;
        why: Record<string, number>;
      };
      assert.deepEqual(
        { speaks: voice.speaks, missing: voice.missing, why: voice.why },
        { speaks: false, missing: 2, why: { sandbox: 2 } },
      );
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
            const v = await openView(
              b.b,
              hostPort,
              unvoiced.client,
              unvoiced.html,
              unvoiced.shown,
              o,
            );
            const button = v.view.locator(".captions-button[data-badge]");
            await button.waitFor({ timeout: 30_000 });
            assert.equal(
              await button.getAttribute("aria-label"),
              "Captions and narration: this story is captions-only",
            );
            await landed(v.host);
            const found = await audit(v.view);
            assert.deepEqual(
              found,
              [],
              `the badge, ${where}: ${JSON.stringify(found)}`,
            );
            const shot = (state: string) =>
              snap(
                v.host,
                `chat-${size === "phone" ? "phone-" : ""}${state}-${theme}-${b.name}`,
              );
            await shot("sandbox");
            await push(button);
            const popover = v.view.getByRole("dialog", {
              name: "Captions and narration",
            });
            await popover.waitFor();
            await popover.getByText("This story is captions-only").waitFor();
            await popover.getByText(REASON).waitFor();
            await landed(v.host);
            const inPopover = await audit(v.view);
            assert.deepEqual(
              inPopover,
              [],
              `the popover, ${where}: ${JSON.stringify(inPopover)}`,
            );
            await shot("sandbox-popover");
            // Never narration from here: no Narrate action, one button to
            // the story's page on the site, which opens on its Narrate
            // choice, where the owner narrates at a press of their own.
            assert.equal(
              await popover.getByRole("button", { name: /^Narrate$/ }).count(),
              0,
            );
            await press(
              popover.getByRole("button", { name: /^Narrate on / }),
            );
            await v.host.waitForFunction(
              () =>
                (window as unknown as { opened: string[] }).opened.length > 0,
            );
            const [opened] = await v.host.evaluate(
              () => (window as unknown as { opened: string[] }).opened,
            );
            assert.match(opened ?? "", /\/mine\/[\w-]+\?narrate$/, where);
            // WebKit reports the view's interpreter trying the host's
            // window as it copies globals (share-view.e2e.ts): nothing
            // of the popover's.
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
