/**
 * The account through the whole local stack: vizmode-mcp, vizmode-auth
 * and the site as `pnpm build` built them, the site behind a real port
 * for Chrome. Ada commits a voiced story through MCP, shares one and
 * publishes another. In Chrome, the header's account menu names her by
 * her handle and leads to My stories, which has no Sign out of its own,
 * and to her Account page, where she changes her handle as the field
 * says it is free. A visitor sees "Shared by @handle" and her public
 * page, which lists only what is in the gallery, and her old handle
 * leads there. Her credit name, her handle until she gives another,
 * follows the new handle on the Account page (publish.e2e.ts's sheet).
 * Then posts from another site, from nowhere, signed out or naming the
 * wrong handle change and delete nothing; and her own Delete account,
 * once she types her handle, deletes everything: she lands home,
 * signed out, told so, and her stories, pages, handle and assistant's
 * access are gone.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of each step.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { BrowserContext, Page } from "playwright-core";
import type { Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "../test/narration.ts";
import type { Recorded } from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  MCP,
  authConfig,
  built,
  call,
  mcpConfig,
  person,
  refused,
  viewPage,
} from "../test/stack.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { pageAwake } from "./island.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];
const TOKEN = "review-token-for-the-account-e2e-0123456789";

function steps(title: string, say: string) {
  return [
    {
      story: {
        title,
        description: `${title}, for the account e2e.`,
        category: "math",
      },
      script: [
        { say },
        { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
  ];
}
const PUBLISHED = steps("A dot in the gallery", "This dot is in the gallery.");
const SHARED = steps(
  "A dot shared by link",
  "This dot is shared only by link.",
);

/** Whether a story page says "Shared by @handle", linking the handle's page. */
function bylined(html: string, handle: string): boolean {
  return new RegExp(
    `Shared by (<!-- -->)?<a href="/@${handle}"[^>]*>@${handle}</a>`,
  ).test(html);
}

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
      // A failure after the head was sent can only cut the reply off.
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
  "the account, end to end",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let sitePort: http.Server;

    before(async () => {
      const recorded = new Map<string, Recorded>();
      for (const set of [PUBLISHED, SHARED]) {
        for (const [k, v] of await recordNarration(set)) {
          recorded.set(k, v);
        }
      }
      ({ server: sitePort, origin: SITE } = await listening());
      harness = createTestHarness({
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
              VIZMODE_REVIEW_TOKEN: TOKEN,
            },
          },
          {
            configPath: authConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_STANDIN: "1",
              VIZMODE_SITE_ORIGIN: SITE,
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
            vars: { VIZMODE_STORIES: "service", VIZMODE_ORIGIN: SITE },
          },
        ],
      });
      const { url } = await harness.listen();
      const mcp = harness.getWorker("vizmode-mcp");
      const auth = harness.getWorker("vizmode-auth");
      const site = harness.getWorker("vizmode");
      const fetch: Fetch = (input, init) => {
        const u = new URL(input);
        const w =
          u.origin === AUTH
            ? auth
            : u.origin === MCP
              ? mcp
              : u.origin === SITE
                ? site
                : undefined;
        if (w === undefined) {
          throw new Error(`a test reached for ${u.origin}`);
        }
        return w.fetch(u, init as never) as unknown as Promise<Response>;
      };
      s = {
        server: harness,
        fetch,
        url,
        site: (input, init) => fetch(new URL(input, SITE), init),
      };
      proxy(sitePort, SITE, site);
      await seed(s, recorded);
    });

    after(async () => {
      sitePort?.close();
      await harness?.close();
    });

    const shot = async (page: Page, name: string) => {
      if (shots !== undefined) {
        await page.screenshot({
          path: path.join(shots, `account-${name}.png`),
          fullPage: true,
        });
      }
    };

    /** Chrome, signed in as the person whose cookies `browser` holds. */
    const signedIn = async (
      chrome: import("playwright-core").Browser,
      browser: Browser,
    ): Promise<BrowserContext> => {
      const context = await chrome.newContext({
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 2,
      });
      await context.addCookies(
        [...browser.cookies(AUTH)].map(([name, value]) => ({
          name,
          value,
          domain: "localhost",
          path: "/",
          secure: true,
          httpOnly: true,
          sameSite: "Lax" as const,
        })),
      );
      return context;
    };

    /**
     * Clicks once the page's islands have woken, and waits for what the
     * click shows. Once: a second click closes a menu the first opened,
     * when a busy machine answers the first late (island.ts).
     */
    const clickUntil = async (
      page: Page,
      click: () => Promise<void>,
      shown: string,
    ) => {
      await pageAwake(page);
      await click();
      await page.locator(shown).first().waitFor({ timeout: 30_000 });
    };

    void test("the menu, the Account page, a handle changed, a public page, and the account deleted", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const published = await replay(ada.client, PUBLISHED);
      const shared = await replay(ada.client, SHARED);
      await viewPage(ada.browser, `/s/${published}`);
      await narrated(ada.browser, published);
      await narrated(ada.browser, shared);
      const post = async (
        browser: Browser,
        to: string,
        fields: Record<string, string>,
        headers: Record<string, string> = { origin: SITE },
      ) =>
        browser.request(`${SITE}${to}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            ...headers,
          },
          body: new URLSearchParams(fields).toString(),
        });
      const act = async (id: string, fields: Record<string, string>) => {
        const o = (await (
          await post(ada.browser, `/mine/${id}`, fields)
        ).json()) as Outcome;
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      const sharedPage = (await act(shared, { action: "share" })).page;
      const publishedPage = (await act(published, { action: "share" })).page;
      const accountPage = await ada.browser.request(`${SITE}/account`);
      assert.equal(accountPage.status, 200);
      const accountHtml = await accountPage.text();
      const given = /data-handle[^>]*>(?:<a[^>]*>)?@(?:<!-- -->)?([\w-]+)/.exec(
        accountHtml,
      )?.[1];
      assert.ok(given !== undefined, "the handle on the Account page");
      assert.match(
        accountHtml,
        /ada@example\.com/,
        "her email, on her own page only",
      );
      await act(published, { action: "publish", license: "by", credit: given });
      let out = "";
      const review = (...argv: string[]) =>
        runReview(argv, {
          fetch: (u, i) => s.fetch(u, i),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
        });
      out = "";
      assert.equal(await review("list", "--json"), 0, out);
      const gid = (JSON.parse(out) as SubmissionPage).submissions.find(
        (x) => x.storyId === published,
      )!.galleryId;
      assert.equal(await review("approve", gid, "--yes"), 0, out);

      // A visitor: shared by her handle, never her name or email.
      const visitor = new Browser(s.fetch);
      const sharedHtml = await (
        await visitor.request(`${SITE}/story/${sharedPage}`)
      ).text();
      assert.ok(
        bylined(sharedHtml, given),
        "shared by her handle, linking her page",
      );
      assert.ok(!sharedHtml.includes("ada@example.com"), "never her email");

      const chrome = await launchChromium();
      try {
        const context = await signedIn(chrome, ada.browser);
        const tab = await context.newPage();
        const errors: string[] = [];
        tab.on("pageerror", (e) => errors.push(e.message));

        // The menu names her by her handle, and leads where she goes.
        await tab.goto(`${SITE}/mine`);
        assert.equal(
          await tab.getByRole("button", { name: "Sign out" }).count(),
          0,
          "no Sign out on My stories",
        );
        const menu = tab.getByRole("button", { name: `Account, @${given}` });
        await clickUntil(tab, () => menu.click(), "[role=menu]");
        await tab.getByText(`@${given}`, { exact: true }).waitFor();
        for (const name of ["My stories", "Account", "Sign out"]) {
          await tab.getByRole("menuitem", { name }).waitFor();
        }
        await shot(tab, "menu");
        await tab.getByRole("menuitem", { name: "Account" }).click();
        await tab.waitForURL(`${SITE}/account`);

        // Her usage, and, with billing off, not a word of paying.
        await tab
          .getByRole("heading", { name: "Usage", exact: true })
          .waitFor();
        await tab.getByText("Free this month").waitFor();
        await tab.getByRole("progressbar").waitFor();
        assert.equal(await tab.getByText(/Buy minutes|Auto top-up/).count(), 0);
        // Back from Stripe's Checkout, told once, quietly.
        await tab.goto(`${SITE}/account?billing=cancelled`);
        await tab
          .getByText("Checkout was cancelled, and nothing was charged.")
          .waitFor();
        await tab.waitForFunction(() => location.search === "");
        await shot(tab, "usage");

        // She changes her handle as the field says it is free.
        await clickUntil(
          tab,
          () =>
            tab
              .locator("[data-setting=handle] button", { hasText: "Change" })
              .click(),
          "input[name=handle]",
        );
        const field = tab.getByLabel("New handle");
        await field.fill("admin");
        await tab.getByText("That handle is reserved.").waitFor();
        await field.fill("Ada-Draws");
        assert.equal(
          await field.inputValue(),
          "ada-draws",
          "lowercased as typed",
        );
        await tab.getByText("@ada-draws is available.").waitFor();
        await shot(tab, "handle");
        await tab.getByRole("button", { name: "Save" }).click();
        await tab.getByText("Your handle is now @ada-draws.").waitFor();
        await tab.getByText(`@${given} leads here until`).waitFor();
        await tab
          .getByRole("button", { name: "Account, @ada-draws" })
          .waitFor();
        // Her credit name, which was her handle, is the new one at once,
        // and changing it starts from that; after a reload too.
        const credit = tab.locator("[data-setting=credit]");
        await credit
          .locator("[data-credit]", { hasText: "ada-draws · your handle" })
          .waitFor();
        assert.doesNotMatch(await credit.innerText(), new RegExp(given));
        await credit.getByRole("button", { name: "Change" }).click();
        assert.equal(
          await tab.getByLabel("New credit name").inputValue(),
          "ada-draws",
        );
        await shot(tab, "credit-after-handle");
        await credit.getByRole("button", { name: "Cancel" }).click();
        await tab.reload();
        await credit
          .locator("[data-credit]", { hasText: "ada-draws · your handle" })
          .waitFor();

        // A visitor finds her page by either handle; it lists only what
        // is in the gallery.
        const moved = await visitor.request(`${SITE}/@${given}`);
        assert.equal(moved.status, 301);
        assert.equal(moved.headers.get("location"), "/@ada-draws");
        const profile = await visitor.request(`${SITE}/@ada-draws`);
        assert.equal(profile.status, 200);
        const profileHtml = await profile.text();
        assert.match(profileHtml, /A dot in the gallery/);
        assert.doesNotMatch(profileHtml, /A dot shared by link/);
        assert.doesNotMatch(profileHtml, /ada@example\.com/);
        const publishedHtml = await (
          await visitor.request(`${SITE}/story/${publishedPage}`)
        ).text();
        assert.ok(bylined(publishedHtml, "ada-draws"), "by her new handle");
        assert.ok(
          /cc:attributionName[^>]*>ada-draws</.test(publishedHtml),
          "the credit followed",
        );
        assert.equal(
          (await visitor.request(`${SITE}/@nobody-here-1`)).status,
          404,
        );

        // Posts that aren't hers, from her own page, change nothing.
        const handleNow = async () =>
          (
            (await (await ada.browser.request(`${SITE}/account`)).text()).match(
              /data-handle[^>]*>(?:<a[^>]*>)?@(?:<!-- -->)?([\w-]+)/,
            ) ?? []
          )[1];
        for (const headers of [
          { origin: "https://evil.example" },
          { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
          { "sec-fetch-site": "cross-site" },
          {},
        ]) {
          const evilHandle = await post(
            ada.browser,
            "/account",
            { action: "handle", handle: "evil-took" },
            headers,
          );
          assert.equal(evilHandle.status, 403, JSON.stringify(headers));
          const evilDelete = await post(
            ada.browser,
            "/account",
            { action: "delete", confirm: "ada-draws" },
            headers,
          );
          assert.equal(evilDelete.status, 403, JSON.stringify(headers));
        }
        // Cross-site as a browser sends a form: Astro refuses it before the page.
        const form = await ada.browser.request(`${SITE}/account`, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            origin: "https://evil.example",
          },
          body: "action=delete&confirm=ada-draws",
        });
        assert.equal(form.status, 403);
        const wrong = await post(ada.browser, "/account", {
          action: "delete",
          confirm: given,
        });
        assert.equal(wrong.status, 400);
        assert.match(await wrong.text(), /Type your handle, ada-draws/);
        const unnamed = await post(ada.browser, "/account", {
          action: "delete",
        });
        assert.equal(unnamed.status, 400);
        const nobody = await post(new Browser(s.fetch), "/account", {
          action: "delete",
          confirm: "ada-draws",
        });
        assert.equal(nobody.status, 401);
        assert.equal(await handleNow(), "ada-draws", "nothing changed");
        assert.equal(
          (await call(ada.client, "scene_get", { session: published })).isError,
          false,
        );

        // Her own Delete account, once she types her handle.
        await tab.reload();
        await clickUntil(
          tab,
          () => tab.getByRole("button", { name: "Delete account…" }).click(),
          "[role=alertdialog]",
        );
        const confirm = tab.getByRole("button", {
          name: "Delete account",
          exact: true,
        });
        assert.equal(await confirm.isDisabled(), true, "waits for her handle");
        // With no minutes bought or given, nothing is said of losing them.
        assert.equal(await tab.locator("[data-minutes-lost]").count(), 0);
        assert.equal(
          await tab.getByText(/you bought \(or were given\)/).count(),
          0,
        );
        await tab.getByLabel("To confirm, type ada-draws").fill("ada-draw");
        assert.equal(await confirm.isDisabled(), true);
        await tab.getByLabel("To confirm, type ada-draws").fill("ada-draws");
        await shot(tab, "delete");
        await confirm.click();
        await tab.waitForURL(`${SITE}/`);
        await tab
          .getByText("Your account has been deleted, with everything in it.")
          .waitFor();
        await tab.getByRole("link", { name: "Sign in" }).waitFor();
        await shot(tab, "deleted");
        const cookies = await context.cookies(SITE);
        assert.equal(
          cookies.find((c) => c.name === "__Host-vizmode-session"),
          undefined,
          "the cookie cleared",
        );
        assert.deepEqual(errors, []);
        await context.close();
      } finally {
        await chrome.close();
      }

      // Nothing of hers is left to see, and her assistant is shut out.
      for (const page of [sharedPage, publishedPage]) {
        assert.equal(
          (await visitor.request(`${SITE}/story/${page}`)).status,
          404,
          page,
        );
      }
      assert.equal((await visitor.request(`${SITE}/@ada-draws`)).status, 404);
      assert.equal((await visitor.request(`${SITE}/@${given}`)).status, 404);
      const signedOut = await ada.browser.request(`${SITE}/account`);
      assert.equal(
        signedOut.status,
        302,
        "the Account page asks her to sign in",
      );
      let shutOut = false;
      try {
        shutOut = (await call(ada.client, "scene_get", { session: published }))
          .isError;
      } catch {
        shutOut = true;
      }
      assert.ok(shutOut, "her assistant's access is gone");
      assert.deepEqual(refused(harness), []);
    });
  },
);
