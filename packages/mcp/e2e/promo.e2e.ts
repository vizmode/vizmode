/**
 * Promo codes on the Account page, through the whole local stack
 * (minutes-stack.ts): the maintainer makes codes with `review promo`,
 * and people redeem them in Chromium.
 *
 * With buying open, "Have a code?" sits beneath the packs. Ada opens
 * it, mistypes a code and is told so, then redeems TEACHER: 180
 * minutes, added at once, titled as given, and named in her history.
 * Bob redeems SPRING, a discount: each pack shows its price with it,
 * and buying the 70-minute pack opens Checkout with one of the code's
 * uses held for him. With buying not open, the field is a row of its
 * own: Cy redeems WELCOME, 30 minutes that expire, and sees them apart
 * from any that don't. axe finds nothing at a desktop's width and a
 * phone's, light and dark.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of each state in each setting.
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome, Page } from "playwright-core";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { runReview } from "../scripts/review.ts";
import type { Stack } from "../test/stack.ts";
import { AUTH, MCP, person, refused } from "../test/stack.ts";
import type { Running } from "./minutes-stack.ts";
import {
  CHECKOUT,
  REVIEW_TOKEN,
  SETTINGS,
  account,
  clean,
  contextFor,
  running,
  shoot,
  siteBuilt,
} from "./minutes-stack.ts";

/** The maintainer's command line, against the stack. */
async function review(s: Stack, ...argv: string[]): Promise<string> {
  let out = "";
  let err = "";
  const code = await runReview(argv, {
    fetch: (url, init) => s.fetch(url, init),
    origin: MCP,
    token: REVIEW_TOKEN,
    out: (t) => (out += t),
    err: (t) => (err += t),
  });
  assert.equal(code, 0, err);
  return out;
}

/** Opens "Have a code?" and types a code into it, then redeems it. */
async function typeCode(page: Page, code: string, opener: string) {
  await page.getByRole("button", { name: opener, exact: true }).click();
  const field = page.getByLabel("Code", { exact: true });
  await field.waitFor();
  await field.fill(code);
  await page.getByRole("button", { name: "Redeem", exact: true }).click();
}

void suite(
  "promo codes on the account page, with buying open",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let r: Running;
    let chrome: Chrome;

    before(async () => {
      r = await running(10);
      chrome = await launchChromium();
      await review(
        r.s,
        "promo",
        "create",
        "TEACHER",
        "--minutes",
        "180",
        "--uses",
        "50",
        "--yes",
      );
      await review(
        r.s,
        "promo",
        "create",
        "SPRING",
        "--percent",
        "20",
        "--uses",
        "50",
        "--yes",
      );
    });

    after(async () => {
      await chrome?.close();
      r?.port.close();
      await r?.harness.close();
    });

    void test("a mistyped code is said plainly; free minutes are added at once, given, and in the history", async () => {
      const { s, site } = r;
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const cookies = ada.browser.cookies(AUTH);

      // The field beneath the packs, open, and a code that isn't one.
      for (const setting of SETTINGS) {
        const context = await contextFor(chrome, setting, cookies);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await account(page, site);
        await typeCode(page, "not-a-code", "Have a code?");
        await page
          .getByText(
            "That code isn't valid. Check how it's spelled and try again.",
          )
          .waitFor();
        assert.equal(
          await page
            .getByLabel("Code", { exact: true })
            .getAttribute("aria-invalid"),
          "true",
        );
        await clean(page, `refused, ${setting.name}`);
        await shoot(page, setting.name, "code-refused");
        assert.deepEqual(errors, []);
        await context.close();
      }

      // TEACHER: 180 minutes, at once.
      const context = await contextFor(chrome, SETTINGS[0], cookies);
      const page = await context.newPage();
      await account(page, site);
      await typeCode(page, "teacher", "Have a code?");
      await page.getByText("Added 180 minutes. They never expire.").waitFor();
      assert.match(
        (await page.locator("[data-bought]").textContent()) ?? "",
        /180\s+minutes/,
      );
      await page.getByRole("heading", { name: "Given", exact: true }).waitFor();
      assert.match(
        (await page.locator(".minutes-history li").first().textContent()) ?? "",
        /Code TEACHER.*180 minutes/,
      );
      await context.close();

      for (const setting of SETTINGS) {
        const ctx = await contextFor(chrome, setting, cookies);
        const p = await ctx.newPage();
        await account(p, site);
        await p.getByRole("heading", { name: "Given", exact: true }).waitFor();
        await clean(p, `given, ${setting.name}`);
        await shoot(p, setting.name, "code-minutes");
        await ctx.close();
      }
      // A second try: used on this account already.
      const again = await contextFor(chrome, SETTINGS[0], cookies);
      const p2 = await again.newPage();
      await account(p2, site);
      await typeCode(p2, "TEACHER", "Have a code?");
      await p2.getByText("You've already used this code.").waitFor();
      await again.close();
      assert.deepEqual(refused(s.server), []);
    });

    void test("a discount shows each pack's price with it, and buying holds one use for Checkout", async () => {
      const { s, site } = r;
      const bob = await person(s, "bob@example.com", true, "claude-ai");
      const cookies = bob.browser.cookies(AUTH);
      for (const setting of SETTINGS) {
        const context = await contextFor(chrome, setting, cookies);
        const page = await context.newPage();
        await account(page, site);
        await typeCode(page, "spring", "Have a code?");
        await page.getByText("SPRING: 20% off one pack.").waitFor();
        for (const [minutes, now, was] of [
          ["30", "$4", "$5"],
          ["70", "$8", "$10"],
          ["150", "$16", "$20"],
        ] as const) {
          await page
            .getByRole("button", {
              name: `Buy ${minutes} minutes for ${now} instead of ${was}`,
            })
            .waitFor();
        }
        await clean(page, `discount, ${setting.name}`);
        await shoot(page, setting.name, "code-discount");
        if (setting === SETTINGS[3]) {
          // Taken off again, the packs are at their prices.
          await page
            .getByRole("button", { name: "Remove", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Buy 70 minutes for $10" })
            .waitFor();
        }
        await context.close();
      }
      const before = JSON.parse(
        await review(s, "promo", "show", "SPRING", "--json"),
      ) as { promo: { uses: { reserved: number } } };
      assert.equal(before.promo.uses.reserved, 0);

      // Bob buys the 70-minute pack with it: sent to Checkout.
      const context = await contextFor(chrome, SETTINGS[0], cookies);
      const page = await context.newPage();
      await account(page, site);
      await typeCode(page, "SPRING", "Have a code?");
      await page.getByText("SPRING: 20% off one pack.").waitFor();
      await page
        .getByRole("button", { name: "Buy 70 minutes for $8 instead of $10" })
        .click();
      await page.waitForURL(`${CHECKOUT}*`);
      await context.close();
      const held = JSON.parse(
        await review(s, "promo", "show", "SPRING", "--json"),
      ) as {
        promo: { uses: { reserved: number } };
        uses: { purpose: string }[];
      };
      assert.equal(held.promo.uses.reserved, 1);
      assert.equal(held.uses[0]?.purpose, "checkout");
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "promo codes on the account page, with buying not open",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let r: Running;
    let chrome: Chrome;

    before(async () => {
      r = await running(10, { billing: false });
      chrome = await launchChromium();
      await review(
        r.s,
        "promo",
        "create",
        "WELCOME",
        "--minutes",
        "30",
        "--expire-days",
        "30",
        "--uses",
        "50",
        "--yes",
      );
    });

    after(async () => {
      await chrome?.close();
      r?.port.close();
      await r?.harness.close();
    });

    void test("Have a code? is a row of its own; minutes that expire are shown apart, with when", async () => {
      const { s, site } = r;
      const cy = await person(s, "cy@example.com", true, "claude-ai");
      const cookies = cy.browser.cookies(AUTH);
      for (const setting of SETTINGS) {
        const context = await contextFor(chrome, setting, cookies);
        const page = await context.newPage();
        await account(page, site);
        await page
          .getByRole("heading", { name: "Have a code?", exact: true })
          .waitFor();
        await page
          .getByRole("button", { name: "Enter a code", exact: true })
          .click();
        await page.getByLabel("Code", { exact: true }).waitFor();
        await clean(page, `row open, ${setting.name}`);
        await shoot(page, setting.name, "code-row-open");
        await context.close();
      }
      const context = await contextFor(chrome, SETTINGS[0], cookies);
      const page = await context.newPage();
      await account(page, site);
      await typeCode(page, "welcome", "Enter a code");
      await page
        .getByText(/^Added 30 minutes\. They expire on \w+ \d+, \d{4}\.$/)
        .waitFor();
      assert.match(
        (await page.locator("[data-expiring]").textContent()) ?? "",
        /30\s+minutes/,
      );
      await context.close();
      for (const setting of SETTINGS) {
        const ctx = await contextFor(chrome, setting, cookies);
        const p = await ctx.newPage();
        await account(p, site);
        await p
          .getByRole("heading", { name: "From codes", exact: true })
          .waitFor();
        await p.getByText(/^Expire on \w+ \d+, \d{4}\.$/).waitFor();
        await clean(p, `expiring, ${setting.name}`);
        await shoot(p, setting.name, "code-row");
        await ctx.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
