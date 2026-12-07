/**
 * Submitting to the gallery from the Share sheet, through the whole
 * local stack: vizmode-mcp, vizmode-auth and the site as `pnpm build`
 * built them, the site behind a real port for Chrome. Submit answers at
 * once, in review, while the story is kept for review in the
 * background. Ada's assistant commits a beat before it is kept, so it
 * can't be: her sheet, open all along, says so with the reason and
 * offers Submit again. Submitted again and kept, it is approved, and
 * her open sheet follows to Published.
 *
 * The Worker's "prepare-waits" fault (cloudflare.ts) leaves each
 * snapshot to the story's alarm's next run for another reason, as a
 * change to the story or its shelf makes, so the test holds the moment
 * before it is kept.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of the sheet at each step.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { BrowserContext, Page } from "playwright-core";
import { chromium } from "playwright-core";
import type { Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser, Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  rowsOf,
  seed,
} from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  MCP,
  authConfig,
  built,
  mcpConfig,
  person,
  refused,
  viewPage,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const TOKEN = "review-token-for-the-e2e-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A lever and its fulcrum",
      description: "Why a long lever lifts a heavy stone.",
      category: "science",
    },
    script: [
      { say: "A stone sits at one end of a plank." },
      { add: { id: "a", use: "Dot", props: { at: [-2, 0] } } },
      { say: "The fulcrum sits close beside it." },
      { add: { id: "b", use: "Dot", props: { at: [-1, 0] } } },
    ],
  },
];

/** A beat Ada's assistant commits while she submits. */
const EDIT: Record<string, unknown> = {
  script: [
    { say: "Push down on the far end, and the stone rises." },
    { add: { id: "c", use: "Dot", props: { at: [3, 0] } } },
  ],
};

async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

/** Chrome, signed in as the person whose cookies `browser` holds. */
async function signedIn(
  chrome: import("playwright-core").Browser,
  browser: Browser,
): Promise<BrowserContext> {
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
}

/**
 * Opens the Share sheet. A click before the page's island has hydrated
 * does nothing, so it clicks again until the sheet shows.
 */
async function openShare(page: Page): Promise<void> {
  const sheet = page.locator(".vm-popover");
  for (let tries = 0; tries < 20; tries++) {
    await page.getByRole("button", { name: "Share", exact: true }).click();
    try {
      await sheet.waitFor({ state: "visible", timeout: 1000 });
      return;
    } catch {
      // Not hydrated yet.
    }
  }
  throw new Error("the Share sheet never opened");
}

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== undefined) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
  }
}

void suite(
  "submitting from the Share sheet",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;

    before(async () => {
      if (shots !== undefined) {
        fs.mkdirSync(shots, { recursive: true });
      }
      const recorded = await recordNarration([...STEPS, EDIT]);
      ({ server: port, origin: SITE } = await listening());
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "",
              VIZMODE_VOICE: VOICE,
              VIZMODE_MODEL: MODEL,
              VIZMODE_TEST_FAULTS: "prepare-waits",
            },
            secrets: {
              ELEVENLABS_API_KEY: "a-key-the-network-guard-never-lets-out",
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
      // Chrome reaches the site through the port, cookies, bodies and all.
      port.on("request", (req, res) => {
        void (async () => {
          const chunks: Buffer[] = [];
          for await (const c of req) {
            chunks.push(c as Buffer);
          }
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === "string") {
              headers.set(k, v);
            }
          }
          const method = req.method ?? "GET";
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method,
            headers: headers as never,
            redirect: "manual",
            ...(method === "GET" || method === "HEAD"
              ? {}
              : { body: Buffer.concat(chunks) }),
          });
          const out: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            out[k] = v;
          });
          res.writeHead(r.status, out);
          res.end(Buffer.from(await r.arrayBuffer()));
        })().catch((err: unknown) => {
          // A request Chrome let go of mid-answer has nothing to answer.
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.writeHead(500);
          res.end(String(err));
        });
      });
      await seed(s, recorded);
    });

    after(async () => {
      port?.close();
      await harness?.close();
    });

    void test("Submit answers at once; a story changed before it is kept asks to be submitted again; the open sheet follows", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS);
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const toPage = await ada.browser.request(`${SITE}/mine/${id}`);
      const page = /^\/story\/([\w-]{22})$/.exec(
        toPage.headers.get("location") ?? "",
      )?.[1];
      assert.ok(page !== undefined);
      await toPage.arrayBuffer();
      // Its poster drawn after its last change: its alarm is idle.
      for (let i = 0; i < 300; i++) {
        const rows = await rowsOf(
          s,
          "StoryDomain",
          id,
          "SELECT stale FROM Poster",
        );
        if (rows[0]?.["stale"] === 0) {
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      /** The story as the open sheet asks for it (GET as JSON). */
      const asked = async () => {
        const r = await ada.browser.request(`${SITE}/mine/${id}`, {
          headers: { accept: "application/json" },
        });
        assert.equal(r.status, 200);
        assert.match(r.headers.get("cache-control") ?? "", /no-store/);
        const o = (await r.json()) as Outcome;
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      let out = "";
      const review = async (...argv: string[]) => {
        out = "";
        const code = await runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
        });
        assert.equal(code, 0, out);
        return out;
      };

      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        const adas = await signedIn(chrome, ada.browser);
        const tab = await adas.newPage();
        await tab.goto(`${SITE}/story/${page}`);
        await openShare(tab);
        await tab.getByText("Publish to the gallery", { exact: true }).click();
        await shot(tab, "submit-1-form");

        // Submit answers at once, in review, before anything is kept.
        const clicked = Date.now();
        await tab
          .getByRole("button", { name: "Submit under CC BY 4.0" })
          .click();
        await tab.getByText("In review", { exact: true }).waitFor();
        const answered = Date.now() - clicked;
        assert.ok(answered < 3000, `Submit answered in ${answered} ms`);
        await tab
          .getByText("It's listed once the review approves it.")
          .waitFor();
        await tab.getByText("Private · in review").waitFor();
        assert.equal((await asked()).publication?.prepared, false);
        await shot(tab, "submit-2-in-review");

        // Her assistant commits a beat before it is kept: the sheet,
        // open all along, says it wasn't submitted, and why.
        await replay(ada.client, [{ ...EDIT, session: id }]);
        await narrated(ada.browser, id);
        await tab
          .getByText("Not submitted.", { exact: true })
          .waitFor({ timeout: 30_000 });
        await tab
          .getByText(
            /Not submitted\. The story changed while it was being submitted\. Submit it again once your assistant has finished\.$/,
          )
          .waitFor();
        await tab.getByText("Private · not submitted").waitFor();
        const again = tab.getByRole("button", {
          name: "Submit again under CC BY 4.0",
        });
        await again.waitFor();
        const held = await asked();
        assert.equal(held.publication?.state, "held");
        assert.equal(held.publication?.prepared, false);
        await shot(tab, "submit-3-not-submitted");

        // Submitted again: in review at once, and kept the next time its
        // story is looked at, here as its shelf changes.
        await again.click();
        await tab.getByText("In review", { exact: true }).waitFor();
        const shelf = await ada.browser.request(`${SITE}/mine/${id}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams({
            action: "category",
            category: "how-things-work",
          }).toString(),
        });
        assert.equal(shelf.status, 200);
        await shelf.arrayBuffer();
        for (let i = 0; i < 200; i++) {
          if ((await asked()).publication?.prepared === true) {
            break;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        assert.equal((await asked()).publication?.prepared, true);

        // Approved while her sheet is open, the sheet follows.
        const listed = await review("list");
        const gid = /^([\w-]{12}) {2}in-review {2}science /m.exec(listed)?.[1];
        assert.ok(gid !== undefined, listed);
        await review("approve", gid, "--yes");
        await tab
          .getByText("Published", { exact: true })
          .first()
          .waitFor({ timeout: 45_000 });
        await tab.getByText("Anyone can find it in the gallery.").waitFor();
        await shot(tab, "submit-4-published");
        await adas.close();
      } finally {
        await chrome.close();
      }
      assert.deepEqual(refused(harness), []);
    });
  },
);
