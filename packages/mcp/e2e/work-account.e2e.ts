/**
 * A work account on vizmode.ai, through the whole local stack in
 * Playwright's Chromium: vizmode-mcp, vizmode-auth and the site as
 * `pnpm build` built them, the site and vizmode-auth each behind a
 * real port of its own, the issuer named by it.
 *
 * An organization's member is connected by an identity assertion and
 * makes a story through MCP; the in-chat view's "Open on vizmode.ai"
 * gets a sign-in link from scene_view_site_link. In Chromium, at a
 * desktop's width and a phone's, light and dark: the card asks before
 * signing in; Continue lands on the story's page with its Share sheet
 * open, which has no Publish and says the link reaches people outside
 * the organization; the header shows a Work badge, and its menu opens
 * on the member's email; My stories says whose they are; the Account
 * page is a work account's. Someone outside the organization opening
 * the shared link sees "Shared by @handle", and nothing of the member's
 * email or organization. axe-core finds nothing wrong on any page.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps a screenshot of each page in each setting.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { BrowserContext, Page } from "playwright-core";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import type { Fetch } from "../../auth/test/browser.ts";
import {
  CLAUDE_CLIENT,
  CLAUDE_JWKS,
  clientAssertion,
  confidentialClient,
  idJag,
  issuerFixtures,
  signer,
  tokenForm,
} from "../../auth/test/jwt.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { audit } from "../test/axe.ts";
import { awake } from "./island.ts";
import {
  BEAT,
  MCP,
  authConfig,
  built,
  call,
  mcpConfig,
  sessionOf,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const ISSUER = "https://identity.anthropic.com/issuers/iss_e2e";
const EMAIL = "alex.rivera@acme-corp.example";
const claude = signer();
const orgKey = signer();

const STORY = {
  ...BEAT,
  story: {
    title: "How a heat pump moves heat",
    description: "A work story, shared with a customer by link.",
  },
};

/** The four settings each page is looked at in. */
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

/** Passes Chrome's requests to the site's Worker, cookies and all. */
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

void suite(
  "a work account on the site, in Chromium",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let SITE: string;
    let sitePort: http.Server;
    /** vizmode-auth, the issuer, behind a real port as the site is. */
    let AUTH: string;
    let authPort: http.Server;
    let fetch: Fetch;

    before(async () => {
      ({ server: sitePort, origin: SITE } = await listening());
      ({ server: authPort, origin: AUTH } = await listening());
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "off",
              VIZMODE_APP_ORIGIN: SITE,
              VIZMODE_ISSUER: AUTH,
            },
            secrets: { ELEVENLABS_API_KEY: "", ANTHROPIC_API_KEY: "" },
          },
          {
            configPath: authConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_ISSUER: AUTH,
              VIZMODE_SITE_ORIGIN: SITE,
              VIZMODE_TEST_FIXTURES: JSON.stringify({
                [CLAUDE_CLIENT]: confidentialClient(CLAUDE_CLIENT, CLAUDE_JWKS),
                [CLAUDE_JWKS]: JSON.stringify({ keys: [claude.jwk] }),
                ...issuerFixtures(ISSUER, [orgKey]),
              }),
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
            vars: {
              VIZMODE_STORIES: "service",
              VIZMODE_ORIGIN: SITE,
              VIZMODE_ISSUER: AUTH,
            },
          },
        ],
      });
      await harness.listen();
      const mcp = harness.getWorker("vizmode-mcp");
      const auth = harness.getWorker("vizmode-auth");
      const site = harness.getWorker("vizmode");
      fetch = (input, init) => {
        const u = new URL(input);
        const w = u.origin === AUTH ? auth : u.origin === MCP ? mcp : undefined;
        if (w === undefined) {
          throw new Error(`a test reached for ${u.origin}`);
        }
        return w.fetch(u, init as never) as unknown as Promise<Response>;
      };
      proxy(sitePort, SITE, site);
      proxy(authPort, AUTH, auth);
    });

    after(async () => {
      sitePort?.close();
      authPort?.close();
      await harness?.close();
    });

    /** Claude's token for the member, by an assertion the organization signed. */
    const exchange = async (): Promise<string> => {
      const r = await fetch(`${AUTH}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: tokenForm({
          assertion: idJag(orgKey, {
            iss: ISSUER,
            sub: "member-1",
            email: EMAIL,
            aud: [AUTH],
          }),
          clientAssertion: clientAssertion(claude, AUTH),
          resource: MCP,
        }).toString(),
      });
      const body = (await r.json()) as Record<string, unknown>;
      assert.equal(r.status, 200, JSON.stringify(body));
      return body["access_token"] as string;
    };

    /** A browser context in `setting`. */
    const contextFor = (
      chrome: import("playwright-core").Browser,
      setting: (typeof SETTINGS)[number],
    ): Promise<BrowserContext> =>
      chrome.newContext({
        viewport: setting.phone
          ? { width: 390, height: 844 }
          : { width: 1280, height: 860 },
        deviceScaleFactor: 2,
        colorScheme: setting.scheme,
        ...(setting.phone ? { isMobile: true, hasTouch: true } : {}),
      });

    const shot = async (page: Page, setting: string, name: string) => {
      if (shots !== undefined) {
        fs.mkdirSync(path.join(shots, setting), { recursive: true });
        await page.screenshot({
          path: path.join(shots, setting, `work-${name}.png`),
          fullPage: true,
        });
      }
    };

    /** No axe-core violation on the page as it stands. */
    const clean = async (page: Page, what: string) => {
      const found = await audit(page);
      assert.deepEqual(found, [], `${what}: ${JSON.stringify(found)}`);
    };

    void test("the card, the story's page and its sheet, the menu, My stories and Account, then a recipient", async () => {
      const token = await exchange();
      const claudeAi = new Client({ name: "claude-ai", version: "0" });
      await claudeAi.connect(
        new StreamableHTTPClientTransport(new URL("/", MCP), {
          fetch: (input, init) => {
            const headers = new Headers(init?.headers);
            headers.set("authorization", `Bearer ${token}`);
            return fetch(String(input), { ...init, headers });
          },
        }),
      );
      const committed = await call(claudeAi, "scene_beat", STORY);
      assert.equal(committed.isError, false, committed.text);
      const id = sessionOf(committed.text);
      const chrome = await launchChromium({ scale: 2 });
      let page = "";
      let seriesPage = "";
      try {
        for (const setting of SETTINGS) {
          const open = await call(claudeAi, "scene_view_site_link", {
            session: id,
          });
          assert.equal(open.isError, false, open.text);
          const link = open.structured?.["url"] as string;
          const context = await contextFor(chrome, setting);
          const tab = await context.newPage();
          const errors: string[] = [];
          tab.on("pageerror", (e) => errors.push(e.message));

          // The card: whose account, the warning, Continue.
          await tab.goto(link);
          await tab.getByRole("heading", { name: /Open VizMode/ }).waitFor();
          assert.match(
            (await tab.textContent("main")) ?? "",
            /alex\.rivera@acme-corp\.example/,
          );
          await clean(tab, `${setting.name} card`);
          await shot(tab, setting.name, "card");

          // Continue: the story's page, its Share sheet open.
          await tab.getByRole("button", { name: "Continue" }).click();
          await tab
            .waitForURL(/\/story\//, { waitUntil: "commit", timeout: 15000 })
            .catch(async (e: unknown) => {
              throw new Error(
                `at ${tab.url()}: ${(await tab.textContent("body").catch(() => "")) ?? ""} ${String(e)}`,
              );
            });
          page = new URL(tab.url()).pathname.split("/").pop()!;
          const sheet = tab.getByRole("dialog");
          await sheet.waitFor();
          await sheet.getByText("Only you can watch this story.").waitFor();
          assert.equal(
            await sheet.getByText("Publish to the gallery").count(),
            0,
            "no Publish for a work account",
          );
          await sheet
            .getByText(/including people outside your organization/)
            .waitFor();
          await shot(tab, setting.name, "story-share-private");
          await sheet.getByRole("button", { name: "Create link" }).click();
          await sheet
            .getByText(/Anyone with the link can watch and copy it/)
            .waitFor();
          await clean(tab, `${setting.name} story page`);
          await shot(tab, setting.name, "story-share");
          await tab.keyboard.press("Escape");
          // Gone once it has finished closing, when it gives the focus
          // back to the player, which would close a menu opened before.
          await sheet.waitFor({ state: "hidden" });

          // The header: the Work badge, and the menu on the email.
          const header = tab.locator("header.site-header");
          await header.locator(".vm-badge", { hasText: "Work" }).waitFor();
          const account = tab.getByRole("button", {
            name: /^Account, .*work account$/,
          });
          await awake(account);
          await account.click();
          const menu = tab.getByRole("menu");
          await menu.getByText(EMAIL).waitFor();
          await menu.getByText("Work account, through Claude").waitFor();
          await shot(tab, setting.name, "menu");
          await tab.keyboard.press("Escape");

          // My stories, whose they are.
          await tab.goto(`${SITE}/mine`);
          await tab.getByText(`Work account · ${EMAIL}`).waitFor();
          await clean(tab, `${setting.name} My stories`);
          await shot(tab, setting.name, "mine");

          // A series of the member's, made from the story's More: shared
          // by link, never published (#172).
          if (seriesPage === "") {
            // Each control below is pressed once its island has woken:
            // a press before then does nothing.
            const more = tab
              .locator(`li[data-story="${id}"]`)
              .getByRole("button", { name: /^More for / });
            await awake(more);
            await more.click();
            await tab.getByRole("menuitem", { name: "Add to series…" }).click();
            const picker = tab.getByRole("dialog", { name: "Add to a series" });
            await picker
              .getByLabel("New series' title")
              .fill("Customer walkthroughs");
            await picker.getByRole("button", { name: "Make series" }).click();
            await picker.waitFor({ state: "hidden" });
            const href = await tab
              .locator(`li[data-story="${id}"] [data-place] a`)
              .getAttribute("href");
            seriesPage = href!.split("/").pop()!;
          }
          await tab.goto(`${SITE}/series/${seriesPage}`);
          const shareSeries = tab.getByRole("button", { name: "Share" });
          await awake(shareSeries);
          await shareSeries.click();
          const seriesSheet = tab.getByRole("dialog", { name: "Share" });
          await seriesSheet
            .getByText("Only you can see this series.")
            .waitFor();
          await seriesSheet
            .getByText(/including people outside your organization/)
            .waitFor();
          assert.equal(
            await seriesSheet.getByText("Publish to the gallery").count(),
            0,
            "no Publish for a work account's series",
          );
          await clean(tab, `${setting.name} series Share sheet`);
          await shot(tab, setting.name, "series-share-private");
          await seriesSheet
            .getByRole("button", { name: "Create link" })
            .click();
          await seriesSheet
            .getByText(
              "Anyone with the link can watch its shared stories, including people outside your organization.",
            )
            .waitFor();
          await clean(tab, `${setting.name} series Share sheet, shared`);
          await shot(tab, setting.name, "series-share");
          // Publishing is refused by the service all the same, and
          // sharing ends, for the next setting's sheet.
          const asked = (action: string) =>
            tab.evaluate(
              async ([page, a]) => {
                const body = new FormData();
                body.set("action", a!);
                const r = await fetch(`/mine/series/${page}`, {
                  method: "POST",
                  body,
                  headers: { accept: "application/json" },
                });
                return (await r.json()) as {
                  ok: boolean;
                  problems?: string[];
                };
              },
              [seriesPage, action],
            );
          assert.deepEqual(await asked("publish"), {
            ok: false,
            problems: [
              "Work accounts don't publish to the gallery. You can still share this series by its link.",
            ],
          });
          assert.equal((await asked("unshare")).ok, true);
          await tab.keyboard.press("Escape");

          // Account, a work account's.
          await tab.goto(`${SITE}/account`);
          await tab
            .getByRole("heading", { name: "Work account", exact: true })
            .waitFor();
          await tab.getByText(/Signed in here until/).waitFor();
          await tab
            .getByRole("heading", { name: "About work accounts" })
            .waitFor();
          await tab
            .getByText(/Deletes your work account, its stories/)
            .waitFor();
          assert.equal(await tab.getByText(/Upgrade/).count(), 0);
          await clean(tab, `${setting.name} Account`);
          await shot(tab, setting.name, "account");

          assert.deepEqual(errors, [], setting.name);
          // Private again, for the next setting's sheet.
          await call(claudeAi, "scene_view_set_sharing", {
            session: id,
            shared: false,
          });
          await context.close();
        }

        // Someone outside the organization, with the link.
        await call(claudeAi, "scene_view_set_sharing", {
          session: id,
          shared: true,
        });
        for (const setting of [SETTINGS[0], SETTINGS[3]]) {
          const outside = await chrome.newContext({
            viewport: setting.phone
              ? { width: 390, height: 844 }
              : { width: 1280, height: 860 },
            deviceScaleFactor: 2,
            colorScheme: setting.scheme,
          });
          const tab = await outside.newPage();
          await tab.goto(`${SITE}/story/${page}`);
          await tab
            .getByText(/Shared by/)
            .first()
            .waitFor();
          const text = (await tab.textContent("body")) ?? "";
          assert.doesNotMatch(
            text,
            /alex\.rivera|acme-corp|iss_e2e|Work account/,
          );
          await shot(tab, setting.name, "recipient");
          await outside.close();
        }
      } finally {
        await chrome.close();
        await claudeAi.close();
      }
    });
  },
);
