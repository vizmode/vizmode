/**
 * Deleting a story through the whole local stack: vizmode-mcp,
 * vizmode-auth and the site as `pnpm build` built it, its pages served
 * from its own Worker with the real story service over the real
 * bindings. A person commits a voiced story through MCP, shares it,
 * publishes it and has it approved; someone else copies it; Chrome
 * plays it embedded on another site. Then its owner deletes it, as the
 * site's Delete calls the service, and every page, player, embed,
 * oEmbed, gallery listing and search that showed it finds nothing; the
 * copy still plays; the owner's conversation is told; and R2 holds
 * nothing that was the story's alone.
 *
 * The site's own Delete control is the story page's; until it lands,
 * this calls the service as that page will, through a stand-in for
 * the site bound to it as the site is (test/fixtures/site.ts).
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, suite, test } from "node:test";
import type { Deletion, MyStory, Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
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
  call,
  mcpConfig,
  person,
  refused,
  sessionOf,
  siteFixture,
  viewPage,
} from "../test/stack.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);

const TOKEN = "review-token-for-the-deletion-e2e-0123456789";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A story to delete",
      description: "A story shared, published, copied and deleted.",
      category: "math",
    },
    script: [
      { say: "A dot waits here, about to be deleted." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "A last dot only the original ever had." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

/** The bucket as the harness hands it to Node. */
interface Bucket {
  list(options: { cursor?: string }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
}

/** The site's Worker behind a real port, for Chrome. */
async function sitePort(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

void suite(
  "deleting a story through the site's service",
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
            // The service as the site's Delete will call it.
            config: {
              name: "site-service",
              main: siteFixture.pathname,
              compatibility_date: "2026-11-20",
              services: [
                {
                  binding: "STORIES",
                  service: "vizmode-mcp",
                  entrypoint: "SiteRpc",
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
      const service = harness.getWorker("site-service");
      const fetch: Fetch = (input, init) => {
        const u = new URL(input);
        const w =
          u.origin === AUTH
            ? auth
            : u.origin === MCP
              ? mcp
              : u.origin === SITE
                ? site
                : u.origin === "http://service"
                  ? service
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
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method: req.method ?? "GET",
          });
          const headers: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            headers[k] = v;
          });
          const body = Buffer.from(await r.arrayBuffer());
          res.writeHead(r.status, headers);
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

    void test("deleted: every page, embed and search of it finds nothing, its copy plays on, and nothing of it is left", async () => {
      let out = "";
      const review = (...argv: string[]) =>
        runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
        });
      // Every story here is made after the registry: sealed, so the
      // narration seeded before it is deletable once no story holds it.
      assert.equal(
        await review("assets", "seal", "--no-backfill", "--yes"),
        0,
        out,
      );

      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const browser: Browser = ada.browser;
      const personId = (
        browser.cookie(MCP, "__Host-vizmode-viewer") ?? ""
      ).split(".")[0]!;
      const act = async (fields: Record<string, string>): Promise<MyStory> => {
        const r = await browser.request(`${SITE}/mine/${id}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams(fields).toString(),
        });
        assert.equal(r.status, 200, `${fields["action"]}: ${r.status}`);
        const o = (await r.json()) as Outcome;
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      const shareId = (await act({ action: "share" })).share!.shareId;
      await act({ action: "publish", license: "by", credit: "Ada" });
      out = "";
      assert.equal(await review("list"), 0, out);
      const gid =
        /^([\w-]{12}) {2}in-review {2}math {2}CC BY 4\.0 by Ada {2}"A story to delete"/m.exec(
          out,
        )?.[1];
      assert.ok(gid !== undefined, out);
      assert.equal(await review("approve", gid, "--yes"), 0, out);

      // Eve copies it, then Ada adds a line only hers will ever say.
      const eve = await person(s, "eve@example.com", true, "claude-ai");
      const forked = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
      });
      assert.equal(forked.isError, false, forked.text);
      const copy = sessionOf(forked.text);
      await viewPage(eve.browser, `/s/${copy}`);
      const copied = await narrated(eve.browser, copy);
      await replay(ada.client, [{ ...STEPS[1], session: id }]);
      const state = await narrated(browser, id);
      const audio = state.beats.flatMap((b) => b.lines.map((l) => l.audio!));
      const theirs = copied.beats.flatMap((b) => b.lines.map((l) => l.audio!));
      const only = audio.filter((a) => !theirs.includes(a));
      assert.equal(only.length, 1);

      // Every way in, as a stranger and as Ada, before.
      const stranger = new Browser(s.fetch);
      const oembed = `/oembed?url=${encodeURIComponent(`${SITE}/story/${shareId}`)}`;
      // Its page, by its link's id, and what it is made of.
      const page = [
        `/story/${shareId}`,
        `/story/${shareId}/story.json`,
        `/story/${shareId}/poster.png`,
        `/story/${shareId}/export`,
      ];
      const ways = [
        ...page,
        `/shared/${shareId}/story.json`,
        `/shared/${shareId}/poster.png`,
        `/shared/${shareId}/fork.json`,
        `/embed/${shareId}`,
        oembed,
        `/gallery/${gid}/fork.json`,
      ];
      for (const path of ways) {
        const r = await stranger.request(`${SITE}${path}`);
        assert.equal(r.status, 200, path);
        await r.arrayBuffer();
      }
      // The older addresses lead to its page.
      const older = [`/shared/${shareId}`, `/gallery/${gid}`];
      for (const path of older) {
        const r = await stranger.request(`${SITE}${path}`);
        assert.equal(r.status, 301, path);
        assert.equal(r.headers.get("location"), `/story/${shareId}`, path);
        await r.arrayBuffer();
      }
      // The older poster address leads to its revision's, kept for good.
      const moved = await stranger.request(`${SITE}/gallery/${gid}/poster.png`);
      assert.equal(moved.status, 302);
      assert.match(
        moved.headers.get("location") ?? "",
        new RegExp(`^/story/${shareId}/r/[\\w-]+/poster\\.png$`),
      );
      await moved.arrayBuffer();
      const search = async () =>
        (
          (await (
            await stranger.request(`${SITE}/gallery.json?q=deleted`)
          ).json()) as { total: number }
        ).total;
      assert.equal(await search(), 1);
      assert.match(
        await (await stranger.request(`${SITE}/gallery?category=math`)).text(),
        /A story to delete/,
      );
      assert.match(
        await (await browser.request(`${SITE}/mine`)).text(),
        /A story to delete/,
      );

      // Chrome, on another site's page, plays the embed.
      const card = (await (
        await stranger.request(`${SITE}${oembed}`)
      ).json()) as {
        html: string;
      };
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
        await frame.locator("main.embed.playing").waitFor({ timeout: 30000 });

        // Ada deletes it, as the site's Delete does.
        const r = await s.fetch("http://service/stories/deleteStory", {
          method: "POST",
          body: JSON.stringify([personId, id]),
        });
        assert.equal(r.status, 200);
        assert.deepEqual((await r.json()) as Deletion, { ok: true });

        // Every way in finds nothing, the embed included; the older
        // share link leads to a page that finds nothing.
        for (const path of [
          ...ways,
          `/gallery/${gid}`,
          `/gallery/${gid}/poster.png`,
        ]) {
          const gone = await stranger.request(`${SITE}${path}`);
          assert.equal(gone.status, 404, path);
          await gone.arrayBuffer();
        }
        const older = await stranger.request(`${SITE}/shared/${shareId}`);
        assert.equal(older.status, 301);
        await older.arrayBuffer();
        await tab.reload();
        await tab
          .frameLocator(`iframe[src="${SITE}/embed/${shareId}"]`)
          .getByText("This story isn't shared anymore.")
          .waitFor();
      } finally {
        await chrome.close();
      }
      assert.equal(await search(), 0);
      assert.doesNotMatch(
        await (await stranger.request(`${SITE}/gallery?category=math`)).text(),
        /A story to delete/,
      );
      assert.doesNotMatch(
        await (await browser.request(`${SITE}/mine`)).text(),
        /A story to delete/,
      );
      // Its page is gone for its owner too, by every address.
      for (const path of [
        ...page,
        `/mine/${id}`,
        `/mine/${id}/poster.png`,
        `/s/${id}`,
      ]) {
        const gone = await browser.request(`${SITE}${path}`);
        assert.equal(gone.status, 404, path);
        await gone.arrayBuffer();
      }

      // Eve's copy plays on, whole, from its own page.
      const play = await eve.browser.request(`${MCP}/api/sessions/${copy}`);
      assert.equal(play.status, 200);
      assert.match(await play.text(), /A story to delete/);
      for (const key of theirs) {
        const asset = await eve.browser.request(
          `${MCP}/api/sessions/${copy}/assets/${key}`,
        );
        assert.equal(asset.status, 200, key);
        await asset.arrayBuffer();
      }

      // Ada's conversation, naming it, is told.
      const told = await call(ada.client, "scene_get", { session: id });
      assert.equal(told.isError, true);
      assert.match(
        told.text,
        new RegExp(
          `^session: the story ${id} was deleted by its owner on vizmode\\.ai`,
        ),
      );

      // R2 holds nothing that was the story's alone.
      const env = await harness
        .getWorker<{ media: Bucket }>("vizmode-mcp")
        .getEnv();
      const keys: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await env.media.list(
          cursor === undefined ? {} : { cursor },
        );
        keys.push(...page.objects.map((o) => o.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor !== undefined);
      const left = keys.filter(
        (k) =>
          k === `exports/${id}.html` ||
          k === `posters/${id}.png` ||
          k.startsWith(`publications/${id}/`) ||
          only.some((a) => k === `assets/${a}` || k === `assets/${a}.json`),
      );
      assert.deepEqual(left, []);
      for (const key of theirs) {
        assert.ok(keys.includes(`assets/${key}`), `kept for the copy: ${key}`);
      }

      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(harness), []);
    });
  },
);
