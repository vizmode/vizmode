/**
 * The site's edge cache for revision addresses, in workerd, through the
 * site as `pnpm build` built it, with no purge token (VIZMODE_EDGE_CACHE
 * off, as production runs until its owner adds one):
 *
 * - a published story's revision parts are kept at the edge, and the
 *   next request, signed in or not, is answered from it
 *   (`x-vizmode-cache: hit`) before the story service is asked;
 * - the gallery's cards and the story's page name the revision's
 *   poster, and the older gallery address redirects there;
 * - a story shared by link alone is private, so its revision is never
 *   kept, and unsharing stops it at once;
 * - unpublishing stops at once every part the edge never kept, and a
 *   part it kept answers at most UNPURGED_SECONDS more.
 *
 * Needs `pnpm build` (the viewer, this package's isolates and the site).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { StoryContent } from "@vizmode/core/story";
import type { MyStory, Outcome, StoryView } from "@vizmode/site/contract";
import { LIGHT_REVISION } from "@vizmode/site/poster";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  afterPrepared,
  call,
  person,
  stack,
  viewPage,
  webBuilt,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";

/** What edge-cache.ts says on a response the edge answered, or kept. */
const CACHE_STATUS = "x-vizmode-cache";
const SESSION = "__Host-vizmode-session=a-visitor-signed-in";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Dots kept at the edge",
      description: "A test of the edge cache.",
      category: "math",
    },
    script: [
      { say: "A dot in the middle of the frame." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Another dot to its right." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "the edge cache of revision addresses",
  { skip: !webBuilt && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    const web = (path: string, cookie?: string) =>
      s.web!(path, cookie === undefined ? {} : { headers: { cookie } });
    /**
     * Asks for `path` until the edge answers it: the edge's copy is
     * written after the first answer, as waitUntil lets it.
     */
    const untilHit = async (path: string, cookie?: string) => {
      for (let i = 0; i < 50; i++) {
        const r = await web(path, cookie);
        await r.arrayBuffer();
        if (r.headers.get(CACHE_STATUS) === "hit") {
          return r;
        }
        await new Promise((done) => setTimeout(done, 50));
      }
      assert.fail(`${path} was never answered by the edge`);
    };
    const made = async (steps: readonly Record<string, unknown>[]) => {
      const id = await replay(ada.client, steps);
      await narrated(ada.browser, id);
      return id;
    };

    let pub: { id: string; page: string; gid: string; revision: string };

    before(async () => {
      const recorded = await recordNarration(STEPS);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
        },
        web: { VIZMODE_EDGE_CACHE: "off" },
      });
      await seed(s, recorded);
      const p = await person(s, "ada.edge@example.com", true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      ada = { ...p, id: token.split(".")[0]! };

      // A story of Ada's, published: review approves it.
      const id = await made(STEPS);
      ok(await stories("publish", ada.id, id, LICENSED));
      const review = async (...argv: string[]) => {
        let out = "";
        let err = "";
        const code = await runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (err += t),
        });
        return { code, out, err };
      };
      const listed = await review("list", "--json");
      const gid = (JSON.parse(listed.out) as SubmissionPage).submissions.find(
        (x) => x.storyId === id,
      )!.galleryId;
      const approved = await review("approve", gid, "--yes");
      assert.equal(approved.code, 0, approved.err);
      const page = (await stories<MyStory>("myStory", ada.id, id)).page;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "published" && view.revision !== null);
      pub = { id, page, gid, revision: view.revision };
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("a published revision's parts are kept at the edge and answered from it, signed in or not", async () => {
      const at = `/story/${pub.page}/r/${pub.revision}`;
      const content = (await (
        await web(`${at}/story.json`)
      ).json()) as StoryContent;
      const key = content.beats[0]!.lines[0]!.audio!;
      for (const part of [
        "poster.png",
        "card.png",
        "story.json",
        `assets/${key}`,
      ]) {
        const path = `${at}/${part}`;
        const kept = await untilHit(path);
        assert.equal(kept.status, 200, part);
        assert.match(
          kept.headers.get("cache-control") ?? "",
          /^public, max-age=31536000, immutable\b/,
          part,
        );
        assert.equal(kept.headers.get("cache-tag"), null, part);
        assert.equal(kept.headers.get("x-vizmode-edge"), null, part);
        // No cookie changes a revision's part: a visitor signed in is
        // answered from the same copy.
        const signedIn = await web(path, SESSION);
        assert.equal(signedIn.headers.get(CACHE_STATUS), "hit", part);
        assert.equal(signedIn.status, 200, part);
      }
    });

    void test("the gallery's cards and the story's page name the revision's poster, and the older address redirects there", async () => {
      const poster = `/story/${pub.page}/r/${pub.revision}/poster.png`;
      const light = `/story/${pub.page}/r/${pub.revision}/poster-light.png?${LIGHT_REVISION}`;
      const gallery = await (await web("/gallery")).text();
      assert.ok(gallery.includes(poster), "the card's poster");
      assert.ok(gallery.includes(light), "the card's light poster");
      assert.ok(
        !gallery.includes(`/gallery/${pub.gid}/poster`),
        "never the gallery id's address",
      );
      const page = await (await web(`/story/${pub.page}`)).text();
      assert.ok(page.includes(poster), "the page's poster");
      for (const [part, to] of [
        ["poster.png", poster],
        ["poster-light.png", light],
      ] as const) {
        const moved = await web(`/gallery/${pub.gid}/${part}`);
        assert.equal(moved.status, 302, part);
        assert.equal(moved.headers.get("location"), to, part);
        assert.match(
          moved.headers.get("cache-control") ?? "",
          /^public, max-age=60\b/,
          part,
        );
      }
      const none = await web("/gallery/no-such-story/poster.png");
      assert.equal(none.status, 404);
    });

    void test("a story shared by link alone is never kept at the edge, and unsharing stops its revision at once", async () => {
      const id = await made(STEPS.slice(0, 1));
      const page = ok(await stories("share", ada.id, id)).share!.shareId;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "shared" && view.revision !== null);
      const path = `/story/${page}/r/${view.revision}/poster.png`;
      for (let i = 0; i < 3; i++) {
        const r = await web(path);
        await r.arrayBuffer();
        assert.equal(r.status, 200);
        assert.equal(r.headers.get(CACHE_STATUS), "miss", `ask ${i + 1}`);
        assert.match(
          r.headers.get("cache-control") ?? "",
          /^private, max-age=31536000, immutable\b/,
        );
        await new Promise((done) => setTimeout(done, 50));
      }
      ok(await stories("unshare", ada.id, id));
      const gone = await web(path);
      assert.equal(gone.status, 404);
      assert.notEqual(gone.headers.get(CACHE_STATUS), "hit");
    });

    void test("unpublishing stops at once each part the edge never kept, and one it kept answers no longer than UNPURGED_SECONDS", async () => {
      const at = `/story/${pub.page}/r/${pub.revision}`;
      await untilHit(`${at}/poster.png`);
      ok(await stories("unpublish", ada.id, pub.id));
      // Never asked for, so never kept: the story service says it is gone.
      const fork = await web(`${at}/fork.json`);
      assert.equal(fork.status, 404);
      assert.notEqual(fork.headers.get(CACHE_STATUS), "hit");
      const moved = await web(`/gallery/${pub.gid}/poster.png`);
      assert.equal(moved.status, 404);
      // Kept: answered from the edge until its copy lapses, which the
      // edge's own Cache-Control bounds (edge-cache.test.ts, in the site).
      const kept = await web(`${at}/poster.png`);
      assert.equal(kept.headers.get(CACHE_STATUS), "hit");
    });
  },
);
