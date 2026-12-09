/**
 * Voice minutes on the Account page, through the whole local stack:
 * vizmode-mcp, vizmode-auth with billing on (test keys, Stripe's API
 * faked by the network guard) and the site as `pnpm build` built them,
 * the site behind a real port for Chromium.
 *
 * Ada signs in and opens her account: ten free minutes left, the packs
 * as minutes for a price, and auto top-up waiting for a card. She buys
 * 70 minutes; Chromium is sent to Checkout's address (answered here, so
 * nothing leaves the computer); she comes back, Stripe's signed events
 * are delivered, and the page shows the minutes as they arrive, with
 * the purchase in the history. She turns auto top-up on and raises its
 * limit, and the page keeps it. A top-up's declined charge turns it off
 * and says so. Then, with no free minutes configured, Bob is out of
 * minutes, and told what that means. axe finds nothing at a desktop's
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
  PER_MINUTE,
  SETTINGS,
  account,
  clean,
  contextFor,
  deliver,
  idOf,
  running,
  shoot,
  siteBuilt,
} from "./minutes-stack.ts";
import type { Stack } from "../test/stack.ts";

/** The 70-minute pack, paid through Checkout, its card saved. */
async function paid(s: Stack, personId: string, intent: string) {
  const meta = {
    personId,
    pack: "70",
    chars: String(70 * PER_MINUTE),
    kind: "checkout",
  };
  const completed = await deliver(s, "checkout.session.completed", {
    id: `cs_test_${intent}`,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    amount_total: 1000,
    currency: "usd",
    customer: "cus_fixture",
    client_reference_id: personId,
    payment_intent: intent,
    metadata: meta,
  });
  assert.equal(completed["applied"], "applied");
  const succeeded = await deliver(s, "payment_intent.succeeded", {
    id: intent,
    object: "payment_intent",
    amount: 1000,
    amount_received: 1000,
    currency: "usd",
    status: "succeeded",
    customer: "cus_fixture",
    payment_method: "pm_fixture",
    setup_future_usage: "off_session",
    metadata: meta,
  });
  assert.equal(succeeded["applied"], "applied");
}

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

    void test("free minutes, a pack bought, auto top-up on, then a declined top-up", async () => {
      const { s, site } = r;
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const cookies = ada.browser.cookies(AUTH);
      const adaId = idOf(ada.browser.cookie(AUTH, "__Host-vizmode-session"));

      // Fresh: ten free minutes, the packs, auto top-up waiting.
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
        const auto = page.getByRole("switch", { name: /^Auto top-up/ });
        assert.equal(await auto.isDisabled(), true);
        await page.getByText("Available after your first purchase").waitFor();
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
        .getByText("Your minutes are here.")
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

      // Auto top-up, now that a card is saved: on, then a higher limit.
      const auto = page.getByRole("switch", { name: /^Auto top-up/ });
      assert.equal(await auto.isDisabled(), false);
      await auto.click();
      await page.getByLabel("Monthly limit").waitFor();
      assert.equal(await auto.getAttribute("aria-checked"), "true");
      await page.getByLabel("Monthly limit").fill("30");
      await page.getByRole("button", { name: "Save" }).click();
      await page
        .getByText(
          "Buys 70 minutes for $10 when fewer than 5 minutes are left, up to $30 a month.",
        )
        .waitFor();
      await page.reload();
      await page.getByText("up to $30 a month.").waitFor();
      assert.equal(
        await page
          .getByRole("switch", { name: /^Auto top-up/ })
          .getAttribute("aria-checked"),
        "true",
      );
      await context.close();

      for (const setting of SETTINGS) {
        const ctx = await contextFor(chrome, setting, cookies);
        const p = await ctx.newPage();
        await account(p, site);
        await p.getByLabel("Monthly limit").waitFor();
        await clean(p, `bought, ${setting.name}`);
        await shoot(p, setting.name, "bought");
        await ctx.close();
      }

      // A top-up's charge declined: auto top-up off, and said.
      const failed = await deliver(s, "payment_intent.payment_failed", {
        id: "pi_auto_declined",
        object: "payment_intent",
        amount: 1000,
        currency: "usd",
        status: "requires_payment_method",
        customer: "cus_fixture",
        last_payment_error: { code: "card_declined", type: "card_error" },
        metadata: {
          personId: adaId,
          pack: "70",
          chars: String(70 * PER_MINUTE),
          kind: "auto",
          attempt: "1",
        },
      });
      assert.equal(failed["applied"], "applied");
      for (const setting of SETTINGS) {
        const ctx = await contextFor(chrome, setting, cookies);
        const p = await ctx.newPage();
        await account(p, site);
        await p
          .getByText("Your card was declined, so auto top-up was turned off.")
          .waitFor();
        assert.equal(
          await p
            .getByRole("switch", { name: /^Auto top-up/ })
            .getAttribute("aria-checked"),
          "false",
        );
        await clean(p, `declined, ${setting.name}`);
        await shoot(p, setting.name, "declined");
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
            "You're out of minutes. New lines play with captions until you buy more.",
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
