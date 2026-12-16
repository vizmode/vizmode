/**
 * Narration on request, as the owner of a story meets it
 * (notebooks/costs.md, 2026-12-11): spending voice minutes is the
 * owner's decision, made where they see the cost, and only new beats
 * spend on their own. Through the whole local stack: vizmode-mcp with
 * the test voice, slowed so a story being narrated stays so long enough
 * to see, vizmode-auth with 15 free minutes and billing on (test keys,
 * Stripe's API faked by the network guard), and the site as `pnpm
 * build` built it, in Chromium and WebKit, at a desktop's width and a
 * phone's, light and dark.
 *
 * Sam tells a story through MCP, as claude.ai does, and every state is
 * the server's own, reached as a person reaches it:
 *
 * - fully narrated: the captions button wears no badge, and its
 *   popover holds only the captions switch;
 * - low: the account menu's badge and row and Account, unchanged, and
 *   nothing in the player;
 * - out, after a beat in a second reply spends the rest and leaves
 *   three lines with captions: the captions button's badge in the
 *   latest view only, its popover (the frame's on a desktop, the
 *   page's own sheet on a phone) saying how many lines and why, and
 *   "Get more minutes" to Account;
 * - a visitor to the story, shared by link: no badge, and only the
 *   switch;
 * - minutes come back (a maintainer's grant, standing in for a
 *   purchase): opening and playing the story voice nothing; the popover
 *   offers "Narrate this story" with its cost; asked from Claude's
 *   view, twice, the story is narrated once, every player opened
 *   meanwhile says so, and then the badge goes;
 * - bought through Checkout: Account says the minutes are here.
 *
 * axe finds nothing on any of it. Needs `pnpm build`. VIZMODE_SHOTS=
 * <dir> keeps a picture of each state in each setting.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Client } from "@modelcontextprotocol/client";
import type {
  Browser as Chrome,
  BrowserContext,
  Frame,
  FrameLocator,
  Locator,
  Page,
} from "playwright-core";
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { press } from "../../host-local/e2e/press.ts";
import { VOICE_HOLD_KEY } from "../src/util/voice-hold.ts";
import { audit } from "../test/axe.ts";
import { AUTH, MCP, call, person, refused } from "../test/stack.ts";
import type { Mount } from "./claude-view.ts";
import { hostServer, openView } from "./claude-view.ts";
import { pageAwake } from "./island.ts";
import type { Running, Setting } from "./minutes-stack.ts";
import {
  PER_MINUTE,
  REVIEW_TOKEN,
  SETTINGS,
  account,
  contextFor,
  idOf,
  paid,
  running,
  shots,
  siteBuilt,
} from "./minutes-stack.ts";

/** How long the test voice takes to say a line, so voicing can be seen. */
const VOICE_MS = 30_000;

/** The media bucket, as the test holds the voice with it. */
interface Held {
  put(key: string, value: string): Promise<unknown>;
  delete(key: string): Promise<void>;
}

/** The free minutes, the design's working number. */
const FREE = 15;

/** The browsers each state is looked at in. */
type Named = { readonly name: "chromium" | "webkit"; readonly b: Chrome };

/**
 * A line of narration exactly `n` characters long, as the meter counts
 * them, and unlike every other line (`i`), so none is cached.
 */
function line(n: number, i: number): string {
  const words =
    "the ribosome reads each three letter word and adds one amino acid to the chain ";
  let text = `Part ${i} of the story, where `;
  while (text.length < n) {
    text += words;
  }
  text = text.slice(0, n - 1).trimEnd();
  while (text.length < n - 1) {
    text += "s";
  }
  return `${text}.`;
}

/** Lines that come to exactly `total` characters, none over `most`. */
function linesOf(total: number, first: number, most = 700): string[] {
  const out: string[] = [];
  let left = total;
  for (let i = first; left > 0; i++) {
    // Never a sliver of a line at the end.
    const n = left <= most ? left : left - most < 60 ? left - 60 : most;
    out.push(line(n, i));
    left -= n;
  }
  return out;
}

/** A beat that says `lines`, with a dot to draw. */
function beat(session: string, lines: readonly string[], id: string) {
  return {
    session,
    script: [
      { add: { id, use: "Dot", props: { at: [lines.length - 4, 0] } } },
      ...lines.map((say) => ({ say })),
    ],
  };
}

void suite(
  "narration on request",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let r: Running;
    let browsers: Named[];
    let hostPort: http.Server;
    let sam: Awaited<ReturnType<typeof person>>;
    let samId: string;
    let story: string;
    let html: string;
    const views: {
      client: Client;
      shown: { content: unknown; structured: unknown };
    }[] = [];

    /** Sam's minutes, as the maintainer reads them. */
    async function minutes(): Promise<{
      state: string;
      free: { left: number; allowance: number };
      bought: number;
      held: number;
    }> {
      const res = await r.s.fetch(`${MCP}/review/minutes/${samId}`, {
        headers: { authorization: `Bearer ${REVIEW_TOKEN}` },
      });
      assert.equal(res.status, 200, await res.clone().text());
      return (await res.json()) as never;
    }

    /** Waits until no voice is held for speech under way. */
    async function settled(): Promise<Awaited<ReturnType<typeof minutes>>> {
      let m = await minutes();
      for (let i = 0; i < 300 && m.held > 0; i++) {
        await new Promise((done) => setTimeout(done, 500));
        m = await minutes();
      }
      assert.equal(m.held, 0, "the story's speech is over");
      return m;
    }

    /** A picture of the page as it shows now. */
    async function snap(page: Page, name: string): Promise<void> {
      if (shots === undefined) {
        return;
      }
      fs.mkdirSync(shots, { recursive: true });
      await page.evaluate(() => document.fonts.ready);
      await landed(page);
      await page.screenshot({ path: path.join(shots, `${name}.png`) });
    }

    /** "player-desktop-low-light-chromium", as the mockups are named. */
    function named(
      surface: string,
      state: string,
      setting: Setting,
      browser: Named,
      desktopWord = true,
    ): string {
      const where = setting.phone ? "phone-" : desktopWord ? "desktop-" : "";
      return `${surface}-${where}${state}-${setting.scheme}-${browser.name}`;
    }

    /** A context in `setting` signed in as Sam. */
    function signedIn(b: Named, setting: Setting): Promise<BrowserContext> {
      return contextFor(b.b, setting, sam.browser.cookies(AUTH));
    }

    /** Sam's story's page, its player drawn. */
    async function storyPage(
      context: BrowserContext,
    ): Promise<{ page: Page; player: FrameLocator; frame: Frame }> {
      const page = await context.newPage();
      await page.goto(`${r.site}/mine/${story}`);
      await page.locator(".player.loaded").waitFor({ timeout: 60_000 });
      await pageAwake(page);
      const player = page.frameLocator("[data-shares] iframe");
      await player.locator(".transport").waitFor();
      const frame = await (
        await page.locator("[data-shares] iframe").elementHandle()
      ).contentFrame();
      assert.ok(frame !== null);
      return { page, player, frame };
    }

    /**
     * Once what opened has landed: a sheet or a menu still sliding or
     * fading in is neither pictured nor audited half there.
     */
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

    /** No axe-core violation in the page, saying where any is. */
    async function clean(page: Page, what: string) {
      await landed(page);
      const found = await audit(page);
      if (found.length === 0) {
        return;
      }
      const where = await page.evaluate(
        (targets) =>
          targets.map((t) => {
            const el = document.querySelector(t);
            if (el === null) {
              return t;
            }
            const style = getComputedStyle(el);
            return `${el.outerHTML.slice(0, 200)} color ${style.color} in ${el.closest("[role=menu], [role=dialog]") === null ? "the page" : "a menu or dialog"}`;
          }),
        found.flatMap((v) => v.nodes.map((n) => String(n))),
      );
      assert.deepEqual(
        found,
        [],
        `${what}: ${JSON.stringify(found)} at ${where.join("; ")}`,
      );
    }

    /** No axe-core violation in the page, nor in its player's frame. */
    async function cleanAll(page: Page, frame: Frame, what: string) {
      await clean(page, what);
      const found = await audit(frame);
      assert.deepEqual(
        found,
        [],
        `${what}, the player: ${JSON.stringify(found)}`,
      );
    }

    /** Each browser, in each setting, one after another. */
    async function each(
      run: (
        b: Named,
        setting: Setting,
        context: BrowserContext,
      ) => Promise<void>,
    ): Promise<void> {
      for (const b of browsers) {
        for (const setting of SETTINGS) {
          const context = await signedIn(b, setting);
          try {
            await run(b, setting, context);
          } finally {
            await context.close();
          }
        }
      }
    }

    /**
     * A button pushed as a person would: a click or a tap in Chromium,
     * and in WebKit from the keyboard (press.ts says why), which shows
     * focus rings a pointer doesn't.
     */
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

    /**
     * The account menu, open, on Sam's story's page: by a click, as the
     * mockups show it, its first line not yet highlighted; in WebKit by
     * the keyboard (press.ts says why), which highlights it.
     */
    async function openMenu(page: Page) {
      const avatar = page.locator(".vm-avatar-button");
      await avatar.waitFor();
      await avatar.scrollIntoViewIfNeeded();
      await push(avatar);
      const menu = page.getByRole("menu");
      await menu.waitFor();
      return { avatar, menu };
    }

    /** The mcp Worker's media bucket, where the test holds the voice. */
    async function mediaOf(): Promise<Held> {
      return (
        await r.harness.getWorker<{ media: Held }>("vizmode-mcp").getEnv()
      ).media;
    }

    before(async () => {
      r = await running(FREE, {
        mcp: {
          VIZMODE_TEST_FAULTS: `test-voice,voice-ms:${VOICE_MS},voice-hold`,
        },
      });
      browsers = [
        { name: "chromium", b: await launchChromium({ scale: 2 }) },
        { name: "webkit", b: await launchWebkit() },
      ];
      hostPort = await hostServer();
      sam = await person(r.s, "sam@example.com", true, "claude-ai");
      samId = idOf(sam.browser.cookie(AUTH, "__Host-vizmode-session"));
      const shown = await call(sam.client, "scene_show");
      story = shown.structured?.["session"] as string;
      views.push({ client: sam.client, shown });
      html = (
        (await sam.client.readResource({ uri: "ui://vizmode/scene.html" }))
          .contents[0] as { text: string }
      ).text;
    });

    after(async () => {
      for (const b of browsers ?? []) {
        await b.b.close();
      }
      hostPort?.close();
      r?.port.close();
      await r?.harness.close();
    });

    /**
     * The captions button of a player, and its popover opened as a
     * person opens it: in the player's frame, or, for the owner on a
     * phone, as the page's own sheet over it.
     */
    async function captionsOf(
      where: { page: Page; player: FrameLocator | Frame },
      sheet: boolean,
    ): Promise<Locator> {
      await push(where.player.locator(".captions-button"));
      const popover = (sheet ? where.page : where.player).getByRole("dialog", {
        name: /^Captions( and narration)?$/,
      });
      await popover.waitFor();
      await popover.locator(".captions-panel").waitFor();
      return popover;
    }

    /**
     * A player taken to the end of its story by the scrubber's End, as a
     * person takes it there from the keyboard, and resting there: its
     * button says Replay.
     */
    async function atEnd(player: FrameLocator): Promise<void> {
      const scrubber = player.locator(".scrubber [role=slider]");
      await scrubber.focus();
      await scrubber.press("End");
      await player
        .locator('.transport button[aria-label^="Replay"]')
        .waitFor({ timeout: 10_000 });
    }

    /** The story's narration, as Claude's view of it is told. */
    async function told(): Promise<{
      missing: number;
      why: Record<string, number>;
      narrating?: { done: number; total: number };
    }> {
      const state = await call(sam.client, "scene_view_state", {
        session: story,
        known: "",
      });
      return state.structured?.["voice"] as never;
    }

    void test("fully narrated: no badge, and the popover holds only the captions switch", async () => {
      const first = await call(sam.client, "scene_beat", {
        ...beat(story, ["A ribosome sits on a copy of a gene."], "a"),
        story: {
          title: "How a cell makes a protein",
          description: "From a gene to a chain of amino acids.",
          category: "science",
        },
      });
      assert.equal(first.isError, false, first.text);
      const m = await settled();
      assert.equal(m.state, "ok");
      assert.equal((await told()).missing, 0);
      await each(async (b, setting, context) => {
        const { page, player, frame } = await storyPage(context);
        const button = player.locator(".captions-button");
        await button.waitFor();
        assert.equal(await button.getAttribute("data-badge"), null);
        assert.equal(
          await button.getAttribute("aria-label"),
          "Captions and narration",
        );
        await cleanAll(page, frame, `voiced, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "voiced", setting, b));
        // The page says it is narrated, and its downloads hold narration.
        await page.getByText("Narrated", { exact: true }).first().waitFor();
        await push(player.getByRole("button", { name: "Share" }));
        const share = page.getByRole("dialog", { name: "Share" });
        await share.waitFor();
        await landed(page);
        await push(share.getByRole("button", { name: /^Download/ }));
        const download = page.getByRole("dialog", { name: "Download" });
        await download
          .getByText("Plays offline, narration and captions")
          .waitFor();
        assert.equal(
          await download
            .getByText("Lines with no narration download with captions.", {
              exact: false,
            })
            .count(),
          0,
        );
        await clean(page, `voiced download, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "voiced-download", setting, b));
        await page.keyboard.press("Escape");
        await download.waitFor({ state: "detached" });
        const popover = await captionsOf({ page, player }, setting.phone);
        await popover.getByRole("switch", { name: /^Captions/ }).waitFor();
        assert.equal(await popover.locator(".narration-section").count(), 0);
        if (setting.phone) {
          await clean(page, `voiced popover, ${setting.name}, ${b.name}`);
        } else {
          await cleanAll(
            page,
            frame,
            `voiced popover, ${setting.name}, ${b.name}`,
          );
        }
        await snap(page, named("player", "voiced-popover", setting, b));
        await page.keyboard.press("Escape");
        // Closed, so the avatar's press opens its menu rather than
        // closing the popover as a press outside it.
        await popover.waitFor({ state: "detached" });
        const { avatar } = await openMenu(page);
        assert.equal(await avatar.getAttribute("data-minutes"), null);
        assert.equal(
          await page.getByRole("menuitem", { name: /Voice minutes/ }).count(),
          0,
        );
        await page.keyboard.press("Escape");
      });
    });

    void test("low: the menu's badge and row, and Account, as before; nothing in the player", async () => {
      // All but about 5 minutes and a half, spent.
      const before = await minutes();
      const spend = before.free.left - (5 * PER_MINUTE + 430);
      const long = await call(
        sam.client,
        "scene_beat",
        beat(story, linesOf(spend, 1), "b"),
      );
      assert.equal(long.isError, false, long.text);
      const m = await settled();
      assert.equal(m.state, "low");
      await each(async (b, setting, context) => {
        const { page, player } = await storyPage(context);
        await player.locator(".captions-button").waitFor();
        assert.equal(
          await player.locator(".captions-button[data-badge]").count(),
          0,
          "every line is narrated",
        );
        const { avatar } = await openMenu(page);
        assert.equal(await avatar.getAttribute("data-minutes"), "low");
        await page
          .getByRole("menuitem", { name: /Voice minutes\s*5 minutes left/ })
          .waitFor();
        await clean(page, `low menu, ${setting.name}, ${b.name}`);
        await page.keyboard.press("Escape");
        await account(page, r.site);
        assert.match(
          (await page.locator("[data-free-left]").textContent()) ?? "",
          /5\s+of 15 minutes left/,
        );
        await clean(page, `low account, ${setting.name}, ${b.name}`);
      });
    });

    void test("out: the lines left with captions badge the latest view; its popover says why, and leads to more minutes", async () => {
      // A second reply, whose beat spends exactly what is left and has
      // three lines more, which show captions.
      const shown = await call(sam.client, "scene_show", { session: story });
      assert.equal(shown.structured?.["session"], story);
      views.push({ client: sam.client, shown });
      const before = await minutes();
      const exact = linesOf(before.free.left, 40);
      const held = [1, 2, 3].map((i) => line(140, 60 + i));
      const out = await call(
        sam.client,
        "scene_beat",
        beat(story, [...exact, ...held], "c"),
      );
      assert.equal(out.isError, false, out.text);
      assert.match(
        out.text,
        /\nvoice: paused: the user's voice minutes are used up \(this month's free 15, and none bought\)[^\n]*new beats are narrated again, and the user can narrate these lines from the player's captions button\./,
      );
      const m = await settled();
      assert.equal(m.state, "out");
      const v = await told();
      assert.deepEqual(
        { missing: v.missing, why: v.why },
        { missing: 3, why: { out: 3 } },
      );
      const state = "3 lines have no narration";
      const reason = "Your voice minutes ran out when they were made.";
      // In Claude: only the latest reply's view wears the badge.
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
            const earlier = await openView(
              b.b,
              hostPort,
              sam.client,
              html,
              views[0]!.shown,
              o,
            );
            await earlier.view.locator(".transport").waitFor();
            assert.equal(
              await earlier.view
                .locator(".captions-button[data-badge]")
                .count(),
              0,
            );
            await earlier.host.context().close();
            const latest = await openView(
              b.b,
              hostPort,
              sam.client,
              html,
              views[1]!.shown,
              o,
            );
            const button = latest.view.locator(".captions-button[data-badge]");
            await button.waitFor({ timeout: 30_000 });
            assert.equal(
              await button.getAttribute("aria-label"),
              `Captions and narration: ${state.toLowerCase()}`,
            );
            const where = `Claude's view, ${size} ${theme} ${b.name}`;
            const found = await audit(latest.view);
            assert.deepEqual(found, [], `${where}: ${JSON.stringify(found)}`);
            const shot = (name: string) =>
              snap(
                latest.host,
                `chat-${size === "phone" ? "phone-" : ""}${name}-${theme}-${b.name}`,
              );
            await shot("out");
            const popover = await captionsOf(
              { page: latest.host, player: latest.view },
              false,
            );
            await popover.getByText(state).waitFor();
            await popover.getByText(reason).waitFor();
            await popover
              .getByText("Needs about 1 min. You have none left.")
              .waitFor();
            await landed(latest.host);
            const inPopover = await audit(latest.view);
            assert.deepEqual(
              inPopover,
              [],
              `${where}, the popover: ${JSON.stringify(inPopover)}`,
            );
            await shot("out-popover");
            // Get more minutes asks the host to open Account's minutes.
            await press(
              popover.getByRole("link", { name: "Get more minutes" }),
            );
            await latest.host.waitForFunction(() =>
              (window as unknown as { opened: string[] }).opened.some((u) =>
                u.endsWith("/account#minutes"),
              ),
            );
            assert.deepEqual(
              latest.errors.filter(
                (e) => !/^Blocked a frame at "null"/.test(e),
              ),
              [],
            );
            await latest.host.context().close();
          }
        }
      }
      await each(async (b, setting, context) => {
        const { page, player, frame } = await storyPage(context);
        await player
          .locator(".captions-button[data-badge]")
          .waitFor({ timeout: 60_000 });
        await cleanAll(page, frame, `out, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "out", setting, b));
        // The page says how much is narrated.
        await page
          .getByText(/^\d+ of \d+ lines narrated$/)
          .first()
          .waitFor();
        // Download narrates nothing: the owner's share sheet says the
        // lines download with captions, and how to narrate them first.
        await push(player.getByRole("button", { name: "Share" }));
        const share = page.getByRole("dialog", { name: "Share" });
        await share.waitFor();
        // Landed, so a press finds the row, not the sheet sliding in.
        await landed(page);
        await push(share.getByRole("button", { name: /^Download/ }));
        const download = page.getByRole("dialog", { name: "Download" });
        await download
          .getByText(
            "Lines with no narration download with captions. To narrate them first, use the captions button on the player.",
          )
          .waitFor();
        await download.getByText("Plays offline", { exact: true }).waitFor();
        await clean(page, `out download, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "out-download", setting, b));
        await page.keyboard.press("Escape");
        await download.waitFor({ state: "detached" });
        const popover = await captionsOf({ page, player }, setting.phone);
        await popover.getByText(state).waitFor();
        await popover.getByText(reason).waitFor();
        const more = popover.getByRole("link", { name: "Get more minutes" });
        assert.equal(await more.getAttribute("data-variant"), "primary");
        if (setting.phone) {
          await clean(page, `out sheet, ${setting.name}, ${b.name}`);
        } else {
          await cleanAll(
            page,
            frame,
            `out popover, ${setting.name}, ${b.name}`,
          );
        }
        await snap(page, named("player", "out-popover", setting, b));
        // Get more minutes: Account's minutes, in this tab.
        await push(more);
        await page.waitForURL(`${r.site}/account#minutes`);
        await page.locator("#minutes [data-out]").waitFor();
        await pageAwake(page);
        await clean(page, `out account, ${setting.name}, ${b.name}`);
        const { avatar } = await openMenu(page);
        assert.equal(await avatar.getAttribute("data-minutes"), "out");
        await page
          .getByRole("menuitem", {
            name: new RegExp(`Voice minutes\\s*None left until ${refillDay()}`),
          })
          .waitFor();
        await clean(page, `out menu, ${setting.name}, ${b.name}`);
      });
    });

    void test("visitors: no badge, and the popover holds only the captions switch", async () => {
      const shared = await call(sam.client, "scene_view_set_sharing", {
        session: story,
        shared: true,
      });
      assert.equal(shared.isError, false, shared.text);
      const link = new URL(shared.structured?.["url"] as string);
      for (const b of browsers) {
        for (const setting of SETTINGS) {
          const context = await contextFor(b.b, setting, []);
          const page = await context.newPage();
          await page.goto(`${r.site}${link.pathname}`);
          const player = page.frameLocator(".player iframe");
          await player.locator(".transport").waitFor({ timeout: 60_000 });
          // Pressed once the player shows, as a person sees it. Until it
          // has drawn, it is all but transparent over its poster, and it
          // starts taking presses as its page loads; Chromium drops a
          // press on a cross-origin frame in the moment it starts taking
          // them (notebooks/ci.md, 2026-12-16).
          await page.locator(".player.loaded").waitFor({ timeout: 60_000 });
          await page
            .locator(".player iframe")
            .evaluate((frame) =>
              Promise.all(frame.getAnimations().map((a) => a.finished)),
            );
          const button = player.locator(".captions-button");
          assert.equal(await button.getAttribute("data-badge"), null);
          assert.equal(await button.getAttribute("aria-label"), "Captions");
          const popover = await captionsOf({ page, player }, false);
          assert.equal(await popover.locator(".narration-section").count(), 0);
          await popover
            .getByText("Always on for lines with no narration.")
            .waitFor();
          const frame = await (
            await page.locator(".player iframe").elementHandle()
          ).contentFrame();
          assert.ok(frame !== null);
          await cleanAll(page, frame, `visitor, ${setting.name}, ${b.name}`);
          await snap(page, named("player", "visitor-popover", setting, b));
          await context.close();
        }
      }
      // The owner, all the while, is out.
      assert.equal((await minutes()).state, "out");
    });

    void test("minutes come back: opening and playing voice nothing; the owner narrates the story by hand, once", async () => {
      const granted = await r.s.fetch(`${MCP}/review/minutes/${samId}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${REVIEW_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ grant: 70, note: "the e2e's purchase" }),
      });
      assert.equal(granted.status, 200, await granted.text());
      const before = await minutes();
      // Opened and played in every browser and setting: nothing is voiced.
      await each(async (b, setting, context) => {
        const { page, player, frame } = await storyPage(context);
        await player
          .locator(".captions-button[data-badge]")
          .waitFor({ timeout: 60_000 });
        // At the story's end, by the scrubber's End, once the player says
        // it is there (Replay): the scene drawn whole, never caught
        // writing its text in, under the popover and in its picture.
        await atEnd(player);
        const popover = await captionsOf({ page, player }, setting.phone);
        await popover.getByText("3 lines have no narration").waitFor();
        await popover
          .getByRole("button", { name: "Narrate this story" })
          .waitFor();
        await popover.getByText(/^About 1 min of your \d+$/).waitFor();
        if (setting.phone) {
          await clean(page, `minutes back, ${setting.name}, ${b.name}`);
        } else {
          await cleanAll(
            page,
            frame,
            `minutes back, ${setting.name}, ${b.name}`,
          );
        }
        await snap(page, named("player", "narrate", setting, b));
        await page.keyboard.press("Escape");
        // Played, if it isn't playing already.
        const transport = player.getByRole("button", { name: /\(space\)$/ });
        if (
          !/^Pause/.test((await transport.getAttribute("aria-label")) ?? "")
        ) {
          await push(transport);
        }
      });
      // Come from a view that makes no narration (the sandbox's "Narrate
      // on vizmode.ai"), the page opens on its Narrate choice by itself;
      // nothing is narrated until the owner presses it.
      await each(async (_b, setting, context) => {
        const page = await context.newPage();
        await page.goto(`${r.site}/mine/${story}?narrate`);
        await page.locator(".player.loaded").waitFor({ timeout: 60_000 });
        const player = page.frameLocator("[data-shares] iframe");
        const asked = (setting.phone ? page : player).getByRole("dialog", {
          name: /^Captions( and narration)?$/,
        });
        await asked
          .getByRole("button", { name: "Narrate this story" })
          .waitFor({ timeout: 60_000 });
        await page.close();
      });
      await new Promise((done) => setTimeout(done, 2_000));
      const after = await minutes();
      assert.equal(after.held, 0, "nothing is being voiced");
      assert.equal(after.bought, before.bought, "nothing was spent");
      assert.deepEqual((await told()).why, { out: 3 });
      // The owner asks, in Claude's latest view; asked twice, it is one
      // request.
      const claude = await openView(
        browsers[0]!.b,
        hostPort,
        sam.client,
        html,
        views[1]!.shown,
        { viewport: { width: 1280, height: 900 }, width: 720, theme: "light" },
      );
      const popover = await captionsOf(
        { page: claude.host, player: claude.view },
        false,
      );
      // Held while every player is checked as it narrates, however long
      // that takes under load; let go once they have been.
      const media = await mediaOf();
      await media.put(VOICE_HOLD_KEY, "held");
      await press(popover.getByRole("button", { name: "Narrate this story" }));
      const again = await call(sam.client, "scene_view_narrate", {
        session: story,
      });
      assert.equal(again.isError, false, again.text);
      await popover.getByText("Narrating this story").waitFor();
      await popover.getByText(/^\d of 3 lines$/).waitFor();
      await snap(claude.host, "chat-narrating-light-chromium");
      const during = await told();
      assert.equal(during.narrating?.total, 3);
      // Opened while it is under way, every player says so.
      await each(async (b, setting, context) => {
        const { page, player } = await storyPage(context);
        await player
          .locator(".captions-button[data-badge]")
          .waitFor({ timeout: 60_000 });
        const p = await captionsOf({ page, player }, setting.phone);
        await p.getByText("Narrating this story").waitFor();
        await snap(page, named("player", "narrating", setting, b));
      });
      await media.delete(VOICE_HOLD_KEY);
      // Narrated: the badge goes in Claude's view as it looks.
      await claude.view
        .locator(".captions-button:not([data-badge])")
        .waitFor({ timeout: 2 * VOICE_MS + 60_000 });
      await snap(claude.host, "chat-narrated-light-chromium");
      const done = await settled();
      // Spent once: the three lines' characters, 140 each.
      assert.equal(before.bought - done.bought, 3 * 140);
      assert.equal((await told()).missing, 0);
      assert.deepEqual(
        claude.errors.filter((e) => !/^Blocked a frame at "null"/.test(e)),
        [],
      );
      await claude.host.context().close();
    });

    void test("bought through Checkout: Account says the minutes are here", async () => {
      let n = 0;
      await each(async (b, setting, context) => {
        const page = await context.newPage();
        await account(page, r.site, "?billing=done");
        await page
          .getByText("Your minutes appear here as soon as Stripe confirms")
          .waitFor();
        await paid(r.s, samId, `pi_e2e_voice_${++n}`);
        await page
          .getByText(/^Thank you\. Your 70 minutes are here\./)
          .waitFor({ timeout: 40_000 });
        const avatar = page.locator(".vm-avatar-button");
        assert.equal(await avatar.getAttribute("data-minutes"), null);
        await clean(page, `bought, ${setting.name}, ${b.name}`);
      });
      assert.deepEqual(refused(r.s.server), []);
    });
  },
);

/** When the free minutes refill, in UTC, as the page says it: "January 1". */
function refillDay(): string {
  const d = new Date();
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1),
  ).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
