/**
 * What the Account page's voice minutes e2e suites share
 * (credits.e2e.ts, promo.e2e.ts): the whole local stack (vizmode-mcp,
 * vizmode-auth, and the site as `pnpm build` built it) behind a real
 * port for Chromium, with billing on (test keys, Stripe's API faked by
 * the network guard) or off; Stripe's signed events delivered; browser
 * contexts in each of four settings; and the page's pictures and axe.
 */

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Browser as Chrome, BrowserContext, Page } from "playwright-core";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Fetch } from "../../auth/test/browser.ts";
import { audit } from "../test/axe.ts";
import { MODEL, VOICE } from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import { AUTH, MCP, authConfig, built, mcpConfig } from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
/** Whether the site is built, as the suites need it. */
export const siteBuilt = built && fs.existsSync(siteConfig);
/** Where screenshots go, if anywhere (VIZMODE_SHOTS). */
export const shots = process.env["VIZMODE_SHOTS"];

export const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";
export const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test_fixture";
/** Characters a minute, as vizmode-auth counts them. */
export const PER_MINUTE = 860;
/** The maintainer's token, for `review` against the stack. */
export const REVIEW_TOKEN = "review-token-for-the-e2e-0123456789abcdef";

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
  "https://api.stripe.com/v1/checkout/sessions/cs_test_fixture": JSON.stringify(
    { id: "cs_test_fixture", object: "checkout.session", status: "open" },
  ),
  "POST https://api.stripe.com/v1/checkout/sessions/cs_test_fixture/expire":
    JSON.stringify({ id: "cs_test_fixture", status: "expired" }),
};

/** The four settings each state is looked at in. */
export const SETTINGS = [
  { name: "desktop-light", phone: false, scheme: "light" },
  { name: "desktop-dark", phone: false, scheme: "dark" },
  { name: "phone-light", phone: true, scheme: "light" },
  { name: "phone-dark", phone: true, scheme: "dark" },
] as const;

export type Setting = (typeof SETTINGS)[number];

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

export interface Running {
  readonly harness: TestHarness;
  readonly s: Stack;
  readonly site: string;
  readonly port: http.Server;
}

/**
 * The three Workers, with `freeMinutes` free a month, billing on (test
 * keys) unless `billing` is false, and the maintainer's review routes;
 * `mcp`, vars of vizmode-mcp's own beside these, as the test voice.
 */
export async function running(
  freeMinutes: number,
  o: {
    readonly billing?: boolean;
    readonly mcp?: Readonly<Record<string, string>>;
  } = {},
): Promise<Running> {
  const { server: port, origin: site } = await listening();
  const billing = o.billing !== false;
  const harness = createTestHarness({
    workers: [
      {
        configPath: mcpConfig,
        vars: {
          VIZMODE_NO_NETWORK: "1",
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: REVIEW_TOKEN,
          ...o.mcp,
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
          ...(billing
            ? {
                STRIPE_SECRET_KEY: SECRET_KEY,
                STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
              }
            : {}),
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
export async function deliver(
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

/** A browser context in `setting`, signed in with `cookies`. */
export async function contextFor(
  chrome: Chrome,
  setting: Setting,
  cookies: Iterable<[string, string]>,
): Promise<BrowserContext> {
  const all = [...cookies];
  // WebKit keeps a Secure (__Host-) cookie from plain-HTTP localhost,
  // so there the cookies go with every request instead.
  const webkit = chrome.browserType().name() === "webkit";
  const context = await chrome.newContext({
    viewport: setting.phone
      ? { width: 390, height: 844 }
      : { width: 1280, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: setting.scheme,
    ...(setting.phone ? { isMobile: true, hasTouch: true } : {}),
    ...(webkit
      ? {
          extraHTTPHeaders: {
            cookie: all.map(([name, value]) => `${name}=${value}`).join("; "),
          },
        }
      : {}),
  });
  await context.addCookies(
    all.map(([name, value]) => ({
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
export async function shoot(page: Page, setting: string, name: string) {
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
export async function clean(page: Page, what: string) {
  const found = await audit(page);
  assert.deepEqual(found, [], `${what}: ${JSON.stringify(found)}`);
}

/** Opens the Account page, hydrated, at its minutes. */
export async function account(page: Page, site: string, query = "") {
  await page.goto(`${site}/account${query}#minutes`);
  await page.locator("#minutes [data-setting=minutes]").waitFor();
  await page.waitForFunction(
    () => document.querySelector("#minutes astro-island:not([ssr])") !== null,
  );
}

/** The person's id, as their session cookie carries it. */
export function idOf(cookie: string | undefined): string {
  const id = (cookie ?? "").split(".")[0] ?? "";
  assert.match(id, /^[0-9a-f]{32}$/);
  return id;
}

/**
 * The 70-minute pack, paid through Checkout, its card saved: Stripe's
 * two events, as it sends them, each applied. `intent` names the
 * payment, a new one for each purchase.
 */
export async function paid(s: Stack, personId: string, intent: string) {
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
