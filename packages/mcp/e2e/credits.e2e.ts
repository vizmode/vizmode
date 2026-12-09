/**
 * Voice minutes on the Account page, through the whole local stack:
 * vizmode-mcp, vizmode-auth with billing on (test keys, Stripe's API
 * faked by the network guard) and the site as `pnpm build` built them,
 * the site behind a real port for Chromium.
 *
 * Ada signs in and opens her account: ten free minutes left, the packs
 * as minutes for a price, and auto top-up waiting for a card. She buys
 * 75 minutes; Chromium is sent to Checkout's address (answered here, so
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
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { BrowserContext, Page } from "playwright-core";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser as Chrome } from "playwright-core";
import type { Fetch } from "../../auth/test/browser.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { audit } from "../test/axe.ts";
import { MODEL, VOICE } from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  MCP,
  authConfig,
  built,
  mcpConfig,
  person,
  refused,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";
const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test_fixture";
/** Characters a minute, as vizmode-auth counts them. */
const PER_MINUTE = 860;

/** The fake of Stripe's API the network guard serves, by method and URL. */
const STRIPE_FIXTURES = {
  "POST https://api.stripe.com/v1/customers": JSON.stringify({
    id: "cus_fixture",
    object: "customer",
  }),
  "POST https://api.stripe.com/v1/checkout/sessions": JSON.stringify({
    id: "cs_test_fixture",
    object: "checkout.session",
    url: CHECKOUT,
  }),
  "POST https://api.stripe.com/v1/payment_intents": JSON.stringify({
    id: "pi_auto_fixture",
    object: "payment_intent",
    amount: 1000,
    status: "succeeded",
  }),
};

/** The four settings each state is looked at in. */
const SETTINGS = [
  { name: "desktop-light", phone: false, scheme: "light" },
  { name: "desktop-dark", phone: false, scheme: "dark" },
  { name: "phone-light", phone: true, scheme: "light" },
  { name: "phone-dark", phone: true, scheme: "dark" },
] as const;

async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

/** Passes Chromium's requests to the site's Worker, cookies and all. */
function proxy(
  server: http.Server,
  origin: string,
  worker: { fetch: (url: URL, init: never) => Promise<unknown> },
): void {
  server.on("request", (req, res) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(chunk as Buffer);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") {
          headers.set(k, v);
        }
      }
      const r = (await worker.fetch(new URL(req.url ?? "/", origin), {
        method: req.method ?? "GET",
        headers,
        redirect: "manual",
        ...(chunks.length === 0 ? {} : { body: Buffer.concat(chunks) }),
      } as never)) as Response;
      const out: Record<string, string | string[]> = {};
      r.headers.forEach((v, k) => {
        out[k] =
          k === "set-cookie"
            ? [...((out[k] as string[] | undefined) ?? []), v]
            : v;
      });
      const body = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, out);
      res.end(body);
    })().catch((err: unknown) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(500);
      res.end(String(err));
    });
  });
}

interface Running {
  readonly harness: TestHarness;
  readonly s: Stack;
  readonly site: string;
  readonly port: http.Server;
}

/** The three Workers, vizmode-auth's billing on, with `freeMinutes` free. */
async function running(freeMinutes: number): Promise<Running> {
  const { server: port, origin: site } = await listening();
  const harness = createTestHarness({
    workers: [
      {
        configPath: mcpConfig,
        vars: {
          VIZMODE_NO_NETWORK: "1",
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
        },
        secrets: {
          ELEVENLABS_API_KEY: "a-key-the-network-guard-never-lets-out",
          ANTHROPIC_API_KEY: "",
        },
      },
      {
        configPath: authConfig,
        vars: {
          VIZMODE_NO_NETWORK: "1",
          VIZMODE_STANDIN: "1",
          VIZMODE_SITE_ORIGIN: site,
          VIZMODE_FREE_MINUTES: String(freeMinutes),
          VIZMODE_TEST_FIXTURES: JSON.stringify(STRIPE_FIXTURES),
          // Secrets, given as vars here: the same strings to the Worker.
          STRIPE_SECRET_KEY: SECRET_KEY,
          STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
        },
        secrets: {
          VIZMODE_AUTH_KEY: randomBytes(32).toString("base64"),
          VIZMODE_CONSENT_SECRET: randomBytes(32).toString("base64"),
          GOOGLE_CLIENT_ID: "",
          GOOGLE_CLIENT_SECRET: "",
          GITHUB_CLIENT_ID: "",
          GITHUB_CLIENT_SECRET: "",
        },
      },
      {
        configPath: siteConfig,
        vars: { VIZMODE_STORIES: "service", VIZMODE_ORIGIN: site },
      },
    ],
  });
  const { url } = await harness.listen();
  const mcp = harness.getWorker("vizmode-mcp");
  const auth = harness.getWorker("vizmode-auth");
  const siteWorker = harness.getWorker("vizmode");
  const fetch: Fetch = (input, init) => {
    const u = new URL(input);
    const w =
      u.origin === AUTH
        ? auth
        : u.origin === MCP
          ? mcp
          : u.origin === site
            ? siteWorker
            : undefined;
    if (w === undefined) {
      throw new Error(`a test reached for ${u.origin}`);
    }
    return w.fetch(u, init as never) as unknown as Promise<Response>;
  };
  const s: Stack = {
    server: harness,
    fetch,
    url,
    site: (input, init) => fetch(new URL(input, site), init),
  };
  proxy(port, site, siteWorker);
  return { harness, s, site, port };
}

let serial = 0;

/** A Stripe event, signed as Stripe signs it, posted to the webhook. */
async function deliver(
  s: Stack,
  type: string,
  object: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const body = JSON.stringify({
    id: `evt_e2e${++serial}_${randomBytes(4).toString("hex")}`,
    object: "event",
    api_version: "2026-11-18.endive",
    type,
    created: Math.floor(Date.now() / 1000),
    data: { object },
  });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${t}.${body}`)
    .digest("hex");
  const r = await s.fetch(`${AUTH}/stripe/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": `t=${t},v1=${v1}`,
    },
    body,
  });
  assert.equal(r.status, 200, await r.clone().text());
  return (await r.json()) as Record<string, unknown>;
}

/** The 75-minute pack, paid through Checkout, its card saved. */
async function paid(s: Stack, personId: string, intent: string) {
  const meta = {
    personId,
    pack: "75",
    chars: String(75 * PER_MINUTE),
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

/** A browser context in `setting`, signed in with `cookies`. */
async function contextFor(
  chrome: Chrome,
  setting: (typeof SETTINGS)[number],
  cookies: Iterable<[string, string]>,
): Promise<BrowserContext> {
  const context = await chrome.newContext({
    viewport: setting.phone
      ? { width: 390, height: 844 }
      : { width: 1280, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: setting.scheme,
    ...(setting.phone ? { isMobile: true, hasTouch: true } : {}),
  });
  await context.addCookies(
    [...cookies].map(([name, value]) => ({
      name,
      value,
      domain: "localhost",
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax" as const,
    })),
  );
  // Stripe's own page, answered here: nothing leaves the computer.
  await context.route("https://checkout.stripe.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Checkout</title><main>Checkout</main>",
    }),
  );
  return context;
}

/** Both pictures of a state: the section, and the whole page. */
async function shoot(page: Page, setting: string, name: string) {
  if (shots === undefined) {
    return;
  }
  fs.mkdirSync(shots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page
    .locator("#minutes")
    .screenshot({ path: path.join(shots, `${name}-${setting}.png`) });
  await page.screenshot({
    path: path.join(shots, `${name}-${setting}-page.png`),
    fullPage: true,
  });
}

/** No axe-core violation on the page as it stands. */
async function clean(page: Page, what: string) {
  const found = await audit(page);
  assert.deepEqual(found, [], `${what}: ${JSON.stringify(found)}`);
}

/** Opens the Account page, hydrated, at its minutes. */
async function account(page: Page, site: string, query = "") {
  await page.goto(`${site}/account${query}#minutes`);
  await page.locator("#minutes [data-setting=minutes]").waitFor();
  await page.waitForFunction(
    () => document.querySelector("#minutes astro-island:not([ssr])") !== null,
  );
}

/** The person's id, as their session cookie carries it. */
function idOf(cookie: string | undefined): string {
  const id = (cookie ?? "").split(".")[0] ?? "";
  assert.match(id, /^[0-9a-f]{32}$/);
  return id;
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
          ["35", "$5"],
          ["75", "$10"],
          ["160", "$20"],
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

      // She buys 75 minutes: sent to Stripe's Checkout.
      const context = await contextFor(chrome, SETTINGS[0], cookies);
      const page = await context.newPage();
      await account(page, site);
      for (
        let tries = 0;
        tries < 20 && !page.url().startsWith(CHECKOUT);
        tries++
      ) {
        await page
          .getByRole("button", { name: "Buy 75 minutes for $10" })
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
        /75\s+minutes/,
      );
      const line = page.locator(".minutes-history li").first();
      assert.match(
        (await line.textContent()) ?? "",
        /Bought.*75 minutes.*\$10/,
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
          "Buys 75 minutes for $10 when fewer than 5 minutes are left, up to $30 a month.",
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
          pack: "75",
          chars: String(75 * PER_MINUTE),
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
          .getByRole("button", { name: "Buy 35 minutes for $5" })
          .waitFor();
        await clean(page, `out, ${setting.name}`);
        await shoot(page, setting.name, "out");
        await context.close();
      }
      assert.deepEqual(refused(r.s.server), []);
    });
  },
);
