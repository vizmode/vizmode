/**
 * Voice minutes on the Account page, through the whole local stack:
 * vizmode-mcp, vizmode-auth with billing on (test keys, Stripe's API
 * faked by the network guard) and the site as `pnpm build` built them,
 * the site behind a real port for Chromium.
 *
 * Ada signs in and opens her account: ten free minutes left, and the
 * packs as minutes for a price. She buys 70 minutes; Chromium is sent
 * to Checkout's address (answered here, so nothing leaves the
 * computer); she comes back, Stripe's signed events are delivered, and
 * the page says the minutes are here as they arrive, with the purchase
 * in the history. Nothing renews: there is no auto top-up (#182). Then,
 * with no free minutes configured, Bob is out of minutes, and told
 * calmly what that means. axe finds nothing at a desktop's
 * width and a phone's, light and dark.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of each state in each setting.
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome } from "playwright-core";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { AUTH, person, refused } from "../test/stack.ts";
import type { Running } from "./minutes-stack.ts";
import {
  CHECKOUT,
  SETTINGS,
  account,
  clean,
  contextFor,
  idOf,
  paid,
  running,
  shoot,
  siteBuilt,
} from "./minutes-stack.ts";

void suite(
  "voice minutes on the account page",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let r: Running;
    let chrome: Chrome;

    before(async () => {
      r = await running(10);
      chrome = await launchChromium();
    });

    after(async () => {
      await chrome?.close();
      r?.port.close();
      await r?.harness.close();
    });

    void test("free minutes, then a pack bought, and no auto top-up", async () => {
      const { s, site } = r;
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const cookies = ada.browser.cookies(AUTH);
      const adaId = idOf(ada.browser.cookie(AUTH, "__Host-vizmode-session"));

      // Fresh: ten free minutes, and the packs.
      for (const setting of SETTINGS) {
        const context = await contextFor(chrome, setting, cookies);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await account(page, site);
        await page
          .getByRole("heading", { name: "Voice minutes", exact: true })
          .waitFor();
        assert.match(
          (await page.locator("[data-free-left]").textContent()) ?? "",
          /10\s+of 10 minutes left/,
        );
        await page.getByRole("progressbar").waitFor();
        for (const [minutes, price] of [
          ["30", "$5"],
          ["70", "$10"],
          ["150", "$20"],
        ] as const) {
          await page
            .getByRole("button", {
              name: `Buy ${minutes} minutes for ${price}`,
            })
            .waitFor();
        }
        await page.getByText("helps keep VizMode free for everyone").waitFor();
        assert.equal(
          await page.getByRole("switch", { name: /^Auto top-up/ }).count(),
          0,
        );
        assert.equal(await page.getByText(/markup|per minute/i).count(), 0);
        await clean(page, `fresh, ${setting.name}`);
        await shoot(page, setting.name, "fresh");
        assert.deepEqual(errors, []);
        await context.close();
      }

      // She buys 70 minutes: sent to Stripe's Checkout.
      const context = await contextFor(chrome, SETTINGS[0], cookies);
      const page = await context.newPage();
      await account(page, site);
      for (
        let tries = 0;
        tries < 20 && !page.url().startsWith(CHECKOUT);
        tries++
      ) {
        await page
          .getByRole("button", { name: "Buy 70 minutes for $10" })
          .click()
          .catch(() => undefined);
        await page
          .waitForURL(`${CHECKOUT}*`, { timeout: 1000 })
          .catch(() => undefined);
      }
      assert.ok(page.url().startsWith(CHECKOUT), page.url());

      // Back from Checkout; Stripe's events arrive a moment later, and
      // the page shows the minutes as they do.
      await account(page, site, "?billing=done");
      await page
        .getByText("Your minutes appear here as soon as Stripe confirms")
        .waitFor();
      await paid(s, adaId, "pi_e2e_1");
      await page
        .getByText(
          "Thank you. Your 70 minutes are here. New beats are narrated again, and lines that showed captions can be narrated from their story’s captions button.",
        )
        .waitFor({ timeout: 40_000 });
      assert.match(
        (await page.locator("[data-bought]").textContent()) ?? "",
        /70\s+minutes/,
      );
      const line = page.locator(".minutes-history li").first();
      assert.match(
        (await line.textContent()) ?? "",
        /Bought.*70 minutes.*\$10/,
      );
      await page.waitForFunction(() => location.search === "");

      // Nothing renews: there is no auto top-up (#182).
      assert.equal(
        await page.getByRole("switch", { name: /^Auto top-up/ }).count(),
        0,
      );
      await context.close();

      for (const setting of SETTINGS) {
        const ctx = await contextFor(chrome, setting, cookies);
        const p = await ctx.newPage();
        await account(p, site);
        await p.locator("[data-bought]").waitFor();
        await clean(p, `bought, ${setting.name}`);
        await shoot(p, setting.name, "bought");
        await ctx.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "out of minutes on the account page",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let r: Running;
    let chrome: Chrome;

    before(async () => {
      // No free minutes at all, so a new account is out from the start.
      r = await running(0);
      chrome = await launchChromium();
    });

    after(async () => {
      await chrome?.close();
      r?.port.close();
      await r?.harness.close();
    });

    void test("says new lines play with captions, and offers the packs", async () => {
      const bob = await person(r.s, "bob@example.com", true, "claude-ai");
      for (const setting of SETTINGS) {
        const context = await contextFor(
          chrome,
          setting,
          bob.browser.cookies(AUTH),
        );
        const page = await context.newPage();
        await account(page, r.site);
        await page
          .getByText(
            "Until you buy minutes, new lines show captions. You can narrate them later from their story’s captions button.",
          )
          .waitFor();
        await page
          .getByRole("button", { name: "Buy 30 minutes for $5" })
          .waitFor();
        await clean(page, `out, ${setting.name}`);
        await shoot(page, setting.name, "out");
        await context.close();
      }
      assert.deepEqual(refused(r.s.server), []);
    });
  },
);
