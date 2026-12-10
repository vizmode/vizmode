/**
 * Running out of voice minutes, as the owner of a story meets it
 * (packages/site/design/upgrade/DECISIONS.md), through the whole local
 * stack: vizmode-mcp with the test voice, vizmode-auth with 15 free
 * minutes and billing on (test keys, Stripe's API faked by the network
 * guard), and the site as `pnpm build` built it, in Chromium and
 * WebKit, at a desktop's width and a phone's, light and dark.
 *
 * Sam tells a story through MCP, as claude.ai does, and every state is
 * the server's own, reached as a person reaches it:
 *
 * - healthy: nothing in the player, no badge, no menu row;
 * - low, after a long beat spends all but about 5 minutes: "5 minutes
 *   left" in the player, its sheet, a blue badge, and the menu's row;
 * - out, after a beat in a second reply spends the rest and leaves
 *   lines with captions: "Captions only", its sheet (the frame's
 *   popover on a desktop, the page's own sheet on a phone), an orange
 *   badge, "None left until …", and Account's calm line; in Claude,
 *   only the latest reply's view shows the pill;
 * - a visitor to the story, shared by link, sees none of it;
 * - a maintainer's grant, standing in for a purchase, and the story
 *   opened: "Voicing this story" in every player and in Claude's latest
 *   view, until the lines are voiced, and then nothing. This stack's
 *   port carries no WebSocket, so the site's pages learn the voice state
 *   as they open; Claude's view, which looks for changes, follows it
 *   live (the live socket's "voice" messages are host-local's
 *   meter.test.ts's);
 * - bought through Checkout: Account says the minutes are here, and
 *   when the lines that showed captions are voiced.
 *
 * axe finds nothing on any of it. Needs `pnpm build`. VIZMODE_SHOTS=
 * <dir> keeps a picture of each state in each setting, named as the
 * design's mockups are, to look at beside them.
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
  "running out of voice minutes",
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

    before(async () => {
      r = await running(FREE, {
        mcp: { VIZMODE_TEST_FAULTS: `test-voice,voice-ms:${VOICE_MS}` },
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

    void test("healthy: nothing in the player, no badge, no menu row", async () => {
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
      await each(async (b, setting, context) => {
        const { page, player, frame } = await storyPage(context);
        assert.equal(await player.locator(".minutes-pill").count(), 0);
        await cleanAll(page, frame, `healthy, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "healthy", setting, b));
        const { avatar } = await openMenu(page);
        assert.equal(await avatar.getAttribute("data-minutes"), null);
        assert.equal(
          await page.getByRole("menuitem", { name: /Voice minutes/ }).count(),
          0,
        );
        await snap(page, named("menu", "healthy", setting, b, false));
        await page.keyboard.press("Escape");
        await account(page, r.site);
        assert.equal(await page.locator("[data-out]").count(), 0);
        await page
          .getByText(/^Refills on /)
          .first()
          .waitFor();
        await snap(page, named("account", "healthy", setting, b, false));
      });
    });

    void test("low: 5 minutes left in the player, its sheet, the badge and the menu's row, and Account", async () => {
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
        const { page, player, frame } = await storyPage(context);
        const pill = player.locator('.minutes-pill[data-minutes="low"]');
        await pill.waitFor();
        assert.equal(
          await pill.getAttribute("aria-label"),
          "Voice minutes: 5 minutes left",
        );
        if (!setting.phone) {
          assert.equal((await pill.textContent())?.trim(), "5 minutes left");
        }
        await cleanAll(page, frame, `low, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "low", setting, b));
        // Its sheet: the frame's popover on a desktop, the page's own on a phone.
        await push(pill);
        const text = `5 of your 15 free minutes are left for ${monthNow()}, about two stories. When they run out, new lines show captions until they refill on ${refillDay()}.`;
        if (setting.phone) {
          const sheet = page.getByRole("dialog", {
            name: "Your voice minutes",
          });
          await sheet.waitFor();
          await sheet.getByText(text).waitFor();
          await clean(page, `low sheet, ${setting.name}, ${b.name}`);
        } else {
          const sheet = player.getByRole("dialog", {
            name: "Your voice minutes",
          });
          await sheet.waitFor();
          await sheet.getByText(text).waitFor();
          assert.equal(
            await sheet
              .getByRole("link", { name: "Get more minutes" })
              .getAttribute("data-variant"),
            null,
            "secondary while only low",
          );
          await cleanAll(page, frame, `low sheet, ${setting.name}, ${b.name}`);
        }
        await snap(page, named("player", "low-sheet", setting, b));
        await page.keyboard.press("Escape");
        await page.reload();
        await pageAwake(page);
        const { avatar } = await openMenu(page);
        assert.equal(await avatar.getAttribute("data-minutes"), "low");
        assert.match(
          (await avatar.getAttribute("aria-label")) ?? "",
          /^Account, @[\w-]+, voice minutes low$/,
        );
        await page
          .getByRole("menuitem", { name: /Voice minutes\s*5 minutes left/ })
          .waitFor();
        await clean(page, `low menu, ${setting.name}, ${b.name}`);
        await snap(page, named("menu", "low", setting, b, false));
        await page.keyboard.press("Escape");
        await account(page, r.site);
        await page
          .getByText(`About two stories’ worth. Refills on ${refillDay()}.`)
          .waitFor();
        assert.match(
          (await page.locator("[data-free-left]").textContent()) ?? "",
          /5\s+of 15 minutes left/,
        );
        await clean(page, `low account, ${setting.name}, ${b.name}`);
        await snap(page, named("account", "low", setting, b, false));
      });
    });

    void test("out: captions only in the latest view, its sheet, the badge and row, and Account's calm line", async () => {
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
        /\nvoice: paused: the user's voice minutes are used up \(this month's free 15, and none bought\)/,
      );
      const m = await settled();
      assert.equal(m.state, "out");
      const pillText = "Captions only";
      const sheetText = `Your voice minutes for ${monthNow()} are used up, so new lines show captions. Once your free minutes refill on ${refillDay()}, or once you get more, they’re voiced the next time you open or play this story.`;
      // Claude's view of the story is told of the voice, its owner's.
      const viewState = await call(sam.client, "scene_view_state", {
        session: story,
      });
      const told = viewState.structured?.["voice"] as
        | { state?: string; held?: number }
        | undefined;
      assert.deepEqual(
        [told?.state, (told?.held ?? 0) > 0],
        ["out", true],
        JSON.stringify(viewState.structured?.["voice"]),
      );
      // In Claude: only the latest reply's view shows the pill.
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
            // The earlier view has had every look it needs to know its
            // reply is over: none shows.
            await earlier.view.waitForFunction(
              () => document.querySelector(".transport") !== null,
            );
            assert.equal(
              await earlier.view.locator(".minutes-pill").count(),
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
            const pill = latest.view.locator(
              '.minutes-pill[data-minutes="out"]',
            );
            await pill.waitFor({ timeout: 30_000 });
            const found = await audit(latest.view);
            assert.deepEqual(
              found,
              [],
              `Claude's view, ${size} ${theme} ${b.name}: ${JSON.stringify(found)}`,
            );
            const shot = (state: string) =>
              snap(
                latest.host,
                `chat-${size === "phone" ? "phone-" : ""}${state}-${theme}-${b.name}`,
              );
            await shot("out");
            await push(pill);
            const sheet = latest.view.getByRole("dialog", {
              name: "Captions only, for now",
            });
            await sheet.waitFor();
            await sheet.getByText(sheetText).waitFor();
            const inSheet = await audit(latest.view);
            assert.deepEqual(
              inSheet,
              [],
              `Claude's sheet, ${size} ${theme} ${b.name}: ${JSON.stringify(inSheet)}`,
            );
            await shot("sheet");
            // Get more minutes asks the host to open Account's minutes.
            await press(sheet.getByRole("link", { name: "Get more minutes" }));
            await latest.host.waitForFunction(() =>
              (window as unknown as { opened: string[] }).opened.some((u) =>
                u.endsWith("/account#minutes"),
              ),
            );
            // WebKit reports each property of the host's window the
            // view's interpreter (sval) tries as it copies the globals,
            // though the view catches it (share-view.e2e.ts): nothing
            // of the minutes'.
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
        const pill = player.locator('.minutes-pill[data-minutes="out"]');
        await pill.waitFor();
        assert.equal(
          await pill.getAttribute("aria-label"),
          "Captions only: out of voice minutes",
        );
        if (!setting.phone) {
          assert.equal((await pill.textContent())?.trim(), pillText);
        }
        await cleanAll(page, frame, `out, ${setting.name}, ${b.name}`);
        await snap(page, named("player", "out", setting, b));
        await push(pill);
        const where = setting.phone ? page : player;
        const sheet = where.getByRole("dialog", {
          name: "Captions only, for now",
        });
        await sheet.waitFor();
        await sheet.getByText(sheetText).waitFor();
        const more = sheet.getByRole("link", { name: "Get more minutes" });
        assert.equal(await more.getAttribute("data-variant"), "primary");
        if (setting.phone) {
          await clean(page, `out sheet, ${setting.name}, ${b.name}`);
        } else {
          await cleanAll(page, frame, `out sheet, ${setting.name}, ${b.name}`);
        }
        await snap(page, named("player", "sheet", setting, b));
        // Get more minutes: Account's minutes, in this tab.
        await push(more);
        await page.waitForURL(`${r.site}/account#minutes`);
        await page.locator("#minutes [data-out]").waitFor();
        await page
          .getByText(
            "Until your free minutes refill or you buy minutes, new lines show captions. Then they’re voiced the next time you open or play their story.",
          )
          .waitFor();
        assert.equal(
          await page
            .locator('#minutes [data-out][data-tone="attention"]')
            .count(),
          0,
          "said calmly",
        );
        await pageAwake(page);
        await clean(page, `out account, ${setting.name}, ${b.name}`);
        await snap(page, named("account", "out", setting, b, false));
        const { avatar } = await openMenu(page);
        assert.equal(await avatar.getAttribute("data-minutes"), "out");
        assert.match(
          (await avatar.getAttribute("aria-label")) ?? "",
          /^Account, @[\w-]+, out of voice minutes$/,
        );
        await page
          .getByRole("menuitem", {
            name: new RegExp(`Voice minutes\\s*None left until ${refillDay()}`),
          })
          .waitFor();
        await clean(page, `out menu, ${setting.name}, ${b.name}`);
        await page.goto(`${r.site}/mine/${story}`);
        await pageAwake(page);
        await openMenu(page);
        await snap(page, named("menu", "out", setting, b, false));
      });
    });

    void test("visitors: a story shared by link shows none of it, while its owner is out", async () => {
      const shared = await call(sam.client, "scene_view_set_sharing", {
        session: story,
        shared: true,
      });
      assert.equal(shared.isError, false, shared.text);
      const link = new URL(shared.structured?.["url"] as string);
      for (const b of browsers) {
        const context = await b.b.newContext({
          viewport: { width: 1280, height: 900 },
        });
        const page = await context.newPage();
        await page.goto(`${r.site}${link.pathname}`);
        const player = page.frameLocator(".player iframe");
        await player.locator(".transport").waitFor({ timeout: 60_000 });
        assert.equal(await player.locator(".minutes-pill").count(), 0);
        assert.equal(await page.locator(".vm-avatar-button").count(), 0);
        await context.close();
      }
      // The owner, all the while, is out.
      assert.equal((await minutes()).state, "out");
    });

    void test("a grant standing in for a purchase: the story is voiced as it opens, then the pill goes", async () => {
      // Claude's latest view, out, watching the story as it does.
      const claude = await openView(
        browsers[0]!.b,
        hostPort,
        sam.client,
        html,
        views[1]!.shown,
        { viewport: { width: 1280, height: 900 }, width: 720, theme: "light" },
      );
      await claude.view
        .locator('.minutes-pill[data-minutes="out"]')
        .waitFor({ timeout: 30_000 });
      // An opening voices again at most every half minute.
      await new Promise((done) => setTimeout(done, 31_000));
      const granted = await r.s.fetch(`${MCP}/review/minutes/${samId}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${REVIEW_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ grant: 70, note: "the e2e's purchase" }),
      });
      assert.equal(granted.status, 200, await granted.text());
      // The story opened: its lines without voice are voiced. Once the
      // server says they are being made, every player opened says so
      // while they are, in every browser and setting at once. (This
      // stack's port carries no WebSocket, so a page here learns it as it
      // opens, not live; Claude's view, which looks for changes, learns
      // it live.)
      const opener = await signedIn(browsers[0]!, SETTINGS[0]);
      await storyPage(opener);
      for (let tries = 0; ; tries++) {
        const viewState = await call(sam.client, "scene_view_state", {
          session: story,
          known: "",
        });
        const v = viewState.structured?.["voice"] as
          | { voicing?: number }
          | undefined;
        if ((v?.voicing ?? 0) > 0) {
          break;
        }
        assert.ok(tries < 40, `never voicing: ${JSON.stringify(v)}`);
        await new Promise((done) => setTimeout(done, 250));
      }
      await opener.close();
      const open = await Promise.all(
        browsers.flatMap((b) =>
          SETTINGS.map(async (setting) => {
            const context = await signedIn(b, setting);
            const { page, player } = await storyPage(context);
            return { b, setting, page, player, context };
          }),
        ),
      );
      for (const o of open) {
        const pill = o.player.locator('.minutes-pill[data-minutes="voicing"]');
        await pill.waitFor({ timeout: 5_000 });
        assert.equal(await pill.getAttribute("role"), "status");
        if (!o.setting.phone) {
          assert.equal(
            (await pill.textContent())?.trim(),
            "Voicing this story",
          );
        }
        await snap(o.page, named("player", "voicing", o.setting, o.b));
      }
      await claude.view
        .locator('.minutes-pill[data-minutes="voicing"]')
        .waitFor({ timeout: 15_000 });
      await snap(claude.host, "chat-voicing-light-chromium");
      // Voiced: the pill goes, with nothing to say, in Claude's view as it
      // looks, and in each player as it next opens.
      await claude.view
        .locator(".minutes-pill")
        .waitFor({ state: "detached", timeout: 2 * VOICE_MS + 30_000 });
      await snap(claude.host, "chat-voiced-light-chromium");
      const m = await settled();
      assert.equal(m.state, "ok");
      for (const o of open) {
        await o.page.reload();
        await o.player.locator(".transport").waitFor({ timeout: 60_000 });
        await o.page.locator(".player.loaded").waitFor({ timeout: 60_000 });
        assert.equal(await o.player.locator(".minutes-pill").count(), 0);
        await snap(o.page, named("player", "voiced", o.setting, o.b));
        await o.context.close();
      }
      assert.deepEqual(
        claude.errors.filter((e) => !/^Blocked a frame at "null"/.test(e)),
        [],
      );
      await claude.host.context().close();
    });

    void test("bought through Checkout: Account says the minutes are here, and when the lines are voiced", async () => {
      let n = 0;
      await each(async (b, setting, context) => {
        const page = await context.newPage();
        await account(page, r.site, "?billing=done");
        await page
          .getByText("Your minutes appear here as soon as Stripe confirms")
          .waitFor();
        await paid(r.s, samId, `pi_e2e_voice_${++n}`);
        await page
          .getByText(
            "Thank you. Your 70 minutes are here. Lines that showed captions are voiced the next time you open or play their story.",
          )
          .waitFor({ timeout: 40_000 });
        assert.equal(
          await page.getByRole("switch", { name: /^Auto top-up/ }).count(),
          0,
        );
        const avatar = page.locator(".vm-avatar-button");
        assert.equal(await avatar.getAttribute("data-minutes"), null);
        await clean(page, `bought, ${setting.name}, ${b.name}`);
        await snap(page, named("account", "bought", setting, b, false));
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

/** This month's name, in UTC, as the sheet says it. */
function monthNow(): string {
  return new Date().toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
}
