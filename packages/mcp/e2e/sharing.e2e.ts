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
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method: req.method ?? "GET",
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

      // Share: the link plays, embeds and answers oEmbed.
      const shareId = done(await act(browser, id, { action: "share" })).share!
        .shareId;
      const shared = await stranger.request(`${SITE}/shared/${shareId}`);
      assert.equal(shared.status, 200);
      assert.match(shared.headers.get("cache-control") ?? "", /^no-store\b/);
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
          `/shared/${shareId}`,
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
      const galleryPage = await stranger.request(`${SITE}/gallery/${gid}`);
      assert.equal(galleryPage.status, 200);
      assert.match(await galleryPage.text(), /Three dots in a row/);
      const galleryPlay = await stranger.request(`${SITE}/gallery/${gid}/play`);
      assert.equal(galleryPlay.status, 200);
      assert.match(
        galleryPlay.headers.get("content-security-policy") ?? "",
        /sandbox allow-scripts/,
      );
      await galleryPlay.arrayBuffer();
      const listed = await stranger.request(`${SITE}/gallery?category=math`);
      assert.match(await listed.text(), /Three dots in a row/);
      const own = await browser.request(`${SITE}/mine/${id}`);
      assert.match(await own.text(), /Three dots in a row/);

      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(harness), []);
    });
  },
);
