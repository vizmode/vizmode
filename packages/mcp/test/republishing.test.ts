/**
 * Publishing a published story again, end to end in workerd: whatever
 * the public sees of it, its content, sources, links and credit, reaches
 * the gallery, its page and every copy of it only once review approves
 * it, while the gallery goes on showing the version approved before;
 * and a deploy, which changes every story's exported page, sends no
 * unchanged story back to review.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { after, before, suite, test } from "node:test";
import type { PublicStory } from "@vizmode/core";
import type { StoryContent } from "@vizmode/core/story";
import type { GalleryStory, MyStory, Outcome } from "@vizmode/site/contract";
import { runReview } from "../scripts/review.ts";
import type { Submission, SubmissionPage } from "../scripts/review.ts";
import {
  narrated,
  recordNarration,
  replay,
  rowsOf,
  seed,
} from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  built,
  call,
  mcpConfig,
  person,
  refused,
  sessionOf,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";
import { tempDirSync, tempPath } from "../../host-local/test/temp.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const ELEMENTS = "https://example.org/elements";
const FORGED = "https://example.com/forged";

/** A story with a source, as first published. */
const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Gears that mesh",
      description: "Two gears, and why their teeth must match.",
      category: "how-things-work",
      sources: {
        euclid: { title: "Elements", by: "Euclid", year: -300, url: ELEMENTS },
      },
    },
    script: [
      { say: "Two gears turn against each other.", cite: "euclid" },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

/** A beat its author adds later, pointing its source somewhere else. */
const RESOURCED: Record<string, unknown> = {
  story: {
    sources: {
      euclid: { title: "Elements", by: "Euclid", year: -300, url: FORGED },
    },
  },
  script: [
    { say: "Their teeth must be cut alike.", cite: "euclid" },
    { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
  ],
};

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "publishing a published story again",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let eve: Person;
    let media: R2Bucket;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const part = (...args: unknown[]) =>
      s.site("/stories/media", { method: "POST", body: JSON.stringify(args) });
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
      assert.equal(code, 0, err);
      return out;
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };
    /** A story of Ada's, voiced, published and approved: its gallery id. */
    const published = async (steps: readonly Record<string, unknown>[]) => {
      const id = await replay(ada.client, steps);
      await narrated(ada.browser, id);
      ok(await stories("publish", ada.id, id, LICENSED));
      const listed = JSON.parse(
        await review("list", "--json"),
      ) as SubmissionPage;
      const gid = listed.submissions.find((x) => x.storyId === id)!.galleryId;
      await review("approve", gid, "--yes");
      return { id, gid };
    };
    /** What everyone but its author is shown of it, by every way of asking. */
    const seen = async (gid: string) => {
      const card = await stories<GalleryStory>("galleryStory", gid);
      const content = (await (
        await part({ gallery: gid }, "story")
      ).json()) as StoryContent;
      const form = (await (
        await part({ gallery: gid }, "fork")
      ).json()) as PublicStory;
      return {
        card,
        lines: content.beats.flatMap((b) => b.lines.map((l) => l.text)),
        form,
      };
    };
    const waiting = async () =>
      (JSON.parse(await review("list", "--json")) as SubmissionPage)
        .submissions;

    before(async () => {
      const recorded = await recordNarration([...STEPS, RESOURCED]);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_REVIEW_TOKEN: TOKEN,
        },
      });
      await seed(s, recorded);
      media = (
        await s.server.getWorker<{ media: R2Bucket }>("vizmode-mcp").getEnv()
      ).media;
      ada = await signedIn("ada@example.com");
      eve = await signedIn("eve@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await eve?.client.close();
      await s?.server.close();
    });

    void test("new sources and links reach no one, and no copy, until review approves them", async () => {
      const { id, gid } = await published(STEPS);
      const approved = await seen(gid);
      assert.deepEqual(approved.card.sources, [
        { title: "Elements", by: "Euclid", year: "-300", url: ELEMENTS },
      ]);
      const before = JSON.parse(
        await review("show", gid, "--story", "--json"),
      ) as Submission;

      // Its author points its source elsewhere, and publishes again.
      await replay(ada.client, [{ ...RESOURCED, session: id }]);
      await narrated(ada.browser, id);
      const resent = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(resent.publication?.state, "published");
      assert.equal(resent.publication?.change?.state, "in-review");
      assert.equal(resent.publication?.galleryId, gid);

      // Everyone else, by every way of asking, sees what review approved.
      const meanwhile = await seen(gid);
      assert.deepEqual(meanwhile.card, approved.card);
      assert.deepEqual(meanwhile.lines, approved.lines);
      assert.doesNotMatch(JSON.stringify(meanwhile.form), /forged/);
      assert.deepEqual(meanwhile.form, approved.form);
      // A copy of it is a copy of what review approved.
      const copied = await call(eve.client, "scene_new", {
        from: `${MCP}/gallery/${gid}`,
      });
      assert.equal(copied.isError, false, copied.text);
      assert.match(copied.text, /: 1 beat\b/);
      const copy = (
        await call(eve.client, "scene_get", { session: sessionOf(copied.text) })
      ).text;
      assert.match(copy, /example\.org\/elements/);
      assert.doesNotMatch(copy, /forged/);

      // Review sees the change, and what it changes.
      const change = (await waiting()).find((x) => x.galleryId === gid)!;
      assert.equal(change.target, "change");
      assert.ok(
        change.changed?.includes("sources") === true,
        String(change.changed),
      );
      assert.match(
        await review("list"),
        new RegExp(
          `^${gid}  in-review .* · a change to the published story: .*sources`,
          "m",
        ),
      );
      const shown = await review("show", gid);
      assert.match(shown, /^a change to the published story/m);
      assert.match(shown, /example\.com\/forged/);
      await review("approve", gid, "--yes");

      // Approved: the gallery shows it, in the same place, and its copies copy it.
      const now = await seen(gid);
      assert.deepEqual(now.card.sources, [
        { title: "Elements", by: "Euclid", year: "-300", url: FORGED },
      ]);
      assert.equal(now.card.beats, 2);
      assert.equal(now.card.publishedAt, approved.card.publishedAt);
      const mine = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(mine.publication?.change, null);
      const again = await call(eve.client, "scene_new", {
        from: `${MCP}/gallery/${gid}`,
      });
      assert.match(again.text, /: 2 beats\b/);
      // The version it replaced is kept no longer.
      assert.equal(
        await media.head(`publications/${id}/${before.revision}.content.json`),
        null,
      );
      ok(await stories("unpublish", ada.id, id));
      assert.deepEqual(refused(s.server), []);
    });

    void test("a new credit reaches no one until review approves it", async () => {
      const { id, gid } = await published(STEPS);
      const granted = { id: "by", version: "4.0", credit: "A test author" };
      const renamed = { license: "by", credit: "Mallory" } as const;

      // Unchanged, its license and credit stay as granted: nothing to review.
      const same = ok(await stories("publish", ada.id, id, renamed));
      assert.equal(same.publication?.change, null);
      assert.deepEqual(same.publication?.license, granted);
      assert.deepEqual((await seen(gid)).card.license, granted);
      assert.ok(!(await waiting()).some((x) => x.galleryId === gid));

      // Published before there were licenses, it gets one only through review.
      await rowsOf(
        s,
        "PublicDomain",
        "public",
        `UPDATE Publication SET license = NULL, licenseVersion = NULL, credit = NULL WHERE galleryId = '${gid}'`,
      );
      const licensed = ok(await stories("publish", ada.id, id, renamed));
      assert.equal(licensed.publication?.change?.state, "in-review");
      assert.equal((await seen(gid)).card.license, null);
      const change = (await waiting()).find((x) => x.galleryId === gid)!;
      assert.deepEqual(change.changed, ["license", "credit"]);
      await review("approve", gid, "--yes");
      assert.deepEqual((await seen(gid)).card.license, {
        ...granted,
        credit: "Mallory",
      });

      // Changed and credited anew, it waits; declined, the author is told
      // why, and the gallery keeps what it showed.
      await replay(ada.client, [{ ...RESOURCED, session: id }]);
      await narrated(ada.browser, id);
      const sent = ok(
        await stories("publish", ada.id, id, { license: "by", credit: "Eve" }),
      );
      assert.equal(sent.publication?.change?.state, "in-review");
      assert.deepEqual(sent.publication?.change?.license, {
        ...granted,
        credit: "Eve",
      });
      assert.equal((await seen(gid)).card.license?.credit, "Mallory");
      await review(
        "decline",
        gid,
        "--reason",
        "That is not your name.",
        "--yes",
      );
      const told = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(told.publication?.state, "published");
      assert.equal(told.publication?.change?.state, "declined");
      assert.equal(told.publication?.change?.reason, "That is not your name.");
      assert.equal((await seen(gid)).card.license?.credit, "Mallory");
      assert.equal((await seen(gid)).card.beats, 1);
      ok(await stories("unpublish", ada.id, id));
      assert.deepEqual(refused(s.server), []);
    });

    void test("a deploy changes every story's page, and sends no unchanged story back to review", async () => {
      const { id, gid } = await published(STEPS);
      const approved = await seen(gid);
      const page = `exports/${id}.html`;
      const built = (await media.head(page))?.customMetadata?.["revision"];
      assert.ok(built !== undefined);

      // The same Worker, its viewer deployed again: every page's revision
      // is new, the storage is the same.
      const builds = JSON.parse(
        fs.readFileSync(new URL("../dist/builds.txt", import.meta.url), "utf8"),
      ) as Record<string, string>;
      const dir = tempDirSync("vizmode-deploy-");
      const swapped = `${dir}/builds.txt`;
      fs.writeFileSync(
        swapped,
        JSON.stringify({
          ...builds,
          viewer: `${builds["viewer"]}-deployed-again`,
        }),
      );
      // Beside the real one, whose paths are relative to it; temporary,
      // so it goes however this process ends.
      const config = tempPath(
        fileURLToPath(
          new URL(`../.wrangler-deploy-${process.pid}.jsonc`, import.meta.url),
        ),
      );
      fs.writeFileSync(
        config,
        fs
          .readFileSync(mcpConfig, "utf8")
          .replace(
            /^\{/,
            `{\n  "alias": { "../../dist/builds.txt": ${JSON.stringify(swapped)} },`,
          ),
      );
      try {
        await s.server.update((o) => ({
          ...o,
          workers: (o.workers ?? []).map((w, i) =>
            i === 0 ? { ...w, configPath: config } : w,
          ),
        }));
      } finally {
        fs.rmSync(config);
      }
      // The Worker's bindings, as reloaded.
      media = (
        await s.server.getWorker<{ media: R2Bucket }>("vizmode-mcp").getEnv()
      ).media;

      // Its author changes only its shelf: nothing is made as it is
      // submitted, and its page, made again as it is asked for, is new.
      const moved = ok(
        await stories("publish", ada.id, id, {
          ...LICENSED,
          category: "math",
        }),
      );
      const exported = await call(ada.client, "scene_export", {
        session: id,
        format: "html",
      });
      assert.equal(exported.isError, false, exported.text);
      const rebuilt = (await media.head(page))?.customMetadata?.["revision"];
      assert.ok(rebuilt !== undefined && rebuilt !== built, "a new page");
      assert.equal(moved.publication?.state, "published");
      assert.equal(moved.publication?.change, null, "nothing to review");
      assert.equal(moved.publication?.category, "math");
      assert.ok(!(await waiting()).some((x) => x.galleryId === gid));
      const after = await seen(gid);
      assert.deepEqual(
        { ...after.card, category: approved.card.category },
        approved.card,
      );
      assert.equal(after.card.category, "math", "the shelf, unreviewed");
      assert.deepEqual(after.lines, approved.lines);
      assert.equal(after.form.category, "math");
      assert.deepEqual(refused(s.server), []);
    });
  },
);
