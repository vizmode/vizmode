/**
 * Series through the whole local stack (PLAN.md, "Series"; #171):
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port for Chrome, and the site's story service
 * bound once more for a person's own operations (test/fixtures/site.ts).
 *
 * - The curated studio's series, as "How VizMode works" is made: its
 *   stories imported and approved, the series made with `review series
 *   create` and approved with `review approve`; then its page, a story
 *   in it with its eyebrow, its panel and Up next at its end, Play next,
 *   the gallery folding its stories into its card, and its share card.
 *   Where this computer has the eight real sessions, they are what is
 *   imported; elsewhere, short recorded stand-ins.
 * - A person's series: shared, it shows only the stories shared or
 *   published; published, only those published; private, nothing, and
 *   its page and card are not found exactly as for no series at all.
 *
 * On a wide screen and a phone, light and dark. VIZMODE_SHOTS=<dir>
 * keeps the screenshots there.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome, BrowserContext, Page } from "playwright-core";
import type { GalleryPage, MyStory, Outcome } from "@vizmode/site/contract";
import type { SeriesOutcome } from "@vizmode/site/series";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser, Fetch } from "../../auth/test/browser.ts";
import { sessionsDir } from "../../host-local/src/store.ts";
import { runReview } from "../scripts/review.ts";
import { audit } from "../test/axe.ts";
import {
  narrated,
  recordNarration,
  recordSession,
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
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { settled } from "../../host-local/e2e/settled.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const TOKEN = "review-token-for-the-series-e2e-0123456789";

/** The eight "How VizMode works" sessions, in order, where this computer has them. */
const HOW = [
  "20261207-153235-a0cf",
  "20261207-154248-d42b",
  "20261207-155205-49f6",
  "20261207-154715-c5f5",
  "20261207-155614-936e",
  "20261207-155935-af49",
  "20261207-160213-980b",
  "20261207-160426-e6e0",
];
/** The owl pellet story, of no series, where this computer has it. */
const OWL_PELLET = "20261206-103441-2c1a";

const real = HOW.every((name) =>
  fs.existsSync(path.join(sessionsDir(), name, "session.json")),
);

const DESCRIPTION =
  "Eight stories for new contributors: how a question becomes a narrated scene, how a beat is checked and timed, how the viewer plays it, where it runs, and how to work on it.";

/** A short stand-in story, for a computer without the real ones. */
function standIn(n: number): Record<string, unknown>[] {
  return [
    {
      story: {
        title: `How part ${n} works`,
        description: `Part ${n} of a series about how something works.`,
        category: "computing",
      },
      script: [
        { say: `This is part ${n}, which comes in order.` },
        { add: { id: "a", use: "Dot", props: { at: [n - 4, 0] } } },
      ],
    },
  ];
}

/** A person's lesson: short, voiced from a recording. */
function lesson(n: string): Record<string, unknown>[] {
  // The first closes on its sources, so its end shows them with Up next.
  const cited = n === "one";
  return [
    {
      story: {
        title: `Lesson ${n}`,
        description: `The ${n} lesson of a short course.`,
        category: "science",
        ...(cited
          ? {
              sources: {
                text: {
                  title: "A short course in dots",
                  by: "A. Teacher",
                  year: 2026,
                  url: "https://example.org/dots",
                },
              },
              sourcesCard: true,
            }
          : {}),
      },
      script: [
        {
          say: `Lesson ${n} begins, and ends a moment later.`,
          ...(cited ? { cite: "text" } : {}),
        },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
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

const WIDTHS = {
  desktop: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
} as const;

type Width = keyof typeof WIDTHS;
type Scheme = "light" | "dark";

async function contextFor(
  chrome: Chrome,
  width: Width,
  scheme: Scheme,
  cookies: Browser | null = null,
): Promise<BrowserContext> {
  const context = await chrome.newContext({
    viewport: WIDTHS[width],
    deviceScaleFactor: 2,
    colorScheme: scheme,
    ...(width === "phone" ? { isMobile: true, hasTouch: true } : {}),
  });
  if (cookies !== null) {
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
  }
  return context;
}

async function shot(page: Page, name: string, full = true): Promise<void> {
  if (shots !== undefined) {
    await settled(page);
    await page.screenshot({
      path: path.join(shots, `${name}.png`),
      fullPage: full,
    });
  }
}

/**
 * Presses Play on a story page's player, once the page shows it. Until
 * the player says it has drawn, the page shows the story's poster over
 * it and the frame takes no click (site.css, `.player:not(.loaded)`),
 * though the Play inside the frame is already there: a press before
 * then is lost, and the story never starts.
 */
async function pressPlay(page: Page): Promise<void> {
  await page.locator(".player.loaded").waitFor({ timeout: 60_000 });
  await page
    .frameLocator(".player iframe")
    .locator(".cover .start")
    .click({ timeout: 60_000 });
}

/** Waits until every poster on the page has loaded. */
async function postersLoaded(page: Page): Promise<void> {
  // Lazy posters load once near the view: down the page, and back.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((done) => setTimeout(done, 50));
    }
    window.scrollTo(0, 0);
  });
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

void suite(
  "series through the local stack",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;
    let home: string;
    let chrome: Chrome;
    /** The site's story service, as the site's binding calls it. */
    let stories: <T>(method: string, ...args: unknown[]) => Promise<T>;

    let out = "";
    const review = async (sessions: string, ...argv: string[]) => {
      out = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (out += t),
        sessions,
      });
      assert.equal(code, 0, `${argv.join(" ")}: ${out}`);
      return out;
    };
    /** Imports a session into the curated studio and approves it; its gallery id. */
    const curate = async (
      name: string,
      sessions: string,
      category = "computing",
    ): Promise<string> => {
      const said = await review(
        sessions,
        "import",
        name,
        "--category",
        category,
        "--again",
        "--yes",
      );
      const gid = /^([\w-]{12}) {2}in-review /m.exec(said)?.[1];
      assert.ok(gid !== undefined, said);
      await review(sessions, "approve", gid, "--yes");
      return gid;
    };
    /**
     * A page or file of the site, its body read whole at once. The test
     * compares answers side by side, holding one while it asks for the
     * next; but the harness hands over a body to be read before anything
     * else is awaited (miniflare's dispatchFetch), and a body held so was
     * found already used on the runner ("Body has already been read").
     */
    const get = async (pathname: string): Promise<Response> => {
      const r = await s.fetch(new URL(pathname, SITE).toString(), {
        redirect: "manual",
      });
      const body = await r.arrayBuffer();
      return new Response([204, 205, 304].includes(r.status) ? null : body, {
        status: r.status,
        statusText: r.statusText,
        headers: r.headers,
      });
    };
    /** A page's main text, as a reader sees it. */
    const mainText = (html: string): string =>
      (/<main[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    before(async () => {
      if (shots !== undefined) {
        fs.mkdirSync(shots, { recursive: true });
      }
      home = await tempDir("vizmode-series-e2e-");
      // Stand-ins for the series where this computer lacks the real
      // stories, and two stories of no series, for the gallery beside it.
      for (let n = 1; n <= 6; n++) {
        await recordSession(standIn(n), home, `part-${n}`);
      }
      const recorded = new Map(
        (
          await Promise.all(
            ["one", "two", "three", "four"].map((n) =>
              recordNarration(lesson(n)),
            ),
          )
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
            // The story service once more, as the site binds it, for a
            // person's own operations, which the site's pages for them
            // are the next step's (#172).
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
    });

    after(async () => {
      await chrome?.close();
      port?.close();
      await harness?.close();
      if (home !== undefined) {
        await fsp.rm(home, { recursive: true, force: true });
      }
    });

    void test("the curated series: made and approved by the maintainer, then its page, a story in it, Up next, the gallery and its card", async () => {
      const sessions = real ? sessionsDir() : home;
      const names = real ? HOW : [1, 2, 3, 4].map((n) => `part-${n}`);
      const ids: string[] = [];
      for (const name of names) {
        ids.push(await curate(name, sessions));
      }
      const count = ids.length;
      // Stories of no series, which the gallery shows beside the series:
      // the owl pellet where this computer has it, and two stand-ins.
      if (fs.existsSync(path.join(sessionsDir(), OWL_PELLET, "session.json"))) {
        await curate(OWL_PELLET, sessionsDir(), "science");
      }
      const loose = [
        await curate("part-5", home, "how-things-work"),
        await curate("part-6", home, "how-things-work"),
      ];
      const made = await review(
        sessions,
        "series",
        "create",
        "--title",
        "How VizMode works",
        "--description",
        real ? DESCRIPTION : "Four parts, meant to be watched in order.",
        "--category",
        "computing",
        ...ids,
        "--yes",
      );
      const page = /review approve ([\w-]{22}) --yes/.exec(made)?.[1];
      assert.ok(page !== undefined, made);
      assert.match(made, new RegExp(`^${page}: series, in-review`, "m"));

      // In review and not shared: not found, word for word as no series.
      const none = await get("/series/AAAAAAAAAAAAAAAAAAAAAA");
      assert.equal(none.status, 404);
      const waiting = await get(`/series/${page}`);
      assert.equal(waiting.status, 404);
      assert.equal(mainText(await waiting.text()), mainText(await none.text()));

      await review(sessions, "approve", page, "--yes");
      const listed = await review(sessions, "series", "show", page);
      assert.match(listed, new RegExp(`^${page}: series, published`, "m"));

      // Its page, as anyone sees it, and the tags its link unfurls by.
      const html = await (await get(`/series/${page}`)).text();
      assert.match(html, /<meta property="og:type" content="website"/);
      assert.match(
        html,
        new RegExp(
          `<meta property="og:image" content="https://vizmode\\.ai/series/${page}/card\\.png"`,
        ),
      );
      const card = await get(`/series/${page}/card.png`);
      assert.equal(card.status, 200);
      assert.equal(card.headers.get("content-type"), "image/png");
      if (shots !== undefined) {
        await fsp.writeFile(
          path.join(shots, "series-card.png"),
          new Uint8Array(await card.arrayBuffer()),
        );
      } else {
        await card.arrayBuffer();
      }

      for (const width of ["desktop", "phone"] as const) {
        for (const scheme of ["dark", "light"] as const) {
          const context = await contextFor(chrome, width, scheme);
          const tab = await context.newPage();
          await tab.goto(`${SITE}/series/${page}`);
          await postersLoaded(tab);
          assert.equal(
            await tab.locator("h1").textContent(),
            "How VizMode works",
          );
          const rows = tab.locator(".episode");
          assert.equal(await rows.count(), count);
          assert.deepEqual(
            await tab.locator(".episode .n").allTextContents(),
            ids.map((_, i) => String(i + 1)),
          );
          await shot(tab, `series-page-${width}-${scheme}`);
          if (width === "desktop" && scheme === "dark") {
            assert.deepEqual(await audit(tab), []);
          }
          await context.close();
        }
      }

      // A story in its series: the eyebrow, the panel, and its place.
      const pages: string[] = [];
      for (const gid of ids) {
        const story = (await stories<{ page: string } | null>(
          "galleryStory",
          gid,
        ))!;
        pages.push(story.page);
      }
      for (const width of ["desktop", "phone"] as const) {
        for (const scheme of ["dark", "light"] as const) {
          const context = await contextFor(chrome, width, scheme);
          const tab = await context.newPage();
          await tab.goto(`${SITE}/story/${pages[2]}`);
          assert.equal(
            (await tab.locator(".in-series").innerText())
              .replace(/\s+/g, " ")
              .trim(),
            `How VizMode works 3 of ${count}`,
          );
          const current = tab.locator(
            `.series-panel-list[data-${width === "desktop" ? "wide" : "narrow"}] li[aria-current]`,
          );
          assert.equal(await current.count(), 1);
          assert.equal(
            await tab
              .locator(".series-panel-head a[aria-label^='Next: ']")
              .getAttribute("href"),
            `/story/${pages[3]}`,
          );
          await tab.locator(".player.loaded").waitFor({ timeout: 60_000 });
          await postersLoaded(tab);
          await shot(tab, `story-in-series-${width}-${scheme}`);
          await context.close();
        }
      }

      // A long story played to its end by the scrubber's End: it rests
      // there, finished, and Up next offers the next story, and waits.
      for (const width of ["desktop", "phone"] as const) {
        for (const scheme of ["dark", "light"] as const) {
          const context = await contextFor(chrome, width, scheme);
          const tab = await context.newPage();
          // The page's clock is the test's to move: "nothing counts
          // down" below runs the page's timers forward, not time slept.
          await tab.clock.install();
          await tab.goto(`${SITE}/story/${pages[2]}`);
          const frame = tab.frameLocator(".player iframe");
          await pressPlay(tab);
          await frame
            .locator('.transport button[aria-label^="Pause"]')
            .waitFor({ timeout: 60_000 });
          const scrubber = frame.locator('[role="slider"]').first();
          await scrubber.focus();
          await scrubber.press("End");
          await frame
            .locator('.transport button[aria-label^="Replay"]')
            .waitFor({ timeout: 10_000 });
          await frame.locator(".up-next").waitFor({ timeout: 10_000 });
          // The next, marked, and the ones after it, to three.
          assert.deepEqual(
            await frame.locator(".up-next-label").allTextContents(),
            [`Up next · 4 of ${count}`, `5 of ${count}`, `6 of ${count}`].slice(
              0,
              count - 3,
            ),
          );
          // Nothing counts down: it is still there a while later.
          await tab.clock.fastForward(15_000);
          await settled(tab);
          // A wide player offers the row; a phone's, one Play next.
          assert.ok(
            await frame
              .locator(
                width === "desktop" ? ".up-next-story.is-next" : ".up-next-bar",
              )
              .isVisible(),
          );
          await shot(tab, `up-next-long-${width}-${scheme}`, false);
          // Replay, in the bar, plays it again from its start, and Up next
          // goes.
          if (width === "desktop" && scheme === "dark") {
            await frame
              .locator('.transport button[aria-label^="Replay"]')
              .click();
            await frame
              .locator('.transport button[aria-label^="Pause"]')
              .waitFor({ timeout: 10_000 });
            assert.equal(await frame.locator(".up-next").count(), 0);
          }
          await context.close();
        }
      }

      // The gallery: the series stands in for its stories while browsing;
      // a search still finds each story.
      const browse = (await (await get("/gallery.json")).json()) as GalleryPage;
      const seriesCard = browse.stories.find((x) => x.id === page);
      assert.ok(seriesCard?.kind === "series");
      assert.equal(seriesCard.stories, count);
      for (const gid of ids) {
        assert.ok(!browse.stories.some((x) => x.id === gid));
      }
      for (const gid of loose) {
        assert.ok(
          browse.stories.some((x) => x.id === gid),
          "a story of no series",
        );
      }
      for (const width of ["desktop", "phone"] as const) {
        for (const scheme of ["dark", "light"] as const) {
          const context = await contextFor(chrome, width, scheme);
          const tab = await context.newPage();
          await tab.goto(`${SITE}/gallery`);
          const tile = tab.locator(`.card a[href="/series/${page}"]`);
          await tile.waitFor();
          await postersLoaded(tab);
          await shot(tab, `gallery-${width}-${scheme}`);
          await context.close();
        }
      }
    });

    void test("a person's series: shared, only stories shared or published; published, only those published; private, not found", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const first = await replay(ada.client, lesson("one"));
      await viewPage(ada.browser, `/s/${first}`);
      const token = ada.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      const adaId = token.split(".")[0]!;
      const ok = (o: Outcome): MyStory => {
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      const made: { id: string; page: string }[] = [];
      for (const n of ["one", "two", "three", "four"]) {
        const id = n === "one" ? first : await replay(ada.client, lesson(n));
        await narrated(ada.browser, id);
        const mine = await stories<MyStory>("myStory", adaId, id);
        made.push({ id, page: mine.page });
      }
      const [one, two, three, four] = made as [
        (typeof made)[0],
        (typeof made)[0],
        (typeof made)[0],
        (typeof made)[0],
      ];
      // The gallery id a submission has, from review's list.
      const gidOf = async (id: string) => {
        const listed = JSON.parse(await review(home, "list", "--json")) as {
          submissions: { storyId: string; galleryId: string }[];
        };
        return listed.submissions.find((x) => x.storyId === id)?.galleryId;
      };
      for (const x of [one, four]) {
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
        const gid = await gidOf(x.id);
        assert.ok(gid !== undefined);
        await review(home, "approve", gid, "--yes");
      }
      ok(await stories("share", adaId, two.id));

      const created = await stories<SeriesOutcome>("createSeries", adaId, {
        title: "A short course",
        description: "Four lessons, meant to be watched in order.",
        category: "science",
        stories: [one.id, two.id, three.id, four.id],
      });
      assert.ok(created.ok, JSON.stringify(created));
      const page = created.series.page;

      // Private: its page and its card are not found, as no series.
      const none = await get("/series/BBBBBBBBBBBBBBBBBBBBBB");
      const priv = await get(`/series/${page}`);
      assert.equal(priv.status, 404);
      assert.equal(mainText(await priv.text()), mainText(await none.text()));
      const privCard = await get(`/series/${page}/card.png`);
      const noCard = await get("/series/BBBBBBBBBBBBBBBBBBBBBB/card.png");
      assert.equal(privCard.status, noCard.status);
      assert.equal(
        privCard.headers.get("location"),
        noCard.headers.get("location"),
      );

      // Shared: what anyone with the link may see, numbered without gaps.
      assert.ok(
        (await stories<SeriesOutcome>("shareSeries", adaId, page, true)).ok,
      );
      const titlesAt = async (cookies: Browser | null) => {
        const context = await contextFor(chrome, "desktop", "dark", cookies);
        const tab = await context.newPage();
        const r = await tab.goto(`${SITE}/series/${page}`);
        const titles =
          r?.status() === 200
            ? await tab.locator(".episode .title").allTextContents()
            : null;
        const numbers =
          r?.status() === 200
            ? await tab.locator(".episode .n").allTextContents()
            : null;
        return {
          tab,
          context,
          titles: titles?.map((t) => t.replace(/^\d+\. /, "").trim()),
          numbers,
        };
      };
      const shared = await titlesAt(null);
      assert.deepEqual(shared.titles, [
        "Lesson one",
        "Lesson two",
        "Lesson four",
      ]);
      assert.deepEqual(shared.numbers, ["1", "2", "3"]);
      await shot(shared.tab, "shared-series-visitor-desktop-dark");
      await shared.context.close();
      // Lesson three is still private: sharing the series shared no story.
      assert.equal((await get(`/story/${three.page}`)).status, 404);
      // Nor does what comes after a story give it away: from Lesson two,
      // Up next is Lesson four, on its page and in its embed alike, and
      // Lesson three is named nowhere in either.
      const embedUpNext = async (story: string) => {
        const html = await (await get(`/embed/${story}`)).text();
        const attr = /data-up-next="([^"]*)"/.exec(html)?.[1];
        const titles =
          attr === undefined
            ? []
            : (
                JSON.parse(
                  attr
                    .replaceAll("&quot;", '"')
                    .replaceAll("&#39;", "'")
                    .replaceAll("&lt;", "<")
                    .replaceAll("&gt;", ">")
                    .replaceAll("&amp;", "&"),
                ) as { title: string; label: string }[]
              ).map((s) => `${s.label}: ${s.title}`);
        return { html, titles };
      };
      const fromTwo = await embedUpNext(two.page);
      assert.deepEqual(fromTwo.titles, ["Up next · 3 of 3: Lesson four"]);
      assert.ok(!fromTwo.html.includes("Lesson three"), "the embed");
      assert.ok(
        !(await (await get(`/story/${two.page}`)).text()).includes(
          "Lesson three",
        ),
        "the story's page",
      );

      // Published: only the published stories, as review approved them.
      assert.ok(
        (await stories<SeriesOutcome>("publishSeries", adaId, page, LICENSED))
          .ok,
      );
      await review(home, "approve", page, "--yes");
      const published = await titlesAt(null);
      assert.deepEqual(published.titles, ["Lesson one", "Lesson four"]);
      await published.context.close();
      // A story's page by its link shows no published series it isn't in;
      // a published one shows its place.
      const byLink = await (await get(`/story/${two.page}`)).text();
      assert.ok(!byLink.includes('class="in-series"'));
      const fourth = await (await get(`/story/${four.page}`)).text();
      assert.match(fourth, /class="in-series"/);
      // From Lesson one, published, Up next is the published Lesson four
      // alone: neither the story shared by link nor the private one.
      const fromOne = await embedUpNext(one.page);
      assert.deepEqual(fromOne.titles, ["Up next · 2 of 2: Lesson four"]);
      for (const hidden of ["Lesson two", "Lesson three"]) {
        assert.ok(!fromOne.html.includes(hidden), hidden);
        assert.ok(
          !(await (await get(`/story/${one.page}`)).text()).includes(hidden),
          `${hidden}, on the story's page`,
        );
      }

      // At a story's end, Up next offers the next story, and waits; Play
      // next goes there and starts it. Short stories, played through.
      for (const width of ["desktop", "phone"] as const) {
        for (const scheme of ["dark", "light"] as const) {
          const context = await contextFor(chrome, width, scheme);
          const tab = await context.newPage();
          // The page's clock is the test's to move: "nothing counts
          // down" below runs the page's timers forward, not time slept.
          await tab.clock.install();
          await tab.goto(`${SITE}/story/${one.page}`);
          const frame = tab.frameLocator(".player iframe");
          await pressPlay(tab);
          await frame.locator(".up-next").waitFor({ timeout: 60_000 });
          // The last story but one: the next alone.
          assert.deepEqual(
            await frame.locator(".up-next-label").allTextContents(),
            ["Up next · 2 of 2"],
          );
          assert.equal(
            await frame
              .locator(".up-next-story.is-next .up-next-title")
              .textContent(),
            "Lesson four",
          );
          // Nothing counts down: it is still there a while later.
          await tab.clock.fastForward(15_000);
          await settled(tab);
          const next = frame.locator(
            width === "desktop" ? ".up-next-story.is-next" : ".up-next-bar",
          );
          assert.ok(await next.isVisible());
          await shot(tab, `up-next-${width}-${scheme}`, false);
          if (width === "desktop" && scheme === "dark") {
            await next.click();
            await tab.waitForURL(`${SITE}/story/${four.page}?play`);
            assert.equal(
              (await tab.locator(".in-series").innerText())
                .replace(/\s+/g, " ")
                .trim(),
              "A short course 2 of 2",
            );
            // Come to by Play next, it plays; the last story offers no
            // story after it, only Replay.
            const last = tab.frameLocator(".player iframe");
            await last
              .locator('.transport button[aria-label^="Replay"]')
              .waitFor({ timeout: 60_000 });
            assert.equal(await last.locator(".up-next").count(), 0);
          }
          await context.close();
        }
      }

      // The owner sees every story, each narrower than the series marked:
      // publishing the series sent two and three to review, as themselves.
      const owner = await titlesAt(ada.browser);
      assert.deepEqual(owner.titles, [
        "Lesson one",
        "Lesson two",
        "Lesson three",
        "Lesson four",
      ]);
      assert.deepEqual(
        await owner.tab.locator(".episode .vm-badge").allTextContents(),
        ["In review", "In review"],
      );
      await shot(owner.tab, "owner-series-desktop-dark");
      await owner.context.close();
      await ada.client.close();
    });
  },
);
