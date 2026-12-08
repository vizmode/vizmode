/**
 * A person's own series on the site (PLAN.md, "Series"; #172), through
 * the whole local stack: vizmode-mcp, vizmode-auth and the site as
 * `pnpm build` built them, the site behind a real port for Chromium.
 *
 * Ada's four lessons, two published, one shared by link and one
 * private, made into a series on the site alone:
 *
 * - My stories: the Series tab empty, then a story's More, "Add to
 *   series…", a new series named in place, and another story added to
 *   it; a title she has used already refused beside the field; each
 *   row saying where its story stands.
 * - The series' page: Add stories, then the order changed by dragging
 *   with the mouse (and Escape putting a row back), by More's Move down
 *   from the keyboard, and on a phone by Reorder's buttons, each saved;
 *   a story taken out; Edit details (words, category, cover).
 * - The Share sheet: the link made, "Share it too" for the private
 *   story, the publish checklist, Submit, review's approval, Unpublish;
 *   then Delete, which leaves every story.
 *
 * Then each state looked at, on a wide screen and a phone, light and
 * dark, axe clean. VIZMODE_SHOTS=<dir> keeps the screenshots there.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type {
  Browser as Chrome,
  BrowserContext,
  Locator,
  Page,
} from "playwright-core";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import type { SeriesOutcome, SeriesView } from "@vizmode/site/series";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser, Fetch } from "../../auth/test/browser.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { runReview } from "../scripts/review.ts";
import { audit } from "../test/axe.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  LICENSED,
  MCP,
  authConfig,
  built,
  mcpConfig,
  person,
  siteFixture,
  viewPage,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const TOKEN = "review-token-for-the-series-owner-e2e-0123456789";

const LESSONS = ["one", "two", "three", "four"] as const;

/** A lesson of a short course: short, voiced from a recording. */
function lesson(n: string): Record<string, unknown>[] {
  return [
    {
      story: {
        title: `Lesson ${n}`,
        description: `The ${n} lesson of a short course on ratios, one idea at a time.`,
        category: "science",
      },
      script: [
        { say: `Lesson ${n} begins, and ends a moment later.` },
        {
          add: [
            { id: "a", use: "Dot", props: { at: [-1.5, -0.4] } },
            { id: "b", use: "Dot", props: { at: [1.5, -0.4] } },
            {
              id: "word",
              use: "Text",
              props: { text: `Lesson ${n}` },
              place: { at: "top", margin: 0.6 },
            },
          ],
        },
      ],
    },
  ];
}

async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

const SETTINGS = [
  { name: "desktop-light", phone: false, scheme: "light" },
  { name: "desktop-dark", phone: false, scheme: "dark" },
  { name: "phone-light", phone: true, scheme: "light" },
  { name: "phone-dark", phone: true, scheme: "dark" },
] as const;
type Setting = (typeof SETTINGS)[number];

async function contextFor(
  chrome: Chrome,
  setting: Setting,
  cookies: Browser,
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
    [...cookies.cookies(AUTH)].map(([name, value]) => ({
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

/** Waits until every poster on the page has loaded. */
async function postersLoaded(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll("img")];
    for (const img of imgs) {
      img.loading = "eager";
    }
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((done) => {
              img.addEventListener("load", done, { once: true });
              img.addEventListener("error", done, { once: true });
            }),
      ),
    );
  });
}

/**
 * Resolves once the island holding `l` has woken: a control clicked
 * before then does nothing.
 */
async function awake(l: Locator): Promise<void> {
  await l.scrollIntoViewIfNeeded();
  await l.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const island = el.closest("astro-island");
        const up = () => island === null || !island.hasAttribute("ssr");
        if (up()) {
          resolve();
          return;
        }
        new MutationObserver((_, watch) => {
          if (up()) {
            watch.disconnect();
            resolve();
          }
        }).observe(island!, { attributes: true });
      }),
  );
}

/** The titles of the series page's rows, in order. */
async function rowTitles(page: Page): Promise<string[]> {
  return (await page.locator(".episode .title").allTextContents()).map((t) =>
    t.replace(/^\d+\.\s*/, "").trim(),
  );
}

void suite(
  "a person's own series on the site",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;
    let home: string;
    let chrome: Chrome;
    let stories: <T>(method: string, ...args: unknown[]) => Promise<T>;
    let ada: Awaited<ReturnType<typeof person>>;
    let adaId: string;
    const made = new Map<string, { id: string; page: string }>();

    let out = "";
    const review = async (...argv: string[]) => {
      out = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (out += t),
        sessions: home,
      });
      assert.equal(code, 0, `${argv.join(" ")}: ${out}`);
      return out;
    };

    const shot = async (page: Page, setting: Setting, name: string) => {
      if (shots !== undefined) {
        await page.waitForTimeout(400);
        await page.screenshot({
          path: path.join(shots, `${name}-${setting.name}.png`),
          fullPage: false,
        });
      }
    };

    const clean = async (page: Page, what: string) => {
      // A dialog or sheet fades in: measured mid-fade, its colors are
      // ones it never rests at.
      await page.evaluate(() =>
        Promise.race([
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect?.getTiming().iterations !== Infinity)
              .map((a) => a.finished.catch(() => undefined)),
          ),
          new Promise((done) => setTimeout(done, 2000)),
        ]),
      );
      const found = await audit(page);
      assert.deepEqual(found, [], `${what}: ${JSON.stringify(found)}`);
    };

    before(async () => {
      if (shots !== undefined) {
        fs.mkdirSync(shots, { recursive: true });
      }
      home = await fsp.mkdtemp(path.join(os.tmpdir(), "vizmode-owner-e2e-"));
      const recorded = new Map(
        (
          await Promise.all(LESSONS.map((n) => recordNarration(lesson(n))))
        ).flatMap((m) => [...m]),
      );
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
              VIZMODE_RANK_EVERY_MS: "200",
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
          {
            // The story service once more, as the site binds it, to set
            // the stories up and to read what the pages did.
            config: {
              name: "stories",
              main: siteFixture.pathname,
              compatibility_date: "2026-11-20",
              services: [
                {
                  binding: "VIEWER",
                  service: "vizmode-mcp",
                  entrypoint: "ViewerRpc",
                  props: { caller: "vizmode" },
                },
                {
                  binding: "STRANGER",
                  service: "vizmode-mcp",
                  entrypoint: "ViewerRpc",
                },
                {
                  binding: "STORIES",
                  service: "vizmode-mcp",
                  entrypoint: "SiteRpc",
                  props: { caller: "vizmode" },
                },
                {
                  binding: "STRANGER_STORIES",
                  service: "vizmode-mcp",
                  entrypoint: "SiteRpc",
                },
                {
                  binding: "AUTH",
                  service: "vizmode-auth",
                  entrypoint: "AuthRpc",
                  props: { caller: "vizmode" },
                },
              ],
            },
          },
        ],
      });
      const { url } = await harness.listen();
      const mcp = harness.getWorker("vizmode-mcp");
      const auth = harness.getWorker("vizmode-auth");
      const site = harness.getWorker("vizmode");
      const fixture = harness.getWorker("stories");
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
      stories = async <T>(method: string, ...args: unknown[]) => {
        const r = await fixture.fetch(
          new URL(`/stories/${method}`, "http://stories"),
          { method: "POST", body: JSON.stringify(args) },
        );
        assert.equal(r.status, 200, `${method}: ${r.status}`);
        return (await r.json()) as T;
      };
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
          const head: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            head[k] = v;
          });
          res.writeHead(r.status, head);
          res.end(Buffer.from(await r.arrayBuffer()));
        })().catch((err: unknown) => {
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.writeHead(500);
          res.end(String(err));
        });
      });
      await seed(s, recorded);
      chrome = await launchChromium({ scale: 2 });

      // Ada's four lessons: one and four published, two shared by link,
      // three private.
      ada = await person(s, "ada@example.com", true, "claude-ai");
      const first = await replay(ada.client, lesson("one"));
      await viewPage(ada.browser, `/s/${first}`);
      const token = ada.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      adaId = token.split(".")[0]!;
      for (const n of LESSONS) {
        const id = n === "one" ? first : await replay(ada.client, lesson(n));
        await narrated(ada.browser, id);
        const mine = await stories<MyStory>("myStory", adaId, id);
        made.set(n, { id, page: mine.page });
      }
      const ok = (o: Outcome): MyStory => {
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      for (const n of ["one", "four"]) {
        const x = made.get(n)!;
        ok(await stories("publish", adaId, x.id, LICENSED));
        for (let i = 0; i < 400; i++) {
          if (
            (await stories<MyStory>("myStory", adaId, x.id)).publication
              ?.prepared === true
          ) {
            break;
          }
          await new Promise((r) => setTimeout(r, 50));
        }
        const listed = JSON.parse(await review("list", "--json")) as {
          submissions: { storyId: string; galleryId: string }[];
        };
        const gid = listed.submissions.find(
          (x2) => x2.storyId === x.id,
        )?.galleryId;
        assert.ok(gid !== undefined);
        await review("approve", gid, "--yes");
      }
      ok(await stories("share", adaId, made.get("two")!.id));
    });

    after(async () => {
      await chrome?.close();
      await ada?.client.close();
      port?.close();
      await harness?.close();
      if (home !== undefined) {
        await fsp.rm(home, { recursive: true, force: true });
      }
    });

    /** Ada's series page, by its title, from her list. */
    const pageOf = async (title: string): Promise<string> => {
      const all = await stories<{ title: string; page: string }[]>(
        "mySeries",
        adaId,
      );
      const found = all.find((x) => x.title === title);
      assert.ok(found !== undefined, `no series ${title}`);
      return found.page;
    };

    /** Opens a row's More menu on My stories, once its island is awake. */
    const rowMore = async (tab: Page, n: string): Promise<void> => {
      const button = tab
        .locator(`li[data-story="${made.get(n)!.id}"]`)
        .getByRole("button", { name: `More for Lesson ${n}` });
      await awake(button);
      await button.click();
    };

    /** Opens the series' page, its owner's island awake. */
    const openSeries = async (tab: Page): Promise<void> => {
      await tab.goto(`${SITE}/series/${series}`);
      // Its island holds the head: awake once it has no ssr mark. (Share
      // is drawn anew as it wakes, as a popover or a sheet, so a button
      // found before then is gone after.)
      await tab.waitForFunction(() => {
        const island = document
          .querySelector(".series-head")
          ?.closest("astro-island");
        return island != null && !island.hasAttribute("ssr");
      });
    };

    let series = "";

    void test("My stories: Add to series makes one and adds to it; a title used already is refused beside it", async () => {
      const context = await contextFor(chrome, SETTINGS[1], ada.browser);
      const tab = await context.newPage();
      const errors: string[] = [];
      tab.on("pageerror", (e) => errors.push(e.message));

      // The Series tab, empty.
      await tab.goto(`${SITE}/mine/series`);
      await tab.getByRole("heading", { name: "No series yet" }).waitFor();
      assert.equal(
        await tab
          .getByRole("link", { name: "Series" })
          .getAttribute("aria-current"),
        "page",
      );
      await clean(tab, "the empty Series tab");

      // Lesson one's More: Add to series, a new one named in place.
      await tab.goto(`${SITE}/mine`);
      await rowMore(tab, "one");
      await tab.getByRole("menuitem", { name: "Add to series…" }).click();
      const dialog = tab.getByRole("dialog", { name: "Add to a series" });
      await dialog.getByLabel("New series' title").fill("A short course");
      await dialog.getByRole("button", { name: "Make series" }).click();
      await dialog.waitFor({ state: "hidden" });
      const oneRow = tab.locator(`li[data-story="${made.get("one")!.id}"]`);
      await oneRow.getByRole("link", { name: "A short course" }).waitFor();
      assert.match(
        (await oneRow.locator("[data-place]").innerText()).trim(),
        /^A short course\s*·\s*1 of 1$/,
      );
      series = await pageOf("A short course");

      // Lesson two joins it from its own More.
      await rowMore(tab, "two");
      await tab.getByRole("menuitem", { name: "Add to series…" }).click();
      await dialog.getByText("1 story · Private").waitFor();
      await clean(tab, "Add to a series");
      await dialog.getByRole("radio", { name: /A short course/ }).check();
      await dialog.getByRole("button", { name: "Add", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      const twoRow = tab.locator(`li[data-story="${made.get("two")!.id}"]`);
      await twoRow.getByText("2 of 2").waitFor();

      // A new series by a title Ada has, in another case: refused, said
      // beside the title.
      await rowMore(tab, "three");
      await tab.getByRole("menuitem", { name: "Add to series…" }).click();
      await dialog.getByRole("radio", { name: /New series/ }).check();
      await dialog.getByLabel("New series' title").fill("a short course");
      await dialog.getByRole("button", { name: "Make series" }).click();
      await dialog
        .getByText('You have a series called "a short course" already.')
        .waitFor();
      assert.equal(
        await dialog
          .getByLabel("New series' title")
          .getAttribute("aria-invalid"),
        "true",
      );
      await dialog.getByRole("button", { name: "Cancel" }).click();

      // Lesson two moves out, and back, from its More.
      await rowMore(tab, "two");
      await tab.getByRole("menuitem", { name: "Remove from series…" }).click();
      await tab
        .getByRole("alertdialog", { name: "Remove from series?" })
        .getByRole("button", { name: "Remove" })
        .click();
      await twoRow.locator("[data-place]").waitFor({ state: "hidden" });
      assert.equal(
        (await stories<MyStory>("myStory", adaId, made.get("two")!.id)).series,
        null,
      );
      // After a reload, each row says where it stands, from the service.
      await tab.reload();
      assert.equal(await twoRow.locator("[data-place]").isHidden(), true);
      assert.match(
        await oneRow.locator("[data-place]").innerText(),
        /A short course\s*·\s*1 of 1/,
      );
      assert.deepEqual(errors, []);
      await context.close();
    });

    void test("the series' page: Add stories, then reorder by dragging, by the keyboard and by Reorder's buttons, and take one out", async () => {
      const context = await contextFor(chrome, SETTINGS[1], ada.browser);
      const tab = await context.newPage();
      const errors: string[] = [];
      tab.on("pageerror", (e) => errors.push(e.message));
      await openSeries(tab);
      await tab.getByRole("heading", { name: "A short course" }).waitFor();

      // Add stories: the three in no series, newest first; checked ones
      // go at the end, oldest first.
      await tab.getByRole("button", { name: "Add stories" }).click();
      const adding = tab.getByRole("dialog", { name: "Add stories" });
      await adding.locator(".add-stories li").first().waitFor();
      const labels = (
        await adding.locator(".add-stories-title").allTextContents()
      ).map((t) => t.trim());
      assert.deepEqual(labels, ["Lesson four", "Lesson three", "Lesson two"]);
      await clean(tab, "Add stories");
      for (const n of ["four", "three", "two"]) {
        await adding
          .getByRole("checkbox", { name: new RegExp(`Lesson ${n}`) })
          .check();
      }
      await adding.getByRole("button", { name: "Add 3 stories" }).click();
      await adding.waitFor({ state: "hidden" });
      assert.deepEqual(await rowTitles(tab), [
        "Lesson one",
        "Lesson two",
        "Lesson three",
        "Lesson four",
      ]);

      // Dragging Lesson four's grip to the top: the rows make room, and
      // it lands on release. Escape first puts a drag back.
      await postersLoaded(tab);
      const grip = (i: number) => tab.locator(".episode .grip").nth(i);
      const box = async (l: Locator) => (await l.boundingBox())!;
      const from = await box(grip(3));
      const top = await box(tab.locator(".episode").nth(0));
      await tab.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await tab.mouse.down();
      await tab.mouse.move(from.x + from.width / 2, top.y + 10, { steps: 8 });
      await tab.keyboard.press("Escape");
      await tab.mouse.up();
      assert.deepEqual(await rowTitles(tab), [
        "Lesson one",
        "Lesson two",
        "Lesson three",
        "Lesson four",
      ]);
      await tab.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await tab.mouse.down();
      await tab.mouse.move(from.x + from.width / 2, top.y + 10, { steps: 8 });
      await tab.locator(".episode[data-lifted]").waitFor();
      await tab.mouse.up();
      assert.deepEqual(await rowTitles(tab), [
        "Lesson four",
        "Lesson one",
        "Lesson two",
        "Lesson three",
      ]);
      const savedOrder = async (want: string[]) => {
        for (let i = 0; i < 100; i++) {
          const r = await stories<SeriesView>("series", series, adaId);
          const titles = r.stories.map((x) => x.title);
          if (JSON.stringify(titles) === JSON.stringify(want)) {
            return;
          }
          await new Promise((done) => setTimeout(done, 100));
        }
        assert.fail(`the order was never saved as ${want.join(", ")}`);
      };
      await savedOrder([
        "Lesson four",
        "Lesson one",
        "Lesson two",
        "Lesson three",
      ]);

      // The keyboard: Lesson four's More, Move down.
      await tab.getByRole("button", { name: "More for Lesson four" }).focus();
      await tab.keyboard.press("Enter");
      await tab.getByRole("menuitem", { name: "Move down" }).waitFor();
      await tab.keyboard.press("ArrowDown");
      await tab.keyboard.press("ArrowDown");
      // Move up is disabled at the top, so the first is Move down.
      const focused = await tab.evaluate(
        () => document.activeElement?.textContent ?? "",
      );
      assert.match(focused, /Move to the bottom|Move down/);
      await tab.getByRole("menuitem", { name: "Move down" }).click();
      assert.deepEqual(await rowTitles(tab), [
        "Lesson one",
        "Lesson four",
        "Lesson two",
        "Lesson three",
      ]);
      await tab.getByText("“Lesson four” moved to 2 of 4.").waitFor();
      await savedOrder([
        "Lesson one",
        "Lesson four",
        "Lesson two",
        "Lesson three",
      ]);

      // Reorder's buttons: Lesson three up twice.
      await tab.getByRole("button", { name: "Reorder" }).click();
      const up = tab.getByRole("button", { name: "Move “Lesson three” up" });
      await up.click();
      await up.click();
      assert.deepEqual(await rowTitles(tab), [
        "Lesson one",
        "Lesson three",
        "Lesson four",
        "Lesson two",
      ]);
      await clean(tab, "the series page, reordering");
      await tab.getByRole("button", { name: "Done" }).click();
      await savedOrder([
        "Lesson one",
        "Lesson three",
        "Lesson four",
        "Lesson two",
      ]);
      await tab.reload();
      assert.deepEqual(await rowTitles(tab), [
        "Lesson one",
        "Lesson three",
        "Lesson four",
        "Lesson two",
      ]);

      // Lesson two out, from its More; it stays a story.
      await tab.getByRole("button", { name: "More for Lesson two" }).click();
      await tab.getByRole("menuitem", { name: "Remove from series…" }).click();
      await tab
        .getByRole("alertdialog", { name: "Remove from series?" })
        .getByRole("button", { name: "Remove" })
        .click();
      await tab
        .getByText("“Lesson two” was taken out of the series.")
        .waitFor();
      assert.deepEqual(await rowTitles(tab), [
        "Lesson one",
        "Lesson three",
        "Lesson four",
      ]);
      assert.ok(
        (await stories<MyStory | null>(
          "myStory",
          adaId,
          made.get("two")!.id,
        )) !== null,
      );
      await clean(tab, "the owner's series page");
      assert.deepEqual(errors, []);
      await context.close();
    });

    void test("Edit details, then the Share sheet: a link, Share it too, the publish checklist, review, Unpublish", async () => {
      const context = await contextFor(chrome, SETTINGS[1], ada.browser);
      const tab = await context.newPage();
      const errors: string[] = [];
      tab.on("pageerror", (e) => errors.push(e.message));
      await openSeries(tab);

      // Edit details: the words, the category, and the cover.
      await tab.getByRole("button", { name: "Edit details" }).click();
      const details = tab.getByRole("dialog", { name: "Edit details" });
      await details.getByLabel("Title").fill("Ratios, a short course");
      await details
        .getByLabel("Description")
        .fill(
          "Three lessons on ratios, each one idea, meant to be watched in order.",
        );
      await details.getByRole("combobox", { name: "Category" }).click();
      await tab.getByRole("option", { name: "Math" }).click();
      await details.getByRole("radio", { name: /2\. Lesson three/ }).check();
      await clean(tab, "Edit details");
      await details.getByRole("button", { name: "Save" }).click();
      await details.waitFor({ state: "hidden" });
      await tab
        .getByRole("heading", { name: "Ratios, a short course" })
        .waitFor();
      await tab.getByText("Three lessons on ratios").waitFor();
      const after = await stories<SeriesView>("series", series, adaId);
      assert.equal(after.category, "math");
      assert.equal(after.cover?.title, "Lesson three");

      // Share: private, then a link.
      await tab.getByRole("button", { name: "Share" }).click();
      const sheet = tab.getByRole("dialog", { name: "Share" });
      await sheet.getByText("Only you can see this series.").waitFor();
      await sheet.getByRole("button", { name: "Create link" }).click();
      await sheet.getByRole("button", { name: "Copy link" }).waitFor();
      await sheet
        .getByText(
          "1 of its stories is private, so people with the link won't see it.",
        )
        .waitFor();
      await clean(tab, "the Share sheet");
      await sheet.getByRole("button", { name: "Share it too" }).click();
      await sheet
        .getByText(/of its stories is private/)
        .waitFor({ state: "hidden" });
      assert.ok(
        (await stories<MyStory>("myStory", adaId, made.get("three")!.id))
          .share !== null,
      );

      // Publish: the checklist met, Submit, in review.
      await sheet
        .getByRole("button", { name: /Publish to the gallery/ })
        .click();
      const publish = tab.getByRole("dialog", {
        name: "Publish to the gallery",
      });
      await publish
        .getByRole("list", { name: "What the gallery asks" })
        .waitFor();
      await clean(tab, "the publish step");
      await publish.getByRole("button", { name: "Submit for review" }).click();
      await publish.getByText("In review").waitFor();
      await review("approve", series, "--yes");
      await tab.keyboard.press("Escape");
      await tab.reload();
      await tab
        .locator(".series-status")
        .getByText("Published", { exact: true })
        .waitFor();
      // Lesson three is shared by link, not published: the gallery skips it.
      await tab
        .getByText(
          "The gallery shows 2 of its 3 stories: it skips those marked below, which aren’t published.",
        )
        .waitFor();

      // Unpublish, from the sheet, as a story's.
      await tab.getByRole("button", { name: "Share" }).click();
      await sheet
        .getByRole("button", { name: /Publish to the gallery/ })
        .click();
      await publish.getByRole("button", { name: "Unpublish" }).click();
      await publish
        .getByRole("button", { name: "Submit for review" })
        .waitFor();
      await tab.keyboard.press("Escape");
      await tab
        .locator(".series-status")
        .getByText("Shared", { exact: true })
        .waitFor();
      assert.deepEqual(errors, []);
      await context.close();
    });

    void test("each state, on a wide screen and a phone, light and dark", async () => {
      // A second series, for the Series tab and the picker to list.
      const second = await stories<SeriesOutcome>("createSeries", adaId, {
        title: "Notes on owls",
        description: "Two stories about owls and what they leave behind.",
      });
      assert.ok(second.ok);
      for (const setting of SETTINGS) {
        const context = await contextFor(chrome, setting, ada.browser);
        const tab = await context.newPage();
        const errors: string[] = [];
        tab.on("pageerror", (e) => errors.push(e.message));
        tab.on("console", (m) => {
          if (m.type() === "error") {
            errors.push(m.text());
          }
        });

        // My stories' Series tab.
        await tab.goto(`${SITE}/mine/series`);
        await tab.locator(`li[data-series="${series}"]`).waitFor();
        await postersLoaded(tab);
        await clean(tab, `${setting.name} Series tab`);
        await shot(tab, setting, "series-tab");

        // Add to series, from Lesson two's row.
        await tab.goto(`${SITE}/mine`);
        await rowMore(tab, "two");
        await tab.getByRole("menuitem", { name: "Add to series…" }).click();
        const dialog = tab.getByRole("dialog", { name: "Add to a series" });
        await dialog.getByText("Notes on owls").waitFor();
        await dialog
          .getByRole("radio", { name: /Ratios, a short course/ })
          .check();
        await postersLoaded(tab);
        await shot(tab, setting, "add-to-series");
        await tab.keyboard.press("Escape");

        // The owner's page while reordering: dragging on a wide screen,
        // Reorder's buttons on a phone.
        await openSeries(tab).catch((e: unknown) => {
          throw new Error(`${String(e)}\n${errors.join("\n")}`);
        });
        assert.deepEqual(errors, [], `${setting.name}: the series page`);
        await postersLoaded(tab);
        await clean(tab, `${setting.name} series page`);
        if (setting.phone) {
          await tab.getByRole("button", { name: "Reorder" }).click();
          await tab.locator(".episodes").scrollIntoViewIfNeeded();
          await tab.evaluate(() =>
            document
              .querySelector("#series-stories")
              ?.scrollIntoView({ block: "start" }),
          );
          await shot(tab, setting, "series-reordering");
          await tab.getByRole("button", { name: "Done" }).click();
        } else {
          await tab.evaluate(() =>
            window.scrollTo(
              0,
              document.querySelector(".series-body")!.getBoundingClientRect()
                .top +
                window.scrollY -
                120,
            ),
          );
          const g = (await tab.locator(".episode .grip").nth(2).boundingBox())!;
          await tab.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
          await tab.mouse.down();
          await tab.mouse.move(g.x + g.width / 2, g.y - 150, { steps: 6 });
          await tab.locator(".episode[data-lifted]").waitFor();
          await shot(tab, setting, "series-reordering");
          await tab.keyboard.press("Escape");
          await tab.mouse.up();
        }
        await tab.evaluate(() => window.scrollTo(0, 0));
        await shot(tab, setting, "series-owner");

        // Edit details.
        await tab.getByRole("button", { name: "Edit details" }).click();
        await tab.getByRole("dialog", { name: "Edit details" }).waitFor();
        await postersLoaded(tab);
        await shot(tab, setting, "series-details");
        await tab.keyboard.press("Escape");

        // The Share sheet, and its publish step.
        await tab.getByRole("button", { name: "Share" }).click();
        const sheet = tab.getByRole("dialog", { name: "Share" });
        await sheet.getByRole("button", { name: "Copy link" }).waitFor();
        await clean(tab, `${setting.name} Share sheet`);
        await shot(tab, setting, "series-share");
        await sheet
          .getByRole("button", { name: /Publish to the gallery/ })
          .click();
        await tab
          .getByRole("dialog", { name: "Publish to the gallery" })
          .getByRole("button", { name: "Submit for review" })
          .waitFor();
        await shot(tab, setting, "series-publish");
        await tab.keyboard.press("Escape");
        assert.deepEqual(errors, [], setting.name);
        await context.close();
      }
    });

    void test("Delete series: asked first, and every story stays", async () => {
      const context = await contextFor(chrome, SETTINGS[0], ada.browser);
      const tab = await context.newPage();
      await openSeries(tab);
      await tab.getByRole("button", { name: "More", exact: true }).click();
      await tab.getByRole("menuitem", { name: "Delete series…" }).click();
      const asking = tab.getByRole("alertdialog", {
        name: "Delete this series?",
      });
      await asking.getByText(/Its link stops working/).waitFor();
      await asking.getByText(/Its stories stay/).waitFor();
      await asking.getByRole("button", { name: "Delete" }).click();
      await tab.waitForURL(`${SITE}/mine/series`);
      await tab
        .getByText(
          "Deleted the series “Ratios, a short course.” Its stories are still in My stories.",
        )
        .waitFor();
      for (const n of LESSONS) {
        const left = await stories<MyStory | null>(
          "myStory",
          adaId,
          made.get(n)!.id,
        );
        assert.ok(left !== null);
        assert.equal(left.series, null);
      }
      assert.equal((await fetch(`${SITE}/series/${series}`)).status, 404);
      await context.close();
    });
  },
);
