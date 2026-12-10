/**
 * The posters kept under a revision, in workerd, through the site as
 * `pnpm build` built it, with no purge token (VIZMODE_EDGE_CACHE off,
 * as production runs):
 *
 * - a revision kept with no light poster answers for it with its dark
 *   one, marked as standing in, asked again each time, and never kept
 *   at the edge, for a published story and a shared one alike;
 * - the maintainer's backfill (`review posters backfill`) draws the
 *   light poster from the revision's own content and keeps it, after
 *   which it is light, kept for good and at the edge; a revision with
 *   both is left alone;
 * - the freeze draws a poster its story lacks rather than keeping the
 *   revision without it.
 *
 * Needs `pnpm build` (the viewer, this package's isolates and the site).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MyStory, Outcome, StoryView } from "@vizmode/site/contract";
import { decodePng, pixelDiff } from "../scripts/png.ts";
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
  sessionOf,
  stack,
  viewPage,
  webBuilt,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";
const CACHE_STATUS = "x-vizmode-cache";
const SUBSTITUTED = "x-vizmode-poster-substituted";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Dots drawn light",
      description: "A test of posters kept under a revision.",
      category: "math",
    },
    script: [
      { say: "A dot in the middle of the frame." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

/** A PNG's mean channel value, 0 to 255, alpha left out. */
function brightness(png: Uint8Array): number {
  const { data } = decodePng(png);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += data[i]! + data[i + 1]! + data[i + 2]!;
  }
  return sum / ((data.length / 4) * 3);
}

void suite(
  "posters kept under a revision",
  { skip: !webBuilt && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let media: R2Bucket;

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
    const web = (path: string) => s.web!(path);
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
    const bytesOf = async (path: string) => {
      const r = await web(path);
      assert.equal(r.status, 200, path);
      return { r, png: new Uint8Array(await r.arrayBuffer()) };
    };
    const made = async () => {
      const id = await replay(ada.client, STEPS);
      await narrated(ada.browser, id);
      return id;
    };
    /** Publishes the story, review approving it: its page and revision. */
    const published = async (id: string) => {
      ok(await stories("publish", ada.id, id, LICENSED));
      const listed = await review("list", "--json");
      const gid = (JSON.parse(listed.out) as SubmissionPage).submissions.find(
        (x) => x.storyId === id,
      )!.galleryId;
      const approved = await review("approve", gid, "--yes");
      assert.equal(approved.code, 0, approved.err);
      const page = (await stories<MyStory>("myStory", ada.id, id)).page;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "published" && view.revision !== null);
      return { page, revision: view.revision };
    };
    /** Asks three times, a moment apart, as a visitor's pages would. */
    const thrice = async (path: string) => {
      const answers: Response[] = [];
      for (let i = 0; i < 3; i++) {
        const r = await web(path);
        await r.arrayBuffer();
        answers.push(r);
        await new Promise((done) => setTimeout(done, 50));
      }
      return answers;
    };
    /** Asks until the edge answers, as its copy is written after the first. */
    const untilHit = async (path: string) => {
      for (let i = 0; i < 50; i++) {
        const r = await web(path);
        await r.arrayBuffer();
        if (r.headers.get(CACHE_STATUS) === "hit") {
          return r;
        }
        await new Promise((done) => setTimeout(done, 50));
      }
      assert.fail(`${path} was never answered by the edge`);
    };
    /** Waits until the story's own poster, dark and light, is drawn. */
    const drawn = async (id: string) => {
      for (let i = 0; i < 200; i++) {
        if (
          (await media.head(`posters/${id}.png`)) !== null &&
          (await media.head(`posters/${id}-light.png`)) !== null
        ) {
          return;
        }
        await new Promise((done) => setTimeout(done, 50));
      }
      assert.fail(`${id}'s poster was never drawn`);
    };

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
      media = (
        await s.server.getWorker<{ media: R2Bucket }>("vizmode-mcp").getEnv()
      ).media;
      const p = await person(s, "ada.posters@example.com", true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      ada = { ...p, id: token.split(".")[0]! };
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("a revision kept with no light poster stands its dark one in, marked, never kept for good; the backfill draws the light one", async () => {
      const id = await made();
      const pub = await published(id);
      const at = `/story/${pub.page}/r/${pub.revision}`;
      const lightKey = `publications/${id}/${pub.revision}.light.png`;
      const darkKey = `publications/${id}/${pub.revision}.png`;
      const frozen = new Uint8Array(
        await (await media.get(lightKey))!.arrayBuffer(),
      );
      // As a revision kept before posters were drawn light.
      await media.delete(lightKey);
      const dark = await bytesOf(`${at}/poster.png`);
      for (const r of await thrice(`${at}/poster-light.png`)) {
        assert.equal(r.status, 200);
        assert.equal(r.headers.get(SUBSTITUTED), "dark");
        assert.match(r.headers.get("cache-control") ?? "", /^no-cache\b/);
        assert.notEqual(r.headers.get(CACHE_STATUS), "hit");
      }
      const standing = await bytesOf(`${at}/poster-light.png`);
      assert.deepEqual(standing.png, dark.png, "the dark poster stands in");

      // Listed, then a dry run, which draws nothing.
      const listed = await review("posters");
      assert.equal(listed.code, 0, listed.err);
      assert.match(
        listed.out,
        new RegExp(`published ${id} at ${pub.revision}: no light poster`),
      );
      const dry = await review("posters", "backfill", "--dry-run");
      assert.equal(dry.code, 0, dry.err);
      assert.match(dry.out, /would draw light/);
      assert.equal(await media.head(lightKey), null, "a dry run draws nothing");

      const darkBefore = (await media.head(darkKey))!.etag;
      const filled = await review("posters", "backfill", "--yes");
      assert.equal(filled.code, 0, filled.err);
      assert.match(
        filled.out,
        new RegExp(
          `published ${id} at ${pub.revision}: no light poster; drew light`,
        ),
      );
      assert.equal(
        (await media.head(darkKey))!.etag,
        darkBefore,
        "the dark poster is untouched",
      );

      // Light now, kept for good, and at the edge.
      const light = await bytesOf(`${at}/poster-light.png`);
      assert.equal(light.r.headers.get(SUBSTITUTED), null);
      assert.match(
        light.r.headers.get("cache-control") ?? "",
        /^public, max-age=31536000, immutable\b/,
      );
      assert.ok(brightness(light.png) > 200, `light: ${brightness(light.png)}`);
      assert.ok(brightness(dark.png) < 80, `dark: ${brightness(dark.png)}`);
      // The same picture the story's own session drew as it was kept.
      assert.deepEqual(pixelDiff(decodePng(light.png), decodePng(frozen)), {
        pixels: 0,
        max: 0,
      });
      await untilHit(`${at}/poster-light.png`);

      // Run again, it leaves every revision with both alone.
      const again = await review("posters", "backfill", "--yes");
      assert.equal(again.code, 0, again.err);
      assert.ok(!again.out.includes(pub.revision), again.out);
    });

    void test("a shared snapshot kept with no light poster stands its dark one in until the backfill draws it", async () => {
      const id = await made();
      const page = ok(await stories("share", ada.id, id)).share!.shareId;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "shared" && view.revision !== null);
      const at = `/story/${page}/r/${view.revision}`;
      await media.delete(`shared/${id}/${view.revision}.light.png`);
      const dark = await bytesOf(`${at}/poster.png`);
      const standing = await bytesOf(`${at}/poster-light.png`);
      assert.equal(standing.r.headers.get(SUBSTITUTED), "dark");
      assert.match(
        standing.r.headers.get("cache-control") ?? "",
        /^private, no-cache\b/,
      );
      assert.deepEqual(standing.png, dark.png);

      const filled = await review("posters", "backfill", "--yes");
      assert.equal(filled.code, 0, filled.err);
      assert.match(
        filled.out,
        new RegExp(
          `shared ${id} at ${view.revision}: no light poster; drew light`,
        ),
      );
      const light = await bytesOf(`${at}/poster-light.png`);
      assert.equal(light.r.headers.get(SUBSTITUTED), null);
      assert.match(
        light.r.headers.get("cache-control") ?? "",
        /^private, max-age=31536000, immutable\b/,
      );
      assert.ok(brightness(light.png) > 200, `${brightness(light.png)}`);
    });

    void test("the freeze draws a light poster its story lacks, so the revision is never kept without one", async () => {
      const id = await made();
      await drawn(id);
      // The story's light poster gone, as one drawn before there were
      // any: nothing the story does now draws it again.
      await media.delete(`posters/${id}-light.png`);
      const pub = await published(id);
      const kept = await media.get(
        `publications/${id}/${pub.revision}.light.png`,
      );
      assert.ok(kept !== null, "the freeze kept a light poster");
      const png = new Uint8Array(await kept.arrayBuffer());
      assert.ok(brightness(png) > 200, `${brightness(png)}`);
      const r = await web(
        `/story/${pub.page}/r/${pub.revision}/poster-light.png`,
      );
      await r.arrayBuffer();
      assert.equal(r.headers.get(SUBSTITUTED), null);
      assert.ok(
        s.server
          .getLogs()
          .some((l) =>
            JSON.stringify(l).includes(
              `${id} at ${pub.revision}: no light poster to keep; drawn for the submission`,
            ),
          ),
        "the freeze said so",
      );
    });
  },
);
