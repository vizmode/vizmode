/**
 * My stories, a page at a time, through the whole local stack:
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port with the real story service. A person
 * has more stories than one page holds. Their pages follow one another
 * without repeating or skipping one while a story is begun and another
 * deleted between them; a later page opens as a page of its own where
 * no script runs; a cursor made up, cut short or another person's
 * starts from the first page and shows no one else's stories; and in
 * Chrome, "More stories" adds the next page below the first, its rows'
 * More menus working.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of the list as it grows.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Client } from "@modelcontextprotocol/client";
import { chromium } from "playwright-core";
import type { Deletion } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser, Fetch } from "../../auth/test/browser.ts";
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
  sessionOf,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

/** How many stories My stories lists on a page (site-ops.ts's MY_PAGE). */
const PAGE = 48;

/** A server on a free port of this machine, at the origin it names. */
async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

/** Passes Chrome's requests, cookies and all, to a Worker. */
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
      const out: Record<string, string> = {};
      r.headers.forEach((v, k) => {
        out[k] = v;
      });
      res.writeHead(r.status, out);
      res.end(Buffer.from(await r.arrayBuffer()));
    })().catch((err: unknown) => {
      res.writeHead(500);
      res.end(String(err));
    });
  });
}

/** One page of My stories as the server renders it. */
interface Listed {
  readonly status: number;
  /** The story of each row, in order. */
  readonly stories: string[];
  /** Where "More stories" leads, if it is there. */
  readonly more: string | null;
  readonly html: string;
}

async function mine(
  browser: Browser,
  site: string,
  at = "/mine",
): Promise<Listed> {
  const r = await browser.request(`${site}${at}`);
  const html = await r.text();
  const more = /<a[^>]*href="(\/mine\?cursor=[^"]+)"[^>]*data-more/.exec(html);
  return {
    status: r.status,
    stories: [...html.matchAll(/<li data-story="([\w-]+)"/g)].map((m) => m[1]!),
    more: more === null ? null : more[1]!.replace(/&amp;/g, "&"),
    html,
  };
}

/** Begins `n` new stories in the conversation; answers their names, oldest first. */
async function begin(client: Client, n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const made = await call(client, "scene_new");
    assert.equal(made.isError, false, made.text);
    ids.push(sessionOf(made.text));
  }
  return ids;
}

void suite(
  "My stories, a page at a time",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let sitePort: http.Server;

    before(async () => {
      ({ server: sitePort, origin: SITE } = await listening());
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_TTS: "off" },
            secrets: { ELEVENLABS_API_KEY: "" },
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
    });

    after(async () => {
      sitePort?.close();
      await harness?.close();
    });

    void test("pages hold still while stories come and go, cursors never cross people, and More stories adds the next page", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      // What connecting began, if anything; her conversation's own
      // story; then more, to two more than a page.
      const before = (await mine(ada.browser, SITE)).stories;
      const own = sessionOf((await call(ada.client, "scene_get")).text);
      const made = [own, ...(await begin(ada.client, PAGE + 1))];
      const older = before.filter((id) => !made.includes(id));
      const newest = [...[...made].reverse(), ...older];

      const first = await mine(ada.browser, SITE);
      assert.equal(first.status, 200);
      assert.deepEqual(first.stories, newest.slice(0, PAGE), "newest first");
      assert.ok(first.more !== null, "More stories");
      assert.ok(first.more.length < 260, first.more);
      assert.doesNotMatch(first.html, /Back to your newest stories/);

      // Between the pages: a story begun, and one still to come deleted.
      const [added] = await begin(ada.client, 1);
      const gone = made[0]!;
      const deleted = await ada.browser.request(`${SITE}/mine/${gone}`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
          origin: SITE,
        },
        body: new URLSearchParams({ action: "delete" }).toString(),
      });
      assert.equal(deleted.status, 200);
      assert.deepEqual((await deleted.json()) as Deletion, { ok: true });

      // The next page, as it opens where no script runs.
      const second = await mine(ada.browser, SITE, first.more);
      assert.equal(second.status, 200);
      assert.deepEqual(
        second.stories,
        [made[1]!, ...older],
        "the rest, and only them",
      );
      assert.equal(second.more, null, "the last page");
      assert.match(second.html, /Back to your newest stories/);
      const seen = [...first.stories, ...second.stories];
      assert.equal(new Set(seen).size, seen.length, "none twice");
      assert.ok(!seen.includes(added!), "a story begun meanwhile waits");
      // Begun afresh, the list shows it first, and not the deleted one.
      const fresh = await mine(ada.browser, SITE);
      assert.equal(fresh.stories[0], added);
      assert.ok(!fresh.stories.includes(gone));

      // A cursor made up or cut short starts from the first page.
      const cursor = new URL(first.more, SITE).searchParams.get("cursor")!;
      for (const bad of [
        "nonsense",
        cursor.slice(0, -3),
        cursor.slice(0, 10),
        "x".repeat(400),
        "m30",
        "%E2%80%AE",
      ]) {
        const page = await mine(
          ada.browser,
          SITE,
          `/mine?cursor=${encodeURIComponent(bad)}`,
        );
        assert.equal(page.status, 200, bad);
        assert.deepEqual(page.stories, fresh.stories, bad);
      }

      // Another person's cursor shows them their own first page, and
      // nothing of Ada's.
      const eve = await person(s, "eve@example.com", true, "claude-ai");
      const hers = sessionOf((await call(eve.client, "scene_get")).text);
      const eves = await mine(eve.browser, SITE, first.more);
      assert.equal(eves.status, 200);
      assert.ok(eves.stories.includes(hers));
      assert.deepEqual(eves.stories, (await mine(eve.browser, SITE)).stories);
      for (const id of made) {
        assert.ok(!eves.html.includes(id), `none of Ada's: ${id}`);
      }

      // In Chrome, More stories adds the next page below the first.
      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        for (const [kind, viewport] of [
          ["desktop", { width: 1280, height: 900 }],
          ["phone", { width: 390, height: 844 }],
        ] as const) {
          const context = await chrome.newContext({
            viewport,
            deviceScaleFactor: 2,
            colorScheme: "dark",
          });
          await context.addCookies(
            [...ada.browser.cookies(AUTH)].map(([name, value]) => ({
              name,
              value,
              domain: "localhost",
              path: "/",
              secure: true,
              httpOnly: true,
              sameSite: "Lax" as const,
            })),
          );
          const tab = await context.newPage();
          const errors: string[] = [];
          tab.on("pageerror", (e) => errors.push(e.message));
          await tab.goto(`${SITE}/mine`);
          const rows = tab.locator("ul.mine > li");
          assert.equal(await rows.count(), PAGE);
          const more = tab.getByRole("link", { name: "More stories" });
          await more.scrollIntoViewIfNeeded();
          if (shots !== undefined) {
            await tab.screenshot({
              path: path.join(shots, `mine-more-${kind}.png`),
            });
          }
          await more.click();
          await tab.waitForFunction(
            (n) => document.querySelectorAll("ul.mine > li").length > n,
            PAGE,
          );
          assert.deepEqual(
            await rows.evaluateAll((li) =>
              li.map((l) => (l as HTMLElement).dataset["story"]),
            ),
            [added, ...newest.filter((id) => id !== gone)],
          );
          assert.equal(await more.count(), 0, "no More after the last");
          assert.equal(new URL(tab.url()).pathname, "/mine");
          assert.equal(new URL(tab.url()).search, "", "the list stays put");
          // Focus is on the first story added.
          const focused = await tab.evaluate(
            () =>
              (document.activeElement?.closest("li") as HTMLElement | null)
                ?.dataset["story"],
          );
          assert.equal(
            focused,
            await rows.nth(PAGE).getAttribute("data-story"),
          );
          // An added row's More menu works as the first page's do.
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.getByRole("button", { name: /^More for / }).click();
          await tab.getByRole("menuitem", { name: "Delete story…" }).waitFor();
          if (shots !== undefined) {
            await tab.screenshot({
              path: path.join(shots, `mine-added-${kind}.png`),
            });
          }
          await tab.keyboard.press("Escape");
          assert.deepEqual(errors, []);
          await context.close();
        }
      } finally {
        await chrome.close();
      }
      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(s.server), []);
    });
  },
);
