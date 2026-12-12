/**
 * "Narrate new beats", the person's switch for what new beats spend
 * (notebooks/costs.md), through the whole local stack: vizmode-auth
 * keeps it with the account, and the site shows it in the account menu
 * and on the Account page, in Chromium and WebKit, at a desktop's width
 * and a phone's, light and dark.
 *
 * - On by default, in both places.
 * - Turned off in the menu, the menu stays open and its switch says
 *   off once the service has taken it; the Account page, already open
 *   behind it, follows at once, and so does vizmode-auth.
 * - Turned on again on the Account page, the menu follows.
 * - Without script, the Account page's switch is a form's button that
 *   posts the change and comes back to the minutes.
 *
 * axe finds nothing in any of it. Needs `pnpm build`. VIZMODE_SHOTS=
 * <dir> keeps a picture of each state, the menu open and the Account
 * page's minutes, named `switch-{menu,account}-{on,off}-{scheme}-
 * {desktop,phone}.png` from Chromium.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome, Locator, Page } from "playwright-core";
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { press } from "../../host-local/e2e/press.ts";
import { audit } from "../test/axe.ts";
import { AUTH, MCP, person, refused } from "../test/stack.ts";
import type { Running, Setting } from "./minutes-stack.ts";
import {
  REVIEW_TOKEN,
  SETTINGS,
  account,
  contextFor,
  idOf,
  running,
  shots,
  siteBuilt,
} from "./minutes-stack.ts";

type Named = { readonly name: "chromium" | "webkit"; readonly b: Chrome };

const ON_HINT =
  "New beats are narrated as they’re made, from your voice minutes.";
const OFF_HINT =
  "New beats show captions and use no minutes. Narrate a story from its captions button.";

void suite(
  '"Narrate new beats" in the account menu and on the Account page',
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let r: Running;
    let browsers: Named[];
    let cookies: [string, string][];
    let samId: string;

    /** Sam's switch, as vizmode-auth keeps it. */
    async function kept(): Promise<boolean> {
      const res = await r.s.fetch(`${MCP}/review/minutes/${samId}`, {
        headers: { authorization: `Bearer ${REVIEW_TOKEN}` },
      });
      assert.equal(res.status, 200, await res.clone().text());
      return ((await res.json()) as { narrateNew: boolean }).narrateNew;
    }

    /** Once what opened has landed, never pictured half there. */
    async function landed(page: Page): Promise<void> {
      await page
        .evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .map((a) => a.finished.catch(() => undefined)),
          ),
        )
        .catch(() => undefined);
    }

    async function clean(page: Page, what: string): Promise<void> {
      await landed(page);
      const found = await audit(page);
      assert.deepEqual(found, [], `${what}: ${JSON.stringify(found)}`);
    }

    async function snap(
      page: Page,
      b: Named,
      setting: Setting,
      name: string,
      of?: Locator,
    ): Promise<void> {
      if (shots === undefined || b.name !== "chromium") {
        return;
      }
      fs.mkdirSync(shots, { recursive: true });
      await page.evaluate(() => document.fonts.ready);
      await landed(page);
      const file = path.join(
        shots,
        `switch-${name}-${setting.scheme}-${setting.phone ? "phone" : "desktop"}.png`,
      );
      await (of ?? page).screenshot({ path: file });
    }

    /** Pressed as a person would: a click, a tap, or in WebKit a key. */
    async function push(target: Locator): Promise<void> {
      const page = target.page();
      if (page.context().browser()?.browserType().name() === "webkit") {
        await press(target);
      } else if (page.viewportSize()!.width < 500) {
        await target.tap();
      } else {
        await target.click();
      }
    }

    async function openMenu(page: Page): Promise<Locator> {
      const avatar = page.locator(".vm-avatar-button");
      await avatar.waitFor();
      await avatar.scrollIntoViewIfNeeded();
      await push(avatar);
      const menu = page.getByRole("menu");
      await menu.waitFor();
      return menu;
    }

    before(async () => {
      r = await running(15);
      browsers = [
        { name: "chromium", b: await launchChromium({ scale: 2 }) },
        { name: "webkit", b: await launchWebkit() },
      ];
      const sam = await person(r.s, "sam@example.com", true, "claude-ai");
      cookies = [...sam.browser.cookies(AUTH)];
      samId = idOf(sam.browser.cookie(AUTH, "__Host-vizmode-session"));
    });

    after(async () => {
      for (const b of browsers ?? []) {
        await b.b.close();
      }
      r?.port.close();
      await r?.harness.close();
    });

    void test("on by default; off from the menu, which the page follows; on again from the page, which the menu follows", async () => {
      assert.equal(await kept(), true);
      for (const b of browsers) {
        for (const setting of SETTINGS) {
          const what = `${setting.name}, ${b.name}`;
          const context = await contextFor(b.b, setting, cookies);
          try {
            const page = await context.newPage();
            const errors: string[] = [];
            page.on("pageerror", (e) => errors.push(e.message));
            await account(page, r.site);
            const row = page.locator('[data-setting="narrate"]');
            const onPage = row.getByRole("switch", {
              name: "Narrate new beats",
            });
            assert.equal(await onPage.getAttribute("aria-checked"), "true");
            await row.getByText(ON_HINT).waitFor();
            await onPage.scrollIntoViewIfNeeded();
            await clean(page, `account, on, ${what}`);
            await snap(
              page,
              b,
              setting,
              "account-on",
              page.locator("#minutes"),
            );

            // The menu: on, and turned off there.
            const menu = await openMenu(page);
            const inMenu = menu.getByRole("menuitemcheckbox", {
              name: /Narrate new beats/,
            });
            assert.equal(await inMenu.getAttribute("aria-checked"), "true");
            await inMenu.getByText("Uses voice minutes").waitFor();
            await clean(page, `menu, on, ${what}`);
            await snap(page, b, setting, "menu-on");
            await push(inMenu);
            await page.waitForFunction(
              () =>
                document
                  .querySelector('[role="menuitemcheckbox"]')
                  ?.getAttribute("aria-checked") === "false",
            );
            // The menu stays open, saying what off means.
            await menu.waitFor();
            await inMenu.getByText("New beats show captions").waitFor();
            assert.equal(await kept(), false);
            await clean(page, `menu, off, ${what}`);
            await snap(page, b, setting, "menu-off");
            await page.keyboard.press("Escape");
            await menu.waitFor({ state: "hidden" });

            // The page behind it followed at once.
            assert.equal(await onPage.getAttribute("aria-checked"), "false");
            await row.getByText(OFF_HINT).waitFor();
            await clean(page, `account, off, ${what}`);
            await snap(
              page,
              b,
              setting,
              "account-off",
              page.locator("#minutes"),
            );

            // Kept: a new page says off.
            await account(page, r.site);
            assert.equal(await onPage.getAttribute("aria-checked"), "false");

            // On again from the page; the menu follows.
            await push(onPage);
            await page.waitForFunction(
              () =>
                document
                  .querySelector('[data-setting="narrate"] [role="switch"]')
                  ?.getAttribute("aria-checked") === "true",
            );
            await row.getByText(ON_HINT).waitFor();
            assert.equal(await kept(), true);
            const again = await openMenu(page);
            assert.equal(
              await again
                .getByRole("menuitemcheckbox", { name: /Narrate new beats/ })
                .getAttribute("aria-checked"),
              "true",
            );
            await page.keyboard.press("Escape");
            assert.deepEqual(errors, [], what);
          } finally {
            await context.close();
          }
        }
      }
      assert.deepEqual(refused(r.s.server), []);
    });

    void test("without script, the page's switch posts the change and comes back to the minutes", async () => {
      const chromium = browsers.find((b) => b.name === "chromium")!;
      const context = await chromium.b.newContext({
        javaScriptEnabled: false,
        viewport: { width: 1280, height: 900 },
      });
      try {
        await context.addCookies(
          cookies.map(([name, value]) => ({
            name,
            value,
            domain: "localhost",
            path: "/",
            secure: true,
            httpOnly: true,
            sameSite: "Lax" as const,
          })),
        );
        const page = await context.newPage();
        await page.goto(`${r.site}/account#minutes`);
        const onPage = page
          .locator('[data-setting="narrate"]')
          .getByRole("switch", { name: "Narrate new beats" });
        assert.equal(await onPage.getAttribute("aria-checked"), "true");
        await onPage.click();
        await page.waitForURL(`${r.site}/account#minutes`);
        assert.equal(await kept(), false);
        assert.equal(
          await page
            .locator('[data-setting="narrate"]')
            .getByRole("switch", { name: "Narrate new beats" })
            .getAttribute("aria-checked"),
          "false",
        );
        await page
          .locator('[data-setting="narrate"]')
          .getByRole("switch", { name: "Narrate new beats" })
          .click();
        await page.waitForURL(`${r.site}/account#minutes`);
        assert.equal(await kept(), true);
      } finally {
        await context.close();
      }
    });
  },
);
