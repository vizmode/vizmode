/**
 * A story's share card through the whole local stack: vizmode-mcp
 * (its card isolate drawing in workerd, as in production), vizmode-auth
 * and the site as `pnpm build` built it. A person commits a voiced
 * story through MCP and shares it; the page a crawler fetches names the
 * card as its picture, with its size and words, and the card is a PNG
 * of 1200 × 630, drawn once and kept until the story is renamed. A
 * private story's page names nothing of it, and its card is not found;
 * a published story's card is the version review approved.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps the cards it drew.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { metaOf, metaTags, pngSize } from "../../site/test/meta.ts";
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
const shots = process.env["VIZMODE_SHOTS"];

const SITE = "http://localhost:4321";
/** The site's canonical origin, which its tags name (astro.config.ts). */
const CANONICAL = "https://vizmode.ai";
const TOKEN = "review-token-for-the-card-e2e-0123456789abcdef";

const TITLE = "A card for every link";
const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: TITLE,
      description: "A story whose link unfurls as its own card.",
      category: "science",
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

void suite(
  "a story's share card",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;

    before(async () => {
      const recorded = await recordNarration(STEPS);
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
      await seed(s, recorded);
    });

    after(async () => {
      await harness?.close();
    });

    void test("unfurls as its card: shared, renamed, private and published", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS);
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const act = async (fields: Record<string, string>): Promise<MyStory> => {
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
        const o = (await r.json()) as Outcome;
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      // A crawler: no cookie, as X's, Slack's and iMessage's fetchers come.
      const crawler = new Browser(s.fetch);
      const tagsOf = async (page: string) => {
        const r = await crawler.request(`${SITE}/story/${page}`);
        return { status: r.status, tags: metaTags(await r.text()) };
      };
      /** The card the tags name, fetched as the crawler would, and timed. */
      const cardOf = async (page: string, name: string) => {
        const t0 = performance.now();
        const r = await crawler.request(`${SITE}/story/${page}/card.png`);
        const ms = performance.now() - t0;
        assert.equal(r.status, 200, `${name}: ${r.status}`);
        assert.equal(r.headers.get("content-type"), "image/png");
        const bytes = new Uint8Array(await r.arrayBuffer());
        assert.deepEqual(pngSize(bytes), { width: 1200, height: 630 }, name);
        if (shots !== undefined) {
          fs.mkdirSync(shots, { recursive: true });
          fs.writeFileSync(path.join(shots, `card-${name}.png`), bytes);
        }
        console.log(`card ${name}: ${ms.toFixed(0)} ms, ${bytes.length} bytes`);
        return { bytes, etag: r.headers.get("etag") ?? "" };
      };

      // Shared: its page's tags name its card, its size and its words.
      const story = await act({ action: "share" });
      const page = story.page;
      const shared = await tagsOf(page);
      assert.equal(shared.status, 200);
      // The card of the revision the page plays, at its own address.
      const card = new RegExp(
        `^${CANONICAL}/story/${page}/r/[\\w-]+/card\\.png$`,
      );
      assert.match(metaOf(shared.tags, "og:image"), card);
      assert.equal(
        metaOf(shared.tags, "twitter:image"),
        metaOf(shared.tags, "og:image"),
      );
      assert.equal(metaOf(shared.tags, "og:image:width"), "1200");
      assert.equal(metaOf(shared.tags, "og:image:height"), "630");
      assert.equal(metaOf(shared.tags, "og:image:type"), "image/png");
      assert.equal(
        metaOf(shared.tags, "og:image:alt"),
        `${TITLE}: a narrated, animated VizMode story`,
      );
      assert.equal(metaOf(shared.tags, "og:title"), TITLE);
      assert.equal(metaOf(shared.tags, "twitter:title"), TITLE);
      assert.equal(metaOf(shared.tags, "og:type"), "video.other");
      assert.equal(metaOf(shared.tags, "twitter:card"), "summary_large_image");
      assert.equal(metaOf(shared.tags, "og:url"), `${CANONICAL}/story/${page}`);
      // Drawn once, when first asked for: asked again, it is the same
      // card, not drawn anew.
      const first = await cardOf(page, "shared");
      const again = await cardOf(page, "shared-again");
      assert.equal(again.etag, first.etag);
      assert.deepEqual(again.bytes, first.bytes);

      // oEmbed's thumbnail is the card too.
      const oembed = await crawler.request(
        `${SITE}/oembed?format=json&url=${encodeURIComponent(`${SITE}/story/${page}`)}`,
      );
      const answer = (await oembed.json()) as Record<string, unknown>;
      assert.equal(answer["thumbnail_url"], `${SITE}/shared/${page}/card.png`);
      assert.equal(answer["thumbnail_width"], 1200);
      assert.equal(answer["thumbnail_height"], 630);
      const thumb = await crawler.request(`${SITE}/shared/${page}/card.png`);
      assert.deepEqual(pngSize(new Uint8Array(await thumb.arrayBuffer())), {
        width: 1200,
        height: 630,
      });

      // Renamed: drawn again, with the new title, and named so.
      await act({
        action: "rename",
        title: "A card drawn again",
        description: "A story whose link unfurls as its own card.",
      });
      // Visitors see the snapshot the story keeps a moment after it
      // changes (shared-ops.ts), and its card with it.
      const alt = "A card drawn again: a narrated, animated VizMode story";
      let renamedTags = await tagsOf(page);
      for (
        let i = 0;
        i < 200 && metaOf(renamedTags.tags, "og:image:alt") !== alt;
        i++
      ) {
        await new Promise((r) => setTimeout(r, 100));
        renamedTags = await tagsOf(page);
      }
      assert.equal(metaOf(renamedTags.tags, "og:image:alt"), alt);
      assert.notEqual(
        metaOf(renamedTags.tags, "og:image"),
        metaOf(shared.tags, "og:image"),
        "a new revision, at a new address",
      );
      const renamed = await cardOf(page, "renamed");
      assert.notEqual(renamed.etag, first.etag);
      assert.notDeepEqual(renamed.bytes, first.bytes);

      // Private again: the page tells a crawler nothing of the story,
      // and its card is not found.
      await act({ action: "unshare" });
      const hidden = await tagsOf(page);
      assert.equal(hidden.status, 404);
      // Its own address, which the crawler asked for, is all it names.
      for (const tag of hidden.tags) {
        assert.ok(!tag.content.includes("A card drawn again"), tag.key);
        assert.ok(!tag.content.includes("unfurls"), tag.key);
        if (tag.key !== "og:url") {
          assert.ok(!tag.content.includes(page), tag.key);
        }
      }
      assert.equal(metaOf(hidden.tags, "og:title"), "Story not found");
      assert.equal(
        metaOf(hidden.tags, "og:image"),
        `${CANONICAL}/social-card.png`,
      );
      const gone = await crawler.request(`${SITE}/story/${page}/card.png`);
      assert.equal(gone.status, 404);
      await gone.arrayBuffer();

      // Published: the gallery's card, of the version review approved,
      // with its length in the page's tags.
      await act({ action: "publish", license: "by", credit: "Ada" });
      let out = "";
      const review = (...argv: string[]) =>
        runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
        });
      for (let i = 0; i < 200 && !/in-review/.test(out); i++) {
        out = "";
        assert.equal(await review("list"), 0, out);
        await new Promise((r) => setTimeout(r, 50));
      }
      const gid = /^([\w-]{12}) {2}in-review/m.exec(out)?.[1];
      assert.ok(gid !== undefined, out);
      let approved = -1;
      for (let i = 0; i < 200 && approved !== 0; i++) {
        approved = await review("approve", gid, "--yes");
        if (approved !== 0) {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      assert.equal(approved, 0, out);
      const published = await tagsOf(page);
      assert.equal(published.status, 200);
      assert.match(metaOf(published.tags, "og:image"), card);
      assert.match(metaOf(published.tags, "video:duration"), /^\d+$/);
      const gallery = await cardOf(page, "published");
      assert.notEqual(gallery.etag, renamed.etag);
      assert.deepEqual(refused(s.server), []);
    });
  },
);
