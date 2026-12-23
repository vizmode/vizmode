/**
 * VizMode's interface as people meet it, through the whole local stack:
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port for Chrome. Every page of the site, and
 * the player inside its sandboxed frame, at a desktop's width, an
 * iPad's and a phone's, in the light theme and the dark, with each of
 * the surfaces the design system builds open in turn:
 *
 * - the owner's Share sheet, each of its levels (the link, Embed,
 *   Download with a video being made, Publish with its license and
 *   credit, and what a story still needs before it can be published),
 *   and the question Stop sharing asks;
 * - a visitor's Share sheet;
 * - a story's thumbs up and down: signed out, asking to sign in;
 *   signed in, a vote pressed, kept across a reload, and taken back;
 * - the gallery in Popular and in Top, and the author's totals on
 *   their story's page and in My stories;
 * - My stories, its More menu, its Edit details dialog, and the question
 *   Delete asks; a published story's details, saying review sees them
 *   first, and a title past the limit;
 * - the player's bar, with no Download of its own (its Share opens the
 *   page's sheet, which has the downloads), and its Chapters menu.
 *
 * axe-core, at WCAG 2.2 AA and its best practices, finds nothing in any
 * of them. The player is audited inside its own frame.
 *
 * Before the pages, votes and views are posted as the site's own
 * routes take them, and as another site, a visitor signed out and the
 * story's author can't: refused.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps a screenshot of each, and what axe found,
 * as axe.json.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type {
  Browser as Chrome,
  BrowserContext,
  Frame,
  Page,
} from "playwright-core";
import {
  GALLERY_AUDIENCE,
  OPEN_DISCUSSION,
  SECOND_CHECK,
  STANDARDS,
  STANDARDS_NOTES,
  STANDARDS_PRINCIPLE,
  STANDARDS_SCOPE,
} from "@vizmode/core/standards";
import type { Outcome } from "@vizmode/site/contract";
import { featuredStories } from "@vizmode/site/featured";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import { narrated, recordNarration, replay, seed } from "../test/narration.ts";
import type { Violation } from "../test/axe.ts";
import { audit as axeOf } from "../test/axe.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  MCP,
  authConfig,
  builtSiteWorker,
  mcpConfig,
  person,
  viewPage,
  webBuilt,
} from "../test/stack.ts";
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { settled } from "../../host-local/e2e/settled.ts";
import { readChangelog } from "./changelog.ts";
import { openStoryShare } from "./story-share.ts";
import { awake } from "./island.ts";
import { holdVideos } from "./videos.ts";

const shots = process.env["VIZMODE_SHOTS"];

const TOKEN = "review-token-for-the-e2e-0123456789abcdef";

/** A story with two turns, a cited source, and every line voiced. */
const SHARED: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Three dots in a row",
      description: "A story the interface's every surface is opened over.",
      category: "math",
      sources: {
        euclid: {
          title: "Elements",
          by: "Euclid",
          year: 1908,
          url: "https://example.org/elements",
        },
      },
    },
    script: [
      { say: "One dot sits alone in the middle of the frame.", cite: "euclid" },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Then two more join it, one on each side." },
      { add: { id: "b", use: "Dot", props: { at: [-2, 0] } } },
      { add: { id: "c", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

/** A story for the gallery, published and approved. */
const PUBLISHED: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A square of four dots",
      description: "Four dots, one at each corner.",
      category: "math",
    },
    script: [
      { say: "Four dots make the corners of a square." },
      { add: { id: "a", use: "Dot", props: { at: [-1, -1] } } },
      { add: { id: "b", use: "Dot", props: { at: [1, 1] } } },
    ],
  },
];

/** A story with nothing said of it yet, which can't be published. */
const UNREADY: readonly Record<string, unknown>[] = [
  { script: [{ add: { id: "a", use: "Dot", props: { at: [0, 0] } } }] },
];

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 900 } },
  // An iPad Air, upright.
  tablet: {
    viewport: { width: 820, height: 1180 },
    isMobile: true,
    hasTouch: true,
  },
  phone: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
} as const;

async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

/** Waits for a surface's animation to settle. */
/**
 * A surface at rest before it is audited or shot (settled.ts): axe read
 * a dialog's button mid-fade as a color it never stays, on GitHub's
 * runner with three audits at once.
 */
const settle = (page: Page) => settled(page);

const AUDIT = "axe finds nothing on any page or surface";

/**
 * How many of the suite's tests run at once. The audit is two tests for
 * each width in each theme, a visitor's surfaces and a signed-in
 * person's, 12 of about 20 surfaces each, which spend much of their time
 * waiting: on a settle, a page's load, a video's frames. As one test
 * they took 420–600 s on GitHub's macOS runner, and as 6 run 3 at once,
 * up to 300 s each on a slow one (notebooks/ci.md).
 */
const AT_ONCE = 3;

type Person = Awaited<ReturnType<typeof person>>;

void suite(
  "the interface: every page and surface, accessible",
  { skip: !webBuilt && "run pnpm build first", concurrency: AT_ONCE },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;
    // What every test opens its surfaces over, made before them.
    let ada: Person;
    let sharedPage: string;
    let publishedPage: string;
    let unreadyPage: string;
    let chrome: Chrome;
    /** What axe found, by surface, kept as axe.json with VIZMODE_SHOTS. */
    const found: Record<string, Violation[]> = {};

    before(async () => {
      if (shots !== undefined) {
        fs.mkdirSync(shots, { recursive: true });
      }
      // Each story recorded as a session of its own, as each is told.
      const recorded = new Map([
        ...(await recordNarration(SHARED)),
        ...(await recordNarration(PUBLISHED)),
      ]);
      ({ server: port, origin: SITE } = await listening());
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "",
              // Views counted, and the gallery ranked, within a second.
              VIZMODE_RANK_EVERY_MS: "300",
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
          builtSiteWorker({ VIZMODE_STORIES: "service", VIZMODE_ORIGIN: SITE }),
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
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.writeHead(500);
          res.end(String(err));
        });
      });
      await seed(s, recorded);

      // The stories every surface is opened over: one shared, one
      // published and approved, and one that can't be published yet.
      ada = await person(s, "ada@example.com", true, "claude-ai");
      const shared = await replay(ada.client, SHARED);
      await viewPage(ada.browser, `/s/${shared}`);
      await narrated(ada.browser, shared);
      const published = await replay(ada.client, PUBLISHED);
      await narrated(ada.browser, published);
      const unready = await replay(ada.client, UNREADY);

      const act = async (
        id: string,
        fields: Record<string, string>,
      ): Promise<Outcome> => {
        const r = await ada.browser.request(`${SITE}/mine/${id}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams(fields).toString(),
        });
        assert.equal(r.status, 200, `${fields["action"]}: ${r.status}`);
        return (await r.json()) as Outcome;
      };
      const pageOf = async (id: string): Promise<string> => {
        const r = await ada.browser.request(`${SITE}/mine/${id}`);
        await r.arrayBuffer();
        const page = /^\/story\/([\w-]{22})$/.exec(
          r.headers.get("location") ?? "",
        )?.[1];
        assert.ok(page !== undefined, `${id} has a page`);
        return page;
      };
      const sharedOutcome = await act(shared, { action: "share" });
      assert.ok(sharedOutcome.ok, JSON.stringify(sharedOutcome));
      const publishedOutcome = await act(published, {
        action: "publish",
        license: "by",
        credit: "Ada",
      });
      assert.ok(publishedOutcome.ok, JSON.stringify(publishedOutcome));
      let out = "";
      const code = await runReview(["list"], {
        fetch: (u, init) => s.fetch(u, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (out += t),
      });
      assert.equal(code, 0, out);
      const gid = /^([\w-]{12}) {2}in-review/m.exec(out)?.[1];
      assert.ok(gid !== undefined, out);
      assert.equal(
        await runReview(["approve", gid, "--yes"], {
          fetch: (u, init) => s.fetch(u, init),
          origin: MCP,
          token: TOKEN,
          out: () => {},
          err: (t) => (out += t),
        }),
        0,
        out,
      );
      sharedPage = await pageOf(shared);
      publishedPage = await pageOf(published);
      unreadyPage = await pageOf(unready);

      // Votes and views, as the site's own routes take them, and as
      // another site, a signed-out visitor and the author can't.
      const eve = await person(s, "eve@example.com", true, "claude-ai");
      const post = (
        who: { browser: { request: typeof ada.browser.request } } | null,
        where: string,
        fields: Record<string, string>,
        headers: Record<string, string> = { origin: SITE },
      ) => {
        const init = {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            ...headers,
          },
          body: new URLSearchParams(fields).toString(),
        };
        const url = `${SITE}${where}`;
        return who === null
          ? s.site(url, init)
          : who.browser.request(url, init);
      };
      const voteAt = `/story/${publishedPage}/vote`;
      const viewAt = `/story/${publishedPage}/view`;
      for (const headers of [
        { origin: "https://evil.example" },
        { origin: "null" },
        { "sec-fetch-site": "cross-site" },
        {},
      ]) {
        const r = await post(eve, voteAt, { vote: "up" }, headers);
        await r.arrayBuffer();
        assert.equal(
          r.status,
          403,
          `a vote posted with ${JSON.stringify(headers)}`,
        );
        const v = await post(null, viewAt, {}, headers);
        await v.arrayBuffer();
        assert.equal(
          v.status,
          403,
          `a view posted with ${JSON.stringify(headers)}`,
        );
      }
      {
        const r = await post(null, voteAt, { vote: "up" });
        assert.equal(r.status, 401);
        const body = (await r.json()) as { ok: boolean; signIn?: string };
        assert.equal(body.ok, false);
        assert.ok(
          body.signIn?.includes(
            encodeURIComponent(`/story/${publishedPage}`),
          ) === true,
          "signing in returns to the story",
        );
      }
      const voted = async (
        who: typeof eve,
        page: string,
        vote: string,
      ): Promise<unknown> => {
        const r = await post(who, `/story/${page}/vote`, { vote });
        assert.equal(r.status, 200, `${vote}: ${r.status}`);
        return r.json();
      };
      for (let i = 0; i < 3; i++) {
        assert.deepEqual(await voted(eve, publishedPage, "up"), {
          ok: true,
          vote: "up",
        });
      }
      assert.deepEqual(await voted(eve, publishedPage, "none"), {
        ok: true,
        vote: null,
      });
      const own = (await voted(ada, publishedPage, "up")) as { ok: boolean };
      assert.equal(own.ok, false, "never on one's own story");
      {
        const r = await post(eve, voteAt, { vote: "sideways" });
        assert.equal(r.status, 400);
        await r.arrayBuffer();
      }
      // So the owner's pages have something to show: a vote on each,
      // and a few browsers that started each playing.
      assert.deepEqual(await voted(eve, sharedPage, "up"), {
        ok: true,
        vote: "up",
      });
      for (const page of [sharedPage, publishedPage]) {
        for (const browser of [
          "Firefox/146.0",
          "Version/26.1 Safari/605.1.15",
          "Chrome/142.0.0.0",
        ]) {
          const r = await post(
            null,
            `/story/${page}/view`,
            {},
            {
              origin: SITE,
              "user-agent": `Mozilla/5.0 (Macintosh) ${browser}`,
            },
          );
          assert.equal(r.status, 204);
          await r.arrayBuffer();
        }
      }
      // Counted within a second or two, by the alarm.
      for (let i = 0; i < 40; i++) {
        const r = await s.site(`${SITE}/gallery.json?sort=newest`);
        const listed = (await r.json()) as { stories: { views: number }[] };
        if (listed.stories[0]?.views === 3) {
          break;
        }
        await new Promise((done) => setTimeout(done, 250));
      }

      // Every context here is at 2x, and Chromium is launched at 2x too:
      // see launchChromium.
      chrome = await launchChromium({ scale: 2 });
    });

    after(async () => {
      await chrome?.close();
      if (shots !== undefined) {
        fs.writeFileSync(
          path.join(shots, "axe.json"),
          `${JSON.stringify(found, null, 2)}\n`,
        );
      }
      port?.close();
      await harness?.close();
    });

    // A video asked for as the page opens, while the page's own player
    // is still loading the player: Chrome fails a load that joins
    // another of the same large file still being cached
    // (ERR_CACHE_WRITE_FAILURE), so the video's frame loads the player
    // at an address of its own (player.ts's videoPlayer). Its frame must
    // start well before the load's two-minute timeout, and nothing the
    // page loads may fail.
    void test("a video asked for as a story's page opens is under way, and nothing the page loads fails", async () => {
      const early = await chrome.newContext({
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 2,
      });
      const tab = await early.newPage();
      const failed: string[] = [];
      tab.on("requestfailed", (r) =>
        failed.push(`${r.url()}: ${r.failure()?.errorText}`),
      );
      await tab.goto(`${SITE}/story/${publishedPage}`);
      await openShare(tab);
      await tab.getByRole("button", { name: /^Download/ }).click();
      await tab.getByRole("button", { name: /^Video/ }).click();
      // Drawing, finishing, saved, or failed: past loading, either way.
      await tab
        .getByText(
          /% · keep this page open|Finishing the file|Video saved|wasn’t made/,
        )
        .waitFor({ timeout: 60_000 });
      assert.equal(
        await tab.getByText("The video wasn’t made").count(),
        0,
        await tab
          .locator(".vm-hint[data-tone=attention]")
          .allTextContents()
          .then(String),
      );
      assert.deepEqual(
        failed.filter((f) => f.includes("/viewer/")),
        [],
      );
      await early.close();
    });

    // A press on Play before the player has loaded is held, says so,
    // and plays the story with its narration once the player is ready:
    // in Chromium holding to the autoplay policy browsers apply to
    // people, on the poster and on the frame; and in WebKit on the
    // frame. WebKit, as a rule, lets a frame sound only on a gesture of
    // its own, so a press on the poster, before the player's page is in,
    // plays the story there and asks for one more press to let its sound
    // start. Where it does let the story sound, nothing is asked.
    // WebKit presses keys: its clicks land in the wrong place while this
    // Mac's display sleeps (STATUS.md).
    void test("a press on Play before the player has loaded is held, said, and played with its narration, in Chromium and WebKit", async (t) => {
      const story = `${SITE}/story/${publishedPage}`;
      const strict = await launchChromium({
        args: ["--autoplay-policy=document-user-activation-required"],
      });
      try {
        await pressBeforeLoad(strict, story, "poster");
        await pressBeforeLoad(strict, story, "frame");
      } finally {
        await strict.close();
      }
      const webkit = await launchWebkit();
      try {
        await pressBeforeLoad(webkit, story, "frame", { keys: true });
        const how = await pressBeforeLoad(webkit, story, "poster", {
          keys: true,
          sounds: false,
        });
        t.diagnostic(`WebKit, a press on the poster: ${how}`);
      } finally {
        await webkit.close();
      }
    });

    // While the story loads, a click or Enter is held as Play only on
    // the scene, Play or the scrubber (Space, which plays anywhere, is
    // held anywhere): the bar's other controls work then, and a press
    // on them is never turned into Play. Captions pressed then once
    // opened nothing, on a runner slow enough to press before the story
    // was in (#239).
    void test("while the story loads, captions open from the bar and no press is held, in Chromium and WebKit", async () => {
      const story = `${SITE}/story/${publishedPage}`;
      const chrome = await launchChromium();
      try {
        await captionsBeforeLoad(chrome, story);
      } finally {
        await chrome.close();
      }
      const webkit = await launchWebkit();
      try {
        await captionsBeforeLoad(webkit, story, { keys: true });
      } finally {
        await webkit.close();
      }
    });

    // The changelog, paged from first to last at a desktop's width, a
    // tablet's and a phone's: each day's date and its dot on the line
    // pinned together while its changes scroll by, and pushed out
    // together by the next day's (changelog.ts).
    void test("the changelog pins each day and its dot as it scrolls, and hands them to the next, in Chromium and WebKit", async () => {
      const webkit = await launchWebkit();
      try {
        for (const browser of [chrome, webkit]) {
          for (const width of [1440, 1024, 390]) {
            await readChangelog(browser, SITE, width);
          }
        }
      } finally {
        await webkit.close();
      }
    });

    /**
     * What an audit at one width in one theme works with: what axe found
     * wrong, `look` to audit and picture a surface, `at` to name one, and
     * `context` for a browser of that width and theme, signed in as `who`.
     */
    const kit = (
      width: string,
      scheme: "light" | "dark",
      options: (typeof VIEWPORTS)[keyof typeof VIEWPORTS],
    ) => {
      const problems: string[] = [];
      const audit = async (
        where: Page | Frame,
        name: string,
      ): Promise<void> => {
        const violations = await axeOf(where);
        found[name] = violations;
        for (const v of violations) {
          problems.push(
            `${name}: ${v.id} (${v.impact}): ${v.help} at ${JSON.stringify(v.nodes)}`,
          );
        }
      };
      const shot = async (page: Page, name: string): Promise<void> => {
        if (shots !== undefined) {
          await page.screenshot({ path: path.join(shots, `${name}.png`) });
        }
      };
      /** Audits what is showing, and keeps a picture of it. */
      const look = async (page: Page, name: string, frame?: Frame) => {
        await settle(page);
        await audit(frame ?? page, name);
        await shot(page, name);
      };
      const at = (name: string) => `${name}-${width}-${scheme}`;
      const context = async (who: Person | null) => {
        const c: BrowserContext = await chrome.newContext({
          ...options,
          colorScheme: scheme,
          deviceScaleFactor: 2,
          acceptDownloads: true,
        });
        if (who !== null) {
          await c.addCookies(
            [...who.browser.cookies(AUTH)].map(([name, value]) => ({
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
        return c;
      };
      return { problems, audit, look, at, context };
    };

    // Each width in each theme, two tests: what a visitor meets, and
    // what someone signed in does.
    for (const scheme of ["light", "dark"] as const) {
      for (const [width, options] of Object.entries(VIEWPORTS)) {
        void test(`${AUDIT}: ${width}, ${scheme}, as a visitor`, async () => {
          const { problems, audit, look, at, context } = kit(
            width,
            scheme,
            options,
          );

          // The public pages.
          const visitor = await context(null);
          // Each video asked for below is looked at being made, and
          // stopped: it is held being made until then (videos.ts).
          await holdVideos(visitor);
          const tab = await visitor.newPage();
          for (const [name, where] of [
            ["home", "/"],
            ["gallery", "/gallery"],
            ["mcp", "/mcp"],
            ["standards", "/standards"],
            ["changelog", "/changelog"],
            ["changelog-2", "/changelog/2"],
            ["docs", "/docs"],
            ["docs-asking", "/docs/asking"],
            ["privacy", "/privacy"],
            ["terms", "/terms"],
            ["not-found", "/no-such-page"],
            ["embed", `/embed/${sharedPage}`],
          ] as const) {
            await tab.goto(`${SITE}${where}`);
            await look(tab, at(name));
            if (name === "standards") {
              // The page shows the very words review judges by.
              const text = await tab.locator("main").innerText();
              for (const s of STANDARDS) {
                for (const words of [s.name, s.welcome, s.held, s.declined]) {
                  if (words !== null) {
                    assert.ok(text.includes(words), `${s.id}: ${words}`);
                  }
                }
              }
              for (const words of [
                GALLERY_AUDIENCE,
                ...OPEN_DISCUSSION,
                SECOND_CHECK,
                STANDARDS_SCOPE,
                ...STANDARDS_PRINCIPLE,
                ...STANDARDS_NOTES,
              ]) {
                assert.ok(text.includes(words), words);
              }
            }
          }

          // The home page's conversation, as a video greets whoever
          // opens it: each reply's view rests at its own turn's start,
          // under the turn's end, with Play, never Replay. Once, played:
          // from that start, voiced and captioned, and Replay only at
          // its end.
          await tab.goto(`${SITE}/`);
          await homeViews(
            tab,
            scheme === "dark" && width === "desktop",
            (name, frame) => look(tab, at(name), frame),
          );
          // Its "More stories": the featured stories, chosen by hand
          // and built into the page, in order, each its compact
          // gallery card linking to its story's page, its poster
          // served by the site itself.
          const more = tab.locator("section.more-section");
          await more.scrollIntoViewIfNeeded();
          const cards = more.locator("ul.more-stories > li.card.compact");
          const shown = await cards.evaluateAll((lis) =>
            lis.map((li) => ({
              title: li.querySelector("a.title")?.textContent ?? "",
              href: li.querySelector("a.title")?.getAttribute("href") ?? "",
              poster: li.querySelector("img")?.getAttribute("src") ?? "",
              length: li.querySelector(".length")?.textContent ?? "",
              count: li.querySelector(".count")?.textContent ?? "",
            })),
          );
          const featured = featuredStories();
          assert.deepEqual(
            shown.map(({ title, href }) => ({ title, href })),
            featured.map(({ story }) => ({
              // A series' title is read as one, for screen readers.
              title: "kind" in story ? `Series: ${story.title}` : story.title,
              href:
                "kind" in story
                  ? `/series/${story.id}`
                  : `/story/${story.page}`,
            })),
            "More stories are the featured stories, in order",
          );
          // Each poster the committed one, fingerprinted by the build
          // (/_astro/<id>.<digest>.png), so it is cached for good.
          featured.forEach(({ poster }, i) => {
            const id = poster
              .split("/")
              .pop()!
              .replace(/\.png$/, "");
            assert.match(
              shown[i]!.poster,
              new RegExp(
                `^/_astro/${id.replace(/[-_]/g, "[-_]")}\\.[\\w-]+\\.png$`,
              ),
              `the featured poster of ${id}`,
            );
          });
          // A story's card shows its length; a series' card, its count.
          for (const { title, href, length, count } of shown) {
            if (href.startsWith("/series/")) {
              assert.match(count, /^\d+ stories$/, `${title}: its count`);
            } else {
              assert.match(length, /^Length \d+:\d\d$/, `${title}: its length`);
            }
          }
          for (const img of await cards.locator("img").all()) {
            await img.scrollIntoViewIfNeeded();
            const width = await img.evaluate((el) => {
              const i = el as HTMLImageElement;
              return i.decode().then(
                () => i.naturalWidth,
                () => 0,
              );
            });
            assert.ok(
              width > 0,
              `a poster shows: ${await img.getAttribute("src")}`,
            );
          }
          await more.evaluate((el) => el.scrollIntoView({ block: "start" }));
          await look(tab, at("home-more-stories"));

          // A visitor's story page, its Share sheet, and its player.
          await tab.goto(`${SITE}/story/${publishedPage}`);
          await tab.locator(".player.loaded").waitFor({ timeout: 30_000 });
          await look(tab, at("visitor-story"));
          await openShare(tab);
          await look(tab, at("visitor-share"));
          await tab.getByRole("button", { name: /^Download/ }).click();
          await look(tab, at("visitor-share-download"));
          // Chrome makes videos: the row comes once the browser has said so.
          const video = tab.getByRole("button", { name: /^Video/ });
          await video.waitFor({ timeout: 30_000 });
          await video.click();
          await tab.getByRole("progressbar").waitFor({ timeout: 30_000 });
          await look(tab, at("visitor-share-video-making"));
          await tab.getByRole("button", { name: "Stop" }).click();
          await tab.getByRole("button", { name: /^Video/ }).waitFor();
          await tab.keyboard.press("Escape");
          await tab.getByRole("dialog").waitFor({ state: "hidden" });

          const player = playerFrame(tab);
          await audit(player, at("player"));
          await player
            .getByRole("button", { name: "Chapters", exact: true })
            .click();
          await player.getByRole("menu").waitFor();
          await look(tab, at("player-chapters"), player);
          await tab.keyboard.press("Escape");
          // The files are Share's, in the page's sheet above: the bar has
          // no Download of its own.
          assert.deepEqual(
            await player
              .locator(".transport button")
              .evaluateAll((bs) =>
                bs
                  .map((b) => b.getAttribute("aria-label") ?? "")
                  .filter((l) => l.startsWith("Download")),
              ),
            [],
          );

          // Signed out, a thumb asks them to sign in.
          await clickUntil(
            tab.getByRole("button", { name: "Thumbs up" }),
            tab.getByRole("dialog", { name: "Sign in to vote" }),
          );
          await look(tab, at("visitor-vote-sign-in"));
          await tab.keyboard.press("Escape");
          // The gallery's other orders.
          await tab.goto(`${SITE}/gallery?sort=top`);
          await look(tab, at("gallery-top"));
          await visitor.close();
          assert.deepEqual(problems, []);
        });

        void test(`${AUDIT}: ${width}, ${scheme}, signed in`, async () => {
          const { problems, look, at, context } = kit(width, scheme, options);

          // Someone signed in who is not its author: their vote,
          // pressed as they cast it, and kept. Each width and theme has
          // a voter of their own, so no test sees another's vote.
          const voter = await context(
            await person(
              s,
              `voter-${width}-${scheme}@example.com`,
              true,
              "claude-ai",
            ),
          );
          const theirs = await voter.newPage();
          await theirs.goto(`${SITE}/story/${publishedPage}`);
          await look(theirs, at("voter-story"));
          const thumb = (pressed: boolean) =>
            theirs.locator(
              `button[aria-label='Thumbs up'][aria-pressed=${pressed}]`,
            );
          let posted = theirs.waitForResponse((r) => r.url().endsWith("/vote"));
          await clickUntil(thumb(false), thumb(true));
          assert.equal((await posted).status(), 200);
          await look(theirs, at("voter-voted"));
          await theirs.reload();
          await thumb(true).waitFor();
          // And taken back.
          posted = theirs.waitForResponse((r) => r.url().endsWith("/vote"));
          await clickUntil(thumb(true), thumb(false));
          assert.equal((await posted).status(), 200);
          await voter.close();

          // The owner's pages: My stories, and a story's Share sheet.
          const owner = await context(ada);
          const mine = await owner.newPage();
          await mine.goto(`${SITE}/mine`);
          await look(mine, at("mine"));
          await clickUntil(
            mine.getByRole("button", { name: /^More for/ }).first(),
            mine.getByRole("menu"),
          );
          await look(mine, at("mine-more"));
          await mine.getByRole("menuitem", { name: "Edit details…" }).click();
          await mine.getByRole("dialog", { name: "Edit details" }).waitFor();
          await look(mine, at("mine-details"));
          await mine.getByRole("button", { name: "Cancel" }).click();
          await mine.getByRole("dialog").waitFor({ state: "hidden" });
          await clickUntil(
            mine.getByRole("button", { name: /^More for/ }).first(),
            mine.getByRole("menu"),
          );
          await mine.getByRole("menuitem", { name: /^Delete/ }).click();
          await mine.getByRole("alertdialog").waitFor();
          await look(mine, at("mine-delete"));
          await mine.getByRole("button", { name: "Cancel" }).click();
          await mine.getByRole("alertdialog").waitFor({ state: "hidden" });

          await mine.goto(`${SITE}/story/${sharedPage}`);
          await look(mine, at("owner-story"));
          // Its totals, which only its author sees, beneath its actions.
          await mine.locator(".reception").scrollIntoViewIfNeeded();
          await look(mine, at("owner-story-totals"));
          await openShare(mine);
          await look(mine, at("owner-share"));
          await mine
            .getByRole("button", { name: "Stop sharing", exact: true })
            .click();
          await mine.getByRole("alertdialog").waitFor();
          await look(mine, at("owner-share-stop"));
          await mine.getByRole("button", { name: "Cancel" }).click();
          await mine.getByRole("alertdialog").waitFor({ state: "hidden" });
          for (const [row, name] of [
            [/^Embed/, "owner-share-embed"],
            [/^Download/, "owner-share-download"],
            [/^Publish to the gallery/, "owner-share-publish"],
          ] as const) {
            await mine.getByRole("button", { name: row }).click();
            await mine.getByRole("button", { name: "Back" }).waitFor();
            await look(mine, at(name));
            await mine.getByRole("button", { name: "Back" }).click();
          }
          // A published story's details, which say that review sees
          // them first, and a title past the model's limit.
          await mine.goto(`${SITE}/story/${publishedPage}`);
          await clickUntil(
            mine.getByRole("button", { name: "More", exact: true }),
            mine.getByRole("menu"),
          );
          await mine.getByRole("menuitem", { name: "Edit details…" }).click();
          const details = mine.getByRole("dialog", { name: "Edit details" });
          await details.waitFor();
          await details
            .getByText("Your changes wait for review.", { exact: false })
            .waitFor();
          await look(mine, at("owner-details-published"));
          await details.getByLabel("Title").fill("x".repeat(84));
          await details.getByText("4 characters too long").waitFor();
          await look(mine, at("owner-details-too-long"));
          await details.getByRole("button", { name: "Cancel" }).click();
          await details.waitFor({ state: "hidden" });

          await mine.goto(`${SITE}/story/${unreadyPage}`);
          await openShare(mine);
          await mine
            .getByRole("button", { name: /^Publish to the gallery/ })
            .click();
          await mine.getByRole("button", { name: "Back" }).waitFor();
          await look(mine, at("owner-share-publish-needs"));

          // The account: its menu, its page, a handle being changed,
          // the dialog that deletes it, and the public page.
          await mine.goto(`${SITE}/account`);
          await look(mine, at("account"));
          const handle =
            /data-handle[^>]*>(?:<a[^>]*>)?@(?:<!-- -->)?([\w-]+)/.exec(
              await mine.content(),
            )?.[1];
          assert.ok(handle !== undefined, "the handle on the Account page");
          await clickUntil(
            mine.getByRole("button", { name: `Account, @${handle}` }),
            mine.getByRole("menu"),
          );
          await look(mine, at("account-menu"));
          await mine.keyboard.press("Escape");
          await clickUntil(
            mine.locator("[data-setting=handle] button", {
              hasText: "Change",
            }),
            mine.getByLabel("New handle"),
          );
          await mine.getByLabel("New handle").fill("admin");
          await mine.getByText("That handle is reserved.").waitFor();
          await look(mine, at("account-handle"));
          await mine.getByRole("button", { name: "Cancel" }).click();
          await clickUntil(
            mine.getByRole("button", { name: "Delete account…" }),
            mine.getByRole("alertdialog"),
          );
          await look(mine, at("account-delete"));
          await mine.getByRole("button", { name: "Cancel" }).click();
          await mine.getByRole("alertdialog").waitFor({ state: "hidden" });
          await mine.goto(`${SITE}/@${handle}`);
          await look(mine, at("profile"));
          await owner.close();
          assert.deepEqual(problems, []);
        });
      }
    }
  },
);

/** The story's player, in its sandboxed frame. */
function playerFrame(page: Page): Frame {
  const frame = page.frames().find((f) => f.url().includes("/viewer/"));
  assert.ok(frame !== undefined, "the story's player");
  return frame;
}

/**
 * The home page's conversation: each reply's view, brought into view,
 * rests at the start of its own turn under a cover with Play, and its
 * button says Play, not Replay. Its start is the thumb at the head of
 * the turn's span on the timeline, past any scene cut there, which a
 * turn played alone skips: within its first tenth, never at its end.
 * With `play`, the first view is played: from its turn's start, its
 * caption showing, and at its end Replay. `look` audits and pictures
 * each view's player, by name.
 */
async function homeViews(
  page: Page,
  play: boolean,
  look: (name: string, frame: Frame) => Promise<void>,
): Promise<void> {
  const views = page.locator(".chat .view");
  const n = await views.count();
  assert.ok(n >= 1, "the home page's conversation has views");
  const button = (f: Frame) =>
    f.locator(".transport button").first().getAttribute("aria-label");
  const head = (f: Frame) =>
    f.evaluate(() => {
      const thumb = document.querySelector(".slider-thumb");
      const own = document.querySelector<HTMLElement>(".track-own");
      return {
        at:
          Number(thumb?.getAttribute("aria-valuenow")) /
          Number(thumb?.getAttribute("aria-valuemax")),
        start: own === null ? 0 : parseFloat(own.style.left) / 100,
        width: own === null ? 1 : parseFloat(own.style.width) / 100,
        turn: /turn (\d+) of/.exec(
          thumb?.getAttribute("aria-valuetext") ?? "",
        )?.[1],
      };
    });
  for (let i = 0; i < n; i++) {
    const view = views.nth(i);
    await view.scrollIntoViewIfNeeded();
    await view.locator(".player.loaded").waitFor({ timeout: 30_000 });
    const frame = await (
      await view.locator("iframe").elementHandle()
    )?.contentFrame();
    assert.ok(frame !== null && frame !== undefined, `view ${i + 1}'s player`);
    await frame.locator(".cover .start").waitFor({ timeout: 30_000 });
    assert.equal(
      await button(frame),
      "Play (space)",
      `view ${i + 1} opens on Play`,
    );
    const h = await head(frame);
    assert.equal(h.turn, String(i + 1), `view ${i + 1} rests on its own turn`);
    assert.ok(
      h.at >= h.start - 0.001 && h.at - h.start < h.width / 10,
      `view ${i + 1} rests at its turn's start: ${JSON.stringify(h)}`,
    );
    await look(`home-view-${i + 1}`, frame);
    if (!play || i > 0) {
      continue;
    }
    await frame.locator(".cover .start").click();
    await frame.locator(".cover").waitFor({ state: "detached" });
    await frame
      .locator('.transport button[aria-label="Pause (space)"]')
      .waitFor({ timeout: 10_000 });
    await frame.locator(".caption").waitFor({ timeout: 10_000 });
    const playing = await head(frame);
    assert.ok(
      playing.at > h.at &&
        playing.at - h.at < h.width / 2 &&
        playing.turn === "1",
      `it plays its turn from its start: ${JSON.stringify(playing)}`,
    );
    await look("home-view-1-playing", frame);
    await frame
      .locator('.transport button[aria-label="Replay (space)"]')
      .waitFor({ timeout: 120_000 });
    await look("home-view-1-end", frame);
  }
}

/**
 * Presses Play on a story page's player before it has loaded, as a
 * person may before the page shows the player, and checks the press is
 * held, said, and played, its narration sounding, once the player is
 * ready (StoryPlayer's held press; relay.ts's `pressed` and `held`):
 * - `poster`: before the player's own page has loaded (held back until
 *   the press), on the poster, which takes it; the frame's sound then
 *   starts from the page's press, which a browser allows a frame the
 *   page lets autoplay (`allow="autoplay"`), as Chromium does;
 * - `frame`: once the player's page has loaded but while the story
 *   itself is still loading (held back until the press), on the frame,
 *   which holds the press itself, as the person's own gesture there.
 *
 * Where the browser may let a frame sound only on its own gesture
 * (`sounds` false), a press on the poster still plays the story, which
 * then sounds, or waits on its Play for sound, as any story does whose
 * sound has yet to start; playing on unheard is the failure. Returns
 * which it did.
 * With `keys`, each press is Enter or Space on what has the focus, as a
 * person at a keyboard presses, which is a gesture all the same.
 */
async function pressBeforeLoad(
  b: Chrome,
  url: string,
  when: "poster" | "frame",
  o: { readonly sounds?: boolean; readonly keys?: boolean } = {},
): Promise<"sounded" | "asked"> {
  const { sounds = true, keys = false } = o;
  const context = await b.newContext({
    viewport: { width: 1280, height: 900 },
  });
  // Counts the narration started, and keeps the audio contexts and the
  // states each went through, to see whether sound runs, or has run: a
  // context the player suspends when idle looks like one never let run.
  await context.addInitScript(() => {
    const heard: Heard = { started: 0, contexts: [], states: [] };
    (window as unknown as { heard: Heard }).heard = heard;
    window.AudioContext = class extends window.AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        const states: string[] = [this.state];
        heard.contexts.push(this);
        heard.states.push(states);
        this.addEventListener("statechange", () => states.push(this.state));
      }
    };
    // oxlint-disable-next-line typescript/unbound-method
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode,
      ...args: Parameters<AudioBufferSourceNode["start"]>
    ) {
      heard.started++;
      start.apply(this, args);
    };
  });
  let release!: () => void;
  const pressed = new Promise<void>((resolve) => (release = resolve));
  await context.route(
    (u) =>
      when === "poster"
        ? /^\/viewer\/[^/]+\/frame$/.test(u.pathname) && u.search === ""
        : // The content its page names: its revision's.
          /^\/story\/[^/]+(?:\/r\/[^/]+)?\/story\.json$/.test(u.pathname),
    async (route) => {
      await pressed;
      await route.continue();
    },
  );
  try {
    const tab = await context.newPage();
    await tab.goto(url);
    if (when === "poster") {
      const press = tab.locator(".player-press");
      await (keys
        ? press.press("Enter", { timeout: 30_000 })
        : press.click({ timeout: 30_000 }));
    } else {
      // The player's page is in: the frame takes the press.
      await tab.locator(".player.framed").waitFor({ timeout: 30_000 });
      assert.equal(await tab.locator(".player-press").count(), 0);
      if (keys) {
        // The keyboard in the frame, as Tab from the page brings it.
        const inside = await (
          await tab.locator(".player iframe").elementHandle()
        )?.contentFrame();
        await inside?.evaluate(() => window.focus());
        await tab.keyboard.press("Space");
      } else {
        await tab.locator(".player").click();
      }
    }
    const status = tab.locator(".player-loading.pressed");
    await status.waitFor({ timeout: 5000 });
    assert.equal(await status.textContent(), "Starting the story…");
    assert.equal(
      await tab.locator(".player-press").getAttribute("aria-busy"),
      "true",
    );
    assert.equal(await tab.locator(".player.loaded").count(), 0);
    release();
    await tab.locator(".player.loaded").waitFor({ timeout: 60_000 });
    const frame = await (
      await tab.locator(".player iframe").elementHandle()
    )?.contentFrame();
    assert.ok(frame !== null && frame !== undefined);
    let how: "sounded" | "asked" = "sounded";
    if (!sounds) {
      // The story is under way: its sound has run, or it waits on its
      // Play for sound. With neither, the failure says what the player
      // did instead, twice a second apart: playing silent, or held.
      const start = frame.locator(".start");
      how = await Promise.any([
        frame
          .waitForFunction(
            () =>
              (window as unknown as { heard: Heard }).heard.states.some((l) =>
                l.includes("running"),
              ),
            undefined,
            { timeout: 30_000 },
          )
          .then(() => "sounded" as const),
        start.waitFor({ timeout: 30_000 }).then(() => "asked" as const),
      ]).catch(async (error: unknown) => {
        const first = await playerNow(frame);
        await new Promise((done) => setTimeout(done, 1000));
        const second = await playerNow(frame);
        throw new Error(
          `no sound, and no Play for it. The player: ${first}; a second later: ${second}`,
          { cause: error },
        );
      });
      if (how === "asked") {
        await (keys ? start.press("Enter") : start.click());
      }
    }
    await frame
      .locator('.transport button[aria-label^="Pause"]')
      .waitFor({ timeout: 30_000 });
    await frame.waitForFunction(
      () => {
        const { heard } = window as unknown as { heard: Heard };
        return (
          heard.started > 0 && heard.contexts.some((c) => c.state === "running")
        );
      },
      undefined,
      { timeout: 30_000 },
    );
    assert.equal(await tab.locator(".player-press").count(), 0);
    assert.equal(
      await frame.locator(".start").count(),
      0,
      "no Play asks for sound",
    );
    return how;
  } finally {
    release();
    await context.close();
  }
}

/** What pressBeforeLoad's init script keeps of a frame's sound. */
interface Heard {
  /** How many sources of sound have started. */
  started: number;
  readonly contexts: AudioContext[];
  /** The states each context has been in, first to last. */
  readonly states: string[][];
}

/**
 * What a story page's player shows and sounds now, for a failure to
 * say: its play button, the Play over the scene, its status, its place
 * on the timeline, and its audio (the narration sources started, and
 * the states each audio context has been in, as pressBeforeLoad's init
 * script keeps them).
 */
async function playerNow(frame: Frame): Promise<string> {
  return frame
    .evaluate(() => {
      const { heard } = window as unknown as { heard?: Heard };
      const scrubber = document.querySelector(".scrubber [role=slider]");
      return JSON.stringify({
        button: document
          .querySelector(".transport .play-button")
          ?.getAttribute("aria-label"),
        start: document.querySelectorAll(".start").length,
        cover: document.querySelector(".cover") !== null,
        status: document.querySelector(".overlay .status")?.textContent,
        at: scrubber?.getAttribute("aria-valuetext"),
        started: heard?.started,
        audio: heard?.states,
      });
    })
    .catch((error: unknown) => `unread (${String(error)})`);
}

/**
 * Opens the captions popover from a story page's player while the view
 * is still opening, its bar up but its fonts held back until the
 * popover is open, and checks the press opened it and was not held as
 * Play: the page says nothing is starting, and the story, once in,
 * waits on its Play. With `keys`, the press is Enter on the button, as
 * a person at a keyboard presses.
 */
async function captionsBeforeLoad(
  b: Chrome,
  url: string,
  o: { readonly keys?: boolean } = {},
): Promise<void> {
  const context = await b.newContext({
    viewport: { width: 1280, height: 900 },
  });
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  await context.route(
    // The fonts the view draws in, which the page fetches for its frame.
    (u) => /^\/viewer\/lib\/fonts-[\da-f]+\.bin$/.test(u.pathname),
    async (route) => {
      await opened;
      await route.continue();
    },
  );
  try {
    const tab = await context.newPage();
    await tab.goto(url);
    await tab.locator(".player.framed").waitFor({ timeout: 30_000 });
    const frame = tab.frameLocator(".player iframe");
    const button = frame.locator(".captions-button");
    // Pressed once the frame has drawn it: Chromium can give a press
    // on a cross-origin frame that has just begun to draw to the page
    // around it, which holds it as Play (notebooks/ci.md, 2026-12-16).
    await button.evaluate(
      () =>
        new Promise((drawn) =>
          requestAnimationFrame(() => requestAnimationFrame(drawn)),
        ),
      undefined,
      { timeout: 30_000 },
    );
    await (o.keys === true
      ? button.press("Enter", { timeout: 30_000 })
      : button.click({ timeout: 30_000 }));
    await frame
      .getByRole("dialog", { name: /^Captions( and narration)?$/ })
      .waitFor({ timeout: 5000 });
    assert.equal(await tab.locator(".player-loading.pressed").count(), 0);
    release();
    await tab.locator(".player.loaded").waitFor({ timeout: 60_000 });
    await frame
      .locator('.transport .play-button[aria-label^="Play"]')
      .waitFor({ timeout: 30_000 });
    assert.equal(await tab.locator(".player-loading.pressed").count(), 0);
  } finally {
    release();
    await context.close();
  }
}

/**
 * Presses a button once its island has woken, and waits until what it
 * opens shows. A press before then does nothing; but pressed again in
 * case, as this did after a second, a toggle closes what the first
 * press opened, or takes back the vote it cast, once a busy machine
 * gets to the first.
 */
async function clickUntil(
  button: ReturnType<Page["locator"]>,
  opened: ReturnType<Page["locator"]>,
): Promise<void> {
  await awake(button);
  await button.click();
  await opened.waitFor({ state: "visible", timeout: 30_000 });
}

/** Opens a story page's sheet from the player's Share, the page's one. */
async function openShare(page: Page): Promise<void> {
  await openStoryShare(page);
}
