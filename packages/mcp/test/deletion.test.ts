/**
 * Deleting a story, end to end in workerd, through SiteRpc as the site
 * binds it: everything of the story goes, its link, gallery page,
 * search row and files with it, and nothing another story plays.
 * Most of it is attack: another person, another Worker, a missing
 * story, deleting twice, a fork that shares the original's narration,
 * and R2 searched for anything the deleted story alone had.
 *
 * Narration comes from recordings (narration.ts), put in the bucket
 * before the stack's asset registry knew of them, as narration made
 * before the registry was: the first test sees one such asset kept
 * when its story is deleted, until the maintainer seals the registry.
 * Each test speaks lines of its own, so no other test's story holds
 * its narration.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type {
  Deletion,
  GalleryPage,
  GalleryStory,
  MyStory,
  MyStoryPage,
  Outcome,
} from "@vizmode/site/contract";
import { storyCards } from "@vizmode/site/contract";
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
import type { Recorded } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-deletion-tests-0123456789";

/** One story's steps: a title, and lines no other test's story says. */
function steps(title: string, lines: readonly string[]) {
  return lines.map((say, i) => ({
    ...(i === 0
      ? {
          story: {
            title,
            description: `A test of deleting: ${title}.`,
            category: "math",
          },
        }
      : {}),
    script: [
      { say },
      { add: { id: `d${i}`, use: "Dot", props: { at: [i, 0] } } },
    ],
  }));
}

const LEGACY = steps("Made before the registry", [
  "A dot from before the registry was kept.",
]);
const PUBLIC = steps("Shared and published", [
  "A dot that everyone could see stood here.",
  "Another joined it, and both were published.",
]);
const ORIGINAL = steps("The original", [
  "An original dot sits on its own.",
  "A second original dot sits beside it.",
  "A third dot comes only after the copy.",
]);
const TALK = steps("A conversation's story", [
  "A dot a conversation was working on.",
]);
const OTHER = steps("Someone else's", ["A dot that is not yours to delete."]);

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

/** The bucket as the harness hands it to Node. */
interface Bucket {
  list(options: { prefix?: string; cursor?: string }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
}

const NOT_YOURS: Deletion = {
  ok: false,
  problems: ["There is no such story among yours."],
};

void suite(
  "deleting a story",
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
    /** A media call's answer: its status, and null as JSON for none. */
    const media = async (...args: unknown[]) => {
      const r = await s.site("/stories/media", {
        method: "POST",
        body: JSON.stringify(args),
      });
      const body = await r.text();
      return r.status === 200 && body === "null" ? null : r.status;
    };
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
    const signedIn = async (email: string, modern = true): Promise<Person> => {
      const p = await person(s, email, modern, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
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
    /** Every key in the bucket. */
    const bucket = async (): Promise<Set<string>> => {
      const env = await s.server
        .getWorker<{ media: Bucket }>("vizmode-mcp")
        .getEnv();
      const keys = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await env.media.list(
          cursor === undefined ? {} : { cursor },
        );
        for (const o of page.objects) {
          keys.add(o.key);
        }
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor !== undefined);
      return keys;
    };
    /** The narration a story's lines play, by key. */
    const audioOf = async (p: Person, id: string): Promise<string[]> =>
      (await narrated(p.browser, id)).beats.flatMap((b) =>
        b.lines.map((l) => l.audio!),
      );
    /** The R2 objects that are a story's own, or its narration's. */
    const ownObjects =
      (id: string, audio: readonly string[]) =>
      (key: string): boolean =>
        key === `exports/${id}.html` ||
        key === `posters/${id}.png` ||
        key.startsWith(`publications/${id}/`) ||
        audio.some((a) => key === `assets/${a}` || key === `assets/${a}.json`);
    /** Publishes the story and approves it; its gallery id. */
    const published = async (p: Person, id: string): Promise<string> => {
      ok(await stories("publish", p.id, id, LICENSED));
      const listed = await review("list", "--json");
      const gid = (JSON.parse(listed.out) as SubmissionPage).submissions.find(
        (x) => x.storyId === id,
      )!.galleryId;
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      return gid;
    };
    const deleted = (p: Person, id: string) =>
      stories<Deletion>("deleteStory", p.id, id);

    before(async () => {
      const recorded = new Map<string, Recorded>();
      for (const set of [LEGACY, PUBLIC, ORIGINAL, TALK, OTHER]) {
        for (const [k, v] of await recordNarration(set)) {
          recorded.set(k, v);
        }
      }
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

    void test("narration stored before the registry stays when its story is deleted, until the seal", async () => {
      const id = await replay(ada.client, LEGACY);
      const audio = await audioOf(ada, id);
      assert.equal(audio.length, 1);
      const status = await review("assets", "--json");
      assert.equal(status.code, 0, status.err);
      const legacy = (JSON.parse(status.out) as { legacy: number }[]).reduce(
        (n, shard) => n + shard.legacy,
        0,
      );
      assert.equal(legacy, 1, "in R2 before the registry first knew of it");

      assert.deepEqual(await deleted(ada, id), { ok: true });
      const kept = await bucket();
      assert.ok(kept.has(`assets/${audio[0]}`), "kept: who else holds it?");

      // The seal comes only after the backfill; locally every story was
      // made after the registry, so it seals without one, and deletes
      // what no story holds.
      assert.equal((await review("assets", "seal", "--yes")).code, 2);
      const sealed = await review("assets", "seal", "--no-backfill", "--yes");
      assert.equal(sealed.code, 0, sealed.err);
      assert.match(sealed.out, /^sealed: 1 assets no story holds deleted$/m);
      const after = await bucket();
      assert.ok(!after.has(`assets/${audio[0]}`));
      assert.ok(!after.has(`assets/${audio[0]}.json`), "and its timing");
      const shown = await review("assets");
      assert.match(shown.out, /legacy 0 {2}condemned 0 {2}sealed 16\/16/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("no one but its owner can delete a story, and a missing one is answered alike", async () => {
      const id = await replay(ada.client, OTHER);
      await narrated(ada.browser, id);
      const shareId = ok(await stories("share", ada.id, id)).share!.shareId;

      // Eve, signed in, names Ada's story; and stories that are not there.
      assert.deepEqual(await deleted(eve, id), NOT_YOURS);
      for (const missing of ["20260101-000000-00000000", "../x", "", "a b"]) {
        assert.deepEqual(await deleted(ada, missing), NOT_YOURS, missing);
      }
      // A Worker whose binding does not say it is the app, and a caller
      // with no person (the site answers a signed-out one before this).
      const stranger = await s.site("/stranger-stories/deleteStory", {
        method: "POST",
        body: JSON.stringify([ada.id, id]),
      });
      assert.equal(stranger.status, 403);
      assert.match(
        await stranger.text(),
        /not a caller of vizmode-mcp's site service/,
      );
      for (const bad of ["", "ADA", "0".repeat(31), `${ada.id}x`]) {
        const r = await s.site("/stories/deleteStory", {
          method: "POST",
          body: JSON.stringify([bad, id]),
        });
        assert.equal(r.status, 403, bad);
        assert.match(await r.text(), /not a person id/);
      }
      // Ada's story is as it was.
      assert.ok((await stories("myStory", ada.id, id)) !== null);
      assert.ok((await stories("sharedStory", shareId)) !== null);
      assert.equal(await media({ share: shareId }, "story"), 200);
      assert.deepEqual(refused(s.server), []);
    });

    void test("deleting a shared, published story ends its link, embed, gallery page and search, and leaves nothing of it", async () => {
      const id = await replay(ada.client, PUBLIC);
      const audio = await audioOf(ada, id);
      const shareId = ok(await stories("share", ada.id, id)).share!.shareId;
      const gid = await published(ada, id);
      // As it was: playing by its link and in the gallery, found by search.
      assert.equal(await media({ share: shareId }, "story"), 200);
      assert.equal(await media({ gallery: gid }, "story"), 200);
      const found = await stories<GalleryPage>("listGallery", {
        q: "everyone",
      });
      assert.deepEqual(
        found.stories.map((g) => g.id),
        [gid],
      );
      const own = ownObjects(id, audio);
      const before = [...(await bucket())].filter(own);
      for (const kind of ["exports/", "posters/", "publications/", "assets/"]) {
        assert.ok(
          before.some((k) => k.startsWith(kind)),
          `the story had ${kind} to delete`,
        );
      }
      const [{ indexed: wasIndexed }] = (await rowsOf(
        s,
        "PublicDomain",
        "public",
        "SELECT count(*) AS indexed FROM PublicationSearch",
      )) as [{ indexed: number }];

      assert.deepEqual(await deleted(ada, id), { ok: true });

      // Every way in finds nothing: the link, its page, poster and form,
      // the gallery page, card, search and shelf, the owner's own.
      for (const who of [ada.id, eve.id, null]) {
        assert.equal(await stories("story", shareId, who), null, String(who));
      }
      assert.equal(await stories("sharedStory", shareId), null);
      assert.equal(await stories("galleryStory", gid), null);
      for (const part of ["story", "poster", "fork"]) {
        assert.equal(await media({ share: shareId }, part), null, part);
        assert.equal(await media({ gallery: gid }, part), null, part);
        assert.equal(
          await media({ personId: ada.id, story: id }, part),
          null,
          part,
        );
      }
      for (const query of [{ q: "everyone" }, { category: "math" }, {}]) {
        const page = await stories<GalleryPage>("listGallery", query);
        assert.ok(
          !page.stories.some((g) => g.id === gid),
          JSON.stringify(query),
        );
      }
      assert.equal(await stories("myStory", ada.id, id), null);
      const mine = await stories<MyStoryPage>("myStories", ada.id);
      assert.ok(!mine.stories.some((m) => m.id === id));
      // Review has nothing of it.
      assert.equal((await review("show", gid)).code, 1);
      for (const state of ["in-review", "published"]) {
        const listed = await review("list", "--state", state, "--json");
        assert.ok(
          !(JSON.parse(listed.out) as SubmissionPage).submissions.some(
            (x) => x.storyId === id,
          ),
        );
      }
      // Nothing of it is stored: not its rows anywhere, nor its files.
      for (const table of ["Share", "Publication"]) {
        const rows = await rowsOf(
          s,
          "PublicDomain",
          "public",
          `SELECT storyId FROM ${table} WHERE storyId = '${id}'`,
        );
        assert.deepEqual(rows, [], table);
      }
      const [{ indexed }] = (await rowsOf(
        s,
        "PublicDomain",
        "public",
        "SELECT count(*) AS indexed FROM PublicationSearch",
      )) as [{ indexed: number }];
      assert.equal(indexed, wasIndexed - 1, "its row of the search index");
      const tables = await rowsOf(
        s,
        "StoryDomain",
        id,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'",
      );
      assert.deepEqual(tables, [], "the story's storage is empty");
      assert.deepEqual(
        await rowsOf(
          s,
          "StudioDomain",
          ada.id,
          `SELECT storyId FROM Explainer WHERE storyId = '${id}'`,
        ),
        [],
      );
      assert.deepEqual(
        [...(await bucket())].filter(own),
        [],
        "R2 holds nothing that was the story's alone",
      );
      for (const shard of Array.from({ length: 16 }, (_, n) => n)) {
        assert.deepEqual(
          await rowsOf(
            s,
            "AssetDomain",
            `asset-${shard}`,
            `SELECT key FROM AssetHold WHERE storyId = '${id}'`,
          ),
          [],
        );
      }

      // Deleting it again is deleting a story that is not there.
      assert.deepEqual(await deleted(ada, id), NOT_YOURS);

      // A conversation naming it is told, in words for the model.
      for (const tool of ["scene_get", "scene_open"]) {
        const told = await call(ada.client, tool, { session: id });
        assert.equal(told.isError, true, tool);
        assert.equal(
          told.text,
          `session: the story ${id} was deleted by its owner on vizmode.ai, with everything in it; it can't be opened, changed or brought back, so don't retry it. To go on, start a new story with scene_new and use the session name its readout gives. If the user didn't expect this, tell them the story was deleted.`,
        );
      }
      const beat = await call(ada.client, "scene_beat", {
        ...PUBLIC[1],
        session: id,
      });
      assert.equal(beat.isError, true);
      assert.match(beat.text, /was deleted by its owner/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("deleting a story whose link was turned off takes its page with it, for its owner too", async () => {
      // Silent, so it asks for no voice.
      const id = await replay(ada.client, [
        { script: [{ add: { id: "a", use: "Dot", props: { at: [0, 0] } } }] },
      ]);
      // Its page is made when its owner first sees it, and kept when the
      // link is turned off, which deletion must not leave behind.
      const page = (await stories<MyStory>("myStory", ada.id, id)).page;
      ok(await stories("share", ada.id, id));
      ok(await stories("unshare", ada.id, id));
      const rows = async () =>
        (
          (await rowsOf(
            s,
            "PublicDomain",
            "public",
            `SELECT count(*) AS n FROM Share WHERE storyId = '${id}'`,
          )) as [{ n: number }]
        )[0].n;
      assert.equal(await rows(), 1);
      assert.equal(
        (await stories<{ access: string }>("story", page, ada.id)).access,
        "owner",
      );
      assert.deepEqual(await deleted(ada, id), { ok: true });
      assert.equal(await rows(), 0, "the page's row is gone");
      for (const who of [ada.id, eve.id, null]) {
        assert.equal(await stories("story", page, who), null, String(who));
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a fork that shares the original's narration still plays once the original is deleted, and credits nothing", async () => {
      const adas = await replay(ada.client, ORIGINAL.slice(0, 2));
      const shared = await audioOf(ada, adas);
      const shareId = ok(await stories("share", ada.id, adas)).share!.shareId;
      const gid = await published(ada, adas);

      // Eve copies it by its link; hers plays the same narration, and
      // she publishes it, crediting Ada's.
      const forked = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
      });
      assert.equal(forked.isError, false, forked.text);
      const copy = sessionOf(forked.text);
      assert.deepEqual(await audioOf(eve, copy), shared, "the same assets");
      const theirs = await published(eve, copy);
      const credit = {
        id: gid,
        title: "The original",
        license: { id: "by", version: "4.0", credit: LICENSED.credit },
      };
      assert.deepEqual(
        (await stories<GalleryStory>("galleryStory", theirs)).forkedFrom,
        credit,
      );

      // Ada goes on, with a line only hers says, then deletes it.
      await replay(ada.client, [{ ...ORIGINAL[2], session: adas }]);
      const adasAudio = await audioOf(ada, adas);
      const only = adasAudio.filter((a) => !shared.includes(a));
      assert.equal(only.length, 1);
      assert.deepEqual(await deleted(ada, adas), { ok: true });

      // Eve's plays on: every line's narration is still served to her.
      for (const key of shared) {
        const r = await eve.browser.request(
          `${MCP}/api/sessions/${copy}/assets/${key}`,
        );
        assert.equal(r.status, 200, key);
        assert.ok((await r.arrayBuffer()).byteLength > 0);
      }
      const keys = await bucket();
      for (const key of shared) {
        assert.ok(keys.has(`assets/${key}`), `kept for the fork: ${key}`);
        assert.ok(keys.has(`assets/${key}.json`), `and its timing: ${key}`);
      }
      // What was Ada's alone is gone, her narration included.
      assert.deepEqual(
        [...keys].filter(ownObjects(adas, only)),
        [],
        "R2 holds nothing that was the original's alone",
      );
      // Eve's is in the gallery still, linking to nothing, and still
      // giving the credit and license it was copied under, as the
      // license asks of every copy.
      const card = await stories<GalleryStory>("galleryStory", theirs);
      assert.equal(card.title, "The original");
      assert.deepEqual(card.forkedFrom, { ...credit, id: null });
      const listing = await stories<GalleryPage>("listGallery", {
        q: "original",
      });
      assert.deepEqual(
        storyCards(listing.stories).map((g) => [g.id, g.forkedFrom]),
        [[theirs, { ...credit, id: null }]],
      );
      assert.equal(await media({ gallery: theirs }, "story"), 200);
      // A link to the deleted original copies nothing.
      const again = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
      });
      assert.equal(again.isError, true);
      assert.match(again.text, /^from: no story is shared at that link/);

      // Deleting Eve's too leaves none of the shared narration behind.
      assert.deepEqual(await deleted(eve, copy), { ok: true });
      const none = await bucket();
      assert.deepEqual(
        [...none].filter(ownObjects(copy, shared)),
        [],
        "the last holder's deletion takes the shared narration",
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a conversation working on a deleted story is told so, and goes on in a new one", async () => {
      // A 2025-protocol client, whose calls name no story: its MCP
      // session is the conversation, which keeps its story.
      const bob = await signedIn("bob@example.com", false);
      const first = await call(bob.client, "scene_beat", TALK[0]);
      assert.equal(first.isError, false, first.text);
      const id = sessionOf(first.text);
      await narrated(bob.browser, id);
      assert.deepEqual(await deleted(bob, id), { ok: true });

      const told = await call(bob.client, "scene_get");
      assert.equal(told.isError, true);
      assert.match(
        told.text,
        new RegExp(`^session: the story ${id} was deleted by its owner`),
      );
      // Lists read nothing of a story, and still answer.
      const tools = await bob.client.listTools();
      assert.ok(tools.tools.some((t) => t.name === "scene_new"));
      assert.equal((await call(bob.client, "scene_get")).isError, true);

      const fresh = await call(bob.client, "scene_new");
      assert.equal(fresh.isError, false, fresh.text);
      const next = sessionOf(fresh.text);
      assert.notEqual(next, id);
      const goes = await call(bob.client, "scene_get");
      assert.equal(goes.isError, false, goes.text);
      assert.equal(sessionOf(goes.text), next);
      await bob.client.close();
      assert.deepEqual(refused(s.server), []);
    });
  },
);
