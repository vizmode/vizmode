/**
 * Forking (#102) and new stories (#107) on the hosted service, end to
 * end in workerd: scene_new, as Claude calls it with a link the user
 * pasted, copies a shared or published story server-side into a new
 * explainer of the caller's own, with its narration carried (the
 * network guard refuses any voice, so a line spoken again fails the
 * test), and the gallery credits the original. Most of it is attack:
 * private, unshared and unpublished stories, guessed and foreign ids,
 * other sites' links, and reads that must say nothing private.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { PublicStory } from "@vizmode/core";
import { UNDATED } from "@vizmode/core/story";
import type {
  GalleryStory,
  MyStory,
  MyStoryPage,
  Outcome,
  StoryView,
} from "@vizmode/site/contract";
import { runReview } from "../scripts/review.ts";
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
  RING,
  built,
  call,
  person,
  refused,
  sessionOf,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-fork-tests-0123456789abcdef";

/** A page of review's list, as `review list --json` prints it. */
interface Listed {
  readonly submissions: { storyId: string; galleryId: string }[];
}

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A ring of names",
      description: "A test of forking.",
      category: "math",
      pronounce: { Ada: "AY-da" },
      sources: { lovelace: { title: "Notes", by: "Ada Lovelace" } },
    },
    library: { Ring: RING },
    script: [
      { say: "Three names stand in a ring." },
      { add: { id: "r", use: "Ring", props: { names: ["a", "b", "c"] } } },
    ],
  },
  {
    script: [
      { say: "A dot joins them on the right." },
      { add: { id: "d", use: "Dot", props: { at: [3, 0] } } },
    ],
  },
  {
    script: [
      { say: "And a red dot closes the row." },
      { add: { id: "e", use: "Dot", props: { at: [4, 0], color: "red" } } },
    ],
  },
];

/** A module of shared code, and components that import it and draw each other. */
const PALETTE = `export const R = 0.4;`;
const LANE = `
import { component, z, circle } from "vizmode";
import { R } from "./palette";
export default component({
  props: z.object({}),
  render: () => circle(R, { key: "lane" }),
});`;
const SEQ = `
import { component, z, group, use } from "vizmode";
export default component({
  props: z.object({}),
  render: () => group([use("Lane", {}, { at: [-1, 0] }), use("Lane", {}, { at: [1, 0] })], { key: "seq" }),
});`;

/** A first beat that writes them, saying a line already voiced (STEPS[0]). */
const LANES = {
  story: { title: "Lanes", description: "Lanes.", category: "math" },
  library: { palette: PALETTE, Lane: LANE, Seq: SEQ },
  script: [
    { say: "Three names stand in a ring." },
    { add: { id: "s", use: "Seq" } },
  ],
};

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "forking a shared or published story",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let eve: Person;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const media = (...args: unknown[]) =>
      s.site("/stories/media", { method: "POST", body: JSON.stringify(args) });
    const review = async (...argv: string[]) => {
      let out = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (out += t),
      });
      return { code, out };
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    const count = async (p: Person) =>
      (await stories<MyStoryPage>("myStories", p.id)).stories.length;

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

    void test("a shared story is copied into the forker's own studio, narration and all, and the original never changes", async () => {
      const adas = await replay(ada.client, STEPS.slice(0, 2));
      await narrated(ada.browser, adas);
      const shareId = ok(await stories("share", ada.id, adas)).share!.shareId;

      // Eve pastes the link: a new story of her own, as she was on hers.
      const hers = sessionOf((await call(eve.client, "scene_get")).text);
      const forked = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
        session: hers,
      });
      assert.equal(forked.isError, false, forked.text);
      assert.match(
        forked.text,
        /^ok: a new story, copied from "A ring of names": 2 beats with their components and narration, now the user's own; the original does not change\./,
      );
      assert.match(forked.text, /^forked from: "A ring of names"/m);
      assert.match(forked.text, /pronounced: Ada as "AY-da"/);
      assert.match(forked.text, /sources \(cite by id\): lovelace = /);
      const copy = sessionOf(forked.text);
      assert.notEqual(copy, adas);
      assert.notEqual(copy, hers);
      for (const secret of [adas, ada.id, "ada@example.com"]) {
        assert.ok(!forked.text.includes(secret), `the answer names ${secret}`);
      }

      // Hers, listed, voiced from the copy, and nothing of Ada's.
      const mine = await stories<MyStory>("myStory", eve.id, copy);
      assert.equal(mine.title, "A ring of names");
      assert.equal(mine.beats, 2);
      assert.equal(mine.voiced, true, "the narration came with it");
      assert.equal(mine.category, "math");
      assert.equal(mine.categoryChosen, false);
      assert.equal(mine.share, null, "a copy is not shared");
      assert.equal(await stories("myStory", ada.id, copy), null);
      assert.equal(await stories("myStory", eve.id, adas), null);
      const [row] = await rowsOf(
        s,
        "StoryDomain",
        copy,
        "SELECT studioId, forkedFrom FROM Story",
      );
      assert.equal(row!["studioId"], eve.id);
      assert.deepEqual(JSON.parse(String(row!["forkedFrom"])), {
        title: "A ring of names",
        share: shareId,
      });
      // The audio is hers to serve: its keys are in her story's index.
      const adaKeys = await rowsOf(
        s,
        "StoryDomain",
        adas,
        "SELECT key FROM Asset",
      );
      const eveKeys = await rowsOf(
        s,
        "StoryDomain",
        copy,
        "SELECT key FROM Asset",
      );
      assert.ok(adaKeys.length > 0);
      assert.deepEqual(
        eveKeys.map((r) => String(r["key"])).sort((a, b) => a.localeCompare(b)),
        adaKeys.map((r) => String(r["key"])).sort((a, b) => a.localeCompare(b)),
      );

      // The component came with its source, to edit; she changes a beat
      // and adds one, which needs no voice it did not have.
      const ring = await call(eve.client, "scene_library", {
        name: "Ring",
        session: copy,
      });
      assert.equal(ring.text.trim(), RING.trim());
      const replaced = await call(eve.client, "scene_beat", {
        ...STEPS[1],
        script: [
          { say: "A dot joins them on the right." },
          { add: { id: "d", use: "Dot", props: { at: [3, 1] } } },
        ],
        replace: "b2",
        session: copy,
      });
      assert.equal(replaced.isError, false, replaced.text);
      await replay(eve.client, [{ ...STEPS[2], session: copy }]);
      await narrated(eve.browser, copy);
      assert.equal((await stories<MyStory>("myStory", eve.id, copy)).beats, 3);

      // Ada's is as it was.
      const after = await stories<MyStory>("myStory", ada.id, adas);
      assert.equal(after.beats, 2);
      const adaBeats = await rowsOf(
        s,
        "StoryDomain",
        adas,
        "SELECT entry FROM Beat",
      );
      assert.ok(!JSON.stringify(adaBeats).includes('"at":[3,1]'));

      // The story Eve was on is kept, and reopens.
      const back = await call(eve.client, "scene_open", { session: hers });
      assert.equal(back.isError, false, back.text);
      assert.match(back.text, /^reopened: 0 turns/);
      assert.deepEqual(refused(s.server), [], "nothing was voiced again");
    });

    void test("only a story shared or published can be copied, and a refusal makes nothing", async () => {
      const adas = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, adas);
      const had = await count(eve);
      const refusals: [string, RegExp][] = [
        // Her private story, by its own name or as a link to her viewer.
        [adas, /^from: no story is shared at that link/],
        [`${MCP}/s/${adas}`, /^from: ".*" is not a link to a VizMode story/],
        [`${MCP}/shared/${adas}`, /^from: no story is shared at that link/],
        [`${MCP}/gallery/${adas}`, /^from: no story is in the gallery/],
        // Guesses, paths and other sites.
        ["AAAAAAAAAAAAAAAAAAAAAA", /^from: no story is shared at that link/],
        [`${MCP}/shared/../mine/${adas}`, /^from: .* is not a link/],
        [
          "https://evil.example/shared/AAAAAAAAAAAAAAAAAAAAAA",
          /is not on http:\/\/localhost:8787/,
        ],
        ["x".repeat(65), /^from: .* is not a link/],
      ];
      for (const [from, why] of refusals) {
        const r = await call(eve.client, "scene_new", { from });
        assert.equal(r.isError, true, from);
        assert.match(r.text, why, from);
        assert.ok(!r.text.includes("session: "), `${from}: no story made`);
      }
      // Shared, it copies; unshared, the same link copies nothing.
      const shareId = ok(await stories("share", ada.id, adas)).share!.shareId;
      const link = `${MCP}/shared/${shareId}`;
      const first = await call(eve.client, "scene_new", { from: link });
      assert.equal(first.isError, false, first.text);
      ok(await stories("unshare", ada.id, adas));
      const gone = await call(eve.client, "scene_new", { from: link });
      assert.equal(gone.isError, true);
      assert.match(
        gone.text,
        /^from: no story is shared at that link: it may have been unshared/,
      );
      assert.equal(
        await count(eve),
        had + 1,
        "only the copy made while shared",
      );
      // Its public form went with the link.
      assert.equal(
        await (await media({ share: shareId }, "fork")).json(),
        null,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("the public form says nothing private, and only a link reaches it", async () => {
      const adas = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, adas);
      // What her viewers did, which no copy may carry.
      await call(ada.client, "scene_get", { session: adas });
      const shareId = ok(await stories("share", ada.id, adas)).share!.shareId;
      const r = await media({ share: shareId }, "fork");
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("cache-control"), "no-store");
      const text = await r.text();
      const form = JSON.parse(text) as PublicStory;
      for (const secret of [
        adas,
        ada.id,
        "ada@example.com",
        '"reply"',
        '"edits"',
        '"eventsSeen"',
        '"replies"',
        '"forkedFrom"',
        '"studioId"',
      ]) {
        assert.ok(!text.includes(secret), `the public form says ${secret}`);
      }
      assert.equal(form.title, "A ring of names");
      // Nor when its author worked on it.
      assert.deepEqual(
        form.beats.map((b) => b.committed),
        form.beats.map(() => UNDATED),
      );
      assert.ok(
        Object.values(form.images ?? {}).every((i) => i.added === UNDATED),
      );
      assert.match(form.libraries[0]!.sources["Ring"] ?? "", /component\(/);
      const audio = form.beats[0]!.lines[0]!.audio!;
      assert.ok(form.assets?.[audio] !== undefined, "the audio is inside");
      assert.ok(form.assets?.[`${audio}.json`] !== undefined, "and its timing");
      // Not by a person's own story, nor by a guess.
      assert.equal(
        await (await media({ personId: ada.id, story: adas }, "fork")).json(),
        null,
      );
      for (const guess of [adas, "../x", "", "x".repeat(65)]) {
        assert.equal(
          await (await media({ share: guess }, "fork")).json(),
          null,
        );
        assert.equal(
          await (await media({ gallery: guess }, "fork")).json(),
          null,
        );
      }
    });

    void test("a gallery story is copied as review approved it, and the gallery credits the original, linked while it is there", async () => {
      const adas = await replay(ada.client, STEPS.slice(0, 2));
      await narrated(ada.browser, adas);
      ok(await stories("publish", ada.id, adas, LICENSED));
      // In review, it can't be copied by its gallery id: it has none yet.
      const listed = await review("list", "--json");
      const gid = (JSON.parse(listed.out) as Listed).submissions.find(
        (x) => x.storyId === adas,
      )!.galleryId;
      const early = await call(eve.client, "scene_new", {
        from: `${MCP}/gallery/${gid}`,
      });
      assert.equal(early.isError, true);
      assert.match(
        early.text,
        /^from: no story is in the gallery at that link/,
      );
      assert.equal((await review("approve", gid, "--yes")).code, 0);

      // Ada adds a beat after approval: a copy of the gallery's story
      // doesn't have it, since review never saw it.
      await replay(ada.client, [{ ...STEPS[2], session: adas }]);
      await narrated(ada.browser, adas);
      const copied = await call(eve.client, "scene_new", {
        from: `${MCP}/gallery/${gid}`,
      });
      assert.equal(copied.isError, false, copied.text);
      assert.match(
        copied.text,
        /copied from "A ring of names", by A test author under CC BY 4\.0: 2 beats/,
      );
      assert.doesNotMatch(copied.text, /red dot/);
      const copy = sessionOf(copied.text);

      // Eve publishes her copy, which review approves: its page credits
      // Ada's, until Ada's leaves the gallery.
      await narrated(eve.browser, copy);
      ok(await stories("publish", eve.id, copy, LICENSED));
      const theirs = (
        JSON.parse((await review("list", "--json")).out) as Listed
      ).submissions.find((x) => x.storyId === copy)!.galleryId;
      assert.equal((await review("approve", theirs, "--yes")).code, 0);
      const card = await stories<GalleryStory>("galleryStory", theirs);
      const credit = {
        id: gid,
        title: "A ring of names",
        license: { id: "by", version: "4.0", credit: "A test author" },
      };
      assert.deepEqual(card.forkedFrom, credit);
      const listing = await stories<{ stories: GalleryStory[] }>(
        "listGallery",
        { q: "ring" },
      );
      assert.deepEqual(
        listing.stories.find((g) => g.id === theirs)?.forkedFrom,
        credit,
      );
      assert.equal(
        (await stories<GalleryStory>("galleryStory", gid)).forkedFrom,
        null,
        "the original credits no one",
      );
      ok(await stories("unpublish", ada.id, adas));
      assert.deepEqual(
        (await stories<GalleryStory>("galleryStory", theirs)).forkedFrom,
        { ...credit, id: null },
        "no link to a story no longer in the gallery, and still its credit, as its license asks",
      );
      // And no copy of it, by its gallery id, any more.
      const late = await call(eve.client, "scene_new", {
        from: `${MCP}/gallery/${gid}`,
      });
      assert.match(late.text, /^from: no story is in the gallery at that link/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a fork credits a gallery page its original gets after it was copied", async () => {
      const adas = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, adas);
      const shareId = ok(await stories("share", ada.id, adas)).share!.shareId;
      const copied = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
      });
      const copy = sessionOf(copied.text);
      ok(await stories("publish", ada.id, adas, LICENSED));
      const list = (JSON.parse((await review("list", "--json")).out) as Listed)
        .submissions;
      const gid = list.find((x) => x.storyId === adas)!.galleryId;
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      ok(await stories("publish", eve.id, copy, LICENSED));
      const again = (JSON.parse((await review("list", "--json")).out) as Listed)
        .submissions;
      const theirs = again.find((x) => x.storyId === copy)!.galleryId;
      assert.equal((await review("approve", theirs, "--yes")).code, 0);
      assert.deepEqual(
        (await stories<GalleryStory>("galleryStory", theirs)).forkedFrom,
        {
          id: gid,
          title: "A ring of names",
          // Copied before it was published, it follows the license it has now.
          license: { id: "by", version: "4.0", credit: "A test author" },
        },
      );
      assert.deepEqual(refused(s.server), []);
    });

    /** Publishes one of Ada's stories under a license, approved; its gallery id. */
    const published = async (license: string, credit = "Ada") => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      ok(await stories("publish", ada.id, id, { license, credit }));
      const gid = (
        JSON.parse((await review("list", "--json")).out) as Listed
      ).submissions.find((x) => x.storyId === id)!.galleryId;
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      return { id, gid };
    };
    /** A copy of a story, made by a person from a link; its id. */
    const copyOf = async (who: typeof eve, link: string) => {
      const copied = await call(who.client, "scene_new", { from: link });
      assert.equal(copied.isError, false, copied.text);
      const copy = sessionOf(copied.text);
      await narrated(who.browser, copy);
      return { copy, text: copied.text };
    };
    /** What a copy's owner may publish it under, as their Share sheet asks. */
    const allowed = async (who: typeof eve, copy: string) => {
      const mine = await stories<MyStory>("myStory", who.id, copy);
      const view = await stories<StoryView>("story", mine.page, who.id);
      assert.equal(view.access, "owner");
      return view.access === "owner" ? view.publishing : null;
    };
    const refusal = async (who: typeof eve, copy: string, license: string) => {
      const o = await stories<Outcome>("publish", who.id, copy, {
        license,
        credit: "Eve",
      });
      assert.equal(o.ok, false, `${license} is refused`);
      return o.ok ? "" : o.problems.join(" ");
    };

    void test("a copy follows its original's license: ShareAlike keeps it, NonCommercial carries, CC0 asks nothing", async () => {
      // ShareAlike: only the same license.
      const sa = await published("by-sa");
      const { copy: saCopy, text } = await copyOf(
        eve,
        `${MCP}/gallery/${sa.gid}`,
      );
      assert.match(
        text,
        /copied from "A ring of names", by Ada under CC BY-SA 4\.0:/,
      );
      const saWeighed = await allowed(eve, saCopy);
      assert.deepEqual(saWeighed?.licenses, ["by-sa"]);
      assert.deepEqual(saWeighed?.madeFrom, {
        id: sa.gid,
        title: "A ring of names",
        license: { id: "by-sa", version: "4.0", credit: "Ada" },
      });
      assert.match(
        await refusal(eve, saCopy, "by"),
        /Its original is published under CC BY-SA 4\.0, which carries to copies: publish it under CC BY-SA 4\.0\./,
      );
      await refusal(eve, saCopy, "cc0");
      const saSent = ok(
        await stories("publish", eve.id, saCopy, {
          license: "by-sa",
          credit: "Eve",
        }),
      );
      assert.deepEqual(saSent.publication?.license, {
        id: "by-sa",
        version: "4.0",
        credit: "Eve",
      });

      // NonCommercial: either NonCommercial license, nothing commercial.
      const nc = await published("by-nc");
      const { copy: ncCopy } = await copyOf(eve, `${MCP}/gallery/${nc.gid}`);
      assert.deepEqual((await allowed(eve, ncCopy))?.licenses, [
        "by-nc",
        "by-nc-sa",
      ]);
      for (const license of ["by", "by-sa", "cc0"]) {
        await refusal(eve, ncCopy, license);
      }
      ok(
        await stories("publish", eve.id, ncCopy, {
          license: "by-nc-sa",
          credit: "Eve",
        }),
      );

      // CC0: anything, CC0 included.
      const zero = await published("cc0");
      const { copy: zeroCopy } = await copyOf(
        eve,
        `${MCP}/gallery/${zero.gid}`,
      );
      assert.deepEqual((await allowed(eve, zeroCopy))?.licenses, [
        "by",
        "by-sa",
        "by-nc",
        "by-nc-sa",
        "cc0",
      ]);
      ok(
        await stories("publish", eve.id, zeroCopy, {
          license: "cc0",
          credit: "Eve",
        }),
      );

      // The license recorded when copied holds after the original leaves.
      ok(await stories("unpublish", ada.id, sa.id));
      assert.deepEqual((await allowed(eve, saCopy))?.licenses, ["by-sa"]);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a copy of someone else's story only shared by link can't be published; a copy of one's own can", async () => {
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      const shareId = ok(await stories("share", ada.id, id)).share!.shareId;
      const link = `${MCP}/shared/${shareId}`;

      const { copy: eves, text } = await copyOf(eve, link);
      assert.match(
        text,
        /copied from "A ring of names": /,
        "no license to name",
      );
      assert.deepEqual((await allowed(eve, eves))?.licenses, []);
      for (const license of ["by", "cc0"]) {
        assert.match(
          await refusal(eve, eves, license),
          /shared by link and never published, so it has no license to publish it under/,
        );
      }

      // Ada's own copy of her own story is hers to license as she likes.
      const { copy: adas } = await copyOf(ada, link);
      assert.equal((await allowed(ada, adas))?.licenses.length, 5);
      ok(
        await stories("publish", ada.id, adas, {
          license: "cc0",
          credit: "Ada",
        }),
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a copy of one's own copy keeps its original's license: copying again frees nothing", async () => {
      // A story of Ada's only shared by link: Eve's copy has no license,
      // and neither has a copy of that copy, by its own link or by its
      // gallery page.
      const id = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, id);
      const adaShare = ok(await stories("share", ada.id, id)).share!.shareId;
      const { copy: first } = await copyOf(eve, `${MCP}/shared/${adaShare}`);
      assert.deepEqual((await allowed(eve, first))?.licenses, []);
      const firstShare = ok(await stories("share", eve.id, first)).share!
        .shareId;
      const { copy: second } = await copyOf(eve, `${MCP}/shared/${firstShare}`);
      assert.deepEqual((await allowed(eve, second))?.licenses, []);
      await refusal(eve, second, "cc0");
      const { copy: third } = await copyOf(
        eve,
        `${MCP}/shared/${ok(await stories("share", eve.id, second)).share!.shareId}`,
      );
      assert.deepEqual((await allowed(eve, third))?.licenses, []);

      // ShareAlike in the gallery: Eve's copy, published as it must be,
      // then copied again by her from the gallery, is still ShareAlike.
      const sa = await published("by-sa");
      const { copy: saCopy } = await copyOf(eve, `${MCP}/gallery/${sa.gid}`);
      ok(
        await stories("publish", eve.id, saCopy, {
          license: "by-sa",
          credit: "Eve",
        }),
      );
      const eveGid = (
        JSON.parse((await review("list", "--json")).out) as Listed
      ).submissions.find((x) => x.storyId === saCopy)!.galleryId;
      assert.equal((await review("approve", eveGid, "--yes")).code, 0);
      const { copy: again } = await copyOf(eve, `${MCP}/gallery/${eveGid}`);
      assert.deepEqual((await allowed(eve, again))?.licenses, ["by-sa"]);
      assert.match(
        await refusal(eve, again, "cc0"),
        /Its original is published under CC BY-SA 4\.0/,
      );

      // A copy Ada makes of a copy of her own story is still hers.
      const { copy: adas } = await copyOf(ada, `${MCP}/shared/${adaShare}`);
      const adasShare = ok(await stories("share", ada.id, adas)).share!.shareId;
      const { copy: adas2 } = await copyOf(ada, `${MCP}/shared/${adasShare}`);
      assert.equal((await allowed(ada, adas2))?.licenses.length, 5);
      assert.deepEqual(refused(s.server), []);
    });

    void test("library carries components, with what they import or draw, from the story the call leaves (#170)", async () => {
      const explainers = async (p: Person) =>
        Number(
          (
            await rowsOf(
              s,
              "StudioDomain",
              p.id,
              "SELECT COUNT(*) AS n FROM Explainer",
            )
          )[0]!["n"],
        );
      const first = await call(ada.client, "scene_new");
      const lanes = sessionOf(
        (
          await call(ada.client, "scene_beat", {
            ...LANES,
            session: sessionOf(first.text),
          })
        ).text,
      );

      // Seq draws Lane, which imports palette: all three come.
      const carried = await call(ada.client, "scene_new", {
        library: ["Seq"],
        session: lanes,
      });
      assert.equal(carried.isError, false, carried.text);
      assert.match(
        carried.text,
        new RegExp(
          `^ok: a new story, empty, with 2 components and 1 module from "Lanes" \\(${lanes}\\): Seq, with Lane, palette, which it uses\\. They are carried: `,
        ),
      );
      // Its readout states them as carried, in their own words (#174).
      const CARRIED =
        /^components: Seq, Lane, palette carried from the story before\. The next beat or draft takes what is carried unless it names it$/m;
      assert.match(carried.text, CARRIED);
      const fresh = sessionOf(carried.text);
      assert.notEqual(fresh, lanes);
      const carriedRows = await rowsOf(
        s,
        "StoryDomain",
        fresh,
        "SELECT name, source FROM Carried ORDER BY name",
      );
      assert.deepEqual(
        carriedRows.map((r) => [r["name"], r["source"]]),
        [
          ["Lane", LANE],
          ["Seq", SEQ],
          ["palette", PALETTE],
        ],
      );
      // A draft that draws with them, unchanged, still says so: it
      // takes none of them.
      const drafted = await call(ada.client, "scene_beat", {
        draft: true,
        script: [
          { say: "Three names stand in a ring." },
          { add: { id: "s", use: "Seq" } },
        ],
        session: fresh,
      });
      assert.equal(drafted.isError, false, drafted.text);
      assert.match(drafted.text, CARRIED);
      // The first beat draws with them, without their sources, and its
      // readout says nothing of components once none is carried.
      const drawn = await call(ada.client, "scene_beat", {
        script: [
          { say: "Three names stand in a ring." },
          { add: { id: "s", use: "Seq" } },
        ],
        session: fresh,
      });
      assert.equal(drawn.isError, false, drawn.text);
      assert.doesNotMatch(drawn.text, /^components: /m);
      assert.equal(drawn.structured, undefined);
      const seq = await call(ada.client, "scene_library", {
        name: "Seq",
        session: fresh,
      });
      assert.equal(seq.text.trim(), SEQ.trim());

      // A name the story lacks: refused, listing its own, and nothing made.
      const had = await explainers(ada);
      const unknown = await call(ada.client, "scene_new", {
        library: ["Lane", "Ring"],
        session: lanes,
      });
      assert.equal(unknown.isError, true);
      assert.match(
        unknown.text,
        /^library: "Lanes" \([\w-]+\), the story this conversation is on, has no component or module named "Ring"; its own are Lane, Seq, palette\. /,
      );
      // No story named: nothing to copy from. Not a list: refused.
      const unnamed = await call(ada.client, "scene_new", {
        library: ["Lane"],
      });
      assert.equal(unnamed.isError, true);
      assert.match(
        unnamed.text,
        /^library: this call names no story to copy from; pass "session"/,
      );
      const notList = await call(ada.client, "scene_new", {
        library: "Lane",
        session: lanes,
      });
      assert.equal(notList.isError, true);
      // Someone else's story is never copied from.
      const foreign = await call(eve.client, "scene_new", {
        library: ["Lane"],
        session: lanes,
      });
      assert.equal(foreign.isError, true);
      assert.match(foreign.text, /^session: no explainer of yours is named /);
      assert.ok(!foreign.text.includes("Seq"), "nothing of Ada's is told");
      assert.equal(await explainers(ada), had, "nothing was made");

      // An empty list carries nothing.
      const none = await call(ada.client, "scene_new", {
        library: [],
        session: lanes,
      });
      assert.equal(none.isError, false, none.text);
      assert.match(
        none.text,
        /^ok: a new story, empty, with no components of its own\./,
      );
      assert.deepEqual(refused(s.server), [], "nothing was voiced again");
    });

    void test("library with from: the copy gains them, and one it has already is refused (#170)", async () => {
      const adas = await replay(ada.client, STEPS.slice(0, 1));
      await narrated(ada.browser, adas);
      const shareId = ok(await stories("share", ada.id, adas)).share!.shareId;
      const hers = sessionOf(
        (
          await call(eve.client, "scene_beat", {
            ...LANES,
            library: { ...LANES.library, Ring: RING.replace("0.3", "0.35") },
            session: sessionOf((await call(eve.client, "scene_new")).text),
          })
        ).text,
      );
      const joined = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
        library: ["Lane"],
        session: hers,
      });
      assert.equal(joined.isError, false, joined.text);
      assert.match(
        joined.text,
        /^ok: a new story, copied from "A ring of names": 1 beat .* It also has 1 component and 1 module from "Lanes" \([\w-]+\): Lane, with palette, which it uses\./,
      );
      const copy = sessionOf(joined.text);
      const carriedRows = await rowsOf(
        s,
        "StoryDomain",
        copy,
        "SELECT name FROM Carried ORDER BY name",
      );
      assert.deepEqual(
        carriedRows.map((r) => r["name"]),
        ["Lane", "palette"],
      );
      const [row] = await rowsOf(
        s,
        "StoryDomain",
        copy,
        "SELECT forkedFrom FROM Story",
      );
      const origin = JSON.parse(String(row!["forkedFrom"])) as {
        share?: string;
      };
      assert.equal(origin.share, shareId);

      // Her Ring differs from the copy's own, which its beat draws with.
      const clash = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
        library: ["Ring"],
        session: hers,
      });
      assert.equal(clash.isError, true);
      assert.match(
        clash.text,
        /^library: the story in "from" has its own Ring already, which its beats draw with, /,
      );
    });

    void test("scene_new with no link starts an empty story, and a conversation follows it", async () => {
      // A 2025 client: its conversation keeps its explainer by its own id.
      const una = await person(s, "una@example.com", false, "claude-ai");
      try {
        const first = await call(una.client, "scene_beat", STEPS[0]);
        assert.equal(first.isError, false, first.text);
        const was = sessionOf(first.text);
        const fresh = await call(una.client, "scene_new", { session: was });
        assert.equal(fresh.isError, false, fresh.text);
        assert.match(fresh.text, /^ok: a new story, empty/);
        assert.match(
          fresh.text,
          /Call scene_show before this story's first beat in this reply/,
          "a client that shows views is told to open one for it",
        );
        const now = sessionOf(fresh.text);
        assert.notEqual(now, was);
        // Calls that name no story go to the new one.
        const empty = await call(una.client, "scene_get");
        assert.equal(sessionOf(empty.text), now);
        assert.match(empty.text, /A story scene_new started is empty/);
        // The one before is kept, and reopens.
        const back = await call(una.client, "scene_open", { session: was });
        assert.match(back.text, /^reopened: 1 turns/);
        assert.equal(
          sessionOf((await call(una.client, "scene_get")).text),
          was,
        );
        // With no session named, "library" copies from the story the
        // conversation is on, which it reopened.
        const carried = await call(una.client, "scene_new", {
          library: ["Ring"],
        });
        assert.equal(carried.isError, false, carried.text);
        assert.match(
          carried.text,
          new RegExp(
            `^ok: a new story, empty, with 1 component from "A ring of names" \\(${was}\\): Ring\\.`,
          ),
        );
      } finally {
        await una.client.close();
      }
    });
  },
);
