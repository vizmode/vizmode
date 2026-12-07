/**
 * Sharing, embedding, unsharing, publishing and approving, through the
 * whole local stack: vizmode-mcp, vizmode-auth and the site as `pnpm
 * build` built it, its pages served from its own Worker with the real
 * story service (VIZMODE_STORIES=service) over the real bindings. A
 * person commits a voiced story through MCP, then does everything else
 * on the site as a browser would, and the maintainer approves with the
 * review script. Then Chrome opens a page on another site that embeds
 * the story, and sees it play, and stop playing once unshared.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, suite, test } from "node:test";
import { chromium } from "playwright-core";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { randomBytes } from "node:crypto";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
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

const TOKEN = "review-token-for-the-e2e-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Three dots in a row",
      description: "A story shared, embedded and published end to end.",
      category: "math",
    },
    script: [
      { say: "One dot sits alone in the middle of the frame." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      { say: "Then two more join it, one on each side." },
      { add: { id: "b", use: "Dot", props: { at: [-2, 0] } } },
      { add: { id: "c", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

/** A page's text without its styles and scripts, for messages. */
function bodyOf(html: string): string {
  return html
    .replace(/<(style|script)\b[^>]*>[^]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The site's Worker behind a real port, for Chrome, at the origin the
 * site takes for its own.
 */
async function sitePort(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

void suite(
  "sharing and publishing through the site",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;
    let outside: http.Server;
    /** The story the first test published, for the second to share. */
    let published: { gid: string; page: string } | undefined;

    before(async () => {
      const recorded = await recordNarration(STEPS);
      ({ server: port, origin: SITE } = await sitePort());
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
      // Chrome reaches the site through the port.
      port.on("request", (req, res) => {
        void (async () => {
          // Redirects are Chrome's to follow, as from the real site.
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method: req.method ?? "GET",
            redirect: "manual",
          });
          const headers: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            headers[k] = v;
          });
          res.writeHead(r.status, headers);
          res.end(Buffer.from(await r.arrayBuffer()));
        })().catch((err: unknown) => {
          res.writeHead(500);
          res.end(String(err));
        });
      });
      outside = http.createServer();
      await new Promise<void>((resolve) =>
        outside.listen(0, "127.0.0.1", resolve),
      );
      await seed(s, recorded);
    });

    after(async () => {
      outside?.close();
      port?.close();
      await harness?.close();
    });

    void test("share, embed, unshare, publish and approve", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS);
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const browser: Browser = ada.browser;

      // Signed in on the apex already: the site knows her.
      const mine = await browser.request(`${SITE}/mine`);
      assert.equal(mine.status, 200);
      const listing = bodyOf(await mine.text());
      assert.match(listing, /Three dots in a row/, listing);
      const act = async (
        who: Browser,
        story: string,
        fields: Record<string, string>,
      ): Promise<Outcome> => {
        const r = await who.request(`${SITE}/mine/${story}`, {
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
      const done = (o: Outcome): MyStory => {
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };

      // Someone else, signed in, can't share it.
      const eve = await person(s, "eve@example.com", true, "claude-ai");
      assert.deepEqual(await act(eve.browser, id, { action: "share" }), {
        ok: false,
        problems: ["There is no such story among yours."],
      });
      // No one signed in is sent to sign in, and nothing changes.
      const stranger = new Browser(s.fetch);
      const anon = await stranger.request(`${SITE}/mine/${id}`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: SITE,
        },
        body: "action=share",
      });
      assert.equal(anon.status, 302);
      assert.match(anon.headers.get("location") ?? "", /\/signin\?/);

      // Share: the link is the story's page, which plays, embeds and
      // answers oEmbed; an older share link leads to it.
      const sharedStory = done(await act(browser, id, { action: "share" }));
      const shareId = sharedStory.share!.shareId;
      assert.equal(shareId, sharedStory.page);
      const older = await stranger.request(`${SITE}/shared/${shareId}`);
      assert.equal(older.status, 301);
      assert.equal(older.headers.get("location"), `/story/${shareId}`);
      await older.arrayBuffer();
      const shared = await stranger.request(`${SITE}/story/${shareId}`);
      assert.equal(shared.status, 200);
      assert.match(shared.headers.get("cache-control") ?? "", /\bno-store\b/);
      const page = await shared.text();
      assert.match(page, /Three dots in a row/);
      assert.match(page, /noindex/);
      assert.match(page, /application\/json\+oembed/);
      assert.ok(!page.includes(id), "the page names the story's own id");
      const play = await stranger.request(`${SITE}/shared/${shareId}/play`);
      assert.equal(play.status, 200);
      assert.match(
        play.headers.get("content-security-policy") ?? "",
        /sandbox allow-scripts/,
      );
      await play.arrayBuffer();
      const poster = await stranger.request(
        `${SITE}/shared/${shareId}/poster.png`,
      );
      assert.equal(poster.status, 200);
      assert.match(poster.headers.get("cache-control") ?? "", /^no-store\b/);
      await poster.arrayBuffer();
      const embed = await stranger.request(`${SITE}/embed/${shareId}`);
      assert.equal(embed.status, 200);
      assert.match(
        embed.headers.get("content-security-policy") ?? "",
        /frame-ancestors \*/,
      );
      await embed.text();
      const oembedUrl = `${SITE}/oembed?url=${encodeURIComponent(`${SITE}/shared/${shareId}`)}`;
      const oembed = await stranger.request(oembedUrl);
      assert.equal(oembed.status, 200);
      assert.match(oembed.headers.get("cache-control") ?? "", /^no-store\b/);
      const card = (await oembed.json()) as { html: string; title: string };
      assert.equal(card.title, "Three dots in a row");
      assert.ok(card.html.includes(`${SITE}/embed/${shareId}`));
      const byPage = await stranger.request(
        `${SITE}/oembed?url=${encodeURIComponent(`${SITE}/story/${shareId}`)}`,
      );
      assert.equal(byPage.status, 200);
      await byPage.arrayBuffer();

      // Chrome, on another site's page, plays the embed.
      outside.removeAllListeners("request");
      outside.on("request", (_req, res) => {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><title>elsewhere</title>${card.html}`);
      });
      const elsewhere = `http://127.0.0.1:${(outside.address() as AddressInfo).port}/`;
      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        const tab = await chrome.newPage();
        await tab.goto(elsewhere);
        const frame = tab.frameLocator(
          `iframe[src="${SITE}/embed/${shareId}"]`,
        );
        await frame.locator("img.poster").waitFor({ state: "visible" });
        const loaded = await frame
          .locator("img.poster")
          .evaluate((img: HTMLImageElement) => img.naturalWidth);
        assert.ok(loaded > 0, "the poster drew");
        // The story's own page, sandboxed, draws and is shown.
        await frame.locator("main.embed.playing").waitFor({ timeout: 30000 });
        assert.equal(
          await frame.locator("main.embed iframe").getAttribute("sandbox"),
          "allow-scripts",
        );

        // Unshared: every way in stops at once, the embed included.
        done(await act(browser, id, { action: "unshare" }));
        for (const path of [
          `/story/${shareId}`,
          `/story/${shareId}/play`,
          `/story/${shareId}/poster.png`,
          `/shared/${shareId}/play`,
          `/shared/${shareId}/poster.png`,
          `/embed/${shareId}`,
        ]) {
          const r = await stranger.request(`${SITE}${path}`);
          assert.equal(r.status, 404, path);
          await r.arrayBuffer();
        }
        assert.equal((await stranger.request(oembedUrl)).status, 404);
        await tab.reload();
        await tab
          .frameLocator(`iframe[src="${SITE}/embed/${shareId}"]`)
          .getByText("This story isn't shared anymore.")
          .waitFor();
      } finally {
        await chrome.close();
      }

      // Publish: in review, out of the gallery, until approved.
      const sent = done(await act(browser, id, { action: "publish" }));
      assert.equal(sent.publication?.state, "in-review");
      assert.equal(sent.publication?.category, "math");
      const before = (await (
        await stranger.request(`${SITE}/gallery.json?q=sits`)
      ).json()) as { total: number };
      assert.equal(before.total, 0);
      let out = "";
      const review = (...argv: string[]) =>
        runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
        });
      assert.equal(await review("list"), 0, out);
      const gid =
        /^([\w-]{12}) {2}in-review {2}math {2}"Three dots in a row"/m.exec(
          out,
        )?.[1];
      assert.ok(gid !== undefined, out);
      assert.equal(await review("approve", gid, "--yes"), 0, out);

      // In the gallery: found by a word of its narration, on its shelf.
      const found = (await (
        await stranger.request(`${SITE}/gallery.json?q=sits&category=math`)
      ).json()) as { stories: { id: string }[] };
      assert.deepEqual(
        found.stories.map((g) => g.id),
        [gid],
      );
      // Its gallery address leads to its page, which plays what review
      // approved, to anyone, though the link is no longer shared.
      const galleryPage = await stranger.request(`${SITE}/gallery/${gid}`);
      assert.equal(galleryPage.status, 301);
      assert.equal(galleryPage.headers.get("location"), `/story/${shareId}`);
      await galleryPage.arrayBuffer();
      const storyPage = await stranger.request(`${SITE}/story/${shareId}`);
      assert.equal(storyPage.status, 200);
      assert.match(await storyPage.text(), /Three dots in a row/);
      published = { gid, page: shareId };
      const galleryPlay = await stranger.request(`${SITE}/gallery/${gid}/play`);
      assert.equal(galleryPlay.status, 200);
      assert.match(
        galleryPlay.headers.get("content-security-policy") ?? "",
        /sandbox allow-scripts/,
      );
      await galleryPlay.arrayBuffer();
      const listed = await stranger.request(`${SITE}/gallery?category=math`);
      assert.match(await listed.text(), /Three dots in a row/);
      // Its owner, at the same page, sees it as it stands, and its controls.
      const own = await browser.request(`${SITE}/mine/${id}?share`);
      assert.equal(own.status, 302);
      assert.equal(own.headers.get("location"), `/story/${shareId}?share`);
      await own.arrayBuffer();
      const owned = bodyOf(
        await (await browser.request(`${SITE}/story/${shareId}`)).text(),
      );
      assert.match(owned, /Three dots in a row/);
      assert.match(owned, /In the gallery, under Math/);

      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(harness), []);
    });

    void test("anyone on a gallery story's page shares it: Copy link copies its page", async () => {
      assert.ok(published !== undefined, "the first test publishes a story");
      const { gid, page } = published;
      const link = `${SITE}/story/${page}`;
      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        const context = await chrome.newContext({
          permissions: ["clipboard-read", "clipboard-write"],
        });
        const tab = await context.newPage();
        // By its gallery address, which leads to its page.
        await tab.goto(`${SITE}/gallery/${gid}`);
        assert.equal(tab.url(), link);
        await tab
          .getByRole("heading", { name: "Three dots in a row" })
          .waitFor();
        await tab.getByRole("button", { name: "Share", exact: true }).click();
        const sheet = tab.getByRole("dialog", { name: "Share" });
        await sheet.waitFor();
        // None of the owner's controls: no publishing, no stopping a link.
        assert.equal(
          await sheet.getByText("Publish to the gallery").count(),
          0,
        );
        assert.equal(await sheet.getByText("Stop sharing").count(), 0);
        await sheet.getByRole("button", { name: "Copy the link" }).click();
        await sheet.getByText("Copied").waitFor();
        assert.equal(
          await tab.evaluate(() => navigator.clipboard.readText()),
          link,
        );
        // One level in: the embed code, for the story's embed page.
        await sheet.getByRole("button", { name: "Embed" }).click();
        await tab.getByRole("button", { name: "Copy the embed code" }).click();
        await tab.getByText("Copied").waitFor();
        const code = await tab.evaluate(() => navigator.clipboard.readText());
        assert.ok(code.includes(`src="${SITE}/embed/${page}"`), code);
        await tab.getByRole("button", { name: "Back" }).click();
        // And the downloads: the web page is the story's, as a file.
        await sheet.getByRole("button", { name: /^Download/ }).click();
        const file = tab.getByRole("link", { name: /Web page/ });
        assert.equal(await file.getAttribute("href"), `/story/${page}/export`);
      } finally {
        await chrome.close();
      }
      const download = await new Browser(s.fetch).request(
        `${SITE}/story/${page}/export`,
      );
      assert.equal(download.status, 200);
      assert.match(
        download.headers.get("content-disposition") ?? "",
        /^attachment; filename="three-dots-in-a-row\.html"$/,
      );
      assert.match(await download.text(), /Three dots in a row/);
    });

    void test("a private story is no one else's, by any address, old or new", async () => {
      const cy = await person(s, "cy@example.com", true, "claude-ai");
      const dee = await person(s, "dee@example.com", true, "claude-ai");
      const id = await replay(cy.client, STEPS);
      await viewPage(cy.browser, `/s/${id}`);
      await narrated(cy.browser, id);
      // Its owner finds its page by the story's own id.
      const mine = await cy.browser.request(`${SITE}/mine/${id}`);
      assert.equal(mine.status, 302);
      const page = /^\/story\/([\w-]{22})$/.exec(
        mine.headers.get("location") ?? "",
      )?.[1];
      assert.ok(page !== undefined, mine.headers.get("location") ?? "");
      await mine.arrayBuffer();
      const own = await cy.browser.request(`${SITE}/story/${page}`);
      assert.equal(own.status, 200);
      assert.match(bodyOf(await own.text()), /Three dots in a row.*Private/);
      const player = await cy.browser.request(`${SITE}/s/${id}?beat=b1`);
      assert.equal(player.status, 302);
      assert.equal(player.headers.get("location"), `/story/${page}?beat=b1`);
      await player.arrayBuffer();

      // Someone else signed in, and no one signed in, by every address.
      const signedOut = new Browser(s.fetch);
      const nothing = "A".repeat(22);
      const notFound = async (who: Browser, path: string) => {
        const r = await who.request(`${SITE}${path}`);
        const body = await r.text();
        assert.equal(r.status, 404, `${path}: ${r.status}`);
        return bodyOf(body);
      };
      for (const [name, who] of [
        ["someone else", dee.browser],
        ["no one", signedOut],
      ] as const) {
        // The page says exactly what it says of an id that names nothing.
        assert.equal(
          await notFound(who, `/story/${page}`),
          await notFound(who, `/story/${nothing}`),
          name,
        );
        for (const path of [
          `/story/${page}/play`,
          `/story/${page}/poster.png`,
          `/story/${page}/export`,
          `/story/${id}`,
          `/shared/${page}/play`,
          `/shared/${page}/poster.png`,
          `/shared/${page}/fork.json`,
          `/embed/${page}`,
          `/gallery/${page}`,
          `/gallery/${id}`,
          `/mine/${id}/play`,
          `/oembed?url=${encodeURIComponent(`${SITE}/story/${page}`)}`,
        ]) {
          await notFound(who, path);
        }
        // An older share link leads to the page, as for any id.
        const older = await who.request(`${SITE}/shared/${page}`);
        assert.equal(older.status, 301, name);
        assert.equal(older.headers.get("location"), `/story/${page}`);
        await older.arrayBuffer();
      }
      // The owner's own addresses: someone else is told there is no such
      // story of theirs; no one signed in is asked to sign in, as for any id.
      for (const path of [`/mine/${id}`, `/s/${id}`]) {
        await notFound(dee.browser, path);
        const r = await signedOut.request(`${SITE}${path}`);
        assert.equal(r.status, 302, path);
        assert.match(r.headers.get("location") ?? "", /\/signin\?/);
        await r.arrayBuffer();
      }
      const poster = await signedOut.request(`${SITE}/mine/${id}/poster.png`);
      assert.equal(poster.status, 401);
      await poster.arrayBuffer();
      await notFound(dee.browser, `/mine/${id}/poster.png`);
      await cy.client.close();
      await dee.client.close();
      assert.deepEqual(refused(harness), []);
    });
  },
);
