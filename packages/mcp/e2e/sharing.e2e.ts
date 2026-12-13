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
 * VIZMODE_SHOTS=<dir> keeps the iPhone's screenshots there.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { after, before, suite, test } from "node:test";
import type { StoryContent } from "@vizmode/core/story";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { randomBytes } from "node:crypto";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { playerBuild } from "../../site/scripts/player-build.ts";
import { STORY_CSP } from "../../site/src/security.ts";
import { runReview } from "../scripts/review.ts";
import { narrated, recordNarration, replay, seed } from "../test/narration.ts";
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
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { settled } from "../../host-local/e2e/settled.ts";
import { press } from "../../host-local/e2e/press.ts";
import { openStoryShare, playerShare } from "./story-share.ts";
import { holdVideos } from "./videos.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
/** Where to keep the iPhone's screenshots, if anywhere. */
const shots = process.env["VIZMODE_SHOTS"];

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

/** A beat added after the story is approved, which the gallery never plays. */
const EDIT: Record<string, unknown> = {
  script: [
    { say: "A fourth dot, added after review, stays out of the gallery." },
    { add: { id: "d", use: "Dot", props: { at: [4, 0] } } },
  ],
};

/** A beat its owner's assistant commits while the owner watches live. */
const LIVE: Record<string, unknown> = {
  script: [
    { say: "A fifth dot appears while its owner watches." },
    { add: { id: "e", use: "Dot", props: { at: [6, 0] } } },
  ],
};

/** The site's player as `pnpm build` built it, which every page frames. */
const player = playerBuild();

/** The viewer's build, compiled into the player (packages/viewer). */
const viewerBuild = fs
  .readFileSync(new URL("../../viewer/.build-id", import.meta.url), "utf8")
  .trim();

/** The player's address in a page's HTML, as its frame's islands name it. */
function framed(html: string): string[] {
  return [...new Set(html.match(/\/viewer\/[0-9a-f]{16}\/frame/g) ?? [])];
}

/** The site's end of a live socket, as the test harness answers one. */
interface SiteSocket {
  accept(): void;
  send(data: string): void;
  close(): void;
  addEventListener(
    type: "message",
    listener: (e: { readonly data: unknown }) => void,
  ): void;
}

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
      const recorded = await recordNarration([...STEPS, EDIT, LIVE]);
      ({ server: port, origin: SITE } = await sitePort());
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "",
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
      // Chrome reaches the site through the port.
      port.on("request", (req, res) => {
        void (async () => {
          // Redirects are Chrome's to follow, as from the real site, and
          // its cookie, a signed-in person's, the site's to read.
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method: req.method ?? "GET",
            redirect: "manual",
            headers:
              req.headers.cookie === undefined
                ? {}
                : { cookie: req.headers.cookie },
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
      // It frames the site's one player, this build's, kept for good and
      // sealed, and plays the story's content as it stands.
      assert.deepEqual(framed(page), [player!.path]);
      const frame = await stranger.request(`${SITE}${player!.path}`);
      assert.equal(frame.status, 200);
      assert.equal(frame.headers.get("content-security-policy"), STORY_CSP);
      assert.match(
        frame.headers.get("cache-control") ?? "",
        /^public, max-age=31536000, immutable\b/,
      );
      assert.ok((await frame.text()).includes(viewerBuild), "this build's");
      // A page from before a deploy, asking for the player it was made
      // with, is sent to this build's.
      const earlier = await s.site("/viewer/0123456789abcdef/frame", {
        redirect: "manual",
      });
      assert.equal(earlier.status, 302);
      assert.equal(earlier.headers.get("location"), player!.path);
      assert.equal(earlier.headers.get("content-security-policy"), STORY_CSP);
      await earlier.arrayBuffer();
      const content = await stranger.request(
        `${SITE}/shared/${shareId}/story.json`,
      );
      assert.equal(content.status, 200);
      assert.match(content.headers.get("cache-control") ?? "", /^no-store\b/);
      assert.equal(
        content.headers.get("content-security-policy"),
        "default-src 'none'; sandbox",
      );
      const told = (await content.json()) as StoryContent;
      assert.equal(told.title, "Three dots in a row");
      assert.ok(!JSON.stringify(told).includes(id), "the content names the id");
      // No page of the story's own, with a player frozen inside it.
      const gone = await stranger.request(`${SITE}/shared/${shareId}/play`);
      assert.equal(gone.status, 404);
      await gone.arrayBuffer();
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
      const chrome = await launchChromium();
      try {
        const tab = await chrome.newPage();
        await tab.goto(elsewhere);
        const frame = tab.frameLocator(
          `iframe[src="${SITE}/embed/${shareId}"]`,
        );
        // The image is visible, by its box, before its picture has
        // loaded: on a busy machine, well before.
        await frame.locator("img.poster").waitFor({ state: "visible" });
        const loaded = await frame
          .locator("img.poster")
          .evaluate((img: HTMLImageElement) =>
            img.decode().then(
              () => img.naturalWidth,
              () => 0,
            ),
          );
        assert.ok(loaded > 0, "the poster drew");
        // The site's player, sandboxed, draws the story and is shown.
        await frame.locator("main.embed.playing").waitFor({ timeout: 30000 });
        assert.equal(
          await frame.locator("main.embed iframe").getAttribute("sandbox"),
          "allow-scripts",
        );
        const inner = tab.frames().find((f) => f.url().includes(player!.path));
        assert.ok(inner !== undefined, "the player, three deep");
        await inner.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });

        // Unshared: every way in stops at once, the embed included.
        done(await act(browser, id, { action: "unshare" }));
        for (const path of [
          `/story/${shareId}`,
          `/story/${shareId}/story.json`,
          `/story/${shareId}/poster.png`,
          `/shared/${shareId}/story.json`,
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
      const sent = done(
        await act(browser, id, {
          action: "publish",
          license: "by",
          credit: "Ada",
        }),
      );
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
        /^([\w-]{12}) {2}in-review {2}math {2}CC BY 4\.0 by Ada {2}"Three dots in a row"/m.exec(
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
      const galleryHtml = await storyPage.text();
      assert.match(galleryHtml, /Three dots in a row/);
      published = { gid, page: shareId };
      // It frames this build's player, never a page frozen with the
      // player it was published with.
      assert.deepEqual(framed(galleryHtml), [player!.path]);
      for (const frozen of [
        `/gallery/${gid}/play`,
        `/story/${shareId}/play`,
        `/shared/${shareId}/play`,
      ]) {
        const r = await stranger.request(`${SITE}${frozen}`);
        assert.equal(r.status, 404, frozen);
        await r.arrayBuffer();
      }
      const reviewed = async () => {
        const r = await stranger.request(`${SITE}/story/${shareId}/story.json`);
        assert.equal(r.status, 200);
        const c = (await r.json()) as StoryContent;
        return c.beats.flatMap((b) => b.lines.map((l) => l.text));
      };
      const approved = await reviewed();
      assert.deepEqual(approved, [
        "One dot sits alone in the middle of the frame.",
        "Then two more join it, one on each side.",
      ]);

      // Edited after approval: its owner plays the edit, everyone else
      // still exactly what review approved.
      await replay(ada.client, [{ ...EDIT, session: id }]);
      await narrated(ada.browser, id);
      assert.deepEqual(await reviewed(), approved);
      const live = (await (
        await browser.request(`${SITE}/story/${shareId}/story.json`)
      ).json()) as StoryContent;
      assert.equal(live.beats.length, 2);
      const added = live.beats[1]!.lines[0]!.audio!;
      const through = await stranger.request(
        `${SITE}/story/${shareId}/assets/${added}`,
      );
      assert.equal(through.status, 404, "unreviewed narration via the gallery");
      await through.arrayBuffer();
      const heard = (
        (await (
          await stranger.request(`${SITE}/story/${shareId}/story.json`)
        ).json()) as StoryContent
      ).beats[0]!.lines[0]!.audio!;
      const voice = await stranger.request(
        `${SITE}/story/${shareId}/assets/${heard}`,
      );
      assert.equal(voice.status, 200);
      assert.match(voice.headers.get("cache-control") ?? "", /immutable/);
      await voice.arrayBuffer();

      // In Chrome: the gallery's player is this build's, plays the
      // reviewed story, and its Share opens the page's share sheet, which
      // makes its video; the player's Share shows it being made.
      const viewing = await launchChromium();
      try {
        const context = await viewing.newContext({ acceptDownloads: true });
        // Held being made until its Stop has been seen (videos.ts).
        const releaseVideo = await holdVideos(context);
        const tab = await context.newPage();
        // The content at the revision the page names (/r/<revision>/).
        const loaded = tab.waitForResponse(
          (r) =>
            r.url().includes(`/story/${shareId}/r/`) &&
            r.url().endsWith("/story.json"),
        );
        await tab.goto(`${SITE}/gallery/${gid}`);
        const told = (await (await loaded).json()) as StoryContent;
        assert.deepEqual(
          told.beats.flatMap((b) => b.lines.map((l) => l.text)),
          approved,
        );
        await tab.locator(".player.loaded").waitFor({ timeout: 30_000 });
        const inner = tab.frames().find((f) => f.url().includes(player!.path));
        assert.ok(inner !== undefined, "the gallery's player");
        assert.ok(
          (await inner.content()).includes(viewerBuild),
          "the gallery plays this build's player",
        );
        await inner.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
        // The bar has no Download of its own: the files are Share's.
        assert.equal(
          await inner
            .locator('.transport button[aria-label^="Download"]')
            .count(),
          0,
        );
        await openStoryShare(tab);
        await tab.getByRole("button", { name: /^Download/ }).click();
        const downloaded = tab.waitForEvent("download", { timeout: 180_000 });
        // Should a step below fail, the browser closes and this wait fails
        // too, unawaited: handled here, so the test reports that step and
        // not this (as it did on the runner, twice).
        downloaded.catch(() => undefined);
        const video = tab.getByRole("button", { name: /^Video/ });
        await video.waitFor({ timeout: 30_000 });
        await video.click();
        // Its progress under the player's Share, and its Stop in the sheet.
        await inner
          .locator(".transport button[data-busy]")
          .waitFor({ timeout: 30_000 });
        const shots = process.env["VIZMODE_E2E_OUT"];
        try {
          await tab
            .getByRole("button", { name: "Stop" })
            .waitFor({ timeout: 10_000 });
        } catch (error) {
          // What the bar and the sheet showed instead, and a picture.
          if (shots !== undefined) {
            await tab.screenshot({ path: `${shots}/sharing-no-stop.png` });
          }
          const bar = await inner.evaluate(() =>
            [...document.querySelectorAll(".transport button")].map(
              (b) =>
                `${b.getAttribute("aria-label")}${b.hasAttribute("data-busy") ? " (busy)" : ""}`,
            ),
          );
          const sheet = await tab.getByRole("dialog").innerText();
          throw new Error(
            `no Stop in the sheet: ${JSON.stringify({ bar, sheet })}`,
            { cause: error },
          );
        }
        if (shots !== undefined) {
          await tab.screenshot({
            path: `${shots}/gallery-player-making-video.png`,
          });
        }
        await tab.keyboard.press("Escape");
        // Let it be made, and downloaded.
        releaseVideo();
        const file = await downloaded;
        assert.match(file.suggestedFilename(), /^three-dots-in-a-row\.mp4$/);
        const bytes = await fs.promises.readFile(await file.path());
        assert.equal(bytes.subarray(4, 8).toString("latin1"), "ftyp");
        await context.close();
      } finally {
        await viewing.close();
      }
      // Its owner, on the same page, watches it live: the player follows
      // the story's session, a new turn appearing as it commits, and a
      // link's `?beat` pins it to that turn.
      const watching = await launchChromium();
      try {
        const context = await watching.newContext();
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
        // The player's live socket, which this test's port can't carry,
        // carried to the site by Playwright instead, from the page the
        // service takes for the app's (in production, the site itself;
        // here, vizmode-mcp's VIZMODE_APP_ORIGIN, another port).
        const cookie = [...browser.cookies(AUTH)]
          .map(([name, value]) => `${name}=${value}`)
          .join("; ");
        const app = (
          await harness
            .getWorker<{ VIZMODE_APP_ORIGIN: string }>("vizmode-mcp")
            .getEnv()
        ).VIZMODE_APP_ORIGIN;
        await context.routeWebSocket(
          /\/api\/sessions\/[\w-]+\/live$/,
          async (ws) => {
            const r = await s.site(new URL(ws.url()).pathname, {
              headers: { upgrade: "websocket", origin: app, cookie },
            });
            const socket = (r as unknown as { webSocket: SiteSocket | null })
              .webSocket;
            assert.ok(socket !== null, `the live socket: ${r.status}`);
            socket.accept();
            socket.addEventListener("message", (e) => ws.send(String(e.data)));
            ws.onMessage((m) => socket.send(String(m)));
            ws.onClose(() => socket.close());
          },
        );
        const tab = await context.newPage();
        await tab.goto(`${SITE}/s/${id}?beat=b1`);
        assert.equal(tab.url(), `${SITE}/story/${shareId}?beat=b1`);
        // The island gives the frame its address once it has hydrated.
        const pinned = await tab
          .locator(".player iframe[src]")
          .getAttribute("src");
        assert.ok(
          pinned?.startsWith(`${player!.path}#relay&session=${id}&`) === true &&
            pinned.endsWith("&beat=b1"),
          String(pinned),
        );
        await tab.goto(`${SITE}/story/${shareId}`);
        await tab.locator(".player.loaded").waitFor({ timeout: 30_000 });
        const inner = tab.frames().find((f) => f.url().includes(player!.path));
        assert.ok(inner !== undefined, "the owner's player");
        assert.ok(inner.url().includes(`#relay&session=${id}&`), inner.url());
        await inner.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
        // Each press and click in the player, and what took it, for a
        // press that does nothing to say what happened.
        await inner.evaluate(() => {
          const log: string[] = [];
          (window as unknown as { pressLog: string[] }).pressLog = log;
          const t0 = performance.now();
          for (const kind of ["pointerdown", "pointerup", "click", "keydown"]) {
            document.addEventListener(
              kind,
              (e) =>
                log.push(
                  `${(performance.now() - t0).toFixed(0)} ms ${kind}${e instanceof KeyboardEvent ? ` ${e.key}` : ""} on ${(e.target as Element | null)?.closest("button")?.getAttribute("aria-label") ?? (e.target as Element | null)?.tagName ?? "?"}`,
                ),
              true,
            );
          }
        });
        /** What the player shows and has heard, for a failure to say. */
        const playerSays = () =>
          inner
            .evaluate(() =>
              JSON.stringify({
                presses: (
                  window as unknown as { pressLog: string[] }
                ).pressLog.slice(-12),
                bodyPointerEvents: getComputedStyle(document.body)
                  .pointerEvents,
                chapters: document
                  .querySelector('.transport button[aria-label="Chapters"]')
                  ?.getAttribute("data-state"),
                menu: document.querySelector('[role="menu"]') !== null,
                focus: document.activeElement?.outerHTML.slice(0, 80),
                hasFocus: document.hasFocus(),
              }),
            )
            .catch((e: unknown) => `(unreadable: ${String(e)})`);
        // Pressed from the keyboard: Chromium silently drops a pointer's
        // input to a cross-origin frame that has just moved, as the page
        // around the player may as it settles under load (notebooks/
        // ci.md, 2026-12-12); a key goes to the button wherever it is.
        const chapters = async () => {
          await press(
            inner.locator('.transport button[aria-label="Chapters"]'),
          );
          // Counted once the menu shows its items, not as it is asked for.
          await inner
            .locator('[role="menuitem"]')
            .first()
            .waitFor()
            .catch(async (err: unknown) => {
              throw new Error(
                `${String(err)}\nthe player: ${await playerSays()}`,
              );
            });
          const n = await inner.locator('[role="menuitem"]').count();
          // Closed once it hears Escape, which it listens for from an
          // effect after it has painted: settled first, then waited on
          // until it has gone, so the next press finds the bar clear.
          await settled(inner);
          await tab.keyboard.press("Escape");
          await inner.locator('[role="menu"]').waitFor({ state: "detached" });
          return n;
        };
        assert.equal(await chapters(), 2, "the story as it stands");
        await replay(ada.client, [{ ...LIVE, session: id }]);
        let seen = 0;
        for (let i = 0; i < 60 && seen < 3; i++) {
          seen = await chapters();
          if (seen < 3) {
            await tab.waitForTimeout(500);
          }
        }
        assert.equal(seen, 3, "the new turn, live, with no reload");

        // The player's Share is the page's one: just "Share", since the
        // owner is on the site already, and the page has no Share
        // button of its own. It opens the page's sheet beside it.
        await playerShare(tab).waitFor({ timeout: 30_000 });
        assert.equal(
          await inner
            .locator('.transport button[aria-label^="Share on"]')
            .count(),
          0,
        );
        assert.equal(
          await tab.getByRole("button", { name: /Share/ }).count(),
          0,
        );
        const sheet = tab.getByRole("dialog", { name: "Share" });
        await openStoryShare(tab, sheet);
        // The owner's sheet whole: its link, and every row in it.
        await sheet.getByRole("region", { name: "Link" }).waitFor();
        for (const row of [/^Embed/, /^Download/, /^Publish to the gallery/]) {
          await sheet.getByRole("button", { name: row }).waitFor();
        }
        const button = await playerShare(tab).boundingBox();
        const opened = await sheet.boundingBox();
        assert.ok(button !== null && opened !== null);
        assert.ok(
          Math.abs(opened.x + opened.width - (button.x + button.width)) <= 2,
          `the sheet lines up with the player's Share: ${JSON.stringify({ button, opened })}`,
        );
        // A press anywhere else in the player closes it too: the first
        // press after it opened, whichever way the focus went first.
        await inner.locator('.transport button[aria-label="Chapters"]').click();
        await sheet.waitFor({ state: "hidden", timeout: 5000 });
        await tab.keyboard.press("Escape");
        await openStoryShare(tab, sheet);
        // Pressed again, it closes, as a button's popover does.
        await playerShare(tab).click();
        await sheet.waitFor({ state: "hidden" });
        // A Share whose press began before a press in the player closed
        // the sheet, or within the 100 ms two clocks may differ by, is
        // that same press (share-asked.ts); a person's next press comes
        // later.
        await tab.waitForTimeout(200);
        // In fullscreen, the player leaves it for the sheet to show.
        // The page's focus, fullscreen and share events are kept, to say
        // what happened if the sheet doesn't show.
        await tab.evaluate(() => {
          const log: string[] = [];
          (window as unknown as { focusLog: string[] }).focusLog = log;
          const t0 = performance.now();
          for (const kind of [
            "focus",
            "blur",
            "fullscreenchange",
            "vizmode:share",
          ]) {
            window.addEventListener(kind, () =>
              log.push(
                `${(performance.now() - t0).toFixed(0)} ms ${kind}, focus on ${document.activeElement?.tagName ?? "nothing"}, ${document.querySelector('[role="dialog"]') === null ? "no sheet" : "a sheet"}`,
              ),
            );
          }
          document.addEventListener("fullscreenchange", () =>
            log.push(
              `${(performance.now() - t0).toFixed(0)} ms document fullscreenchange, ${document.fullscreenElement === null ? "out" : "in"}`,
            ),
          );
        });
        // From the keyboard, as above: going fullscreen moves the frame,
        // and Chromium drops a pointer's press on a frame just moved.
        await press(
          inner.locator('.transport button[aria-label="Fullscreen"]'),
        );
        await tab.waitForFunction(() => document.fullscreenElement !== null);
        await press(playerShare(tab));
        await sheet.waitFor().catch(async (err: unknown) => {
          const log = await tab.evaluate(
            () => (window as unknown as { focusLog: string[] }).focusLog,
          );
          throw new Error(
            `${String(err)}\nthe page, from before fullscreen:\n${log.join("\n")}\nthe player: ${await playerSays()}`,
          );
        });
        assert.equal(
          await tab.evaluate(() => document.fullscreenElement === null),
          true,
        );
        await tab.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        await context.close();
      } finally {
        await watching.close();
      }
      // Everyone else still sees what review approved.
      assert.deepEqual(await reviewed(), approved);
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
      const chrome = await launchChromium();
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
        // The player's Share, the page's one, opens the page's sheet.
        await playerShare(tab).waitFor({ timeout: 30_000 });
        assert.equal(
          await tab.getByRole("button", { name: /Share/ }).count(),
          0,
        );
        const sheet = tab.getByRole("dialog", { name: "Share" });
        await openStoryShare(tab, sheet);
        // None of the owner's controls: no publishing, no stopping a link.
        assert.equal(
          await sheet.getByText("Publish to the gallery").count(),
          0,
        );
        assert.equal(await sheet.getByText("Stop sharing").count(), 0);
        await sheet.getByRole("button", { name: "Copy link" }).click();
        await sheet.getByText("Copied").waitFor();
        assert.equal(
          await tab.evaluate(() => navigator.clipboard.readText()),
          link,
        );
        // One level in: the embed code, for the story's embed page.
        await sheet.getByRole("button", { name: "Embed" }).click();
        await tab.getByRole("button", { name: "Copy code" }).click();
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

    void test("on an iPhone, with no fullscreen of an element, the player's Fullscreen fills the window, and leaving puts the page back", async () => {
      assert.ok(published !== undefined, "the first test publishes a story");
      const { page } = published;
      const webkit = await launchWebkit();
      try {
        const context = await webkit.newContext({
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 3,
          isMobile: true,
          hasTouch: true,
        });
        // iPhone Safari has fullscreen only for a <video>. Playwright's
        // WebKit may say a page has it, so the test takes it away, as
        // the iPhone does; in the player's sandboxed frame, where no
        // init script runs, mobile WebKit has no fullscreen API at all.
        // The test checks both below.
        await context.addInitScript(() =>
          Object.defineProperty(Document.prototype, "fullscreenEnabled", {
            configurable: true,
            get: () => false,
          }),
        );
        const tab = await context.newPage();
        const shoot = async (name: string) => {
          if (shots !== undefined) {
            fs.mkdirSync(shots, { recursive: true });
            await tab.screenshot({ path: path.join(shots, `${name}.png`) });
          }
        };
        await tab.goto(`${SITE}/story/${page}`);
        await tab.locator(".player.loaded").waitFor({ timeout: 30_000 });
        const inner = tab.frames().find((f) => f.url().includes(player!.path));
        assert.ok(inner !== undefined, "the player");
        await inner.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
        for (const frame of [tab.mainFrame(), inner]) {
          assert.notEqual(
            await frame.evaluate(() => document.fullscreenEnabled),
            true,
            `no fullscreen of an element in ${frame.url()}`,
          );
        }

        // The page scrolled a little, the player still in view.
        const scrolled = await tab.evaluate(() => {
          scrollTo(0, 60);
          return {
            y: scrollY,
            room: document.documentElement.scrollHeight - innerHeight,
          };
        });
        assert.ok(scrolled.room > 60, `the page scrolls: ${scrolled.room}`);
        assert.equal(scrolled.y, 60);
        await shoot("portrait-out");

        // The button shows, and fills the window.
        const button = (label: string) =>
          inner.locator(`.transport button[aria-label="${label}"]`);
        await button("Fullscreen").waitFor({ timeout: 10_000 });
        await button("Fullscreen").tap();
        await button("Exit fullscreen").waitFor();
        /** A device's safe area, in CSS pixels from each edge. */
        type Insets = {
          top: number;
          right: number;
          bottom: number;
          left: number;
        };
        const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
        // Playwright's WebKit has no notch: every env(safe-area-inset-*)
        // is 0. The page reads them through --fill-safe-*, which the test
        // sets to an iPhone's, and measures them again as the screen
        // turns (a resize), as it does on the phone.
        const simulate = (insets: Insets) =>
          tab.evaluate((i) => {
            document.getElementById("simulated-safe-area")?.remove();
            const style = document.createElement("style");
            style.id = "simulated-safe-area";
            style.textContent = `:root[data-filling] { ${Object.entries(i)
              .map(([side, px]) => `--fill-safe-${side}: ${px}px !important;`)
              .join(" ")} }`;
            document.head.append(style);
            dispatchEvent(new Event("resize"));
          }, insets);
        const fills = async (
          width: number,
          height: number,
          insets: Insets = NONE,
        ) => {
          const filled = await tab.evaluate(() => {
            const box = document
              .querySelector(".player[data-filling] iframe")
              ?.getBoundingClientRect();
            const header = document.querySelector("header");
            const still = (el: Element) => {
              const style = getComputedStyle(el);
              return `${style.overflow} ${style.overscrollBehavior}`;
            };
            return {
              box:
                box === undefined
                  ? null
                  : [box.left, box.top, box.width, box.height],
              cover: /viewport-fit=cover/.test(
                document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
                  ?.content ?? "",
              ),
              header:
                header === null ? null : getComputedStyle(header).visibility,
              still: [still(document.documentElement), still(document.body)],
              y: scrollY,
            };
          });
          // The frame covers the whole screen, edge to edge.
          assert.deepEqual(
            filled.box,
            [0, 0, width, height],
            "the frame fills the screen",
          );
          assert.equal(filled.cover, true, "viewport-fit=cover while filled");
          assert.equal(filled.header, "hidden", "the header is hidden");
          // Mobile WebKit in Playwright takes no swipe or wheel, so the
          // test reads that neither the page nor its body scrolls.
          assert.deepEqual(
            filled.still,
            ["hidden none", "hidden none"],
            "the page holds still",
          );
          // Inside, as a native player: the bar runs to the bottom and
          // both sides, its controls clear of the insets; the scene 16:9,
          // as large as fits, centered in the room clear of all four.
          // Polled, while the player hears the insets and lays out again.
          const look = () =>
            inner.evaluate((i) => {
              const rect = (selector: string) => {
                const r = document
                  .querySelector(selector)
                  ?.getBoundingClientRect();
                return r === undefined
                  ? null
                  : { l: r.left, t: r.top, r: r.right, b: r.bottom };
              };
              const bar = rect(".bar");
              const controls = rect(".transport");
              const stage = rect("svg.stage");
              const root = document.documentElement;
              const said = ["top", "right", "bottom", "left"].map((side) =>
                getComputedStyle(root)
                  .getPropertyValue(`--vm-safe-${side}`)
                  .trim(),
              );
              if (bar === null || controls === null || stage === null) {
                return { ok: false, why: "missing", said };
              }
              const w = innerWidth;
              const h = innerHeight;
              const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
              const roomW = w - i.left - i.right;
              const roomH = bar.t - i.top;
              const sw = stage.r - stage.l;
              const sh = stage.b - stage.t;
              const checks = {
                filled: root.hasAttribute("data-filled"),
                said:
                  said.join(" ") ===
                  [i.top, i.right, i.bottom, i.left]
                    .map((n) => `${n}px`)
                    .join(" "),
                barToEdges: near(bar.l, 0) && near(bar.r, w) && near(bar.b, h),
                controlsClear:
                  controls.l >= i.left - 0.5 &&
                  controls.r <= w - i.right + 0.5 &&
                  controls.b <= h - i.bottom + 0.5,
                sceneClear:
                  stage.l >= i.left - 0.5 &&
                  stage.t >= i.top - 0.5 &&
                  stage.r <= w - i.right + 0.5 &&
                  stage.b <= bar.t + 0.5,
                sixteenNine: Math.abs(sw / sh - 16 / 9) < 0.02,
                asLargeAsFits: near(sw, Math.min(roomW, (roomH * 16) / 9)),
                centered:
                  near((stage.l + stage.r) / 2, i.left + roomW / 2) &&
                  near((stage.t + stage.b) / 2, i.top + roomH / 2),
              };
              return {
                ok: Object.values(checks).every(Boolean),
                checks,
                said,
                bar,
                controls,
                stage,
                w,
                h,
              };
            }, insets);
          let seen = await look();
          for (let n = 0; n < 50 && !seen.ok; n++) {
            await tab.waitForTimeout(100);
            seen = await look();
          }
          assert.ok(
            seen.ok,
            `the player inside, with ${JSON.stringify(insets)}: ${JSON.stringify(seen)}`,
          );
          return filled.y;
        };
        // The page beneath is laid out as it was: still scrolled there.
        assert.equal(await fills(390, 844), 60);
        await shoot("portrait-in");
        // An iPhone held upright: the notch's 59 above, the home bar's 34.
        const portrait = { top: 59, right: 0, bottom: 34, left: 0 };
        await simulate(portrait);
        await fills(390, 844, portrait);
        await shoot("portrait-safe");

        // Turned on its side, the story as large as the screen allows,
        // clear of the notch's side, the far corners and the home bar.
        await simulate(NONE);
        await tab.setViewportSize({ width: 844, height: 390 });
        await fills(844, 390);
        await shoot("landscape-in");
        const landscape = { top: 0, right: 59, bottom: 21, left: 59 };
        await simulate(landscape);
        await fills(844, 390, landscape);
        await shoot("landscape-safe");
        await tab.evaluate(() =>
          document.getElementById("simulated-safe-area")?.remove(),
        );

        // Leaving puts the page back as it was, scrolled where it was.
        await button("Exit fullscreen").tap();
        await button("Fullscreen").waitFor();
        const back = await tab.evaluate(() => ({
          filling: document.querySelector("[data-filling]") !== null,
          header: getComputedStyle(document.querySelector("header")!)
            .visibility,
          y: scrollY,
          viewport: document.querySelector<HTMLMetaElement>(
            'meta[name="viewport"]',
          )?.content,
        }));
        assert.deepEqual(back, {
          filling: false,
          header: "visible",
          y: 60,
          viewport: "width=device-width, initial-scale=1",
        });
        // And the player holds no insets of its own any more.
        assert.deepEqual(
          await inner.evaluate(() => [
            document.documentElement.hasAttribute("data-filled"),
            document.documentElement.style.getPropertyValue("--vm-safe-bottom"),
          ]),
          [false, ""],
        );
        await shoot("landscape-out");

        // Escape leaves it too, as it leaves the browser's own, the page
        // scrolled where it was, with the button in view.
        await button("Fullscreen").scrollIntoViewIfNeeded();
        const y = await tab.evaluate(() => scrollY);
        await button("Fullscreen").tap();
        await button("Exit fullscreen").waitFor();
        await tab.keyboard.press("Escape");
        await button("Fullscreen").waitFor();
        assert.equal(await tab.evaluate(() => scrollY), y);

        // An embed on another site's page has no window of its own to
        // fill: no Fullscreen, where the browser grants none.
        await tab.goto(`${SITE}/embed/${page}`);
        await tab.locator(".playing").waitFor({ timeout: 30_000 });
        const embedded = tab
          .frames()
          .find((f) => f.url().includes(player!.path));
        assert.ok(embedded !== undefined, "the embed's player");
        await embedded
          .locator(".transport button")
          .first()
          .waitFor({ timeout: 15_000 });
        // The bar drawn whole, its buttons with it.
        await settled(tab);
        assert.equal(
          await embedded
            .locator('.transport button[aria-label="Fullscreen"]')
            .count(),
          0,
        );
        await context.close();
      } finally {
        await webkit.close();
      }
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
          `/story/${page}/story.json`,
          `/story/${page}/poster.png`,
          `/story/${page}/export`,
          `/story/${id}`,
          `/shared/${page}/story.json`,
          `/shared/${page}/poster.png`,
          `/shared/${page}/fork.json`,
          `/embed/${page}`,
          `/gallery/${page}`,
          `/gallery/${id}`,
          `/shared/${page}/assets/audio/0123456789abcdef`,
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
