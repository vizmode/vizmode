/**
 * My stories, a page at a time, through the whole local stack:
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port with the real story service. A person
 * has more stories than one page holds, and more begun that nothing
 * was ever shown in, which the list never shows; an untitled story is
 * listed by what it says first. Their pages follow one another
 * without repeating or skipping one while a story is begun and another
 * deleted between them; a later page opens as a page of its own where
 * no script runs; a cursor made up, cut short or another person's
 * starts from the first page and shows no one else's stories; in
 * Chrome, "More stories" adds the next page below the first, its rows'
 * More menus working; and in WebKit, as on an iPad, a finger opens a
 * row's More menu on the button and just beside it, on the first page
 * and on the rows More stories added. A story renamed from its row, and
 * from its own page, shows its new name there at once, without a
 * reload; the model's later name for it is refused with a reason; and a
 * rename posted from another site is refused.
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
import { chromium, webkit } from "playwright-core";
import type { Locator, Page } from "playwright-core";
import type { Deletion } from "@vizmode/site/contract";
import { audit } from "../test/axe.ts";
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

/**
 * Begins `n` new stories in the conversation, each with its first beat
 * and a title; answers their names, oldest first. Each first beat is a
 * new story against the person's hourly limit, which a page and more
 * of them is past, so `refill` gives the limit back, as an hour would.
 */
async function begin(
  client: Client,
  n: number,
  refill: () => Promise<void>,
): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    if (i % 20 === 0) {
      await refill();
    }
    const made = await call(client, "scene_new");
    assert.equal(made.isError, false, made.text);
    const id = sessionOf(made.text);
    await firstBeat(client, id, `Story ${String(i + 1)}`);
    ids.push(id);
  }
  return ids;
}

/**
 * Gives the person whose story this is their hourly limit on new
 * stories back, as an hour would: their buckets, in vizmode-auth's
 * PersonDomain, empty, are full (usage-limit.ts).
 */
async function refillOf(harness: TestHarness, storyId: string): Promise<void> {
  const story = await harness
    .getWorker("vizmode-mcp")
    .getDurableObjectStorage("StoryDomain", { name: storyId });
  const [row] = await story.exec<{ studioId: string }>(
    "SELECT studioId FROM Story",
  );
  const person = await harness
    .getWorker("vizmode-auth")
    .getDurableObjectStorage("PersonDomain", { name: row!.studioId });
  await person.exec("DELETE FROM LimitBucket");
}

/** Commits a story's first beat: titled, unless `title` is null. */
async function firstBeat(
  client: Client,
  session: string,
  title: string | null,
  say = "One dot, alone on the page.",
): Promise<void> {
  const beat = await call(client, "scene_beat", {
    session,
    ...(title === null ? {} : { story: { title } }),
    script: [{ say }, { add: { id: "a", use: "Dot", props: {} } }],
  });
  assert.match(beat.text, /committed b1/, beat.text);
}

/** What an untitled story's first line says (core's openingOf). */
const UNTITLED_SAYS = "Why does bread rise? Start with one yeast cell.";

/**
 * Taps a row's More with a finger, on the button and then just beside
 * it, and each time sees the tap open its menu and a second tap close
 * it. Beside the button, the finger lands on the list: WebKit, as an
 * iPad's Safari does, gives the tap's pointerdown to the list and moves
 * its click onto the button, so only the click reaches it. `shot`
 * keeps a screenshot of the menu a tap beside it opened.
 */
async function tapsOpen(tab: Page, row: Locator, shot?: string): Promise<void> {
  const button = row.getByRole("button", { name: /^More for / });
  await button.scrollIntoViewIfNeeded();
  // Its island wakes as it comes into view (client:visible).
  await button.evaluate(
    (b) =>
      new Promise<void>((resolve) => {
        const island = b.closest("astro-island")!;
        const awake = () => !island.hasAttribute("ssr");
        if (awake()) {
          resolve();
          return;
        }
        new MutationObserver((_, watch) => {
          if (awake()) {
            watch.disconnect();
            resolve();
          }
        }).observe(island, { attributes: true });
      }),
  );
  const box = (await button.boundingBox())!;
  const y = box.y + box.height / 2;
  for (const [where, x] of [
    ["on it", box.x + box.width / 2],
    ["beside it", box.x + box.width + 4],
  ] as const) {
    const under = await tab.evaluate(
      ([px, py]) => document.elementFromPoint(px!, py!)?.closest("button"),
      [x, y],
    );
    assert.equal(under === null, where === "beside it", where);
    await tab.touchscreen.tap(x, y);
    await tab
      .getByRole("menuitem", { name: "Delete story…" })
      .waitFor({ timeout: 5000 })
      .catch(() => assert.fail(`a tap ${where} opened no menu`));
    if (shot !== undefined && where === "beside it") {
      await tab.screenshot({ path: shot });
    }
    await tab.touchscreen.tap(x, y);
    await tab
      .getByRole("menu")
      .waitFor({ state: "detached", timeout: 5000 })
      .catch(() => assert.fail(`a second tap ${where} left the menu open`));
  }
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
      // Connecting lists nothing; nor does her conversation's own story
      // until its first beat, untitled, after which it is listed by what
      // it says first; then more, to two more than a page, and among
      // them some begun that nothing was ever shown in.
      const before = (await mine(ada.browser, SITE)).stories;
      assert.deepEqual(before, [], "connecting began nothing to list");
      const own = sessionOf((await call(ada.client, "scene_get")).text);
      assert.deepEqual((await mine(ada.browser, SITE)).stories, []);
      await firstBeat(ada.client, own, null, UNTITLED_SAYS);
      const listedOwn = await mine(ada.browser, SITE);
      assert.deepEqual(listedOwn.stories, [own]);
      assert.match(
        listedOwn.html,
        />\s*Why does bread rise\? Start with one yeast cell\s*</,
        "listed by what it says first",
      );
      assert.doesNotMatch(listedOwn.html, /Untitled story/);
      const blank: string[] = [];
      for (let i = 0; i < 3; i++) {
        blank.push(sessionOf((await call(ada.client, "scene_new")).text));
      }
      const refill = () => refillOf(harness, own);
      const made = [own, ...(await begin(ada.client, PAGE + 1, refill))];
      const older = before.filter((id) => !made.includes(id));
      const newest = [...[...made].reverse(), ...older];

      const first = await mine(ada.browser, SITE);
      assert.equal(first.status, 200);
      assert.deepEqual(first.stories, newest.slice(0, PAGE), "newest first");
      for (const id of blank) {
        assert.ok(!first.html.includes(id), `never shown, never listed: ${id}`);
      }
      assert.ok(first.more !== null, "More stories");
      assert.ok(first.more.length < 260, first.more);
      assert.doesNotMatch(first.html, /Back to your newest stories/);

      // Between the pages: a story begun, and one still to come deleted.
      const [added] = await begin(ada.client, 1, refill);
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
      for (const id of blank) {
        assert.ok(!second.html.includes(id), `never listed: ${id}`);
      }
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
      await firstBeat(eve.client, hers, "Eve's");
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
          if (shots !== undefined) {
            await tab.screenshot({
              path: path.join(shots, `mine-top-${kind}.png`),
            });
          }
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

      // In WebKit, with a finger, at an iPad's size: a row's More opens
      // on the first page, and on a row More stories added.
      const wk = await webkit.launch();
      try {
        const context = await wk.newContext({
          viewport: { width: 1032, height: 1290 },
          deviceScaleFactor: 2,
          hasTouch: true,
          // WebKit keeps a Secure (__Host-) cookie from plain-HTTP
          // localhost, so Ada's goes with every request instead.
          extraHTTPHeaders: {
            cookie: [...ada.browser.cookies(AUTH)]
              .map(([name, value]) => `${name}=${value}`)
              .join("; "),
          },
        });
        const tab = await context.newPage();
        const errors: string[] = [];
        tab.on("pageerror", (e) => errors.push(e.message));
        await tab.goto(`${SITE}/mine`);
        const rows = tab.locator("ul.mine > li");
        assert.equal(await rows.count(), PAGE);
        await tapsOpen(tab, rows.nth(1));
        const more = tab.getByRole("link", { name: "More stories" });
        await more.scrollIntoViewIfNeeded();
        const at = (await more.boundingBox())!;
        await tab.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
        await tab.waitForFunction(
          (n) => document.querySelectorAll("ul.mine > li").length > n,
          PAGE,
        );
        await tapsOpen(
          tab,
          rows.last(),
          shots === undefined
            ? undefined
            : path.join(shots, "mine-tapped-ipad.png"),
        );
        assert.deepEqual(errors, []);
        await context.close();
      } finally {
        await wk.close();
      }
      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(s.server), []);
    });

    void test("an untitled story is listed and headed by what it says first, and a story nothing was shown in is not listed", async () => {
      const una = await person(s, "una@example.com", true, "claude-ai");
      const said =
        "Every loaf of bread you have ever eaten rose because of a single-celled fungus, breathing.";
      const untitled = sessionOf((await call(una.client, "scene_get")).text);
      await firstBeat(una.client, untitled, null, said);
      const titled = sessionOf((await call(una.client, "scene_new")).text);
      await firstBeat(una.client, titled, "How sourdough starters work");
      const blank = sessionOf((await call(una.client, "scene_new")).text);
      const page = await mine(una.browser, SITE);
      assert.deepEqual(page.stories, [titled, untitled]);
      assert.ok(!page.html.includes(blank));
      const heading =
        "Every loaf of bread you have ever eaten rose because of a…";
      assert.ok(page.html.includes(heading), "headed by its first line");
      assert.doesNotMatch(page.html, /Untitled story/);

      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        for (const [kind, viewport] of [
          ["desktop", { width: 1280, height: 900 }],
          ["phone", { width: 390, height: 844 }],
        ] as const) {
          for (const colorScheme of ["light", "dark"] as const) {
            const context = await chrome.newContext({
              viewport,
              deviceScaleFactor: 2,
              colorScheme,
            });
            await context.addCookies(
              [...una.browser.cookies(AUTH)].map(([name, value]) => ({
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
            assert.equal(await rows.count(), 2);
            const link = rows.nth(1).locator("a.title");
            assert.equal((await link.textContent())?.trim(), heading);
            if (shots !== undefined) {
              await tab.screenshot({
                path: path.join(
                  shots,
                  `mine-untitled-${kind}-${colorScheme}.png`,
                ),
              });
            }
            // Its own page, as its owner sees it, is headed the same.
            await link.click();
            await tab.waitForURL(/\/story\//);
            // Its player loaded, for the picture.
            await tab
              .getByText("Loading the story")
              .waitFor({ state: "hidden", timeout: 15_000 })
              .catch(() => undefined);
            assert.equal(
              (await tab.locator("h1").first().textContent())?.trim(),
              heading,
            );
            if (shots !== undefined) {
              await tab.screenshot({
                path: path.join(
                  shots,
                  `story-untitled-${kind}-${colorScheme}.png`,
                ),
              });
            }
            assert.deepEqual(errors, []);
            await context.close();
          }
        }
      } finally {
        await chrome.close();
      }
      await una.client.close();
      assert.deepEqual(refused(s.server), []);
    });

    void test("renamed from its row and from its page, a story shows its new name at once, and the model is told", async () => {
      const ren = await person(s, "ren@example.com", true, "claude-ai");
      const id = sessionOf((await call(ren.client, "scene_get")).text);
      const first = await call(ren.client, "scene_beat", {
        session: id,
        story: {
          title: "How sourdough starters work",
          description: "Flour, water, and the wild yeast that lives in both.",
        },
        script: [
          { say: "A starter is flour and water, left to sour." },
          { add: { id: "a", use: "Dot", props: {} } },
        ],
      });
      assert.match(first.text, /committed b1/, first.text);
      const FROM_ROW = "Sourdough starters, fed by hand";
      const FROM_PAGE = "Starters: a jar of wild yeast";
      const DESCRIBED =
        "What lives in a sourdough starter, and why it needs feeding.";

      /** Opens a More menu, once its island has woken, and picks Rename. */
      const rename = async (tab: Page, more: Locator) => {
        await more.scrollIntoViewIfNeeded();
        const menu = tab.getByRole("menuitem", { name: "Rename…" });
        for (let i = 0; i < 20 && !(await menu.isVisible()); i++) {
          await more.click();
          await menu.waitFor({ timeout: 500 }).catch(() => undefined);
        }
        await menu.click();
        const dialog = tab.getByRole("dialog", { name: "Rename story" });
        await dialog.waitFor();
        return dialog;
      };
      const snap = async (tab: Page, name: string) => {
        if (shots !== undefined) {
          // Once a dialog has finished coming in.
          await tab.evaluate(() =>
            Promise.all(
              document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished),
            ),
          );
          await tab.screenshot({ path: path.join(shots, `${name}.png`) });
        }
      };

      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        let renaming = true;
        for (const [kind, viewport] of [
          ["desktop", { width: 1280, height: 900 }],
          ["phone", { width: 390, height: 844 }],
        ] as const) {
          for (const colorScheme of ["light", "dark"] as const) {
            const at = (name: string) => `${name}-${kind}-${colorScheme}`;
            const context = await chrome.newContext({
              viewport,
              deviceScaleFactor: 2,
              colorScheme,
            });
            await context.addCookies(
              [...ren.browser.cookies(AUTH)].map(([name, value]) => ({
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

            // From its row in My stories.
            await tab.goto(`${SITE}/mine`);
            const row = tab.locator(`li[data-story="${id}"]`);
            let dialog = await rename(
              tab,
              row.getByRole("button", { name: /^More for / }),
            );
            assert.equal(
              await dialog.getByLabel("Title").inputValue(),
              renaming ? "How sourdough starters work" : FROM_PAGE,
            );
            await snap(tab, at("rename-row"));
            if (renaming) {
              // The page stays as it is: nothing reloads.
              await tab.evaluate(() => {
                (window as unknown as { kept: boolean }).kept = true;
              });
              await dialog.getByLabel("Title").fill(FROM_ROW);
              await dialog.getByLabel("Description").fill(DESCRIBED);
              await dialog.getByRole("button", { name: "Save" }).click();
              await dialog.waitFor({ state: "hidden" });
              assert.equal(
                (await row.locator("a.title").textContent())?.trim(),
                FROM_ROW,
              );
              assert.equal(
                (await row.locator("p.description").textContent())?.trim(),
                DESCRIBED,
              );
              assert.equal(
                await tab.evaluate(
                  () => (window as unknown as { kept?: boolean }).kept,
                ),
                true,
                "renamed in place",
              );
              await snap(tab, at("renamed-row"));
            } else {
              await dialog.getByRole("button", { name: "Cancel" }).click();
              await dialog.waitFor({ state: "hidden" });
            }

            // From its own page, beside Share.
            await row.locator("a.title").click();
            await tab.waitForURL(/\/story\//);
            dialog = await rename(
              tab,
              tab.getByRole("button", { name: "More", exact: true }),
            );
            await snap(tab, at("rename-page"));
            if (renaming) {
              await dialog.getByLabel("Title").fill(FROM_PAGE);
              await dialog.getByRole("button", { name: "Save" }).click();
              await dialog.waitFor({ state: "hidden" });
              assert.equal(
                (await tab.locator("h1").first().textContent())?.trim(),
                FROM_PAGE,
              );
              assert.equal(await tab.title(), `${FROM_PAGE} · VizMode`);
              assert.equal(
                (await tab.locator(".lede").first().textContent())?.trim(),
                DESCRIBED,
              );
              // The live player, loaded since, never puts back the name
              // it loaded with.
              await tab.locator(".player.loaded").waitFor({ timeout: 30_000 });
              assert.equal(
                (await tab.locator("h1").first().textContent())?.trim(),
                FROM_PAGE,
              );
              await snap(tab, at("renamed-page"));
              renaming = false;
            } else {
              await dialog.getByRole("button", { name: "Cancel" }).click();
              await dialog.waitFor({ state: "hidden" });
            }
            assert.deepEqual(errors, []);
            await context.close();
          }
        }
      } finally {
        await chrome.close();
      }

      // The model names it again: its beat commits, the name stays, and
      // it is told why, so it stops sending one.
      const asked = await call(ren.client, "scene_beat", {
        session: id,
        story: { title: "The model's own title" },
        script: [
          { say: "Feed it, and it rises again." },
          { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
        ],
      });
      assert.match(asked.text, /committed b2/, asked.text);
      assert.match(
        asked.text,
        new RegExp(
          `story\\.title: the user named this story "${FROM_PAGE}", so it stays; leave "title" out from now on`,
        ),
      );

      // Another site's post, or one that says nothing of where it came
      // from, renames nothing.
      for (const headers of [{ origin: "https://evil.example" }, {}]) {
        const r = await ren.browser.request(`${SITE}/mine/${id}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            ...headers,
          },
          body: new URLSearchParams({
            action: "rename",
            title: "Renamed from elsewhere",
          }).toString(),
        });
        await r.arrayBuffer();
        assert.equal(r.status, 403, JSON.stringify(headers));
      }
      const listed = await mine(ren.browser, SITE);
      assert.ok(listed.html.includes(FROM_PAGE));
      assert.ok(!listed.html.includes("Renamed from elsewhere"));
      await ren.client.close();
      assert.deepEqual(refused(s.server), []);
    });

    void test("publishing a story with no description asks for one right there, and goes on to Submit once it is saved", async () => {
      const pat = await person(s, "pat@example.com", true, "claude-ai");
      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        for (const colorScheme of ["light", "dark"] as const) {
          const at = (name: string) => `${name}-phone-${colorScheme}`;
          // A story the model titled and never described.
          const made = await call(pat.client, "scene_new");
          const id = sessionOf(made.text);
          const beat = await call(pat.client, "scene_beat", {
            session: id,
            story: {
              title: "Why bread rises",
              category: "food-home-and-craft",
            },
            script: [
              { say: "Yeast breathes out gas, and the dough holds it." },
              { add: { id: "a", use: "Dot", props: {} } },
            ],
          });
          assert.match(beat.text, /committed b1/, beat.text);

          const context = await chrome.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            deviceScaleFactor: 2,
            colorScheme,
          });
          await context.addCookies(
            [...pat.browser.cookies(AUTH)].map(([name, value]) => ({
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
          const look = async (name: string) => {
            await tab.waitForTimeout(450);
            const found = await audit(tab);
            assert.deepEqual(found, [], `${name}: ${JSON.stringify(found)}`);
            if (shots !== undefined) {
              await tab.screenshot({ path: path.join(shots, `${name}.png`) });
            }
          };

          await tab.goto(`${SITE}/mine/${id}`);
          await tab.waitForURL(/\/story\//);
          const sheet = tab.getByRole("dialog");
          const share = tab.getByRole("button", { name: "Share", exact: true });
          for (let i = 0; i < 20 && !(await sheet.isVisible()); i++) {
            await share.click();
            await sheet.waitFor({ timeout: 500 }).catch(() => undefined);
          }
          await sheet
            .getByRole("button", { name: /^Publish to the gallery/ })
            .click();
          // What it needs, and the one thing missing, as a field.
          await sheet.getByText("Before it can be listed, it needs:").waitFor();
          const description = sheet.getByLabel("Description");
          await description.waitFor();
          assert.equal(await sheet.getByLabel("Title").count(), 0);
          assert.doesNotMatch(await sheet.innerText(), /assistant for/i);
          await look(at("publish-needs-description"));

          await description.fill(
            "Yeast breathes out gas as it feeds, and the dough's gluten holds it.",
          );
          await look(at("publish-description-typed"));
          await sheet.getByRole("button", { name: "Save" }).click();
          // Saved: on to the form, in the same sheet.
          const submit = sheet.getByRole("button", { name: /^Submit under/ });
          await submit.waitFor();
          assert.equal(await sheet.getByLabel("Description").count(), 0);
          await sheet.getByText("Description saved.").waitFor();
          await look(at("publish-description-saved"));
          assert.deepEqual(errors, []);
          await context.close();

          // The person's description is theirs: the model's is refused.
          const asked = await call(pat.client, "scene_beat", {
            session: id,
            story: { description: "The model's own description." },
            script: [
              { say: "Knead it, and it holds more." },
              { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
            ],
          });
          assert.match(
            asked.text,
            /story\.description: the user wrote this story's description, so it stays/,
          );
        }
      } finally {
        await chrome.close();
      }
      await pat.client.close();
      assert.deepEqual(refused(s.server), []);
    });
  },
);
