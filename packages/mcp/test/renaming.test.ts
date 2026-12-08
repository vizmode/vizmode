/**
 * Renaming a story, end to end in workerd, through SiteRpc as the site
 * binds it: its owner renames it, and no one else can; the name reaches
 * its viewers, its listing, its page and its export at once; the
 * model's later naming commits its beat but not the name, and the
 * readout says why; and a published story's new name waits for review
 * while the gallery, and everyone but its author, see the name review
 * approved.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type {
  GalleryStory,
  MyStory,
  MyStoryPage,
  Outcome,
  RenameOutcome,
  StoryView,
} from "@vizmode/site/contract";
import { GALLERY_NEEDS_NAME } from "@vizmode/site/naming";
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
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  until,
  viewer,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Gears that mesh",
      description: "Two gears, and why their teeth must match.",
      category: "how-things-work",
    },
    script: [
      { say: "Two gears turn against each other." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

/** A beat the model adds later, naming the story its own way. */
const RENAMING: Record<string, unknown> = {
  story: {
    title: "The model's gears",
    description: "The model's description.",
  },
  script: [
    { say: "Their teeth must be cut alike." },
    { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
  ],
};

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "renaming a story",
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
    const renamed = (o: RenameOutcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      assert.deepEqual(o.unsent, []);
      return o.story;
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };

    before(async () => {
      const recorded = await recordNarration([...STEPS, RENAMING]);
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

    void test("its owner renames it, everywhere it shows, and no one else can", async () => {
      const id = await replay(ada.client, STEPS);
      const live = await viewer(s, ada.browser, id);
      try {
        // Eve names Ada's story: refused as one that isn't there.
        assert.deepEqual(
          await stories("rename", eve.id, id, { title: "Eve's now" }),
          { ok: false, problems: ["There is no such story among yours."] },
        );
        assert.equal(
          (await stories<MyStory>("myStory", ada.id, id)).title,
          "Gears that mesh",
        );

        const mine = renamed(
          await stories("rename", ada.id, id, {
            title: "  Meshing gears  ",
            description: "Why two gears' teeth must match.",
          }),
        );
        assert.equal(mine.title, "Meshing gears");
        assert.equal(mine.description, "Why two gears' teeth must match.");
        // Its viewers are told, as the open in-chat view and the owner's
        // page are.
        await until(
          () =>
            live.messages.some(
              (m) =>
                m.type === "story" &&
                (m as { title?: string }).title === "Meshing gears",
            ),
          "the new name, told to the story's viewers",
        );
        // Its listing and its page.
        const listed = await stories<MyStoryPage>("myStories", ada.id);
        assert.equal(
          listed.stories.find((m) => m.id === id)?.title,
          "Meshing gears",
        );
        const own = await stories<StoryView>("story", mine.page, ada.id);
        assert.equal(own.access, "owner");
        assert.equal(own.story.title, "Meshing gears");
        // Its export, made anew under the new name.
        const page = await part({ personId: ada.id, story: id }, "page");
        assert.equal(page.status, 200);
        assert.match(await page.text(), /Meshing gears/);
      } finally {
        live.socket.close();
      }
    });

    void test("the model's later name is refused, and the readout says why, once per beat", async () => {
      const id = await replay(ada.client, STEPS);
      renamed(await stories("rename", ada.id, id, { title: "Ada's gears" }));
      const asked = await call(ada.client, "scene_beat", {
        ...RENAMING,
        session: id,
      });
      assert.equal(asked.isError, false, asked.text);
      assert.match(
        asked.text,
        /story\.title: the user named this story "Ada's gears", so it stays; leave "title" out from now on/,
      );
      // The description was still the model's to change, and the model
      // wrote it, so a readout after the story's first leaves it out.
      assert.match(
        asked.text,
        /^story: "Ada's gears" \(the user's title, which stays\)$/m,
      );
      assert.doesNotMatch(asked.text, /story\.description:/);
      const mine = await stories<MyStory>("myStory", ada.id, id);
      assert.equal(mine.title, "Ada's gears");
      assert.equal(mine.description, "The model's description.");
      assert.equal(mine.beats, 2, "the beat committed");
    });

    void test("a name past the model's limits, or not text, is refused, and an emptied one goes back to the model", async () => {
      const id = await replay(ada.client, STEPS);
      assert.deepEqual(
        await stories("rename", ada.id, id, { title: "x".repeat(81) }),
        {
          ok: false,
          problems: ["A title can be up to 80 characters; this one has 81."],
        },
      );
      assert.deepEqual(
        await stories("rename", ada.id, id, { description: "y".repeat(401) }),
        {
          ok: false,
          problems: [
            "A description can be up to 400 characters; this one has 401.",
          ],
        },
      );
      assert.deepEqual(await stories("rename", ada.id, id, { title: 3 }), {
        ok: false,
        problems: ["Give the story a title, a description, or both."],
      });
      const emptied = renamed(
        await stories("rename", ada.id, id, { title: "" }),
      );
      assert.equal(emptied.title, null);
      assert.equal(emptied.opening, "Two gears turn against each other");
      const readout = (await call(ada.client, "scene_get", { session: id }))
        .text;
      assert.match(readout, /^story: untitled; name it with "story"/m);
    });

    void test("a published story's new name waits for review, while the gallery shows the approved one", async () => {
      const id = await replay(ada.client, STEPS);
      await narrated(ada.browser, id);
      ok(await stories("publish", ada.id, id, LICENSED));
      const listed = JSON.parse(
        await review("list", "--json"),
      ) as SubmissionPage;
      const gid = listed.submissions.find((x) => x.storyId === id)!.galleryId;
      await review("approve", gid, "--yes");
      const approved = await stories<GalleryStory>("galleryStory", gid);
      assert.equal(approved.title, "Gears that mesh");

      // A story in the gallery keeps a title and a description.
      assert.deepEqual(await stories("rename", ada.id, id, { title: " " }), {
        ok: false,
        problems: [GALLERY_NEEDS_NAME],
      });

      const mine = renamed(
        await stories("rename", ada.id, id, { title: "Cogwheels in step" }),
      );
      assert.equal(mine.title, "Cogwheels in step");
      assert.equal(mine.publication?.state, "published");
      assert.equal(mine.publication?.change?.state, "in-review");
      assert.deepEqual(mine.publication?.change?.license, approved.license);

      // Everyone else sees the name review approved.
      assert.deepEqual(
        await stories<GalleryStory>("galleryStory", gid),
        approved,
      );
      const seen = await stories<StoryView>("story", mine.page, eve.id);
      assert.equal(seen.access, "published");
      assert.equal(seen.story.title, "Gears that mesh");
      const search = await stories<{ stories: GalleryStory[] }>("listGallery", {
        q: "cogwheels",
      });
      assert.ok(
        !search.stories.some((g) => g.id === gid),
        "not found by its new name",
      );

      // Review sees the change, and what it changes.
      const change = (
        JSON.parse(await review("list", "--json")) as SubmissionPage
      ).submissions.find((x) => x.galleryId === gid)!;
      assert.equal(change.target, "change");
      assert.deepEqual(change.changed, ["content", "title"]);
      await review("approve", gid, "--yes");

      const now = await stories<GalleryStory>("galleryStory", gid);
      assert.equal(now.title, "Cogwheels in step");
      assert.equal(now.publishedAt, approved.publishedAt);
      const found = await stories<{ stories: GalleryStory[] }>("listGallery", {
        q: "cogwheels",
      });
      assert.ok(
        found.stories.some((g) => g.id === gid),
        "found by its new name",
      );
      assert.equal(
        (await stories<MyStory>("myStory", ada.id, id)).publication?.change,
        null,
      );
      ok(await stories("unpublish", ada.id, id));
      assert.deepEqual(refused(s.server), []);
    });
  },
);
