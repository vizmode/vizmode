/**
 * Sharing, publishing and the gallery (#101), end to end in workerd,
 * through SiteRpc as the site binds it, and the review routes as the
 * maintainer's script drives them. Most of it is attack: another
 * person, another Worker, guessed and stale ids, and reads that must
 * say nothing private.
 *
 * The stories are voiced from a recording (narration.ts), since
 * published stories must be.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { StoryContent } from "@vizmode/core/story";
import { UNDATED } from "@vizmode/core/story";
import type {
  GalleryPage,
  GalleryStory,
  MyStory,
  Outcome,
  SharedStory,
} from "@vizmode/site/contract";
import { storyCards } from "@vizmode/site/contract";
import { tempDir } from "../../host-local/test/temp.ts";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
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
  person,
  refused,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";

/** The maintainer's token, as the Worker's secret holds it. */
const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Two dots and a third",
      description: "A test of sharing and the gallery.",
      category: "math",
      sources: {
        euclid: {
          title: "Elements",
          by: "Euclid",
          year: -300,
          url: "https://example.org/elements",
        },
      },
    },
    script: [
      { say: "One dot sits alone in the middle.", cite: "euclid" },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "A second dot joins it, a little to the right." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
  {
    script: [
      { say: "And a third, pomegranate red, finishes the row." },
      { add: { id: "c", use: "Dot", props: { at: [4, 0], color: "red" } } },
    ],
  },
];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "sharing, publishing and the gallery",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let eve: Person;

    /** A story service call, as the site makes it. */
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    /** A media call: its Response, or null as JSON. */
    const media = (...args: unknown[]) =>
      s.site("/stories/media", {
        method: "POST",
        body: JSON.stringify(args),
      });
    /** An asset call: its Response, or null as JSON. */
    const asset = (...args: unknown[]) =>
      s.site("/stories/asset", {
        method: "POST",
        body: JSON.stringify(args),
      });
    /** Every line a story's content says, in order. */
    const linesOf = async (r: Response) =>
      ((await r.json()) as StoryContent).beats.flatMap((b) =>
        b.lines.map((l) => l.text),
      );
    /** The maintainer's script, against this stack. */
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
    const signedIn = async (email: string): Promise<Person> => {
      // A 2026 client: each call naming no story starts a new one.
      const p = await person(s, email, true, "claude-ai");
      // The person's id, as the site learns it from its own sign-in: a
      // viewer's session token begins with it.
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      const id = token.split(".")[0]!;
      assert.match(id, /^[0-9a-f]{32}$/);
      return { ...p, id };
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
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
      });
      await seed(s, recorded);
      ada = await signedIn("ada@example.com");
      eve = await signedIn("eve@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await eve?.client.close();
      await s?.server.close();
    });

    void test("the model sets the category, the person's choice wins, and the record keeps it", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      let mine = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(mine.category, "math");
      assert.equal(mine.categoryChosen, false);
      assert.equal(mine.voiced, true);
      assert.equal(mine.audience, "general");
      assert.equal(mine.description, "A test of sharing and the gallery.");

      mine = ok(await stories("setCategory", ada.id, id, "history"));
      assert.equal(mine.category, "history");
      assert.equal(mine.categoryChosen, true);

      // The model asks for another: the beat commits, the choice stays,
      // and the model is told by the field.
      const asked = await call(ada.client, "scene_beat", {
        ...STEPS[1],
        story: { category: "science" },
        session: id,
      });
      assert.equal(asked.isError, false, asked.text);
      assert.match(asked.text, /story\.category: the user chose "history"/);
      assert.match(asked.text, /^category: history \(the user's choice/m);
      mine = (await stories<MyStory>("myStory", ada.id, id))!;
      assert.equal(mine.category, "history");

      // The record keeps what the story's "story" set, in storage, not
      // only in the object's memory (the category, sources, audience).
      const [row] = await rowsOf(
        s,
        "StoryDomain",
        id,
        "SELECT category, sources, audience FROM Story",
      );
      assert.deepEqual(JSON.parse(String(row!["category"])), {
        id: "history",
        by: "person",
      });
      assert.match(String(row!["sources"]), /"Elements"/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a share link plays for anyone, says only what a viewer needs, and unsharing breaks it everywhere", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      const first = ok(await stories("share", ada.id, id));
      const shareId = first.share!.shareId;
      // 128 random bits, nothing of the story's name.
      assert.match(shareId, /^[A-Za-z0-9_-]{22}$/);
      assert.ok(!shareId.includes(id) && !id.includes(shareId));
      const again = ok(await stories("share", ada.id, id));
      assert.equal(again.share!.shareId, shareId, "sharing twice, one link");

      const shared = await stories<SharedStory>("sharedStory", shareId);
      assert.deepEqual(Object.keys(shared).sort(), [
        "audience",
        "description",
        "galleryId",
        "madeFrom",
        "shareId",
        "sources",
        "title",
      ]);
      assert.equal(shared.title, "Two dots and a third");
      assert.deepEqual(shared.sources, [
        {
          title: "Elements",
          by: "Euclid",
          year: "-300",
          url: "https://example.org/elements",
        },
      ]);
      const said = JSON.stringify(shared);
      for (const secret of [id, ada.id, "ada@example.com"]) {
        assert.ok(!said.includes(secret), `the shared story names ${secret}`);
      }

      // What the site's player plays: the story's content, as it stands.
      const played = await media({ share: shareId }, "story");
      assert.equal(played.status, 200);
      assert.match(
        played.headers.get("content-type") ?? "",
        /^application\/json/,
      );
      assert.equal(played.headers.get("cache-control"), "no-store");
      const text = await played.text();
      const content = JSON.parse(text) as StoryContent;
      assert.equal(content.title, "Two dots and a third");
      assert.deepEqual(
        content.beats.flatMap((b) => b.lines.map((l) => l.text)),
        ["One dot sits alone in the middle."],
      );
      assert.ok(
        content.libraries.every((v) => Object.keys(v.sources).length === 0),
        "compiled code only",
      );
      for (const secret of [id, ada.id, "ada@example.com", "eve@example.com"]) {
        assert.ok(!text.includes(secret), `the content names ${secret}`);
      }
      // Nor when Ada worked on it.
      assert.deepEqual(
        content.beats.map((b) => b.committed),
        content.beats.map(() => UNDATED),
      );
      // Its narration, by the key the content names, and no other key.
      const key = content.beats[0]!.lines[0]!.audio!;
      const voice = await asset({ share: shareId }, key);
      assert.equal(voice.status, 200);
      assert.equal(voice.headers.get("content-type"), "audio/wav");
      assert.ok((await voice.arrayBuffer()).byteLength > 0);
      for (const other of ["audio/0123456789abcdef", "../assets/x", ""]) {
        const r = await asset({ share: shareId }, other);
        assert.equal(await r.json(), null, `the asset ${other}`);
      }
      // The exported page is its owner's alone, for their video: the
      // link's player is the site's.
      assert.equal(
        await (await media({ share: shareId }, "play")).json(),
        null,
      );
      const poster = await media({ share: shareId }, "poster");
      assert.equal(poster.status, 200);
      assert.equal(poster.headers.get("content-type"), "image/png");
      const dark = Buffer.from(await poster.arrayBuffer());
      // The same moment drawn for a light page: another picture, and
      // another ETag, so a browser never takes one for the other.
      const lit = await media({ share: shareId }, "poster-light");
      assert.equal(lit.status, 200);
      assert.equal(lit.headers.get("content-type"), "image/png");
      assert.notEqual(lit.headers.get("etag"), poster.headers.get("etag"));
      const light = Buffer.from(await lit.arrayBuffer());
      assert.deepEqual([...light.subarray(1, 4)], [0x50, 0x4e, 0x47]);
      assert.ok(!light.equals(dark), "drawn light, not the dark one again");

      const off = ok(await stories("unshare", ada.id, id));
      assert.equal(off.share, null);
      assert.equal(await stories("sharedStory", shareId), null);
      for (const part of ["story", "poster", "poster-light"]) {
        const gone = await media({ share: shareId }, part);
        assert.equal(await gone.json(), null, `${part} once unshared`);
      }
      assert.equal(
        await (await asset({ share: shareId }, key)).json(),
        null,
        "its narration once unshared",
      );
      // Sharing again turns the same link back on: it is the story's page.
      const anew = ok(await stories("share", ada.id, id));
      assert.equal(anew.share!.shareId, shareId, "the same link, back on");
      assert.equal(anew.page, shareId);
      assert.ok((await stories("sharedStory", shareId)) !== null);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a story's page: its owner's always, anyone else's only while shared or published, and a private one is no one else's", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      const mine = await stories<MyStory>("myStory", ada.id, id);
      const page = mine.page;
      // 128 random bits, made once and kept, nothing of the story's name.
      assert.match(page, /^[A-Za-z0-9_-]{22}$/);
      assert.ok(!page.includes(id) && !id.includes(page));
      assert.equal(
        (await stories<MyStory>("myStory", ada.id, id)).page,
        page,
        "the same page every time",
      );
      const listed = await stories<{ stories: MyStory[] }>("myStories", ada.id);
      assert.equal(listed.stories.find((m) => m.id === id)?.page, page);

      type View = { access: string; story: { id?: string } } | null;
      const view = (personId: string | null) =>
        stories<View>("story", page, personId);
      // Private: Ada's, and no one else's, exactly as an id that names nothing.
      assert.equal((await view(ada.id))?.access, "owner");
      assert.equal((await view(ada.id))?.story.id, id);
      assert.equal(await view(eve.id), null, "Eve");
      assert.equal(await view(null), null, "signed out");
      for (const who of [eve.id, null]) {
        for (const guess of [id, "A".repeat(22), "../x", "", "x".repeat(65)]) {
          assert.equal(await stories("story", guess, who), null, guess);
        }
      }
      for (const asked of [{ share: page }, { personId: eve.id, story: id }]) {
        for (const part of ["story", "page", "poster", "fork"]) {
          const r = await media(asked, part);
          assert.equal(
            await r.json(),
            null,
            `${JSON.stringify(asked)} ${part}`,
          );
        }
      }
      // A person id is the site's, of its shape, here too.
      const bad = await s.site("/stories/story", {
        method: "POST",
        body: JSON.stringify([page, "ADA"]),
      });
      assert.equal(bad.status, 403);
      await bad.text();

      // Shared: anyone may watch it as it stands, and only what a viewer needs.
      ok(await stories("share", ada.id, id));
      const shared = await view(eve.id);
      assert.equal(shared?.access, "shared");
      assert.equal((await view(null))?.access, "shared");
      for (const secret of [id, ada.id, "ada@example.com"]) {
        assert.ok(!JSON.stringify(shared).includes(secret), secret);
      }
      const download = await media({ share: page }, "page");
      assert.equal(download.status, 200);
      assert.match(
        download.headers.get("content-disposition") ?? "",
        /^attachment; filename="two-dots-and-a-third\.html"$/,
      );
      await download.arrayBuffer();

      // Unshared: no one else's again, and the owner's still.
      ok(await stories("unshare", ada.id, id));
      assert.equal(await view(eve.id), null);
      assert.equal(await view(null), null);
      assert.equal((await view(ada.id))?.access, "owner");
      assert.deepEqual(refused(s.server), []);
    });

    void test("no one else can share, publish, change or see a person's story", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      const shareId = ok(await stories("share", ada.id, id)).share!.shareId;
      const NOT_YOURS = {
        ok: false,
        problems: ["There is no such story among yours."],
      };

      // Eve, signed in, names Ada's story in every operation.
      for (const [method, ...rest] of [
        ["share"],
        ["unshare"],
        ["unpublish"],
        ["publish", LICENSED],
        ["publish", { category: "math", ...LICENSED }],
        ["setCategory", "history"],
        ["rename", { title: "Eve's now" }],
      ] as const) {
        assert.deepEqual(
          await stories(method, eve.id, id, ...rest),
          NOT_YOURS,
          method,
        );
      }
      assert.equal(await stories("myStory", eve.id, id), null);
      const eves = await stories<{ stories: MyStory[] }>("myStories", eve.id);
      assert.ok(!eves.stories.some((m) => m.id === id));
      for (const part of ["play", "poster", "poster-light", "story"]) {
        const r = await media({ personId: eve.id, story: id }, part);
        assert.equal(await r.json(), null, `Eve's ${part} of Ada's story`);
      }
      // Nor her narration, by a key Eve read from the shared link.
      const shared = (await (
        await media({ share: shareId }, "story")
      ).json()) as StoryContent;
      const key = shared.beats[0]!.lines[0]!.audio!;
      assert.equal(
        await (await asset({ personId: eve.id, story: id }, key)).json(),
        null,
        "Eve's asset of Ada's story",
      );
      // Ada's link and story are as they were.
      assert.ok((await stories("sharedStory", shareId)) !== null);
      const adas = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(adas.category, "math");
      assert.equal(adas.publication, null);

      // Ids that are not ids, and ids that are someone else's kind.
      for (const guess of [id, ada.id, "../x", "a/b", "", "x".repeat(65)]) {
        assert.equal(await stories("sharedStory", guess), null, guess);
        assert.equal(await stories("galleryStory", guess), null, guess);
        for (const whose of [{ share: guess }, { gallery: guess }]) {
          assert.equal(await (await media(whose, "story")).json(), null);
          assert.equal(await (await asset(whose, key)).json(), null);
        }
      }
      for (const bad of ["../../x", "a b", "", "x".repeat(65)]) {
        assert.deepEqual(await stories("share", ada.id, bad), NOT_YOURS);
      }
      // A person id is the site's to give, and only of its shape.
      for (const bad of ["", "ADA", "0".repeat(31), `${ada.id}x`]) {
        const r = await s.site("/stories/myStories", {
          method: "POST",
          body: JSON.stringify([bad]),
        });
        assert.equal(r.status, 403, bad);
        assert.match(await r.text(), /not a person id/);
      }
      // A Worker whose binding does not say it is the app gets nothing,
      // not even the public reads.
      for (const [method, args] of [
        ["listGallery", [{}]],
        ["sharedStory", [shareId]],
        ["media", [{ share: shareId }, "story"]],
        ["asset", [{ share: shareId }, key]],
        ["myStories", [ada.id]],
        ["share", [ada.id, id]],
      ] as const) {
        const r = await s.site(`/stranger-stories/${method}`, {
          method: "POST",
          body: JSON.stringify(args),
        });
        assert.equal(r.status, 403, method);
        assert.match(
          await r.text(),
          /not a caller of vizmode-mcp's site service/,
        );
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("publishing waits in review, review decides, and the gallery shows only what it approved", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 2));
      await narrated(ada.browser, id);
      const shareId = ok(await stories("share", ada.id, id)).share!.shareId;
      const sent = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(sent.publication?.state, "in-review");
      assert.equal(sent.publication?.category, "math", "the model's, unasked");
      assert.equal(sent.publication?.galleryId, null);
      const empty = await stories<GalleryPage>("listGallery", { q: "dots" });
      assert.ok(!empty.stories.some((g) => g.title === "Two dots and a third"));

      // The maintainer sees it waiting, with what it says.
      const waiting = await review("list", "--json");
      assert.equal(waiting.code, 0, waiting.err);
      const mine = (JSON.parse(waiting.out) as SubmissionPage).submissions.find(
        (x) => x.storyId === id,
      )!;
      assert.ok(mine !== undefined);
      const gid = mine.galleryId;
      assert.match(gid, /^[A-Za-z0-9_-]{12}$/);
      assert.deepEqual(mine.entry.narration, [
        "One dot sits alone in the middle.",
        "A second dot joins it, a little to the right.",
      ]);
      // Not in the gallery until approved, by any way of asking.
      assert.equal(await stories("galleryStory", gid), null);
      assert.equal(await (await media({ gallery: gid }, "story")).json(), null);
      const shown = await review("show", gid);
      assert.match(shown.out, /^title: Two dots and a third$/m);
      assert.match(shown.out, /^ {2}2\. A second dot joins it/m);
      const page = await review(
        "page",
        gid,
        "-o",
        path.join(await tempDir("vizmode-review-"), "story.html"),
      );
      assert.equal(page.code, 0, page.err);

      // Writes need --yes; a hold needs a reason.
      assert.equal((await review("approve", gid)).code, 2);
      const unexplained = await review("hold", gid, "--yes");
      assert.equal(unexplained.code, 1);
      assert.match(unexplained.err, /say why/);

      const approved = await review("approve", gid, "--yes");
      assert.equal(approved.code, 0, approved.err);
      assert.match(approved.out, new RegExp(`^${gid}  published  math`));

      // In the gallery: by search, by its narration, by category.
      const card = await stories<GalleryStory>("galleryStory", gid);
      assert.equal(card.title, "Two dots and a third");
      const storyPage = (await stories<MyStory>("myStory", ada.id, id)).page;
      assert.equal(card.page, storyPage, "the gallery leads to its page");
      assert.equal(card.beats, 2);
      assert.ok(card.durationSeconds > 0);
      assert.deepEqual(Object.keys(card).sort(), [
        "audience",
        "beats",
        "category",
        "description",
        "durationSeconds",
        "forkedFrom",
        "id",
        "kind",
        "license",
        "page",
        "publishedAt",
        // The approved revision, whose posters its card shows.
        "revision",
        "sources",
        "title",
        // Views are public on a gallery story; its votes never are.
        "views",
      ]);
      for (const secret of [id, ada.id, "ada@example.com"]) {
        assert.ok(!JSON.stringify(card).includes(secret), secret);
      }
      const found = await stories<GalleryPage>("listGallery", { q: "joins" });
      assert.deepEqual(
        found.stories.map((g) => g.id),
        [gid],
      );
      assert.equal(found.counts.math, 1);
      const shelf = await stories<GalleryPage>("listGallery", {
        category: "history",
        q: "joins",
      });
      assert.equal(shelf.total, 0);
      assert.equal(shelf.counts.math, 1, "counts ignore the shelf");
      // What the site's player plays: the reviewed revision's content,
      // asked again each time with its ETag, so a story taken out stops
      // at once; and no page of its own, frozen with a player inside.
      const played = await media({ gallery: gid }, "story");
      assert.equal(played.status, 200);
      assert.equal(played.headers.get("cache-control"), "no-cache");
      assert.match(played.headers.get("etag") ?? "", /^".+"$/);
      const reviewed = (await played.json()) as StoryContent;
      assert.equal(reviewed.title, "Two dots and a third");
      assert.deepEqual(
        reviewed.beats.map((b) => b.committed),
        reviewed.beats.map(() => UNDATED),
      );
      assert.deepEqual(
        reviewed.beats.flatMap((b) => b.lines.map((l) => l.text)),
        mine.entry.narration,
      );
      assert.equal(await (await media({ gallery: gid }, "play")).json(), null);
      const heard = reviewed.beats[1]!.lines[0]!.audio!;
      assert.equal((await asset({ gallery: gid }, heard)).status, 200);
      // Review kept the poster dark and light, as submitted.
      const posters = await Promise.all(
        (["poster", "poster-light"] as const).map(async (part) => {
          const r = await media({ gallery: gid }, part);
          assert.equal(r.status, 200, part);
          assert.equal(r.headers.get("content-type"), "image/png", part);
          return Buffer.from(await r.arrayBuffer());
        }),
      );
      assert.ok(!posters[0]!.equals(posters[1]!), "two pictures kept");
      assert.equal(
        (await stories<SharedStory>("sharedStory", shareId)).galleryId,
        gid,
      );
      const listed = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(listed.publication?.state, "published");
      assert.equal(listed.publication?.galleryId, gid);

      // Eve can't take it out of the gallery.
      await stories("unpublish", eve.id, id);
      assert.ok((await stories("galleryStory", gid)) !== null);

      // A beat added after approval stays out of the gallery: the gallery
      // plays what review saw, while the share link plays the story as it
      // stands, and publishing again sends the change to review.
      await replay(ada.client, [{ ...STEPS[2], session: id }]);
      await narrated(ada.browser, id);
      assert.equal(
        (await stories<GalleryStory>("galleryStory", gid)).beats,
        2,
        "the approved snapshot",
      );
      // At its page too: anyone else sees what review approved, its owner
      // the story as it stands.
      type Seen = { access: string; story: { beats: number } };
      const seen = await stories<Seen>("story", storyPage, eve.id);
      assert.equal(seen.access, "published");
      assert.equal(seen.story.beats, 2);
      const own = await stories<Seen>("story", storyPage, ada.id);
      assert.equal(own.access, "owner");
      assert.equal(own.story.beats, 3);
      const again = await media({ gallery: gid }, "story");
      assert.equal(again.headers.get("etag"), played.headers.get("etag"));
      assert.deepEqual(await linesOf(again), mine.entry.narration);
      // The link plays the snapshot its story keeps as it changes, a
      // moment after the change (shared-ops.ts), never the story's own
      // object.
      let live = (await (
        await media({ share: shareId }, "story")
      ).json()) as StoryContent;
      for (let i = 0; i < 200 && live.beats.length < 3; i++) {
        await new Promise((r) => setTimeout(r, 100));
        live = (await (
          await media({ share: shareId }, "story")
        ).json()) as StoryContent;
      }
      assert.equal(live.beats.length, 3);
      assert.match(JSON.stringify(live), /pomegranate/);
      // The new line's narration is the story's, not the gallery's.
      const unreviewed = live.beats[2]!.lines[0]!.audio!;
      assert.equal((await asset({ share: shareId }, unreviewed)).status, 200);
      assert.equal(
        await (await asset({ gallery: gid }, unreviewed)).json(),
        null,
        "unreviewed narration through the gallery",
      );
      const resent = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(resent.publication?.state, "published");
      assert.equal(resent.publication?.change?.state, "in-review");
      // The gallery goes on playing what review approved meanwhile.
      assert.equal((await stories<GalleryStory>("galleryStory", gid)).beats, 2);
      assert.deepEqual(
        await linesOf(await media({ gallery: gid }, "story")),
        mine.entry.narration,
      );
      assert.equal(
        await (await asset({ gallery: gid }, unreviewed)).json(),
        null,
        "the change's narration, unreviewed",
      );
      const listedChange = await review("list");
      assert.match(
        listedChange.out,
        new RegExp(
          `^${gid}  in-review  math .* · a change to the published story: content, narration\\n`,
          "m",
        ),
      );
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      assert.equal((await stories<GalleryStory>("galleryStory", gid)).beats, 3);
      assert.match(
        await (await media({ gallery: gid }, "story")).text(),
        /pomegranate/,
      );
      assert.equal((await asset({ gallery: gid }, unreviewed)).status, 200);

      // Held and declined, each with a reason the author reads.
      assert.equal(
        (await review("hold", gid, "--reason", "Checking a fact.", "--yes"))
          .code,
        0,
      );
      let state = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(state.publication?.state, "held");
      assert.equal(state.publication?.reason, "Checking a fact.");
      assert.equal(await stories("galleryStory", gid), null);
      await review("decline", gid, "--reason", "Off topic.", "--yes");
      state = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(state.publication?.state, "declined");
      assert.equal(state.publication?.reason, "Off topic.");
      // After a decline, publishing asks again.
      const asked = ok(await stories("publish", ada.id, id, LICENSED));
      assert.equal(asked.publication?.state, "in-review");
      assert.equal(asked.publication?.reason, null);

      // Withdrawn: gone from review and the gallery; the share stays.
      const withdrawn = ok(await stories("unpublish", ada.id, id));
      assert.equal(withdrawn.publication, null);
      assert.equal(withdrawn.share?.shareId, shareId);
      assert.equal((await review("show", gid)).code, 1);
      assert.equal(await stories("galleryStory", gid), null);
      assert.deepEqual(refused(s.server), []);
    });

    void test("publishing asks for what is missing, in the author's words", async () => {
      // A story with no beat, untitled and with no category.
      const empty = (await call(eve.client, "scene_get")).text;
      const id = /^session: ([\w-]+)$/m.exec(empty)![1]!;
      const nothing = await stories<Outcome>("publish", eve.id, id, LICENSED);
      assert.deepEqual(nothing, {
        ok: false,
        problems: ["The story has no beats yet: there is nothing to show."],
      });
      const unshareable = await stories<Outcome>("share", eve.id, id);
      assert.equal(unshareable.ok, false);

      // Committed, but with no category and no title.
      const named = STEPS[0]!["story"] as { sources: unknown };
      const bare = await call(eve.client, "scene_beat", {
        ...STEPS[0],
        story: { sources: named.sources },
        session: id,
      });
      assert.equal(bare.isError, false, bare.text);
      await narrated(eve.browser, id);
      const missing = await stories<Outcome>("publish", eve.id, id, LICENSED);
      assert.equal(missing.ok, false);
      if (!missing.ok) {
        assert.deepEqual(missing.problems, [
          "The story needs a title: give it one, then submit again.",
          "The story needs a description, a sentence or two on what it explains: write one, then submit again.",
          "Choose a category for the gallery.",
        ]);
      }
      const bad = await stories<Outcome>("publish", eve.id, id, {
        category: "physics",
      });
      assert.deepEqual(bad, {
        ok: false,
        problems: ["Choose one of the gallery's categories."],
      });
      assert.deepEqual(refused(s.server), []);
    });

    void test("publishing names a Creative Commons license and a credit, checked here, and granted once published", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      const problem = async (request: unknown) => {
        const o = await stories<Outcome>("publish", ada.id, id, request);
        assert.equal(o.ok, false, JSON.stringify(request));
        return o.ok ? "" : o.problems.join(" ");
      };
      // Whatever a page sends, only a license of the set and a fair name.
      for (const request of [
        {},
        { credit: "Ada" },
        { license: "by-nd", credit: "Ada" },
        { license: "by-nc-nd", credit: "Ada" },
        { license: "BY", credit: "Ada" },
        { license: ["by"], credit: "Ada" },
      ]) {
        assert.match(
          await problem(request),
          /^Choose the Creative Commons license to publish it under/,
        );
      }
      for (const credit of ["", "   ", "x".repeat(81), "\u200B\u202E", 42]) {
        assert.match(
          await problem({ license: "by", credit }),
          /^Say the name to credit you by/,
        );
      }
      assert.equal(
        (await stories<MyStory>("myStory", ada.id, id)).publication,
        null,
        "nothing was submitted",
      );

      const sent = ok(
        await stories("publish", ada.id, id, {
          license: "by-sa",
          credit: "  Ada   of the Tests ",
        }),
      );
      const license = {
        id: "by-sa",
        version: "4.0",
        credit: "Ada of the Tests",
      };
      assert.deepEqual(sent.publication?.license, license);
      const gid =
        sent.publication?.galleryId ??
        (
          JSON.parse((await review("list", "--json")).out) as SubmissionPage
        ).submissions.find((x) => x.storyId === id)!.galleryId;
      const shown = await review("show", gid);
      assert.match(shown.out, /^license: CC BY-SA 4\.0 by Ada of the Tests$/m);
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      assert.deepEqual(
        (await stories<GalleryStory>("galleryStory", gid)).license,
        license,
      );
      const listed = await stories<GalleryPage>("listGallery", {});
      assert.deepEqual(
        storyCards(listed.stories).find((g) => g.id === gid)?.license,
        license,
      );

      // Published again unchanged, it keeps the license it was granted under.
      const again = ok(
        await stories("publish", ada.id, id, {
          license: "cc0",
          credit: "Someone",
        }),
      );
      assert.deepEqual(again.publication?.license, license);
      assert.equal(again.publication?.state, "published");
      ok(await stories("unpublish", ada.id, id));
      assert.deepEqual(refused(s.server), []);
    });

    void test("the review routes answer no one without the maintainer's token", async () => {
      for (const authorization of [
        undefined,
        "Bearer wrong",
        `Bearer ${TOKEN}x`,
        `Bearer ${TOKEN.slice(0, -1)}`,
        TOKEN,
      ]) {
        const r = await s.fetch(`${MCP}/review/submissions`, {
          headers: authorization === undefined ? {} : { authorization },
        });
        assert.equal(r.status, 404, authorization);
        const decided = await s.fetch(`${MCP}/review/submissions/abc`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(authorization === undefined ? {} : { authorization }),
          },
          body: JSON.stringify({ decision: "approve" }),
        });
        assert.equal(decided.status, 404);
      }
      const wrong = await runReview(["list"], {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: "not-the-token",
        out: () => undefined,
        err: () => undefined,
      });
      assert.equal(wrong, 1);
    });
  },
);

void suite(
  "a story with no voice",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      // No speech at all: every line stays silent.
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("can be shared but not published, and the author is told why", async () => {
      const { client, browser } = await person(s, "una@example.com", true);
      try {
        const id = /^session: ([\w-]+)$/m.exec(
          (await call(client, "scene_beat", STEPS[0])).text,
        )![1]!;
        await viewPage(browser, `/s/${id}`);
        const personId = (
          browser.cookie(MCP, "__Host-vizmode-viewer") ?? ""
        ).split(".")[0]!;
        const ask = async (method: string, ...args: unknown[]) =>
          (await (
            await s.site(`/stories/${method}`, {
              method: "POST",
              body: JSON.stringify(args),
            })
          ).json()) as Outcome;
        const refusedOutcome = await ask("publish", personId, id, LICENSED);
        assert.deepEqual(refusedOutcome, {
          ok: false,
          problems: [
            "Gallery stories are always narrated, and 1 line has no narration, which VizMode cannot make right now. Try again later.",
          ],
        });
        const shared = await ask("share", personId, id);
        assert.ok(shared.ok, "an unvoiced story can still be shared");
        assert.equal(shared.story.voiced, false);
        assert.equal(shared.story.publication, null);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
